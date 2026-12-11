import test from 'node:test'
import assert from 'node:assert/strict'
import {workoutStepRole,proposedFitIntensity,summarizeWorkoutStructure} from '../src/lib/workoutStructure.mjs'
const run={kind:'run',distanceMeters:300,notes:''},rest=notes=>({kind:'recovery',distanceMeters:null,notes})
test('semantic roles distinguish drink, standing, jog, float, active/passive set and unknown',()=>{
 for(const [note,role,intensity] of [['Trinkpause','drink','rest'],['Stehpause','standing','rest'],['200 m Trabpause','jog','recovery'],['Float-Pause','float','recovery'],['Satzpause aktiv traben','set-active','recovery'],['Serienpause passiv','set-passive','rest'],['Serienpause','set-unknown',null],['Pause','recovery-unknown',null],['T1: Zeit offen · Trabpause; Serienpause prüfen','jog','recovery']]){
  assert.equal(workoutStepRole(rest(note)),role);assert.equal(proposedFitIntensity(rest(note)),intensity)
 }
 assert.equal(workoutStepRole({...rest('Trinkpause'),pauseRole:'jog'}),'jog')
 assert.equal(proposedFitIntensity(run),'active')
})
test('only explicit set boundaries establish a repeated series structure',()=>{
 const steps=[run,rest('Trabpause'),run,rest('Serienpause passiv'),run,rest('Trabpause'),run]
 const r=summarizeWorkoutStructure({steps},'Fixture – 2 × 2 × 300 m')
 assert.equal(r.structure,'2 × 2 × 300 m');assert.equal(r.warning,null);assert.equal(r.counts['set-passive'],1)
 const missing=summarizeWorkoutStructure({steps:steps.slice(0,3)},'Fixture – 2 x 2 x 300')
 assert.equal(missing.efforts,2);assert.match(missing.warning,/gespeichert sind 2 Belastungen/)
 const ambiguous=summarizeWorkoutStructure({steps:[run,rest('Trabpause'),run,rest('Trinkpause'),run,rest('Trabpause'),run]},'Fixture – 2 × 2 × 300 m')
 assert.equal(ambiguous.sets,null);assert.match(ambiguous.warning,/Seriengrenzen/)
})

import {summarizeWorkoutDisplayStructure} from '../src/lib/workoutDisplayStructure.mjs'
test('existing reviewed ORC float terminology is preserved in display only',()=>{
 const group={steps:[{kind:'run',distanceMeters:1600,notes:''},{kind:'recovery',distanceMeters:400,notes:'Aktive Pause'},{kind:'run',distanceMeters:1600,notes:''}]}
 const before=structuredClone(group)
 assert.equal(summarizeWorkoutDisplayStructure(group,'Fixture',true).counts.float,1)
 assert.equal(summarizeWorkoutDisplayStructure(group,'Fixture',false).counts.jog,1)
 assert.deepEqual(group,before)
})

test('one effort is singular without implying an unverified series',()=>{
 const result=summarizeWorkoutStructure({steps:[run]},'Fixture')
 assert.equal(result.structure,'1 Belastung × 300 m')
 assert.equal(result.sets,null)
})
