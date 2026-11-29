import test from 'node:test'
import assert from 'node:assert/strict'
import {individualOrcGroup,orcAdaptationBlock} from '../src/lib/orcIndividualPace.mjs'
const step=(kind,distanceMeters,durationSeconds,paceSecondsPerKm,notes='')=>({kind,distanceMeters,durationSeconds,paceSecondsPerKm,notes,endMode:'lap'})
const group={name:'Reference',notes:'Controlled efforts',steps:[
 step('run',1000,null,275),step('recovery',200,null,310),
 step('run',800,null,260),step('recovery',null,30,null,'Trinkpause'),
 step('run',null,90,250),step('recovery',null,60,null),
 step('drill',null,null,null,'Lauf-ABC')
]}
test('personal target preserves relative pace differences and all original structure',()=>{
 const original=structuredClone(group)
 const r=individualOrcGroup(group,0,330)
 assert.equal(r.error,null)
 assert.deepEqual(r.group.steps.map(s=>s.paceSecondsPerKm),[330,310,315,null,305,null,null])
 assert.deepEqual(r.group.steps.map(s=>[s.distanceMeters,s.durationSeconds,s.endMode]),group.steps.map(s=>[s.distanceMeters,s.durationSeconds,s.endMode]))
 assert.deepEqual(group,original)
 assert.notEqual(r.group,group)
})
test('optional jog pace modifies only distance-based jogging, not fixed or drink breaks',()=>{
 const r=individualOrcGroup(group,2,315,360)
 assert.equal(r.error,null)
 assert.equal(r.group.steps[0].paceSecondsPerKm,330)
 assert.equal(r.group.steps[1].paceSecondsPerKm,360)
 assert.deepEqual(r.group.steps[3],group.steps[3])
 assert.deepEqual(r.group.steps[5],group.steps[5])
 const withDrink={...group,steps:[step('run',1000,null,275),step('recovery',100,null,null,'Trinkpause')]}
 assert.equal(individualOrcGroup(withDrink,0,330,360).group,null)
})
test('missing targets, invalid anchors, conflicting time plus distance and out-of-range paces fail closed',()=>{
 assert.equal(individualOrcGroup(group,1,330).group,null)
 assert.equal(individualOrcGroup(group,0,null).group,null)
 assert.equal(individualOrcGroup(group,0,120).group,null)
 assert.equal(individualOrcGroup(group,0,901).group,null)
 const missing=structuredClone(group);missing.steps[2].paceSecondsPerKm=null
 assert.equal(individualOrcGroup(missing,0,330).group,null)
 const mixed=structuredClone(group);mixed.steps[0].durationSeconds=275
 assert.equal(individualOrcGroup(mixed,0,330).group,null)
 assert.equal(individualOrcGroup(mixed,0,275).error,null)
})

test('review flags and ambiguous trainer semantics prevent scalar adaptation without modifying originals',()=>{
 assert.ok(orcAdaptationBlock(group,true))
 assert.equal(orcAdaptationBlock(group,false),null)
 for(const notes of ['Bergintervalle','bergauf','downhill','Float','aktive Erholung','7/8×1000 m','7–8 x 1000','4:30 bis 4:40','Wettkampfvariante']){
  const original=structuredClone(group)
  original.steps[1].notes=notes
  const before=structuredClone(original)
  assert.ok(orcAdaptationBlock(original),notes)
  assert.equal(individualOrcGroup(original,0,330,360).group,null,notes)
  assert.deepEqual(original,before)
 }
})
