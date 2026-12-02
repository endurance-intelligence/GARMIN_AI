import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveAssignmentSnapshot,assignmentForActivity,unclaimedPlans,manualPlanMatch} from '../src/lib/sessionAssignment.mjs'
const id='11111111-1111-4111-8111-111111111111',activity={id:'123456789',date:'2026-12-01T19:00:00',sport:'running',durationS:1800,distanceM:4000,avgHr:140}
const workout={warmup:{durationSeconds:600},cooldown:{durationSeconds:600},groups:[{name:'B',notes:'',steps:[{kind:'run',distanceMeters:800,durationSeconds:null,paceSecondsPerKm:300,notes:''},{kind:'recovery',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:400,notes:''}]}]}
test('all three references resolve the original group or explicit personal pace without mutating source',()=>{
 const source={id,title:'800er',workout,source_entry:{workout}}
 const a=resolveAssignmentSnapshot({source:'archive',sourceId:id,groupIndex:0,personalPace:315,anchorIndex:0,jogPace:420},source,activity)
 assert.equal(a.target_snapshot.group.steps[0].paceSecondsPerKm,315)
 assert.equal(a.target_snapshot.group.steps[1].paceSecondsPerKm,420)
 assert.equal(workout.groups[0].steps[0].paceSecondsPerKm,300)
 const b=resolveAssignmentSnapshot({source:'library',sourceId:id,groupIndex:0},source,activity)
 assert.equal(b.target_snapshot.group.name,'B')
 const plan={id,title:'800er',training_date:'2026-12-01',sport:'running',state:'confirmed',revision:2,archive_snapshot:{warmup:workout.warmup,cooldown:workout.cooldown,group:workout.groups[0]}}
 const c=resolveAssignmentSnapshot({source:'plan',sourceId:id,revision:2},plan,activity)
 assert.equal(c.source_revision,2)
 assert.throws(()=>resolveAssignmentSnapshot({source:'plan',sourceId:id,revision:1},plan,activity))
 assert.equal(assignmentForActivity([a],activity),a)
 assert.equal(assignmentForActivity([a],{...activity,id:'999999999'}),null)
 assert.deepEqual(unclaimedPlans([plan],[c],{...activity,id:'999999999'}),[])
 assert.equal(manualPlanMatch(activity,c).plan.plannedMinutes,null)
})
test('unreviewed or flexible groups cannot be silently rescaled',()=>{
 const source={id,title:'800er',source_entry:{workout},review_required:true}
 assert.throws(()=>resolveAssignmentSnapshot({source:'library',sourceId:id,groupIndex:0,personalPace:315,anchorIndex:0},source,activity))
})

test('a confirmed target belongs to exactly one Garmin activity; removing restores conservative matching',async()=>{
 const {buildCoachSessionBridge}=await import('../src/lib/coachSessionBridge.mjs')
 const plan={id,title:'800er',training_date:'2026-12-01',sport:'running',state:'confirmed',revision:2,archive_snapshot:{warmup:workout.warmup,cooldown:workout.cooldown,group:workout.groups[0]}}
 const assignment=resolveAssignmentSnapshot({source:'plan',sourceId:id,revision:2},plan,activity)
 const other='987654321'
 const boards=[{activities:[{activity_id:activity.id,start_time_local:activity.date,sport_type:'running',duration_s:1800,distance_m:4000},{activity_id:other,start_time_local:'2026-12-01T08:00:00',sport_type:'running',duration_s:1200,distance_m:3000}]}]
 const input={boards,plans:[plan],today:'2026-12-02'}
 const confirmed=buildCoachSessionBridge({...input,assignments:[assignment]})
 assert.equal(confirmed.matchedCount,1)
 assert.equal(confirmed.items.find(x=>x.id===activity.id).match.manual,true)
 assert.equal(confirmed.items.find(x=>x.id===other).match.status,'no-plan')
 const removed=buildCoachSessionBridge({...input,assignments:[]})
 assert.equal(removed.matchedCount,0)
 assert.ok(removed.items.every(x=>x.match.status==='ambiguous'))
})
test('new API preserves owner boundary and optimistic concurrency; no external workout writes',async()=>{
 const {readFileSync}=await import('node:fs')
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const api=read('supabase/functions/_shared/session-assignment-api.ts')
 const entry=read('supabase/functions/read-garmin-session/index.ts')
 const schema=read('supabase/sql/p11_session_assignments.sql')
 assert.ok(entry.indexOf('user.email_confirmed_at')<entry.indexOf('return await sessionAssignmentApi'))
 assert.match(api,/expectedUpdatedAt/)
 assert.match(api,/\.eq\('user_id',userId\)\.eq\('activity_id',id\)/)
 assert.match(api,/workoutsChanged:false/)
 assert.doesNotMatch(api,/fetch\(|intervals\.icu|garmin-connect/)
 assert.match(schema,/create unique index garmin_session_assignments_one_plan/)
 assert.match(schema,/enable row level security/)
 assert.match(schema,/revoke all .* from public,anon,authenticated/)
})
