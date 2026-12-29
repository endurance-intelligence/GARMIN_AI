import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {completionPerformanceSummary,isKettlebellCompletionExercise,KETTLEBELL_COMPLETION_IDS} from '../src/lib/movementCompletion.mjs'
import {reconcileActualRows} from '../src/lib/trainingHistory.mjs'

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')

test('P12.5 completion helper keeps the canonical one-kettlebell exercise set',()=>{
 assert.equal(KETTLEBELL_COMPLETION_IDS.length,11)
 assert.equal(new Set(KETTLEBELL_COMPLETION_IDS).size,11)
 assert.equal(isKettlebellCompletionExercise('farmer-carry'),false)
 assert.equal(isKettlebellCompletionExercise('goblet-squat'),true)
 assert.equal(completionPerformanceSummary([
  {exerciseId:'goblet-squat',weightKg:8,reps:10,seconds:null},
  {exerciseId:'kettlebell-deadlift',weightKg:12,reps:10,seconds:null}
 ]),'2 Übungen · 8 / 12 kg')
})

test('P12.5 explicit Garmin link reconciles player actuals without double counting',()=>{
 const activity={activity_id:'g-1',start_time_local:'2026-12-04T18:00:00',sport_type:'strength_training',duration_s:1800}
 const player={id:'m-1',session_date:'2026-12-04',kind:'strength',duration_minutes:15,garmin_activity_id:'g-1',recording_source:'movement_player',rpe:6}
 const rows=reconcileActualRows([activity],[player],'2026-12-04')
 assert.equal(rows.activities.length,1)
 assert.equal(rows.manual.length,0)
 assert.equal(rows.matched.has('g-1'),true)
 assert.equal(rows.matchedManual.get('g-1').rpe,6)
})

test('P12.5 database migration is additive, owner-only and contains no data write',()=>{
 const sql=read('supabase/migrations/20261204101500_p12_5_movement_player_completion.sql')
 assert.match(sql,/add column if not exists exercise_performance jsonb/)
 assert.match(sql,/add column if not exists recording_source text/)
 assert.match(sql,/add column if not exists garmin_activity_id text/)
 assert.match(sql,/enable row level security/)
 assert.match(sql,/revoke all on table public\.garmin_cross_training_sessions from public,anon,authenticated/)
 assert.doesNotMatch(sql,/insert into|update\s+public\.garmin_cross_training_sessions|delete from/i)
})

test('P12.5 owner edge validates actuals and keeps Garmin / Intervals read-only',()=>{
 const edge=read('supabase/functions/garmin-cross-training/index.ts')
 assert.match(edge,/recordingSource==='movement_player'/)
 assert.match(edge,/movementPerformance\(p\.exercisePerformance/)
 assert.match(edge,/kettlebell_weights_kg/)
 assert.match(edge,/garmin_activity_id:garminActivityId/)
 assert.match(edge,/garminChanged:false,intervalsChanged:false/)
 assert.doesNotMatch(edge,/from\('garmin_activities'\)\s*\.(?:insert|upsert|update|delete)/)
})

test('P12.5 Player is the only completion surface and navigation says Workouts',()=>{
 const studio=read('src/pages/StrengthPage.tsx')
 const app=read('src/App.tsx')
 const library=read('src/pages/TrainingLibraryPage.tsx')
 assert.match(studio,/Einheit & Ist-Daten speichern/)
 assert.match(studio,/Tatsächliches Gewicht/)
 assert.match(studio,/Empfundene Anstrengung RPE/)
 assert.match(studio,/recordingSource:'movement_player'/)
 assert.doesNotMatch(studio,/Einheit dokumentieren/)
 assert.match(app,/name:'Workouts'/)
 assert.doesNotMatch(app,/name:'Bibliothek'/)
 assert.match(library,/<WorkspaceHeader title="Deine Workouts\."/)
 assert.match(library,/Deine Workouts\./)
})

test('P12.5 live security gate covers the new completion endpoint and table',()=>{
 const smoke=read('scripts/security-live-read-smoke.mjs')
 assert.match(smoke,/garmin-cross-training/)
 assert.match(smoke,/garmin_cross_training_sessions/)
})
