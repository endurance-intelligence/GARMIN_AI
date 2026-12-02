import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {trainingFocusLabel,plannedTrainingFocus} from '../src/lib/trainingFocusLabel.ts'
const track={code:'orc-track',title:'ORC Track',advice:'review'}
test('group attendance is not clearance; restrictions override apparent training intensity',()=>{
 assert.equal(trainingFocusLabel({kind:'chosen',selectedGroup:track}), 'Bahntraining · Intensität offen')
 assert.equal(trainingFocusLabel({kind:'chosen',selectedGroup:track,qualityIntent:'candidate'}),'Qualität · Option')
 assert.equal(trainingFocusLabel({kind:'chosen',selectedGroup:{...track,advice:'easy'},qualityIntent:'planned'}),'Verkürzt & locker')
 assert.equal(trainingFocusLabel({kind:'chosen',selectedGroup:{...track,advice:'skip'},qualityIntent:'planned'}),'Auslassen')
 assert.equal(trainingFocusLabel({kind:'illness',selectedGroup:track,qualityIntent:'planned'}),'Auslassen')
 assert.equal(trainingFocusLabel({kind:'existing',qualityIntent:'planned',qualityBlocked:true}),'Intensität prüfen')
 assert.equal(trainingFocusLabel({kind:'easy',sport:'running'}),'Lockerer Dauerlauf')
})
test('saved workout focus uses explicit coach or archived group purpose, never the event type alone',()=>{
 assert.equal(plannedTrainingFocus({state:'confirmed',session_type:'event',sport:'running',archive_snapshot:{sourceKind:'coach',coachKind:'easy'}}),'Lockerer Dauerlauf')
 assert.equal(plannedTrainingFocus({state:'draft',session_type:'event',sport:'running',archive_snapshot:{sourceKind:'coach',coachKind:'intervals'}}),'Qualität · Option')
 const plan={state:'confirmed',sport:'running',archive_workout_id:'fixture',archive_snapshot:{group:{steps:[{kind:'run'},{kind:'recovery'},{kind:'run'}]}}}
 assert.equal(plannedTrainingFocus(plan),'Qualitätseinheit')
 assert.equal(plannedTrainingFocus(plan,true),'Intensität prüfen')
 assert.equal(plannedTrainingFocus({state:'confirmed',session_type:'event',sport:'running'}),'Lauftraining')
})
test('tomorrow lists separately identified plans and selected group options, not a long planner reason',()=>{
 const page=readFileSync(new URL('../src/pages/CoachPage.tsx',import.meta.url),'utf8')
 assert.match(page,/key:'plan-'\+String\(p.id\)/)
 assert.match(page,/choice\.training_date===tomorrow&&choice\.option_code===option\.code&&choice\.choice==='selected'/)
 assert.match(page,/key:'group-'\+code/)
 assert.match(page,/plannedTrainingFocus\(p,nextDay.qualityBlocked\)/)
 assert.doesNotMatch(page,/\{nextDay.reason\}/)
})
