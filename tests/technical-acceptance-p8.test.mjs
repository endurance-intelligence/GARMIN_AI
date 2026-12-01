import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {prepareOrcPhotoSource} from '../src/lib/orcPhotoSource.mjs'
import {validateSharedOrc,shareableOrcEntry} from '../src/lib/orcSharedSync.mjs'
import {archiveGroupSpec,buildArchiveQualitySnapshot} from '../src/lib/clubQuality.mjs'
import {buildIntervalsWorkout,buildIntervalsEvent,validateStoredIntervalsWorkout} from '../supabase/functions/_shared/intervals-workout.mjs'
import {makePlanSnapshot,collectActual} from '../src/lib/trainingHistory.mjs'
import {calendarMonthDays} from '../src/lib/calendarMonth.mjs'
import {healthFreshness} from '../src/lib/healthOverview.mjs'
const date='2026-12-01',id='00000000-0000-4000-8000-000000000123'
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64')
const segment=(kind,distanceMeters,paceSecondsPerKm=null)=>({kind,distanceMeters,durationSeconds:null,paceSecondsPerKm,notes:'',endMode:'distance'})
const workout={version:1,title:'Technical acceptance fixture',trainer:'',sourceLabel:'',warmup:{distanceMeters:2000,durationSeconds:null,notes:''},cooldown:{distanceMeters:2000,durationSeconds:null,notes:''},groups:['A','B'].map((name,i)=>({name,notes:'',steps:[segment('run',1000,275+i*45),segment('recovery',200),segment('run',1000,275+i*45)]}))}
test('P8 image bytes to verified source, isolated group, draft, workout export and readback',async()=>{
 const input={id,workout,photo:new Blob([bytes],{type:'image/png'}),expectedHash:createHash('sha256').update(bytes).digest('hex')}
 const original=await prepareOrcPhotoSource({...input,shareWithBoth:true})
 const row=await validateSharedOrc(original.entry,original.image)
 assert.equal(row.source_sha256,input.expectedHash)
 assert.equal(shareableOrcEntry(original.entry),true)
 assert.equal(shareableOrcEntry((await prepareOrcPhotoSource(input)).entry),false)
 const before=structuredClone(original.entry.workout)
 for(const name of ['A','B']){
  const spec=archiveGroupSpec({id,workout:original.entry.workout},name)
  assert.ok(spec);assert.equal(spec.totalMeters,6200)
  const snap=buildArchiveQualitySnapshot(spec,'18:00')
  const plan={id,title:'Acceptance '+name,training_date:date,state:'draft',sport:'running',archive_snapshot:snap}
  const transfer=buildIntervalsWorkout(snap,plan.title)
  const event=buildIntervalsEvent(plan)
  assert.equal(transfer.steps.length,5)
  const remote={...event,moving_time:1800,distance:6200,workout_doc:{steps:transfer.steps.map(s=>({distance:s.distanceMeters,until_lap_press:s.mode==='lap',text:s.prompt,...(s.paceBounds?{pace:{start:s.paceBounds.fast,end:s.paceBounds.slow,units:'secs/km'}}:{})}))}}
  // Exercise the identical remote validation path; no HTTP write is performed.
  assert.equal(validateStoredIntervalsWorkout(remote,snap,event).ok,true)
  remote.workout_doc.steps.pop()
  assert.equal(validateStoredIntervalsWorkout(remote,snap,event).ok,false)
  const archived=makePlanSnapshot({budget:{start:'2026-11-30',target:null,proposedParts:[]},plans:[plan],today:date})
  assert.equal(archived.entries.length,1);assert.equal(archived.entries[0].km,6.2)
 }
 assert.deepEqual(original.entry.workout,before)
})
test('P8 failed sync never creates actuals in month grid; duplicate data stays deduplicated',()=>{
 const activity={activity_id:'synthetic',start_time_local:date+'T09:00:00',sport_type:'running',distance_m:5000,duration_s:1800}
 const actual=collectActual([activity,activity],[],date)
 assert.equal(actual.length,1)
 assert.equal(calendarMonthDays('2026-12',{today:date,activities:[activity],actualAvailable:false}).find(c=>c.date===date).actual,null)
 assert.equal(calendarMonthDays('2026-12',{today:date,activities:[activity,activity],actualAvailable:true}).find(c=>c.date===date).actual.length,1)
})
