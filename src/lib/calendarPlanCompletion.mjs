/** Presentation only: one recorded run and its saved prescription, no writes,
 * no FIT success claim, no inferred actual workout or additional load. */
import {projectLogicalActivityRows} from './logicalTraining.mjs'
import {assessPlanActual} from './planActual.mjs'
import {assignmentForActivity} from './sessionAssignment.mjs'
import {storedTrackAppointment} from './trackPlanLink.mjs'
const array=x=>Array.isArray(x)?x:[]
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const live=p=>['draft','pending','confirmed'].includes(p?.state)&&p.sport==='running'
const run=a=>['running','track_running','trail_running','treadmill_running','ultra_run'].includes(a?.sport_type)
const id=a=>String(a?.activity_id??'')
const dayOf=a=>String(a?.start_time_local??'').slice(0,10)
const minute=t=>{const m=/^(?:[01]\d|2[0-3]):[0-5]\d$/.exec(String(t??''));return m?Number(m[0].slice(0,2))*60+Number(m[0].slice(3)):null}
const adapt=a=>({id:id(a),sport:a.sport_type,date:a.start_time_local,durationS:a.duration_s,avgHr:a.average_heart_rate,distanceM:a.distance_m})
const planKey=p=>JSON.stringify([p.id,p.revision,p.state])
const activityKey=a=>JSON.stringify([id(a),a.start_time_local,a.sport_type,a.duration_s,a.distance_m])
const equalSet=(a,b,key)=>a.length===b.length&&new Set(a.map(key)).size===a.length&&a.map(key).sort().join('\n')===b.map(key).sort().join('\n')
export function calendarPlanCompletion({date,today,plans,activities,snapshot,trackLinks}={}){
 const byActivity=new Map(),byPlan=new Map()
 const result={byActivity,byPlan}
 if(!dateOK(date)||!dateOK(today)||date>today||date<new Date(Date.parse(today+'T12:00:00Z')-45*86400000).toISOString().slice(0,10)||!Array.isArray(plans)||!Array.isArray(activities)||!Array.isArray(snapshot?.plans?.entries)||!Array.isArray(snapshot?.life?.sessionAssignments)||snapshot.life.sessionAssignments.length>=180||snapshot.plans.entries.length>=180)return result
 const saved=plans.filter(p=>p.training_date===date&&live(p))
 const reference=snapshot.plans.entries.filter(p=>p.training_date===date&&live(p))
 if(!equalSet(saved,reference,planKey))return result
 const board=array(snapshot.boards).find(b=>dateOK(b.start)&&date>=b.start&&date<new Date(Date.parse(b.start+'T12:00:00Z')+7*86400000).toISOString().slice(0,10))
 if(!Array.isArray(board?.activities)||board.activities.length>=250)return result
 const actual=activities.filter(a=>dayOf(a)===date&&run(a)&&id(a))
 const verified=board.activities.filter(a=>dayOf(a)===date&&run(a)&&id(a))
 if(!equalSet(actual,verified,activityKey))return result
 const assignments=snapshot.life.sessionAssignments
 const add=(a,p,kind)=>{const value={activityId:id(a),planId:p.id,title:p.title,kind};byActivity.set(value.activityId,value);byPlan.set(value.planId,value)}
 // An explicit selection consumes only the exact current revision. Old or
 // conflicting assignments must never silently become an automatic match.
 for(const a of actual){
  const selection=assignmentForActivity(assignments,adapt(a))
  if(selection?.source_kind!=='plan')continue
  const p=saved.find(x=>x.id===selection.source_id&&x.revision===selection.source_revision)
  if(p&&assignments.filter(x=>x.source_kind==='plan'&&x.source_id===p.id).length===1&&!byPlan.has(p.id))add(a,p,'confirmed')
 }
 // Even after explicit matches, do not infer a second pairing on a busy day.
 if(saved.length!==1||actual.length!==1||byPlan.size)return result
 const [p]=saved,[a]=actual
 if(snapshot.goal?.goal?.race_date===date||snapshot.racePortfolio?.primary?.race_date===date||array(snapshot.racePortfolio?.others).some(g=>g.race_date===date))return result
 if(assignments.some(x=>x.activity_id===id(a)||x.source_kind==='plan'&&x.source_id===p.id))return result
 if(Number.isFinite(a.duration_s)&&a.duration_s>=1200&&assessPlanActual(adapt(a),actual.map(adapt),saved).status==='matched'){add(a,p,'plausible');return result}
 // An archived photo-workout has no exact timer prescription by default.
 // Use the verified appointment or linked profile Track slot, outdoor sport,
 // unique run, and reasonable time/duration/distance evidence. Not FIT proof.
 const s=p.archive_snapshot,linked=array(trackLinks).find(l=>l.date===date&&l.planId===p.id&&l.revision===p.revision)
 const appointment=storedTrackAppointment(s)
 const scheduled=minute(appointment?.startTime??linked?.startTime)
 const started=minute(String(a.start_time_local).slice(11,16))
 if(p.archive_workout_id&&s?.group?.steps?.length&&(appointment||linked)&&['running','track_running'].includes(a.sport_type)&&scheduled!==null&&started!==null&&Math.abs(started-scheduled)<=60&&Number.isFinite(a.duration_s)&&a.duration_s>=1200&&Number.isFinite(a.distance_m)&&a.distance_m>=2000)add(a,p,'plausible')
 return result
}
export function completionLabel(match){return match?.kind==='confirmed'?'Soll-Ist zugewiesen':'Plausible Soll-Ist-Zuordnung'}

/** Calendar projection only. Match the original recordings first, then carry
 * at most one existing plan association to the logical card. Distinct confirmed
 * plan matches must remain separate; never infer a plan from summed FIT metrics.
 */
export function calendarLogicalProjection(rows,groups,completion){
 const matches=completion?.byActivity instanceof Map?completion.byActivity:new Map()
 const byPlan=new Map(completion?.byPlan instanceof Map?completion.byPlan:[])
 const byActivity=new Map(matches)
 const allowed=array(groups).filter(g=>Array.isArray(g?.memberIds)&&new Set(g.memberIds.map(id=>matches.get(id)?.planId).filter(Boolean)).size<=1)
 // Keep conflicted groups in the resolver with unavailable status so overlapping
 // membership cannot become valid by filtering away a competing claim.
 const projected=projectLogicalActivityRows(rows,array(groups).map(g=>allowed.includes(g)?g:{...g,status:'unavailable'}))
 const used=new Set()
 for(const a of array(projected)){
  if(!Array.isArray(a.logical_member_ids))continue
  used.add(a.logical_group_id)
  const match=a.logical_member_ids.map(id=>matches.get(id)).find(Boolean)
  for(const id of a.logical_member_ids)byActivity.delete(id)
  if(match){const linked={...match,activityId:String(a.activity_id)};byActivity.set(linked.activityId,linked);byPlan.set(linked.planId,linked)}
 }
 return {activities:projected,completion:{byActivity,byPlan},groups:allowed.filter(g=>used.has(g.groupId))}
}