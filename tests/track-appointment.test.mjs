import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fixedTrackAppointment,normalizeTrackAppointment,storedTrackAppointment,trackAppointmentRequest,resolveTrackPlanLink,isArchiveTrainingPlan} from '../src/lib/trackPlanLink.mjs'
import {buildIntervalsEvent} from '../supabase/functions/_shared/intervals-workout.mjs'
const date='2026-12-05',id='00000000-0000-4000-8000-000000000033'
const option={code:'orc-track-sat',title:'ORC Track',enabled:true,sport:'running',weekday:6,start_time:'09:00:00',location_label:'Synthetic track',location_lat:52,location_lon:8}
const fixed=fixedTrackAppointment({date,options:[option]})
const custom={mode:'custom',startTime:'17:35',location:'Synthetic custom location'}
const base={id,training_date:date,title:'Fixture',state:'draft',sport:'running',revision:1,archive_workout_id:'fixture',archive_snapshot:{group:{name:'Wolf',steps:[{kind:'run',distanceMeters:400,durationSeconds:null,paceSecondsPerKm:270,endMode:'distance'}]},warmup:{kind:'warmup',distanceMeters:1200,durationSeconds:null,paceSecondsPerKm:null,endMode:'distance'},cooldown:{kind:'cooldown',distanceMeters:1200,durationSeconds:null,paceSecondsPerKm:null,endMode:'distance'}}}
test('profile slot supplies exact verified time/location; ambiguous or skipped slots require custom choice',()=>{
 assert.equal(fixed.startTime,'09:00');assert.equal(fixed.location,'Synthetic track')
 assert.deepEqual(normalizeTrackAppointment(trackAppointmentRequest(fixed,'',''),fixed),fixed)
 assert.equal(normalizeTrackAppointment({...trackAppointmentRequest(fixed,'',''),code:'wrong'},fixed),null)
 assert.equal(normalizeTrackAppointment({...trackAppointmentRequest(fixed,'',''),startTime:'10:00'},fixed),null)
 for(const x of [{date:'2026-12-06'},{options:[option,{...option,code:'orc-track-other'}]},{choices:[{training_date:date,option_code:option.code,choice:'skipped'}]},{plans:[base]}])assert.equal(fixedTrackAppointment({date,options:[option],...x}),null)
 assert.deepEqual(trackAppointmentRequest(null,'17:35',' Synthetic custom location '),custom)
 assert.equal(trackAppointmentRequest(null,'',''),null)
 assert.equal(normalizeTrackAppointment({...custom,startTime:'25:00'}),null)
 assert.deepEqual(normalizeTrackAppointment({...custom,latitude:52,longitude:8}),custom,'no unverified coordinates')
})
test('stored fixed appointment links only to unchanged slot; custom never hides independent group',()=>{
 const plan={...base,archive_snapshot:{...base.archive_snapshot,trainingAppointment:fixed}}
 assert.ok(isArchiveTrainingPlan(plan))
 assert.equal(resolveTrackPlanLink({date,plans:[plan],options:[option]}).planId,id)
 assert.equal(resolveTrackPlanLink({date,plans:[plan],options:[{...option,start_time:'10:00'}]}),null)
 const moved={...plan,archive_snapshot:{...base.archive_snapshot,trainingAppointment:custom}}
 assert.equal(resolveTrackPlanLink({date,plans:[moved],options:[option]}),null)
 assert.deepEqual(storedTrackAppointment(moved.archive_snapshot),custom)
 assert.equal(buildIntervalsEvent(moved).start_date_local,date+'T17:35:00')
 assert.equal(buildIntervalsEvent(plan).start_date_local,date+'T09:00:00')
})
test('atomic RPC and move preserve approval and source privacy',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const sql=read('supabase/migrations/20261204190000_archive_track_appointment.sql')
 assert.match(sql,/trainingAppointment',p_appointment/)
 assert.match(sql,/appointment_conflict/)
 assert.equal((sql.match(/CREATE OR REPLACE FUNCTION/g)||[]).length,1)
 assert.equal((sql.match(/\$\$/g)||[]).length,2)
 assert.match(sql,/REVOKE ALL ON FUNCTION[\s\S]*FROM public,anon,authenticated/)
 assert.match(sql,/GRANT EXECUTE ON FUNCTION[\s\S]*TO service_role/)
 const edge=read('supabase/functions/garmin-training-plan/index.ts')
 assert.match(edge,/normalizeTrackAppointment\(input.appointment,fixed\)/)
 assert.match(edge,/archive_snapshot:\{\.\.\.source,trainingAppointment:appointment\}/)
 assert.match(edge,/state:'draft',approved_at:null/)
})
