import test from 'node:test'
import assert from 'node:assert/strict'
import {EI_EXERCISES,KETTLEBELL_EXERCISES} from '../src/lib/eiExercises.ts'
import {MOVEMENT_DURATIONS,buildSmartMovementPlan} from '../src/lib/movementSession.ts'

const equipment={kettlebellWeightsKg:[8,12],kettlebellCount:1,kettlebellExperience:'familiar',kettlebellSwingConfirmed:false}
const advanced={...equipment,kettlebellExperience:'experienced',kettlebellSwingConfirmed:true}
const beginner={...equipment,kettlebellExperience:'beginner',kettlebellSwingConfirmed:true}
const kb=new Set(KETTLEBELL_EXERCISES.map(x=>x.id))
const all=new Set(EI_EXERCISES.map(x=>x.id))
const seconds=p=>p.steps.reduce((n,x)=>n+x.workSeconds+x.restSeconds,0)

test('P12.3 supports exact 15/20/30/45 minute sessions without changing the legacy player contract',()=>{
 for(const durationMinutes of MOVEMENT_DURATIONS){
  for(const focus of ['stabi','mobility','combined']){
   const p=buildSmartMovementPlan({day:'2026-12-04',rotation:0,focus,durationMinutes,includeKettlebell:false})
   assert.ok(p)
   assert.equal(p.minutes,durationMinutes)
   assert.equal(seconds(p),durationMinutes*60)
   assert.ok(p.steps.every(x=>all.has(x.exerciseId)))
   assert.ok(p.exerciseIds.every(id=>!kb.has(id)))
   if(focus!=='mobility')assert.equal(p.strengthMinutes%3,0)
  }
 }
})
test('weighted modes require explicit current equipment and combined defaults can remain bodyweight only',()=>{
 assert.equal(buildSmartMovementPlan({day:'2026-12-04',rotation:0,focus:'kettlebell',durationMinutes:30,includeKettlebell:true}),null)
 assert.equal(buildSmartMovementPlan({day:'2026-12-04',rotation:0,focus:'combined',durationMinutes:30,includeKettlebell:true}),null)
 const plain=buildSmartMovementPlan({day:'2026-12-04',rotation:0,focus:'combined',durationMinutes:30,includeKettlebell:false,equipment})
 assert.ok(plain);assert.equal(plain.includeKettlebell,false);assert.ok(plain.exerciseIds.every(id=>!kb.has(id)))
 const mixed=buildSmartMovementPlan({day:'2026-12-04',rotation:0,focus:'combined',durationMinutes:30,includeKettlebell:true,equipment})
 assert.ok(mixed);assert.equal(mixed.includeKettlebell,true);assert.ok(mixed.exerciseIds.some(id=>kb.has(id)));assert.ok(mixed.exerciseIds.some(id=>!kb.has(id)))
 assert.deepEqual(mixed.kettlebellWeightsKg,[8,12])
 assert.equal('selectedWeightKg' in mixed,false,'planner exposes inventory but never auto-selects a load')
})
test('experience and explicit Swing confirmation constrain technical exercise selection',()=>{
 for(let rotation=0;rotation<16;rotation++){
  const p=buildSmartMovementPlan({day:'2026-12-04',rotation,focus:'kettlebell',durationMinutes:45,includeKettlebell:true,equipment:beginner})
  assert.ok(p);assert.ok(!p.exerciseIds.includes('kettlebell-swing'));assert.ok(!p.exerciseIds.includes('single-leg-romanian-deadlift'))
  const familiar=buildSmartMovementPlan({day:'2026-12-04',rotation,focus:'kettlebell',durationMinutes:45,includeKettlebell:true,equipment})
  assert.ok(familiar);assert.ok(!familiar.exerciseIds.includes('kettlebell-swing'))
 }
 const seen=new Set()
 for(let rotation=0;rotation<24;rotation++){
  const p=buildSmartMovementPlan({day:'2026-12-04',rotation,focus:'kettlebell',durationMinutes:45,includeKettlebell:true,equipment:advanced})
  p.exerciseIds.forEach(id=>seen.add(id))
 }
 assert.ok(seen.has('kettlebell-swing'),'confirmed experienced profile can receive Swing')
})
test('known recent exercise exposure is avoided where a safe alternative exists',()=>{
 const p=buildSmartMovementPlan({day:'2026-12-04',rotation:0,focus:'combined',durationMinutes:30,includeKettlebell:false,recentExerciseIds:['glute-bridge']})
 assert.ok(p)
 assert.ok(p.recentExerciseIds.includes('glute-bridge'))
 const hinge=p.steps.find(x=>x.part==='strength'&&x.pattern==='hinge')
 assert.ok(hinge);assert.notEqual(hinge.exerciseId,'glute-bridge')
})
