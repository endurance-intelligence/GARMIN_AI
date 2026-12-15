import {test} from 'node:test'
import assert from 'node:assert/strict'
import {planRacePassages} from '../src/lib/racePassages.mjs'

test('explicit route passages model cumulative travel and unique stop time, including a repeated POI',()=>{
 const plan=planRacePassages({distanceKm:60,movingMinutes:360,passages:[
  {id:'return',name:'Water',distanceKm:45,pauseMinutes:5},
  {id:'out',name:'Water',distanceKm:15,pauseMinutes:10},
  {id:'turn',name:'Turnaround',distanceKm:30,pauseMinutes:20}
 ]})
 assert.equal(plan.status,'ready')
 assert.equal(plan.planOnly,true)
 assert.equal(plan.method,'uniform-moving-pace')
 assert.deepEqual(plan.passages.map(p=>[p.id,p.arrivalMinutes,p.departureMinutes]),[
  ['out',90,100],['turn',190,210],['return',300,305]
 ])
 assert.equal(plan.totalMinutes,395)
 assert.equal(plan.finish.arrivalMinutes,395)
 assert.equal(plan.pauseMinutes,35)
})

test('no passage is invented for an empty route and moving time alone is not measured data',()=>{
 const plan=planRacePassages({distanceKm:50,movingMinutes:300})
 assert.equal(plan.status,'ready')
 assert.deepEqual(plan.passages,[])
 assert.equal(plan.finish.arrivalMinutes,300)
 assert.equal(plan.planOnly,true)
})

test('missing distance or movement basis is explicitly unknown, not zero',()=>{
 for(const movingMinutes of [null,undefined,NaN,0,'60']){
  const plan=planRacePassages({distanceKm:50,movingMinutes})
  assert.equal(plan.status,'missing')
  assert.equal(plan.finish,null)
 }
})

test('rejects ambiguous duplicate identities, duplicate positions, out-of-course and invalid pauses',()=>{
 const p={id:'a',name:'Water',distanceKm:10,pauseMinutes:5}
 const cases=[
  [p,{...p,distanceKm:20}],
  [p,{...p,id:'b'}],
  [{...p,distanceKm:50}],
  [{...p,distanceKm:0}],
  [{...p,pauseMinutes:null}],
  [{...p,pauseMinutes:-1}],
  [{...p,id:'../unsafe'}],
  [{...p,name:' '}]
 ]
 for(const passages of cases){
  const plan=planRacePassages({distanceKm:50,movingMinutes:300,passages})
  assert.equal(plan.status,'invalid')
  assert.equal(plan.finish,null)
  assert.deepEqual(plan.passages,[])
 }
})

test('uses unrounded cumulative time and handles a final partial segment',()=>{
 const plan=planRacePassages({distanceKm:13,movingMinutes:87.3,passages:[
  {id:'a',name:'A',distanceKm:5,pauseMinutes:1.2},
  {id:'b',name:'B',distanceKm:10,pauseMinutes:2.4}
 ]})
 assert.equal(plan.totalMinutes,90.9)
 assert.equal(plan.finish.legDistanceKm,3)
 assert.equal(plan.finish.arrivalMinutes,90.9)
})
