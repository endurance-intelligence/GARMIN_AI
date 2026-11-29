import test from 'node:test'
import assert from 'node:assert/strict'
import {recommendOrcPace} from '../src/lib/orcCoachPace.mjs'
const run=(p)=>({kind:'run',distanceMeters:1000,durationSeconds:null,paceSecondsPerKm:p,notes:''})
const rest={kind:'recovery',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:350,notes:''}
const group={name:'Reference',notes:'',steps:[run(275),rest,run(275),rest,run(275)]}
const days=['2026-11-09','2026-11-16']
const activities=days.map((d,i)=>({activity_id:String(i+1),start_time_local:d+' 19:00:00',sport_type:'track_running',rpe_raw:60,feeling_raw:75}))
const plans=days.map(d=>({training_date:d,sport:'running',state:'confirmed',intervals_sync_status:'confirmed',revision:2,intervals_published_revision:2,intervals_event_id:42,archive_snapshot:{startTime:'19:00',group:{...group,steps:[run(330),rest,run(330),rest,run(330)]}}}))
const reviews=days.map((d,i)=>({activityId:String(i+1),date:d,type:'intervals',quality:'fit-intervals',intervals:[0,1,2].map((_,j)=>({repeat:j+1,distanceM:1000,paceSeconds:331+i,durationS:331+i,avgHr:150}))}))
const input={group,anchorIndex:0,today:'2026-11-29',qualityAllowed:true,boards:[{activities}],plans,reviews}
test('uses only matched effort pace, conservatively rounded, and does not use group reference or entire-run pace',()=>{
 const result=recommendOrcPace(input)
 assert.equal(result.pace,335);assert.deepEqual(result.dates,[days[1],days[0]])
 assert.equal(recommendOrcPace({...input,qualityAllowed:false}).pace,null)
 assert.equal(recommendOrcPace({...input,reviews:[reviews[0],reviews[0]]}).pace,null)
})
test('missing ratings, mismatched recovery, unclear publication, excessive effort and wrong repeats fail closed',()=>{
 for(const change of [
  {boards:[{activities:activities.map(a=>({...a,rpe_raw:80}))}]},
  {boards:[{activities:activities.map(a=>({...a,feeling_raw:null}))}]},
  {plans:plans.map(p=>({...p,intervals_published_revision:1}))},
  {group:{...group,steps:[run(275),{...rest,distanceMeters:400},run(275),rest,run(275)]}},
  {reviews:reviews.map(r=>({...r,intervals:r.intervals.slice(0,2)}))},
  {group:{...group,notes:'nach Gefühl'}},
  {today:'2027-01-01'}
 ])assert.equal(recommendOrcPace({...input,...change}).pace,null)
})

test('matching FIT evidence does not authorize adaptation of hills, floats or variable repeats',()=>{
 for(const notes of ['Bergintervalle','Float-Pause','7/8×1000 m','Wettkampfvariante']){
  const unsafe={...group,steps:group.steps.map((step,i)=>i===1?{...step,notes}:step)}
  assert.equal(recommendOrcPace({...input,group:unsafe}).pace,null,notes)
 }
})
