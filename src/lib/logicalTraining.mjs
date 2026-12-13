/** P13.1. A logical training is a view over confirmed original recordings.
 * Never mutate or concatenate Garmin FIT files, never infer gaps from timer duration.
 * Only explicit source membership and complete non-overlapping FIT time evidence
 * establish an aggregate. Proposals are read-only and always require confirmation.
 */
import {partialFitAlignment} from './partialFitAlignment.mjs'
const RUN=new Set(['running','track_running','trail_running','treadmill_running','ultra_run'])
const idValid=id=>typeof id==='string'&&/^\d{5,20}$/.test(id)
const num=(v,min=0,max=Infinity)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
const instant=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v):null
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(v)?v.slice(0,10):null
const incompatible=(a,b)=>(a==='treadmill_running')!==(b==='treadmill_running')
const unavailable=reason=>({status:'unavailable',reason})
const MAX_PARTS=8
const MAX_GAP=30*60
const MAX_TOTAL=24*3600
/** Convert one complete original FIT session into a verified recording. Never
 * derive its end from activity duration: Garmin summary duration is timer time.
 * Cross-check the raw summary before using source FIT elapsed/distance/timer.
 */
export function logicalRecordingFromFit(activity,detail){
 if(!activity||detail?.fit_status!=='complete'||detail?.fit_quality?.source!=='original-fit'||!Array.isArray(detail.fit_sessions)||detail.fit_sessions.length!==1)return null
 const fit=detail.fit_sessions[0],start=instant(fit?.startTime)
 if(start===null||!num(fit.totalElapsedS,1,MAX_TOTAL)||!num(fit.totalTimerS,1,MAX_TOTAL)||!num(fit.totalDistanceM,0,500000)||!num(activity.duration_s,1,MAX_TOTAL)||!num(activity.distance_m,0,500000))return null
 if(Math.abs(fit.totalTimerS-activity.duration_s)>Math.max(5,activity.duration_s*.01)||Math.abs(fit.totalDistanceM-activity.distance_m)>Math.max(15,activity.distance_m*.01))return null
 const recording={id:String(activity.activity_id??''),date:activity.start_time_local,sport:activity.sport_type,fitStatus:'complete',fitSource:'original-fit',fitStart:fit.startTime,fitEnd:new Date(start+fit.totalElapsedS*1000).toISOString(),durationS:fit.totalTimerS,distanceM:fit.totalDistanceM,avgHr:num(fit.avgHr,35,220)?fit.avgHr:null}
 return recordingEvidence(recording)?recording:null
}
/** Inputs are owner-authorized recordings with original FIT time bounds.
 * An activity summary alone (especially its timer duration) is not sufficient.
 * fitStart/fitEnd must come from verified complete original FIT evidence.
 */
export function recordingEvidence(a){
 if(!a||!idValid(a.id)||!RUN.has(a.sport)||!day(a.date)||a.fitStatus!=='complete'||a.fitSource!=='original-fit')return null
 const start=instant(a.fitStart),end=instant(a.fitEnd)
 if(start===null||end===null||end<=start||!num(a.distanceM,0,500000)||!num(a.durationS,1,MAX_TOTAL))return null
 const elapsed=(end-start)/1000
 if(elapsed>MAX_TOTAL||a.durationS>elapsed+2)return null
 return {id:a.id,day:day(a.date),sport:a.sport,start,end,elapsedS:elapsed,timerS:a.durationS,distanceM:a.distanceM,avgHr:num(a.avgHr,35,220)?a.avgHr:null}
}
export function logicalTraining(recordings,memberIds){
 if(!Array.isArray(recordings)||!Array.isArray(memberIds)||memberIds.length<2||memberIds.length>MAX_PARTS||memberIds.some(id=>!idValid(id))||new Set(memberIds).size!==memberIds.length)return unavailable('Ungültige oder doppelte Quellaktivitäten.')
 const parts=memberIds.map(id=>{
  const matches=recordings.filter(a=>a?.id===id)
  return matches.length===1?recordingEvidence(matches[0]):null
 })
 if(parts.some(p=>!p))return unavailable('Vollständige Original-FIT-Zeitgrenzen fehlen für mindestens einen Teil.')
 parts.sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id))
 const first=parts[0],last=parts.at(-1),gaps=[]
 if(parts.some(p=>p.day!==first.day||incompatible(p.sport,first.sport)))return unavailable('Unterschiedliche Trainingstage oder inkompatible Laufarten.')
 for(let i=1;i<parts.length;i++){
  const gap=(parts[i].start-parts[i-1].end)/1000
  if(gap<0)return unavailable('Aufzeichnungen überlappen; keine doppelte Distanz oder Zeit addieren.')
  if(gap>MAX_GAP)return unavailable('Zeitlicher Abstand zu groß für diese logische Einheit.')
  gaps.push({after:parts[i-1].id,before:parts[i].id,seconds:gap,role:'unrecorded'})
 }
 const elapsedS=(last.end-first.start)/1000
 if(elapsedS>MAX_TOTAL)return unavailable('Gesamtdauer außerhalb des zulässigen Bereichs.')
 const timerS=parts.reduce((s,p)=>s+p.timerS,0)
 const distanceM=parts.reduce((s,p)=>s+p.distanceM,0)
 const recordedElapsedS=parts.reduce((s,p)=>s+p.elapsedS,0)
 // A timer-weighted average of source summaries, not a reconstruction of raw HR.
 const weightedAvgHr=parts.every(p=>p.avgHr!==null)?Math.round(parts.reduce((s,p)=>s+p.avgHr*p.timerS,0)/timerS):null
 return {status:'ready',id:first.id,memberIds:parts.map(p=>p.id),day:first.day,parts,gaps,distanceM,timerS,recordedElapsedS,elapsedS,unrecordedS:gaps.reduce((s,g)=>s+g.seconds,0),weightedAvgHr}
}
/** Suggest only consecutive, explicitly anchored workout fragments. No title-only,
 * same-date or pace-only guessing, no automatic membership changes. Ambiguous
 * branching is suppressed. A role is evidence supplied by an upstream verified
 * FIT/assignment reader, not a heuristic inferred here.
 */
export function suggestLogicalTrainings(recordings,claimedIds=[]){
 if(!Array.isArray(recordings)||!Array.isArray(claimedIds))return []
 const claimed=new Set(claimedIds),ordered=recordings.map(a=>({a,e:recordingEvidence(a)})).filter(x=>x.e).sort((a,b)=>a.e.start-b.e.start)
 const candidates=[]
 for(let i=1;i<ordered.length;i++){
  const left=ordered[i-1].a,right=ordered[i].a
  if(claimed.has(left.id)||claimed.has(right.id)||typeof left.workoutKey!=='string'||!left.workoutKey.trim()||left.workoutKey!==right.workoutKey)continue
  const reason=left.fragmentRole==='warmup-drills'&&right.fragmentRole==='main'?'warmup-main':left.fragmentRole==='interrupted'&&right.fragmentRole==='restart'?'restart':null
  if(!reason)continue
  const aggregate=logicalTraining(recordings,[left.id,right.id])
  if(aggregate.status==='ready')candidates.push({memberIds:aggregate.memberIds,reason})
 }
 const counts=new Map()
 for(const c of candidates)for(const id of c.memberIds)counts.set(id,(counts.get(id)||0)+1)
 return candidates.filter(c=>c.memberIds.every(id=>counts.get(id)===1))
}
/** All or nothing: do not silently consume an incomplete or conflicting group.
 * Caller passes only persisted, owner-authorized confirmations.
 */
export function resolveLogicalTrainings(recordings,confirmed){
 if(!Array.isArray(recordings)||!Array.isArray(confirmed))return {groups:[],conflicts:[],unclaimed:Array.isArray(recordings)?recordings:[]}
 const proposed=confirmed.map(g=>({key:g?.id,aggregate:logicalTraining(recordings,g?.memberIds)}))
 const counts=new Map()
 // Reserve any valid ID claimed by a stored group, even when that group is invalid.
 for(const g of confirmed)if(Array.isArray(g?.memberIds))for(const id of new Set(g.memberIds.filter(idValid)))counts.set(id,(counts.get(id)||0)+1)
 const groups=[],conflicts=[],used=new Set()
 for(const x of proposed){
  if(x.aggregate.status!=='ready'||x.aggregate.memberIds.some(id=>counts.get(id)!==1)){conflicts.push({id:x.key,reason:x.aggregate.reason||'Quellaktivität mehrfach zugeordnet.'});continue}
  groups.push({...x.aggregate,groupId:x.key})
  x.aggregate.memberIds.forEach(id=>used.add(id))
 }
 return {groups,conflicts,unclaimed:recordings.filter(a=>!used.has(a?.id))}
}

/** Presentation-only projection for summaries. Original activity rows remain
 * canonical for exact load/distance/time sums. Verified FIT membership is a
 * separate input. Never consume a missing, repeated or conflicting source.
 * Do not pass this synthetic view to single-FIT/device/RPE/race APIs.
 */
export function projectLogicalActivityRows(rows,groups){
 if(!Array.isArray(rows)||!Array.isArray(groups)||!groups.length)return rows
 const counts=new Map(),claimed=new Set(),byId=new Map(),output=[]
 for(const r of rows){
  const id=String(r?.activity_id??'')
  if(!id)continue
  if(!byId.has(id))byId.set(id,[])
  byId.get(id).push(r)
 }
 for(const g of groups)if(Array.isArray(g?.memberIds))for(const id of new Set(g.memberIds))counts.set(id,(counts.get(id)||0)+1)
 for(const g of groups){
  if(g?.status!=='ready'||typeof g.groupId!=='string'||!Array.isArray(g.memberIds)||g.memberIds.length<2||g.memberIds.length>MAX_PARTS||new Set(g.memberIds).size!==g.memberIds.length||!g.memberIds.every(id=>idValid(id)&&counts.get(id)===1&&byId.get(id)?.length===1))continue
  const members=g.memberIds.map(id=>byId.get(id)[0])
  if(members.some(a=>day(a.start_time_local)!==g.day||!RUN.has(a.sport_type)||incompatible(a.sport_type,members[0].sport_type)||!num(a.distance_m,0,500000)||!num(a.duration_s,1,MAX_TOTAL)))continue
  const distance=members.reduce((n,a)=>n+a.distance_m,0),timer=members.reduce((n,a)=>n+a.duration_s,0)
  if(!num(g.distanceM,0,4000000)||!num(g.timerS,1,MAX_TOTAL)||Math.abs(g.distanceM-distance)>Math.max(15*members.length,distance*.01)||Math.abs(g.timerS-timer)>Math.max(5*members.length,timer*.01))continue
  const main=[...members].sort((a,b)=>b.duration_s-a.duration_s)[0]
  output.push({activity_id:g.memberIds[0],activity_name:String(main.activity_name||'Lauftraining')+' · '+members.length+' Teile',start_time_local:members[0].start_time_local,sport_type:main.sport_type,distance_m:distance,duration_s:timer,average_heart_rate:null,rpe_raw:null,feeling_raw:null,logical_group_id:g.groupId,logical_member_ids:[...g.memberIds]})
  g.memberIds.forEach(id=>claimed.add(id))
 }
 return [...rows.filter(r=>!claimed.has(String(r?.activity_id??''))),...output].sort((a,b)=>String(a.start_time_local).localeCompare(String(b.start_time_local)))
}

/** Chronological section evidence across original recordings, without joining
 * FIT files or turning inter-file gaps into laps. Every original must cover
 * its recorded session within explicit rounding tolerance. Missing lap
 * evidence leaves the aggregate available but never invents repetitions. */
export function logicalFitSections(aggregate,details){
 const none=reason=>({status:'unavailable',reason,sections:[]})
 if(aggregate?.status!=='ready'||!Array.isArray(aggregate.parts)||!Array.isArray(details))return none('Original-FIT-Nachweise fehlen.')
 const sections=[]
 for(const part of aggregate.parts){
  const matches=details.filter(d=>String(d?.activity_id??'')===part.id)
  if(matches.length!==1)return none('FIT-Runden eines Teils nicht eindeutig.')
  const detail=matches[0],laps=detail.fit_laps
  if(detail.fit_status!=='complete'||detail.fit_quality?.source!=='original-fit'||!Array.isArray(laps)||!laps.length||laps.length>100)return none('Vollständige FIT-Runden fehlen für mindestens einen Teil.')
  const rows=laps.map((l,i)=>{
   const start=instant(l?.startTime),end=instant(l?.timestamp)
   if(l?.index!==i+1||start===null||end===null||end<=start||!num(l.distanceM,0,500000)||!num(l.elapsedS,1,MAX_TOTAL)||!num(l.movingS,0,MAX_TOTAL)||l.movingS>l.elapsedS+2||Math.abs((end-start)/1000-l.elapsedS)>5)return null
   const intensity=typeof l.intensity==='string'?l.intensity.toLowerCase().replace(/[\s-]/g,'_'):''
   return {activityId:part.id,lap:i+1,start,end,elapsedS:l.elapsedS,timerS:l.movingS,distanceM:l.distanceM,intensity:['warmup','cooldown','active','interval','recovery','rest','other'].includes(intensity)?intensity:'unknown',avgHr:num(l.avgHr,35,220)?l.avgHr:null}
  })
  if(rows.some(x=>!x)||rows.some((x,i)=>i>0&&(x.start<rows[i-1].end-2000||x.start>rows[i-1].end+5000)))return none('FIT-Rundenfolge nicht eindeutig.')
  if(Math.abs(rows[0].start-part.start)>5000||Math.abs(rows.at(-1).end-part.end)>5000||
     Math.abs(rows.reduce((n,x)=>n+x.distanceM,0)-part.distanceM)>Math.max(15,part.distanceM*.01)||
     Math.abs(rows.reduce((n,x)=>n+x.timerS,0)-part.timerS)>Math.max(5,part.timerS*.01))return none('FIT-Runden decken Originaldistanz oder Timerzeit nicht vollständig ab.')
  sections.push(...rows)
 }
 return {status:'ready',sections,reason:'Original-FIT-Runden chronologisch, Dateigrenzen bleiben getrennt.'}
}

/** Explicit owner-read assignment identity plus exact target snapshot. No
 * automatic title, pace or time-only association. */
function targetKey(a){
 if(!a||!['plan','archive','library'].includes(a.source_kind)||typeof a.source_id!=='string'||!a.source_id||!Array.isArray(a.target_snapshot?.group?.steps)||!a.target_snapshot.group.steps.length)return null
 if(a.source_kind==='plan'&&(!Number.isInteger(a.source_revision)||a.source_revision<1))return null
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v
 return JSON.stringify([a.source_kind,a.source_id,a.source_revision??null,canonical(a.target_snapshot)])
}
export function logicalPlanAlignment(group,fit,assignments){
 const unavailable=reason=>({status:'unavailable',reason})
 if(group?.status!=='ready'||fit?.status!=='ready'||!Array.isArray(assignments))return unavailable('Keine vollständige gemeinsame FIT-Rundenevidenz.')
 const rows=assignments.filter(a=>group.memberIds.includes(a?.activity_id))
 if(rows.some(a=>a.training_date!==group.day))return unavailable('Widersprüchlicher Trainingstag einer bestätigten Sollvorgabe. Keine gemeinsame Zuordnung.')
 if(!rows.length)return unavailable('Noch keine bestätigte Sollvorgabe für diese verbundenen Aufzeichnungen.')
 const keys=rows.map(targetKey)
 if(keys.some(k=>!k)||new Set(keys).size!==1||new Set(rows.map(a=>a.activity_id)).size!==rows.length)return unavailable('Unterschiedliche oder unvollständige Sollvorgaben. Keine automatische gemeinsame Zuordnung.')
 const laps=fit.sections.map((s,i)=>({index:i+1,sourceId:s.activityId,start:s.start,end:s.end,distanceM:s.distanceM,elapsedS:s.elapsedS,movingS:s.timerS,intensity:s.intensity,avgHr:s.avgHr}))
 const comparison=partialFitAlignment(rows[0].target_snapshot,laps,{distanceM:group.distanceM,durationS:group.timerS},{sourceBoundaries:true})
 if(!comparison)return unavailable('Gemeinsame FIT-Runden passen nicht eindeutig zur bestätigten Sollstruktur oder überschreiten die Vergleichsgrenze.')
 return {...comparison,title:String(rows[0].title||'Bestätigte Sollvorgabe').slice(0,160),rows:comparison.rows.map((r,i)=>({...r,activityId:fit.sections[i].activityId,originalLap:fit.sections[i].lap}))}
}
/** Read-only suggestions require adjacent compatible original recordings,
 * identical explicit target evidence, and measured complementary lap roles.
 * Restarts are candidates, never a factual claim or automatic membership. */
export function suggestLogicalFromFit(recordings,details,assignments,claimedIds=[]){
 if(!Array.isArray(recordings)||!Array.isArray(details)||!Array.isArray(assignments)||!Array.isArray(claimedIds))return []
 const claimed=new Set(claimedIds),ordered=recordings.map(r=>({r,e:recordingEvidence(r)})).filter(x=>x.e).sort((a,b)=>a.e.start-b.e.start),candidates=[]
 for(let i=1;i<ordered.length;i++){
  const a=ordered[i-1].r,b=ordered[i].r
  if(claimed.has(a.id)||claimed.has(b.id))continue
  const group=logicalTraining(recordings,[a.id,b.id])
  if(group.status!=='ready')continue
  const aa=assignments.filter(x=>x?.activity_id===a.id),bb=assignments.filter(x=>x?.activity_id===b.id)
  if(aa.length!==1||bb.length!==1||aa[0].training_date!==group.day||bb[0].training_date!==group.day||!targetKey(aa[0])||targetKey(aa[0])!==targetKey(bb[0]))continue
  const fit=logicalFitSections(group,details)
  if(fit.status!=='ready')continue
  const left=fit.sections.filter(x=>x.activityId===a.id),right=fit.sections.filter(x=>x.activityId===b.id)
  const hasWork=x=>x.some(l=>['active','interval'].includes(l.intensity)),hasRecovery=x=>x.some(l=>['rest','recovery'].includes(l.intensity))
  const warmup=left.length&&left.some(l=>l.intensity==='warmup')&&left.every(l=>['warmup','other'].includes(l.intensity))
  const main=hasWork(right)&&hasRecovery(right)
  const interrupted=hasWork(left)&&hasRecovery(left)&&!left.some(l=>l.intensity==='cooldown')
  const restart=main&&right.some(l=>l.intensity==='cooldown')
  const reason=warmup&&main?'warmup-main':interrupted&&restart?'restart':null
  if(reason)candidates.push({memberIds:group.memberIds,reason})
 }
 const counts=new Map()
 for(const c of candidates)for(const id of c.memberIds)counts.set(id,(counts.get(id)||0)+1)
 return candidates.filter(c=>c.memberIds.every(id=>counts.get(id)===1))
}
/** Preserve original physiological evidence; use groups only to count sessions
 * with at least one original satisfying a predicate, never fabricate a rating. */
export function logicalEvidenceCount(rows,groups,predicate){
 const originals=new Map(rows.map(a=>[String(a.activity_id),a]))
 return projectLogicalActivityRows(rows,groups).filter(a=>Array.isArray(a.logical_member_ids)?a.logical_member_ids.some(id=>originals.has(id)&&predicate(originals.get(id))):predicate(a)).length
}
