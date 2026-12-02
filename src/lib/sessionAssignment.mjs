import {individualOrcGroup,orcAdaptationBlock} from './orcIndividualPace.mjs'
const runSports=new Set(['running','track_running','trail_running','treadmill_running','ultra_run'])
const validId=x=>typeof x==='string'&&/^\d{5,20}$/.test(x)
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)
export const assignmentSources=['plan','archive','library']
export function validAssignmentSelection(x){
 return x&&assignmentSources.includes(x.source)&&uuid(x.sourceId)&&
 (x.source==='plan'?Number.isSafeInteger(x.revision)&&x.revision>=1:x.groupIndex>=0&&Number.isInteger(x.groupIndex)&&x.groupIndex<12)&&
 (x.personalPace==null||(x.source!=='plan'&&Number.isInteger(x.anchorIndex)&&x.anchorIndex>=0&&x.anchorIndex<160&&Number.isInteger(x.personalPace)&&x.personalPace>=120&&x.personalPace<=900&&
 (x.jogPace==null||Number.isInteger(x.jogPace)&&x.jogPace>=120&&x.jogPace<=900)))
}
export function resolveAssignmentSnapshot(selection,source,activity){
 if(!validAssignmentSelection(selection)||!source||source.id!==selection.sourceId||!validId(activity?.id)||!runSports.has(activity.sport))throw Error('Ungültige Trainingsauswahl.')
 let snapshot
 if(selection.source==='plan'){
  if(source.training_date!==activity.date.slice(0,10)||source.sport!=='running'||!['draft','pending','confirmed'].includes(source.state)||source.revision!==selection.revision||!source.archive_snapshot?.group?.steps?.length)throw Error('Der Plan wurde geändert oder besitzt keine Sollvorgabe.')
  snapshot=structuredClone(source.archive_snapshot)
 }else{
  const w=selection.source==='library'?source.source_entry?.workout:source.workout
  const group=w?.groups?.[selection.groupIndex]
  if(!group||!w.warmup||!w.cooldown||!Array.isArray(group.steps)||!group.steps.length)throw Error('Die gewählte Gruppe ist nicht verfügbar.')
  let chosen=structuredClone(group)
  if(selection.personalPace!=null){
   const blocked=orcAdaptationBlock(group,source.review_required===true)
   if(blocked)throw Error(blocked)
   const result=individualOrcGroup(group,selection.anchorIndex,selection.personalPace,selection.jogPace??null)
   if(!result.group)throw Error(result.error||'Persönliche Pace nicht eindeutig.')
   chosen=result.group
   chosen.name=group.name+' · eigene Pace'
  }
  snapshot={sourceKind:'manual-assignment',warmup:structuredClone(w.warmup),cooldown:structuredClone(w.cooldown),group:chosen}
 }
 if(!Array.isArray(snapshot.group.steps)||snapshot.group.steps.length>160)throw Error('Trainingsstruktur nicht verfügbar.')
 return {activity_id:activity.id,training_date:activity.date.slice(0,10),source_kind:selection.source,source_id:source.id,source_revision:selection.source==='plan'?source.revision:null,title:String(source.title||'').slice(0,160),target_snapshot:snapshot}
}
export function assignmentForActivity(rows,activity){
 if(!validId(activity?.id)||!runSports.has(activity.sport)||!Array.isArray(rows))return null
 const matching=rows.filter(x=>x?.activity_id===activity.id&&x.training_date===activity.date.slice(0,10)&&assignmentSources.includes(x.source_kind)&&uuid(x.source_id)&&x.target_snapshot?.group?.steps?.length)
 return matching.length===1?matching[0]:null
}
/** Manual intent establishes identity, not proof of completed FIT steps.
 * Unassigned activities cannot consume a plan explicitly assigned elsewhere. */
export function unclaimedPlans(plans,rows,activity){
 const used=new Set((Array.isArray(rows)?rows:[]).filter(x=>x?.source_kind==='plan'&&x.activity_id!==activity?.id).map(x=>x.source_id))
 return (Array.isArray(plans)?plans:[]).filter(p=>!used.has(p.id))
}
export function manualPlanMatch(activity,assignment){
 const a=assignmentForActivity([assignment],activity)
 if(!a)return null
 const snap=a.target_snapshot
 const sections=[snap.warmup,...snap.group.steps,snap.cooldown]
 const duration=sections.every(s=>Number.isFinite(s?.durationSeconds)&&s.durationSeconds>0)?sections.reduce((n,s)=>n+s.durationSeconds,0):null
 const actual=Number.isFinite(activity.durationS)?activity.durationS:null
 return {status:'matched',manual:true,reason:'Von dir bestätigte Sollvorgabe. FIT-Daten entscheiden über die tatsächliche Durchführung.',plan:{id:a.source_id,title:a.title,day:a.training_date,coachKind:snap.coachKind||'assigned',plannedStart:snap.startTime||null,actualStart:activity.date,plannedSeconds:duration,actualSeconds:actual,plannedMinutes:duration===null?null:Math.round(duration/60),actualMinutes:actual===null?null:Math.round(actual/60),durationDeltaMinutes:duration===null||actual===null?null:Math.round((actual-duration)/60),avgHr:activity.avgHr??null,distanceM:activity.distanceM??null,activityId:activity.id,startDeltaMinutes:null}}
}
