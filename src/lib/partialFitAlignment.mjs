/** Partial original-FIT alignment for display, never a successful workout
 * grade. Compare every maximum monotonic matching; only mandatory pairs are
 * presented as tentative correspondences. Missing/extra identical repetitions
 * therefore never shift the remaining repetitions by one.
 */
import {workoutStepRole,proposedFitIntensity} from './workoutStructure.mjs'
const finite=x=>typeof x==='number'&&Number.isFinite(x)
const close=(a,b,tol,rel)=>Math.abs(a-b)<=Math.max(tol,b*rel)
const phase=r=>['warmup','cooldown','drill'].includes(r)
const work=l=>['active','interval'].includes(l.intensity)
const rest=l=>['recovery','rest'].includes(l.intensity)
const roleMatches=(s,l)=>{
 const role=workoutStepRole(s)
 if(role==='effort'?!work(l):phase(role)?l.intensity!==(role==='drill'?'other':role):!rest(l))return false
 if(role==='unknown')return false
 const intensity=proposedFitIntensity(s)
 if(s.kind==='recovery'&&s.pauseRole!==undefined&&intensity!==null&&l.intensity!==intensity)return false
 return true
}
const match=(s,l)=>{
 if(!roleMatches(s,l))return false
 const role=workoutStepRole(s)
 const mode=s.endMode??'lap',dist=s.distanceMeters,duration=s.durationSeconds
 if(!['lap','distance','time'].includes(mode))return false
 if(mode==='time')return finite(duration)&&duration>=10&&close(l.movingS,duration,5,.05)
 if(finite(dist)&&dist>=20)return close(l.distanceM,dist,15,.05)
 if(mode==='distance')return false
 // Open repetitions/pauses have no independent anchor. A uniquely marked
 // phase may serve as context, but an open generic rest is not a drink label.
 return phase(role)
}
export function partialFitAlignment(snapshot,laps,activity,{sourceBoundaries=false}={}){
 if(!Array.isArray(snapshot?.group?.steps)||!Array.isArray(laps)||!laps.length||laps.length>50)return null
 const steps=[{kind:'warmup',...snapshot.warmup},...snapshot.group.steps,{kind:'cooldown',...snapshot.cooldown}]
 if(steps.length>50||steps.some(s=>!s||typeof s!=='object'))return null
 if(laps.some((l,i)=>!l||l.index!==i+1||!finite(l.distanceM)||l.distanceM<0||!finite(l.movingS)||l.movingS<0||!finite(l.elapsedS)||l.elapsedS<=0||l.movingS>l.elapsedS+2||!finite(l.start)||!finite(l.end)||l.end<=l.start||Math.abs((l.end-l.start)/1000-l.elapsedS)>5||i>0&&(sourceBoundaries&&l.sourceId!==laps[i-1].sourceId?(l.start<laps[i-1].end||l.start>laps[i-1].end+1800000):(l.start<laps[i-1].end-2000||l.start>laps[i-1].end+5000))))return null
 if(!finite(activity?.distanceM)||activity.distanceM<=0||!close(laps.reduce((s,l)=>s+l.distanceM,0),activity.distanceM,15,.05))return null
 const timer=laps.reduce((s,l)=>s+l.movingS,0),elapsed=(laps.at(-1).end-laps[0].start)/1000
 if(!finite(activity.durationS)||activity.durationS<=0||!close(timer,activity.durationS,5,.05)&&!close(elapsed,activity.durationS,5,.05))return null
 if(sourceBoundaries){const seen=new Set();let source=null;for(const l of laps){if(typeof l.sourceId!=='string'||!l.sourceId)return null;if(l.sourceId!==source){if(seen.has(l.sourceId))return null;seen.add(l.sourceId);source=l.sourceId}}}
 const n=steps.length,m=laps.length
 const possible=steps.map(s=>laps.map(l=>match(s,l)))
 function solve(skipI=-1,skipJ=-1){
  const dp=Array.from({length:n+1},()=>new Uint8Array(m+1))
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)dp[i][j]=Math.max(dp[i-1][j],dp[i][j-1],possible[i-1][j-1]&&(i-1!==skipI||j-1!==skipJ)?dp[i-1][j-1]+1:0)
  return dp[n][m]
 }
 const best=solve(),byLap=new Map()
 if(best)for(let i=0;i<n;i++)for(let j=0;j<m;j++)if(possible[i][j]&&solve(i,j)<best)byLap.set(j,i)
 const used=new Set(byLap.values()),rows=laps.map((l,j)=>{
  const i=byLap.get(j),s=i===undefined?null:steps[i]
  return {lap:l.index,step:i===undefined?null:i+1,plannedRole:s?workoutStepRole(s):null,fitIntensity:l.intensity,distanceM:l.distanceM,timerS:l.movingS,elapsedS:l.elapsedS,timerStoppedS:Math.max(0,l.elapsedS-l.movingS),avgHr:finite(l.avgHr)&&l.avgHr>=35&&l.avgHr<=220?l.avgHr:null}
 })
 // Split/merged laps are hypotheses only. Never reinterpret a measurement,
 // cross a recording boundary, or turn a hypothesis into a graded row.
 const hints=[]
 const ordered=[[-1,-1],...[...byLap].sort((a,b)=>a[0]-b[0]),[m,n]]
 const anchor=s=>s.endMode==='time'&&finite(s.durationSeconds)&&s.durationSeconds>=10?{key:'movingS',value:s.durationSeconds}:s.endMode!=='time'&&finite(s.distanceMeters)&&s.distanceMeters>=20?{key:'distanceM',value:s.distanceMeters}:null
 const fits=(key,a,b)=>close(a,b,key==='movingS'?5:15,.05)
 for(let k=1;k<ordered.length;k++){
  const [leftLap,leftStep]=ordered[k-1],[rightLap,rightStep]=ordered[k]
  const found=[]
  for(let i=leftStep+1;i<rightStep;i++){
   const a=anchor(steps[i])
   if(!a)continue
   for(let j=leftLap+1;j<rightLap;j++){
    const l=laps[j],next=laps[j+1]
    if(j+1<rightLap&&(!sourceBoundaries||l.sourceId===next.sourceId)&&roleMatches(steps[i],l)&&roleMatches(steps[i],next)&&!match(steps[i],l)&&!match(steps[i],next)&&fits(a.key,l[a.key]+next[a.key],a.value))found.push({kind:'split',steps:[i+1],laps:[j+1,j+2]})
    const b=i+1<rightStep?anchor(steps[i+1]):null
    if(b&&a.key===b.key&&workoutStepRole(steps[i])===workoutStepRole(steps[i+1])&&roleMatches(steps[i],l)&&roleMatches(steps[i+1],l)&&!match(steps[i],l)&&!match(steps[i+1],l)&&fits(a.key,l[a.key],a.value+b.value))found.push({kind:'merged',steps:[i+1,i+2],laps:[j+1]})
   }
  }
  // Ambiguous hypotheses within the same unmatched window stay unlabelled.
  if(found.length===1)hints.push(found[0])
 }
 const boundaries=sourceBoundaries?laps.flatMap((l,j)=>j>0&&l.sourceId!==laps[j-1].sourceId?[{beforeLap:j+1,gapS:(l.start-laps[j-1].end)/1000,restartPossible:['warmup','other'].includes(l.intensity)||work(l)}]:[]):[]
 return {status:'partial',hints,boundaries,plannedSteps:n,observedLaps:m,plannedEfforts:steps.filter(s=>s.kind==='run').length,observedEfforts:laps.filter(work).length,matched:used.size,unassignedLaps:m-used.size,unassignedSteps:n-used.size,rows,reason:'Nur in allen maximalen Reihenfolgen zwingende Zuordnungen werden angezeigt. Andere Abschnitte bleiben offen. Timerunterbrechung belegt weder Stillstand noch Trinken. Keine vollständige Soll-Ist-Benotung.'}
}
