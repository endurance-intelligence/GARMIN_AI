import test from 'node:test'
import assert from 'node:assert/strict'
import {calendarPlanCompletion,completionLabel} from '../src/lib/calendarPlanCompletion.mjs'
import {calendarMonthDays} from '../src/lib/calendarMonth.mjs'
const date='2026-12-05',today='2026-12-06',id='00000000-0000-4000-8000-000000000033'
const plan={id,training_date:date,sport:'running',state:'draft',revision:2,title:'Synthetic track plan',archive_workout_id:'original',archive_snapshot:{group:{name:'Wolf',steps:[{kind:'run',distanceMeters:400}]},trainingAppointment:{mode:'custom',startTime:'09:00',location:'Synthetic track'}}}
const act={activity_id:'123456789',start_time_local:date+'T09:10:00',sport_type:'track_running',duration_s:3600,distance_m:10000}
const snapshot=(plans,activities,sessionAssignments=[])=>({plans:{entries:plans},boards:[{start:'2026-11-30',activities}],life:{sessionAssignments}})
const input=(plans=[plan],activities=[act],assignments=[])=>({date,today,plans,activities,snapshot:snapshot(plans,activities,assignments)})
test('unique scheduled outdoor workout uses actual row once and preserves plan as plausible only',()=>{
 const x=input(),m=calendarPlanCompletion(x)
 assert.equal(m.byPlan.get(id).activityId,act.activity_id)
 assert.equal(m.byActivity.get(act.activity_id).kind,'plausible')
 assert.match(completionLabel(m.byPlan.get(id)),/Plausible/)
 assert.equal(plan.state,'draft')
 const cell=calendarMonthDays('2026-12',{today,activities:[act],plans:[plan],actualAvailable:true,completionSnapshot:x.snapshot}).find(c=>c.date===date)
 assert.equal(cell.actual.length,1);assert.equal(cell.saved.length,0);assert.equal(cell.matchedTitle,plan.title)
})
test('ambiguity, incomplete or stale snapshots, unrelated sport, short or offset run never hide plan',()=>{
 for(const x of [input([plan,{...plan,id:'other'}]),input([plan],[act,{...act,activity_id:'123456788'}]),input([plan],[{...act,sport_type:'treadmill_running'}]),input([plan],[{...act,start_time_local:date+'T12:00:00'}]),input([plan],[{...act,duration_s:300}]),{...input(),snapshot:null},{...input(),snapshot:snapshot([{...plan,revision:1}],[act])},{...input(),snapshot:snapshot([plan],[])},{...input(),today:'2026-12-04'},{...input(),snapshot:{...input().snapshot,goal:{goal:{race_date:date}}}}])assert.equal(calendarPlanCompletion(x).byPlan.size,0)
})
test('manual selection wins across multiple real runs and blocks automatic reassignment',()=>{
 const other={...act,activity_id:'123456788'}
 const a={activity_id:act.activity_id,training_date:date,source_kind:'plan',source_id:id,source_revision:2,target_snapshot:plan.archive_snapshot}
 assert.equal(calendarPlanCompletion(input([plan],[act,other],[a])).byPlan.get(id).kind,'confirmed')
 assert.equal(calendarPlanCompletion(input([plan],[act],[{...a,source_revision:1}])).byPlan.size,0)
 assert.equal(calendarPlanCompletion(input([plan],[act],[{...a,source_kind:'archive'}])).byPlan.size,0)
})
