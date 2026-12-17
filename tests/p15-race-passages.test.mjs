import {test} from 'node:test'
import assert from 'node:assert/strict'
import {planRacePassages} from '../src/lib/racePassages.mjs'
import {buildRaceExecution} from '../src/lib/raceExecution.mjs'
import {buildAidPlan} from '../src/lib/raceAidPlan.mjs'
import {buildRunnerFocus} from '../src/lib/raceRunnerFocus.mjs'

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

const lapInput={distanceKm:13,courseMode:'laps',loopKm:5,movingMinutes:30,
 regularPauseMinutes:3,longStopEvery:2,longStopMinutes:10,paceSeconds:null,
 targetHours:2,carbsGPerHour:60,fluidMlPerHour:500,sodiumMgPerHour:600}
const stop=(id,distanceKm,pauseMinutes)=>({id,name:'Synthetic stop',distanceKm,pauseMinutes})

test('race execution adds interior passage and replaces a boundary pause including its long component',()=>{
 const data=buildRaceExecution({...lapInput,passages:[stop('in',2,5),stop('boundary',10,7)]})
 assert.equal(data.status,'ready')
 assert.equal(data.estimate.movingMinutes,78)
 // Old regular pause at km 5 survives, old 13-minute pause at km 10 is replaced.
 assert.equal(data.estimate.breakMinutes,15)
 assert.equal(data.estimate.extraStops,0)
 assert.equal(data.estimate.totalMinutes,93)
 assert.equal(data.target.remaining,27)
 assert.equal(data.nutrition.carbsG,93)
 assert.equal(data.nutrition.fluidMl,775)
 assert.equal(data.nutrition.sodiumMg,930)
 assert.deepEqual(data.checkpoints.map(c=>[c.index,c.distanceKm,c.arrivalMinutes,c.departureMinutes]),[
  [1,5,35,38],[2,10,68,75],[3,13,93,93]
 ])
 assert.deepEqual(data.passagePlan.passages.map(p=>[p.id,p.arrivalMinutes,p.departureMinutes,p.replacesLapIndex]),[
  ['in',12,17,null],['boundary',68,75,2]
 ])
 assert.equal(data.passagePlan.finish.arrivalMinutes,93)
})

test('point-to-point execution includes confirmed passages in the finish time without inventing rounds',()=>{
 const data=buildRaceExecution({...lapInput,courseMode:'point_to_point',distanceKm:20,
  paceSeconds:360,passages:[stop('a',5,4),stop('b',15,6)]})
 assert.equal(data.estimate.totalMinutes,130)
 assert.equal(data.estimate.rounds,null)
 assert.equal(data.target.remaining,-10)
 assert.equal(data.nutrition.carbsG,130)
 assert.equal(data.checkpoints.length,1)
 assert.equal(data.checkpoints[0].arrivalMinutes,130)
 assert.equal(data.checkpoints[0].finish,true)
 assert.deepEqual(data.passagePlan.passages.map(p=>p.arrivalMinutes),[30,94])
})

test('empty explicit list preserves the legacy race execution contract',()=>{
 assert.deepEqual(buildRaceExecution({...lapInput,passages:[]}),buildRaceExecution(lapInput))
})

test('invalid supplied passages never silently fall back to a legacy estimate',()=>{
 for(const passages of [null,[stop('invalid',13,10)],[stop('a',5,1),stop('b',5,3)]]){
  const data=buildRaceExecution({...lapInput,passages})
  assert.equal(data.status,'missing')
  assert.equal(data.estimate,null)
  assert.equal(data.target,null)
  assert.equal(data.nutrition,null)
  assert.deepEqual(data.checkpoints,[])
 }
})

test('individual boundary prevents counting a generic or stale station portion',()=>{
 const data=buildRaceExecution({...lapInput,passages:[stop('explicit',10,7)]})
 assert.equal(data.checkpoints[1].passageId,'explicit')
 const settings={aid_confirmed:true,aid_every_laps:1,aid_drink_mix:'160',
  aid_drink_ml_per_stop:500,aid_food_carbs_g_per_stop:20,aid_food_name:'Synthetic food',aid_custom_carbs_g_per_500:0}
 const aid=buildAidPlan({checkpoints:data.checkpoints,settings})
 assert.equal(aid.status,'ready')
 assert.deepEqual(aid.events.map(e=>e.round),[1])
 assert.equal(aid.totalCarbsG,60)
 const stale={...aid.events[0],round:2,foodName:'Old station food'}
 const focus=buildRunnerFocus({checkpoints:data.checkpoints,completed:1,gelEvents:[],aidEvents:[stale]})
 assert.equal(focus.nextAid,null)
 assert.equal(focus.meal.foodConfirmed,false)
 assert.equal(focus.meal.plannedFoodCarbsG,0)
 assert.equal(focus.meal.plannedDrinkCarbsG,0)
 assert.equal(focus.meal.foodAvailableAtEvent,false)
})
