import test from 'node:test'
import assert from 'node:assert/strict'
import {projectLogicalActivityRows} from '../src/lib/logicalTraining.mjs'
import {historyModel,collectActual} from '../src/lib/trainingHistory.mjs'
const row=(id,start,distance_m,duration_s)=>({activity_id:id,start_time_local:'2025-03-01 '+start,sport_type:'track_running',activity_name:'Fixture',distance_m,duration_s,average_heart_rate:150,rpe_raw:40})
const a=row('10001','10:00:00',1000,600),b=row('10002','10:12:00',2500,900),c=row('10003','16:00:00',500,240)
const group={status:'ready',groupId:'fixture',day:'2025-03-01',memberIds:[a.activity_id,b.activity_id],distanceM:3500,timerS:1500}
test('history counts a verified logical run once, preserves exact measured total and original rows',()=>{
 const rows=structuredClone([a,b,c]),before=structuredClone(rows)
 const raw=historyModel({month:'2025-03',today:'2025-03-02',activities:rows})
 const linked=historyModel({month:'2025-03',today:'2025-03-02',activities:rows,logicalGroups:[group]})
 assert.equal(raw.actual.total,3);assert.equal(linked.actual.total,2)
 assert.equal(linked.actual.runKm,raw.actual.runKm);assert.equal(linked.actual.minutes,raw.actual.minutes)
 assert.deepEqual(rows,before)
 const projected=projectLogicalActivityRows(rows,[group])
 assert.deepEqual(projected[0].logical_member_ids,group.memberIds)
 assert.equal(projected[0].rpe_raw,null)
 assert.equal(collectActual(rows,[],'2025-03-02').length,3)
})
test('unverified, stale, conflicting and missing memberships keep every original',()=>{
 for(const bad of [{...group,status:'unavailable'},{...group,distanceM:9999},{...group,memberIds:[a.activity_id,'99999']},{...group,memberIds:[a.activity_id,a.activity_id]}]){
  assert.equal(projectLogicalActivityRows([a,b,c],[bad]).length,3)
 }
 assert.equal(projectLogicalActivityRows([a,b,c],[group,{...group,groupId:'conflict',memberIds:[b.activity_id,c.activity_id]}]).length,3)
})

import {calendarLogicalProjection} from '../src/lib/calendarPlanCompletion.mjs'
import {calendarMonthDays} from '../src/lib/calendarMonth.mjs'
test('calendar projects one logical session without creating or losing a plan association',()=>{
 const match={activityId:b.activity_id,planId:'plan-A',title:'Fixture plan',kind:'confirmed'}
 const original={byActivity:new Map([[b.activity_id,match]]),byPlan:new Map([['plan-A',match]])}
 const view=calendarLogicalProjection([a,b,c],[group],original)
 assert.equal(view.activities.length,2)
 assert.equal(view.activities[0].distance_m,3500)
 assert.equal(view.completion.byActivity.get(a.activity_id).planId,'plan-A')
 assert.equal(view.completion.byPlan.get('plan-A').activityId,a.activity_id)
 assert.equal(original.byActivity.get(b.activity_id),match)
 const second={...match,activityId:a.activity_id,planId:'plan-B'}
 const conflict=calendarLogicalProjection([a,b,c],[group],{byActivity:new Map([[a.activity_id,second],[b.activity_id,match]]),byPlan:new Map([['plan-A',match],['plan-B',second]])})
 assert.equal(conflict.activities.length,3);assert.equal(conflict.completion.byPlan.size,2)
 assert.equal(calendarLogicalProjection([a,b,c],[group,{...group,groupId:'other',memberIds:[b.activity_id,c.activity_id]}],original).activities.length,3)
})
test('month calendar uses confirmed membership and retains original linked manual reconciliation',()=>{
 const manual=[{id:'m1',session_date:group.day,kind:'running',duration_minutes:15,garmin_activity_id:b.activity_id}]
 const day=calendarMonthDays('2025-03',{today:'2025-03-02',activities:[a,b,c],manual,logicalGroups:[group],actualAvailable:true}).find(x=>x.date===group.day)
 assert.equal(day.actual.length,2)
 assert.equal(day.actual.reduce((n,x)=>n+x.km,0),4)
})

import {summarizeLastCompletedWeek} from '../src/lib/completedWeekReview.mjs'
import {analyzeCoachFourWeeks} from '../src/lib/coachFourWeeks.mjs'
test('Coach week and four-week counts use confirmed logical membership without changing measured kilometres',()=>{
 const board={start:'2025-02-24',activities:[a,b,c],manual:[],logicalGroups:[group]}
 const input={today:'2025-03-03',boards:[board],plans:{entries:[],historyFrom:'2025-02-01'}}
 const week=summarizeLastCompletedWeek(input)
 assert.equal(week.runCount,2);assert.equal(week.distanceKm,4);assert.equal(week.extraRuns,2)
 const four=analyzeCoachFourWeeks(input)
 assert.equal(four.totalRuns,2);assert.equal(four.totalRated,2)
 assert.equal(four.weeks[0].distanceKm,4)
 const original=summarizeLastCompletedWeek({...input,boards:[{...board,logicalGroups:[]}]})
 assert.equal(original.runCount,3);assert.equal(original.distanceKm,week.distanceKm)
})
