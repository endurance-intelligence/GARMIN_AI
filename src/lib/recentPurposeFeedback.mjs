import {collectSessionActivities} from './coachSessionBridge.mjs'
import {compareIntervalTargets,intervalTargetVerdict} from './intervalTargetComparison.mjs'
import {assessPlanActual} from './planActual.mjs'
import {assignmentForActivity,manualPlanMatch,unclaimedPlans} from './sessionAssignment.mjs'
import {normalizeGarminRpe} from './garminPerception.mjs'
import {assessTrainingPurpose,measuredHrExposure} from './trainingPurposeAssessment.mjs'
const low=new Set(['easy','long','return_easy','recovery'])
const finite=n=>typeof n==='number'&&Number.isFinite(n)
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const day=a=>String(a.date||'').slice(0,10)
export function recentEasyCandidates({today,boards,plans,assignments}={}){
 if(!validDay(today)||!Array.isArray(boards)||!Array.isArray(plans))return []
 const unique=new Map()
 for(const b of boards)for(const a of b?.activities||[]){
  if(a?.activity_id==null||!a.start_time_local)continue
  unique.set(String(a.activity_id),{id:String(a.activity_id),date:a.start_time_local,sport:a.sport_type,
   durationS:a.duration_s,distanceM:a.distance_m,avgHr:a.average_heart_rate,rpeRaw:a.rpe_raw})
 }
 const activities=[...unique.values()]
 return activities.filter(a=>day(a)>=shift(today,-2)&&day(a)<=today).flatMap(activity=>{
  const match=manualPlanMatch(activity,assignmentForActivity(assignments,activity))||assessPlanActual(activity,activities,unclaimedPlans(plans,assignments,activity))
  return match.status==='matched'&&low.has(match.plan.coachKind)?[{activity,match}]:[]
 }).sort((a,b)=>String(b.activity.date).localeCompare(String(a.activity.date)))
}
/** Historical profile must precede the local activity DAY (UTC timestamp
 * converted to Berlin date). A same-day profile with uncertain time is not
 * assumed to have been active at the start. No guessed LT1. */
export function priorGarminUpper(profiles,activityDate){
 if(!Array.isArray(profiles))return null
 const candidates=profiles.filter(p=>{
  const t=Date.parse(p?.observed_at)
  if(!Number.isFinite(t))return false
  const d=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t))
  return d<activityDate&&p?.profile?.sport==='running'
 }).sort((a,b)=>String(b.observed_at).localeCompare(String(a.observed_at)))
 const z=candidates[0]?.profile?.zones
 return Array.isArray(z)&&z.length===5&&z.every((x,i)=>Number.isInteger(x)&&x>=70&&x<=230&&(i===0||x>z[i-1]))&&z[4]>=125?z[1]:null
}
export function compactPurposeExposure(activity,samples,upperBpm){
 if(!activity||!finite(activity.durationS)||activity.durationS<=0||!Array.isArray(samples))return null
 const exposure=measuredHrExposure(samples,upperBpm)
 // Require observed HF duration to cover most of the whole activity, not
 // only a short high-HR fragment. Keep approximate elapsed weighting explicit.
 if(!exposure||exposure.validSeconds/activity.durationS<.70||exposure.validSeconds/activity.durationS>1.25)return null
 return {activityId:activity.id,source:'garmin-historical',...exposure}
}
/** Select only recent unique published structured workouts. The full ordered
 * comparison below is the final linkage gate; no new fitness scoring. */
export function recentStructuredCandidates({today,boards,plans,assignments}={}){
 const collected=collectSessionActivities({today,boards})
 if(!collected||!Array.isArray(plans))return []
 const {activities}=collected
 return activities.filter(a=>day(a)>=shift(today,-2)&&day(a)<=today).flatMap(activity=>{
  const manual=assignmentForActivity(assignments,activity)
  if(manual){if(manual.target_snapshot.group.steps.filter(s=>s.kind==='run').length<2||low.has(manual.target_snapshot.coachKind))return [];return [{activity,planId:manual.source_id,revision:manual.source_revision,assignment:manual}]}
  const selected=unclaimedPlans(plans,assignments,activity).filter(p=>p?.training_date===day(activity)&&p.sport==='running'&&['pending','confirmed'].includes(p.state))
  if(selected.length!==1||activities.filter(a=>day(a)===day(activity)).length!==1)return []
  const p=selected[0]
  if(p.archive_snapshot?.sourceKind==='coach'&&low.has(p.archive_snapshot.coachKind))return []
  if(p.intervals_sync_status!=='confirmed'||p.intervals_event_id==null||!Number.isSafeInteger(p.revision)||p.revision!==p.intervals_published_revision||!Array.isArray(p.archive_snapshot?.group?.steps)||p.archive_snapshot.group.steps.filter(s=>s.kind==='run').length<2)return []
  return [{activity,planId:p.id,revision:p.revision}]
 }).slice(0,4)
}
/** Reuse the same comparison on the current approved revision and activity.
 * Only repeated fast work intervals (not slower or unknown pace) support an
 * extra intensity warning. All other supported findings remain technique tips. */
export function recentStructuredFeedback({today,boards,plans,evidence,assignments}={}){
 const candidates=recentStructuredCandidates({today,boards,plans,assignments})
 const activities=collectSessionActivities({today,boards})?.activities??[]
 const findings=[]
 for(const {activity,planId,revision,assignment} of candidates){
  const matches=Array.isArray(evidence)?evidence.filter(x=>x?.source===(assignment?'fit-assigned-steps':'fit-published-steps')&&x.activityId===activity.id&&x.planId===planId&&x.revision===revision&&(!assignment||x.assignmentUpdatedAt===assignment.updated_at)):[]
  if(matches.length!==1||!Array.isArray(matches[0].orderedLaps))continue
  const comparison=compareIntervalTargets({activity,activities,plans,assignments,review:{activityId:activity.id,orderedLaps:matches[0].orderedLaps}})
  const ordered=comparison.ordered
  if(comparison.status!=='plausible'||ordered?.status!=='plausible')continue
  const verdict=intervalTargetVerdict(comparison)
  const repeatedFast=ordered.judged>=2&&ordered.fast>=Math.max(2,Math.ceil(ordered.judged*.4))
  const pauseFast=ordered.rows.filter(x=>['float','jog','set'].includes(x.role)&&x.status==='fast').length
  const highRpe=normalizeGarminRpe(activity.rpeRaw)>=7
  const caution=repeatedFast||pauseFast>=2&&highRpe
  const reason=repeatedFast?ordered.fast+' von '+ordered.judged+' bewertbaren Belastungen schneller als der veröffentlichte Zielbereich. Weitere Intensität erst nach Erholung prüfen.':pauseFast>=2&&highRpe?'Mehrere Pausen schneller als vorgegeben, zusammen mit hoher Garmin-Eigenbewertung. Erholung vor neuer Intensität prüfen.':verdict.text
  findings.push({activityId:activity.id,date:day(activity),kind:'intervals',reason,until:shift(day(activity),2),objective:caution,caution,tip:verdict.next,workCount:ordered.workCount,pauseCount:ordered.pauseCount})
 }
 return findings.sort((a,b)=>b.date.localeCompare(a.date))
}
export function recentPurposeFeedback({today,boards,plans,evidence,assignments}={}){
 const rows=recentEasyCandidates({today,boards,plans,assignments})
 const findings=rows.flatMap(({activity,match})=>{
  const x=Array.isArray(evidence)?evidence.find(e=>e?.activityId===activity.id&&e.source==='garmin-historical'&&finite(e.upperBpm)&&e.upperBpm>=70&&e.upperBpm<=220&&finite(e.aboveShare)&&e.aboveShare>=0&&e.aboveShare<=100&&finite(e.validSeconds)&&finite(e.aboveSeconds)&&e.aboveSeconds>=0&&e.aboveSeconds<=e.validSeconds&&Math.abs(e.aboveSeconds/e.validSeconds*100-e.aboveShare)<.1&&e.coverage>=.75&&finite(activity.durationS)&&e.validSeconds>=activity.durationS*.7&&e.validSeconds<=activity.durationS*1.25):null
  const assessed=assessTrainingPurpose({activity,match,rpe:normalizeGarminRpe(activity.rpeRaw),hrExposure:x||null})
  return assessed?.mode==='caution'?[{activityId:activity.id,date:day(activity),kind:assessed.kind,reason:assessed.recommendation,until:shift(day(activity),2),objective:!!x&&x.aboveShare>=40&&x.aboveSeconds>=600}]:[]
 })
 const structured=recentStructuredFeedback({today,boards,plans,evidence,assignments})
 const merged=[...findings,...structured.filter(f=>f.caution)].sort((a,b)=>b.date.localeCompare(a.date))
 return {active:merged.length>0,findings:merged,latest:merged[0]||null,structured}
}
