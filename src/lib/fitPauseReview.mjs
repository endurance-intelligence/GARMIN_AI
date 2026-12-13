/** Personal annotations of original FIT evidence, not measured behaviour or
 * changes to a target, activity, coach rating, or provider. */
import {orderedFitLaps} from './orderedFitSteps.mjs'
export const pauseReviewRoles=Object.freeze(['jog','drink','standing','set-active','set-passive','float','device-stop','unknown'])
export const pauseReviewLabel=role=>({jog:'Trabpause',drink:'Trinkpause',standing:'Stehpause','set-active':'Aktive Serienpause','set-passive':'Passive Serienpause',float:'Float-Pause','device-stop':'Geräte-/Aufzeichnungspause',unknown:'Grund offen'}[role]||'Grund offen')
export const pauseReviewRoleAllowed=(scope,role)=>pauseReviewRoles.includes(role)&&(scope==='lap'||scope==='timer-stop'&&['drink','standing','set-passive','device-stop','unknown'].includes(role))
export const pauseReviewKey=(lap,scope)=>lap+':'+scope
const hash=async values=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(values)))),b=>b.toString(16).padStart(2,'0')).join('')
export async function fitPauseEvidence(details){
 const laps=orderedFitLaps(details,{minLaps:1})
 if(!laps)return null
 const rows=[]
 for(const l of laps){
  const scopes=[]
  if(['rest','recovery'].includes(l.intensity))scopes.push('lap')
  if(l.elapsedS-l.movingS>2)scopes.push('timer-stop')
  for(const scope of scopes){
   const fingerprint=await hash(['fit-pause-v1',l.index,scope,l.start,l.end,l.distanceM,l.elapsedS,l.movingS,l.intensity])
   rows.push({lap:l.index,scope,fingerprint,intensity:l.intensity,distanceM:l.distanceM,timerS:l.movingS,elapsedS:l.elapsedS,timerStoppedS:Math.max(0,l.elapsedS-l.movingS)})
  }
 }
 return rows
}
export function attachPauseReviews(evidence,stored){
 const byKey=new Map(stored.map(s=>[pauseReviewKey(s.lap_index,s.scope),s]))
 const found=new Set()
 const rows=(evidence??[]).map(e=>{
  const key=pauseReviewKey(e.lap,e.scope),s=byKey.get(key);found.add(key)
  const note=s?{role:s.role,revision:s.revision,stale:s.fit_fingerprint!==e.fingerprint}:null
  return {...e,note}
 })
 const orphaned=stored.filter(s=>!found.has(pauseReviewKey(s.lap_index,s.scope))).map(s=>({lap:s.lap_index,scope:s.scope,revision:s.revision}))
 return {status:evidence===null?'unavailable':'ready',rows,orphaned}
}
export function validPauseReviewRequest(body){
 return !!body&&body.confirm===true&&['save','remove'].includes(body.action)&&Number.isSafeInteger(body.lap)&&body.lap>=1&&body.lap<=50&&['lap','timer-stop'].includes(body.scope)&&
 (body.expectedRevision===null||typeof body.expectedRevision==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.expectedRevision))&&
 (body.action==='remove'||typeof body.fingerprint==='string'&&/^[0-9a-f]{64}$/.test(body.fingerprint)&&pauseReviewRoleAllowed(body.scope,body.role))
}
