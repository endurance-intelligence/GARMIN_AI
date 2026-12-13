import {fitPauseEvidence,attachPauseReviews,validPauseReviewRequest,pauseReviewKey} from '../../../src/lib/fitPauseReview.mjs'
const reply=(status:number,body:unknown,headers:Record<string,string>)=>new Response(JSON.stringify(body),{status,headers})
const checked=(result:any)=>{if(result.error)throw Error('private pause review read failed');return result.data}
export async function fitPauseReviewApi(req:Request,db:any,userId:string,id:string|null,headers:Record<string,string>){
 if(!id)return reply(400,{error:'Aktivität auswählen.'},headers)
 const a=checked(await db.from('garmin_activities').select('activity_id,sport_type').eq('activity_id',id).maybeSingle())
 if(!a||!['running','track_running','trail_running','treadmill_running','ultra_run'].includes(a.sport_type))return reply(404,{error:'Lauf nicht gefunden.'},headers)
 const table=()=>db.from('garmin_fit_pause_review')
 const loadEvidence=async()=>fitPauseEvidence(checked(await db.from('garmin_activity_details').select('fit_status,fit_quality,fit_laps').eq('activity_id',id).maybeSingle()))
 const loadStored=async()=>checked(await table().select('lap_index,scope,fit_fingerprint,role,revision').eq('user_id',userId).eq('activity_id',id).order('lap_index').order('scope').limit(100))
 const read=async()=>attachPauseReviews(await loadEvidence(),await loadStored())
 if(req.method==='GET')return reply(200,await read(),headers)
 const raw=await req.text()
 if(raw.length>2048)return reply(413,{error:'Auswahl zu groß.'},headers)
 let body:any;try{body=JSON.parse(raw)}catch{return reply(400,{error:'Ungültige Anfrage.'},headers)}
 if(!validPauseReviewRequest(body))return reply(422,{error:'Pausenangabe ausdrücklich bestätigen.'},headers)
 const row=()=>table().select('revision,fit_fingerprint,role').eq('user_id',userId).eq('activity_id',id).eq('lap_index',body.lap).eq('scope',body.scope)
 const current=checked(await row().maybeSingle())
 if(body.expectedRevision!==(current?.revision??null))return reply(409,{error:'Pausenangabe inzwischen geändert. Bitte neu laden.'},headers)
 const where=(q:any)=>q.eq('user_id',userId).eq('activity_id',id).eq('lap_index',body.lap).eq('scope',body.scope).eq('revision',current.revision)
 if(body.action==='remove'){
  if(current){const r=await where(table().delete()).select('revision');if(r.error||r.data?.length!==1)return reply(409,{error:'Aufhebung nicht bestätigt. Bitte neu laden.'},headers)}
 }else{
  const evidence=await loadEvidence()
  const e=evidence?.find(x=>pauseReviewKey(x.lap,x.scope)===pauseReviewKey(body.lap,body.scope))
  if(!e||e.fingerprint!==body.fingerprint)return reply(409,{error:'Original-FIT-Nachweis inzwischen geändert. Bitte neu laden.'},headers)
  if(current?.fit_fingerprint!==e.fingerprint||current?.role!==body.role){
   const value={fit_fingerprint:e.fingerprint,role:body.role,revision:crypto.randomUUID(),updated_at:new Date().toISOString()}
   const r=current?await where(table().update(value)).select('revision'):await table().insert({...value,user_id:userId,activity_id:id,lap_index:body.lap,scope:body.scope}).select('revision')
   if(r.error||r.data?.length!==1)return reply(409,{error:'Pausenangabe nicht bestätigt. Bitte neu laden.'},headers)
  }
 }
 return reply(200,{...await read(),saved:true},headers)
}
