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
