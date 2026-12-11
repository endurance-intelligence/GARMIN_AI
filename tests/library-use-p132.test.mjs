import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isArchiveTrainingPlan,resolveTrackPlanLink,fixedTrackAppointment} from '../src/lib/trackPlanLink.mjs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('new library use retains a canonical original reference even without an archive copy',()=>{
 const date='2026-12-05',id='00000000-0000-4000-8000-000000000033'
 const options=[{enabled:true,sport:'running',weekday:6,code:'orc-track-sat',title:'ORC Track',start_time:'09:00:00',location_label:'Fixture track',location_lat:52,location_lon:8}]
 const appointment=fixedTrackAppointment({date,options})
 const plan={id,training_date:date,state:'draft',sport:'running',revision:1,archive_workout_id:null,archive_snapshot:{libraryOrigin:{kind:'source',id,hash:'a'.repeat(64),baseGroup:'Wolf',sourceKind:'orc_reference'},group:{name:'Eigene Pace',steps:[{kind:'run',distanceMeters:400}]},trainingAppointment:appointment}}
 assert.equal(isArchiveTrainingPlan(plan),true)
 assert.equal(resolveTrackPlanLink({date,plans:[plan],options}).planId,id)
 assert.equal(isArchiveTrainingPlan({...plan,archive_snapshot:{...plan.archive_snapshot,libraryOrigin:{...plan.archive_snapshot.libraryOrigin,hash:'invalid'}}}),false)
 assert.equal(isArchiveTrainingPlan({...plan,archive_snapshot:{...plan.archive_snapshot,sourceKind:'coach'}}),false)
})
test('new explicit reviewed selection writes only the calendar plan, preserves original and historic snapshots',()=>{
 const api=read('supabase/functions/garmin-workout-archive/index.ts'),sql=read('supabase/sql/p13_2_library_use.sql'),ui=read('src/components/WorkoutArchivePanel.tsx'),dialog=read('src/components/WorkoutReviewDialog.tsx')
 const route=api.slice(api.indexOf("if(body.action==='plan_library_use')"),api.indexOf("if(body.action==='plan')"))
 assert.ok(api.indexOf('user.email_confirmed_at')<api.indexOf("if(body.action==='plan_library_use')"))
 assert.match(route,/body.reviewed!==true/);assert.match(route,/validateTrainerWorkout\(body.workout\)/)
 assert.match(route,/garmin_plan_library_use/);assert.match(route,/archiveChanged:false/)
 assert.doesNotMatch(route,/\.insert\(|\.update\(|\.delete\(/)
 assert.match(sql,/library_source_id uuid references public.garmin_orc_source\(id\) on delete restrict/)
 assert.match(sql,/SECURITY INVOKER SET search_path=''/);assert.match(sql,/pg_advisory_xact_lock/)
 assert.match(sql,/existing.archive_snapshot=snapshot/);assert.match(sql,/existing.archive_snapshot IS DISTINCT FROM snapshot/)
 assert.match(sql,/INSERT INTO public.garmin_training_plan/)
 const planningSql=sql.slice(0,sql.indexOf('-- Deliberate new private version'))
 assert.ok(planningSql.includes('garmin_plan_library_use')&&!planningSql.includes('garmin_save_library_version'))
 assert.doesNotMatch(planningSql,/(?:INSERT INTO|UPDATE|DELETE FROM) public\.(?:garmin_workout_archive|garmin_orc_source)/i)
 assert.match(ui,/if\(libraryPlan\)\{[\s\S]*?await saveLibraryUse\(libraryUse,appointment\);return/)
 assert.match(dialog,/\{!libraryPlan&&<button/)
})

import {sameTrainerVersion} from '../src/lib/workoutVersion.ts'
import {previousOrcFlyer} from '../src/lib/workoutLibrary.ts'
import {withNumberedSplitNotes} from '../src/lib/workoutSplitNotes.ts'
test('generated split notes, legacy defaults and property order are not a new version',()=>{
 const original=previousOrcFlyer()
 const next=structuredClone(original)
 next.groups=next.groups.map(g=>({...g,steps:withNumberedSplitNotes(g.steps)}))
 assert.equal(sameTrainerVersion(original,next),true)
 next.groups[0].steps[0].paceSecondsPerKm+=10
 assert.equal(sameTrainerVersion(original,next),false)
 assert.equal(sameTrainerVersion(original,{...original,title:'Changed title'}),false)
 assert.equal(sameTrainerVersion(original,{...original,groups:[]}),false)
})
test('explicit version carries parent identity, rejects no-op and inserts only a private variant',()=>{
 const ui=read('src/components/WorkoutArchivePanel.tsx'),api=read('supabase/functions/garmin-workout-archive/index.ts'),sql=read('supabase/sql/p13_2_library_use.sql')
 assert.match(ui,/sameTrainerVersion\(versionBase.workout,workout\)/)
 assert.match(ui,/versionOf:versionBase.id/)
 assert.match(api,/sameTrainerVersion\(parent.workout,verified\)/)
 assert.match(api,/body.sourceKind!=='manual'/)
 assert.match(api,/garmin_save_library_version/)
 assert.match(sql,/version_of_archive_id=p_parent_id and source_kind='manual' and workout=p_workout/)
 assert.doesNotMatch(sql,/UPDATE public.garmin_workout_archive|DELETE FROM public.garmin_workout_archive/i)
})
