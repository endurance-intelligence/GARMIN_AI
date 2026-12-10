import test from 'node:test'
import assert from 'node:assert/strict'
import {validateTrainerWorkout} from '../supabase/functions/_shared/workout-archive-schema.mjs'
import {buildIntervalsWorkout,buildIntervalsEvent,validateStoredIntervalsWorkout} from '../supabase/functions/_shared/intervals-workout.mjs'
import {toWorkoutTransferDraft} from '../src/lib/workoutStepControls.ts'
import {withNumberedSplitNotes} from '../src/lib/workoutSplitNotes.ts'
const effort={kind:'run',distanceMeters:300,durationSeconds:null,paceSecondsPerKm:260,notes:'',endMode:'distance'}
const pause=(role,extra={})=>({kind:'recovery',pauseRole:role,distanceMeters:null,durationSeconds:60,paceSecondsPerKm:null,notes:'',endMode:'time',...extra})
const warmup={distanceMeters:null,durationSeconds:600,notes:'',endMode:'time'}
const cooldown={...warmup,durationSeconds:300}
const workout={version:1,title:'Fixture',trainer:'',sourceLabel:'',warmup,cooldown,groups:[{name:'Fixture',notes:'',steps:[effort,pause('jog',{distanceMeters:200,endMode:'distance'}),effort,pause('drink'),effort,pause('set-passive',{endMode:'lap'}),effort,pause('float',{paceSecondsPerKm:280}),effort]}]}
test('explicit roles and time controls survive canonical serialization and local transfer',()=>{
 const w=validateTrainerWorkout(workout);assert.ok(w)
 assert.equal(w.warmup.endMode,'time')
 assert.deepEqual(w.groups[0].steps.filter(s=>s.kind==='recovery').map(s=>s.pauseRole),['jog','drink','set-passive','float'])
 const draft=toWorkoutTransferDraft(w,'Fixture')
 assert.deepEqual(draft.steps[4].duration,{type:'time',seconds:60})
 assert.equal(draft.steps[4].intensity,'rest')
 assert.equal(draft.steps[2].intensity,'recovery')
 assert.deepEqual(withNumberedSplitNotes(withNumberedSplitNotes(w.groups[0].steps)),withNumberedSplitNotes(w.groups[0].steps))
})
test('unverified or impossible explicit role and time combinations rejected',()=>{
 for(const bad of [{...pause('bad')},pause('drink',{paceSecondsPerKm:300}),pause('float'),pause('drink',{durationSeconds:null}),pause('drink',{durationSeconds:14000}),{...effort,pauseRole:'jog'}]){
  assert.equal(validateTrainerWorkout({...workout,groups:[{...workout.groups[0],steps:[effort,bad]}]}),null)
 }
})
test('Intervals synthetic readback requires explicit intensity as well as end controls',()=>{
 const w=validateTrainerWorkout(workout),snapshot={warmup:w.warmup,cooldown:w.cooldown,group:w.groups[0]},plan={id:'12345678-1234-4234-8234-123456789abc',training_date:'2025-03-01',title:'Fixture',archive_snapshot:snapshot}
 const spec=buildIntervalsWorkout(snapshot,plan.title),event=buildIntervalsEvent(plan)
 assert.match(spec.steps[4].line,/Trinkpause: 1:00.*60s|Trinkpause: 1:00.*1m/)
 assert.match(spec.steps[4].line,/intensity=rest$/)
 assert.match(spec.steps[6].line,/Press lap.*intensity=rest$/)
 assert.match(spec.steps[8].line,/intensity=recovery$/)
 const remote={...event,moving_time:1500,distance:2500,workout_doc:{steps:spec.steps.map(s=>({intensity:s.intensity,text:s.prompt,until_lap_press:s.mode==='lap',distance:s.dist,duration:s.durationSeconds,...(s.paceBounds?{pace:{start:s.paceBounds.fast,end:s.paceBounds.slow,units:'secs/km'}}:{})}))}}
 assert.equal(validateStoredIntervalsWorkout(remote,snapshot,event).ok,true)
 remote.workout_doc.steps[4].intensity='recovery'
 assert.match(validateStoredIntervalsWorkout(remote,snapshot,event).reason,/Pause intensity/)
 delete remote.workout_doc.steps[4].intensity
 assert.equal(validateStoredIntervalsWorkout(remote,snapshot,event).ok,false)
})
