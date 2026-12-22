import {createClient} from 'npm:@supabase/supabase-js@2'
import {readLogicalTrainingGroups} from './logical-training-reader.ts'
import {readTraining,utcDay} from './coach-health-read.ts'
import {publicRecoveryRow} from '../../../src/lib/recoverySleep.mjs'
import {coachMonday,coachAddDays} from '../../../src/lib/coachSevenDay.mjs'
import {exactGoalRoute} from '../../../src/lib/goalTrainingFocus.mjs'
import {planningAthleteProfile} from '../../../src/lib/athleteProfile.mjs'
import {normalizeEquipmentProfile} from '../../../src/lib/equipmentProfile.mjs'
import {normalizeRhythm} from '../../../src/lib/trainingRhythm.mjs'
import {recentEasyCandidates,priorGarminUpper,compactPurposeExposure,recentStructuredCandidates} from '../../../src/lib/recentPurposeFeedback.mjs'

type DB=ReturnType<typeof createClient>
const metricFields='metric_date,hrv_ms,resting_heart_rate,sleep_seconds,stress_avg,body_battery_max,synced_at'
const activityFields='activity_id,activity_name,start_time_local,sport_type,distance_m,duration_s,average_heart_rate,rpe_raw'
import {orderedFitLaps} from '../../../src/lib/orderedFitSteps.mjs'
const planFields='id,training_date,title,session_type,sport,garmin_workout_id,notes,state,revision,approved_at,confirmed_at,garmin_remote_id,intervals_event_id,intervals_published_revision,intervals_sync_status,intervals_export_version,archive_workout_id,archive_group,archive_snapshot,created_at,updated_at'
const goalFields='race_name,race_date,distance_km,target_hours,race_location,race_start_time,coach_note,preparation_mode,updated_at,maintenance_weekly_km'
import {readFlexibleWeeks} from './flexible-week-api.ts'
import {readCoachFuelEvidence} from './fuel-actual-review-api.ts'
const contextFields='user_id,illness_state,illness_started_on,illness_expected_end_on,illness_kind,return_started_on,blocked_periods,run_reviews,day_decisions,race_recovery_checks,race_activity_links,post_workout_feedback,updated_at'
async function rows(q:PromiseLike<{data:any;error:any}>,name:string,cap?:number){
 const {data,error}=await q
 if(error||!Array.isArray(data)||(cap!==undefined&&data.length>=cap))throw Error('Incomplete '+name)
 return data
}
async function one(q:PromiseLike<{data:any;error:any}>,name:string){
 const {data,error}=await q
 if(error)throw Error('Unavailable '+name)
 return data
}
async function week(db:DB,userId:string,start:string){
 const end=coachAddDays(start,7)
 const [activities,health,manual]=await Promise.all([
  rows(db.from('garmin_activities').select(activityFields+',feeling_raw,elevation_gain_m:raw_activity->>elevationGain').gte('start_time_local',start).lt('start_time_local',end).order('start_time_local',{ascending:true}).limit(250),'week activities',250),
  rows(db.from('garmin_daily_metrics').select(metricFields).gte('metric_date',start).lt('metric_date',end).order('metric_date',{ascending:true}).limit(7),'week health'),
  rows(db.from('garmin_cross_training_sessions').select('id,session_date,kind,duration_minutes,rowing_distance_m,rpe,exercise_ids,exercise_performance,recording_source,garmin_activity_id').eq('user_id',userId).gte('session_date',start).lt('session_date',end).order('session_date',{ascending:true}).limit(80),'manual training',80)
 ])
 const logical=await readLogicalTrainingGroups(db,userId,activities,start,end)
 return {timezone:'Europe/Berlin',start,endExclusive:end,activities,health,manual,logicalGroups:logical.groups,logicalConflicts:logical.conflicts,summary:{isDerivedFromActualActivities:true,proprietaryTrainingLoadScore:false},ownerOnly:true}
}
/** Private reader. Same read contracts as the existing owner-only API;
 * errors and truncated collections abort archive rather than fabricate goals. */
export async function readArchiveCoachInput(db:DB,userId:string,today:string,visibleWeek?:string){
 const first=coachMonday(today),second=coachMonday(coachAddDays(today,6))
 const weeks=[...new Set([coachAddDays(first,-7),first,second,visibleWeek||first,...Array.from({length:4},(_,i)=>coachAddDays(first,-7*(i+1)))])]
 const since=new Date(Date.now()-45*86400000).toISOString().slice(0,10)
 const historyStarts=Array.from({length:4},(_,i)=>coachAddDays(first,-7*(i+1)))
 // Only first and last immutable version per completed week; bounded independently of revision count.
 const archivedWeeks=async()=>{const versions=await Promise.all(historyStarts.flatMap(start=>[true,false].map(ascending=>rows(db.from('garmin_weekly_plan_history').select('id,week_start,created_at,snapshot').eq('user_id',userId).eq('week_start',start).order('created_at',{ascending}).order('id',{ascending}).limit(1),'archived week'))));return [...new Map(versions.flat().map(r=>[r.id,r])).values()]}
 const [metrics,training,options,choices,entries,goal,context,others,equipment,rhythm,workoutArchive,weekRevisions,athleteRow,longRecovery,gapReport,flexibleWeeks,...boards]=await Promise.all([
  rows(db.from('garmin_daily_metrics').select(metricFields+',raw_metrics').gte('metric_date',utcDay(29)).order('metric_date',{ascending:true}).limit(31),'health'),
  readTraining(db,userId),
  rows(db.from('garmin_weekly_training_options').select('code,weekday,start_time,timezone,title,sport,location_label,location_lat,location_lon,context_note,enabled,optional').eq('enabled',true).order('weekday').order('start_time').limit(250),'weekly options',250),
  rows(db.from('garmin_weekly_training_choices').select('option_code,training_date,choice,updated_at').gte('training_date',coachAddDays(today,-8)).lte('training_date',coachAddDays(today,60)).order('training_date').limit(1000),'weekly choices',1000),
  rows(db.from('garmin_training_plan').select(planFields).gte('training_date',since).order('training_date',{ascending:true}).limit(180),'training plan',180),
  one(db.from('garmin_coach_goals').select(goalFields).eq('user_id',userId).maybeSingle(),'goal'),
  one(db.from('garmin_coach_context').select(contextFields).eq('user_id',userId).maybeSingle(),'context'),
  rows(db.from('garmin_coach_secondary_goals').select('id,race_name,race_date,distance_km,target_hours,race_location,race_start_time,coach_note,preparation_mode,updated_at').eq('user_id',userId).order('race_date',{ascending:true}).limit(60),'race portfolio',60),
  one(db.from('garmin_equipment_profile').select('available,treadmill_max_incline_pct,kettlebell_weights_kg,kettlebell_count,kettlebell_experience,kettlebell_swing_confirmed').eq('user_id',userId).maybeSingle(),'equipment'),
  one(db.from('garmin_training_rhythm').select('rhythm').eq('user_id',userId).maybeSingle(),'rhythm'),
  rows(db.from('garmin_workout_archive').select('id,title,workout,source_kind,created_at').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(101),'workout archive').then(a=>a.slice(0,100)),
  archivedWeeks(),
  one(db.from('garmin_athlete_profile').select('profile').eq('user_id',userId).maybeSingle(),'athlete planning profile'),
  rows(db.from('garmin_daily_metrics').select(metricFields+',raw_metrics').gte('metric_date',coachAddDays(today,-89)).lte('metric_date',today).order('metric_date',{ascending:true}).limit(91),'long recovery',91),
  one(db.from('garmin_health_gap_reports').select('metric_date,reason,reported_at').eq('user_id',userId).eq('metric_date',today).maybeSingle(),'morning gap reason'),
  readFlexibleWeeks(db,userId,today),
  ...weeks.map(w=>week(db,userId,w))
 ])
 // Older capacity evidence is optional; a failed old week is never an invented zero week.
 const older=await Promise.all(Array.from({length:4},(_,i)=>coachAddDays(first,-7*(i+5))).filter(w=>!weeks.includes(w)).map(w=>week(db,userId,w).catch(()=>null)))
 for(const b of older)if(b)boards.push(b)
 // Interactive analysis only: four comparison weeks preceding the chart and
 // the remaining older weeks. Optional failures leave gaps; no influence on planning.
 const trendBoards=visibleWeek?await Promise.all(Array.from({length:7},(_,i)=>coachAddDays(first,-7*(i+9))).filter(w=>!boards.some(b=>b.start===w)).map(w=>week(db,userId,w).catch(()=>null))).then(xs=>xs.filter(Boolean)):[]
 const goalStrategy=goal?await one(db.from('garmin_race_strategy').select('race_date,race_name,course_mode,loop_km').eq('user_id',userId).eq('race_date',goal.race_date).eq('race_name',goal.race_name).maybeSingle(),'goal loop strategy').catch(()=>null):null
 // Never archive defaults before the user's legacy settings have been migrated.
 const trainingRhythm=normalizeRhythm(rhythm?.rhythm)
 if(!trainingRhythm)throw Error('Central training rhythm not initialized')
 const equipmentProfile=equipment?normalizeEquipmentProfile({available:equipment.available,treadmillMaxInclinePct:equipment.treadmill_max_incline_pct,kettlebellWeightsKg:equipment.kettlebell_weights_kg,kettlebellCount:equipment.kettlebell_count,kettlebellExperience:equipment.kettlebell_experience,kettlebellSwingConfirmed:equipment.kettlebell_swing_confirmed}):null
 if(equipment&&!equipmentProfile)throw Error('Invalid equipment')
 const athleteProfile=athleteRow?planningAthleteProfile(athleteRow.profile):null
 if(athleteRow&&!athleteProfile)throw Error('Invalid athlete planning profile')
 const c=context||{user_id:userId,illness_state:'well',illness_started_on:null,illness_expected_end_on:null,illness_kind:null,return_started_on:null,blocked_periods:[],run_reviews:[],day_decisions:[],race_recovery_checks:[],race_activity_links:[],post_workout_feedback:[]}
 for(const k of ['day_decisions','race_recovery_checks','race_activity_links','post_workout_feedback'])c[k]=Array.isArray(c[k])?c[k]:[]
 // Bound the read to the relevant planning horizon and scope it to the verified owner.
 const unitOverrides=await rows(db.from('garmin_coach_unit_overrides').select('training_date,unit_key,choice,updated_at').eq('user_id',userId).gte('training_date',today).lte('training_date',coachAddDays(today,13)).limit(500),'unit overrides',500)
 c.unit_overrides=unitOverrides
 // Read confirmed targets independently of plan rows; no synthetic calendar entries.
 const sessionAssignments=await rows(db.from('garmin_session_assignments').select('activity_id,training_date,source_kind,source_id,source_revision,title,target_snapshot,updated_at').eq('user_id',userId).gte('training_date',coachAddDays(today,-45)).lte('training_date',today).order('training_date',{ascending:false}).limit(180),'session assignments',180)
 const runs=c.illness_state==='returning'&&c.return_started_on?(await rows(db.from('garmin_activities').select(activityFields).gte('start_time_local',c.return_started_on).order('start_time_local',{ascending:true}).limit(150),'return runs',150)).filter(x=>/run|jog|trail|treadmill/i.test(x.sport_type||'')).slice(0,3):[]
 const research=goal?await rows(db.from('garmin_race_event_research').select('id,race_date,event_url,event_title,details,evidence,reviewed_at,checked_at').eq('user_id',userId).eq('race_date',goal.race_date).order('reviewed_at',{ascending:false}).limit(5),'race research'):[]
 // Read only recent, plausibly matched easy runs from existing local Garmin
 // records. No remote Garmin requests, no profile/record payload in response.
 // Optional evidence failures must never turn a missing measurement into a warning.
 const easyPurposeEvidence=await (async()=>{
  const candidates=recentEasyCandidates({today,boards,plans:entries,assignments:sessionAssignments}).slice(0,4)
  if(!candidates.length)return []
  const {data:profiles,error}=await db.from('garmin_hr_profile_snapshots').select('observed_at,profile').order('observed_at',{ascending:false}).limit(12)
  if(error||!profiles?.length)return []
  const evidence=await Promise.all(candidates.map(async({activity}:any)=>{
   const upper=priorGarminUpper(profiles,String(activity.date).slice(0,10))
   if(upper===null)return null
   const {data:detail,error:detailError}=await db.from('garmin_activity_details').select('samples,fit_status,fit_record_count').eq('activity_id',activity.id).maybeSingle()
   if(detailError||!detail)return null
   let samples=Array.isArray(detail.samples)?detail.samples:[]
   if(detail.fit_status==='complete'&&Number.isInteger(detail.fit_record_count)&&detail.fit_record_count>1&&detail.fit_record_count<=20000){
    const {data:chunks,error:chunkError}=await db.from('garmin_fit_record_chunks').select('records').eq('activity_id',activity.id).order('chunk_index',{ascending:true}).limit(100)
    if(!chunkError&&Array.isArray(chunks)&&chunks.length<100){
     const records=chunks.flatMap(c=>Array.isArray(c.records)?c.records:[])
     if(records.length===detail.fit_record_count)samples=records
    }
   }
   if(samples.length>20000)return null
   return compactPurposeExposure(activity,samples,upper)
  }))
  return evidence.filter(Boolean)
 })().catch(()=>[])
 // Reuse already imported FIT laps for recent published structured workouts.
 // Optional evidence failures must not produce a negative grade or block reads.
 const structuredEvidence=await Promise.all(recentStructuredCandidates({today,boards,plans:entries,assignments:sessionAssignments}).map(async({activity,planId,revision,assignment}:any)=>{
  try{
   const {data,error}=await db.from('garmin_activity_details').select('fit_status,fit_laps,fit_quality').eq('activity_id',activity.id).maybeSingle()
   if(error||!data)return null
   const orderedLaps=orderedFitLaps(data)
   return orderedLaps?{source:assignment?'fit-assigned-steps':'fit-published-steps',activityId:activity.id,planId,revision,orderedLaps,...(assignment?{assignmentUpdatedAt:assignment.updated_at}:{})}:null
  }catch{return null}
 })).then(a=>a.filter(Boolean)).catch(()=>[])
 const purposeEvidence=[...easyPurposeEvidence,...structuredEvidence]
 if(training.truncated)throw Error('Incomplete training evidence')
 const recentFuelEvidence=await readCoachFuelEvidence(db,userId,today,boards.flatMap(board=>board.activities))
 return {recentFuelEvidence,trendBoards,health:{metrics:metrics.map(publicRecoveryRow),training,gapReport,longRecoveryMetrics:longRecovery.map(publicRecoveryRow)},boards,options:{options,choices},plans:{entries,historyFrom:since},goal:{goal},life:{context:c,runs,equipmentProfile,trainingRhythm,workoutArchive,weekRevisions,purposeEvidence,sessionAssignments,athleteProfile,flexibleWeeks,goalStrategy},goalRoute:exactGoalRoute(goal,research),racePortfolio:{primary:goal,others}}
}
