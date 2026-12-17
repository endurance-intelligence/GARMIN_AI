import test from 'node:test'
import assert from 'node:assert/strict'
import {KETTLEBELL_EXERCISES} from '../src/lib/eiExercises.ts'
import {buildSmartMovementPlan,startPlannedMovementSession,tickPlannedMovementSession,advancePlannedMovementSession} from '../src/lib/movementSession.ts'

const config={day:'2026-01-05',rotation:0,focus:'kettlebell',durationMinutes:30,includeKettlebell:true,
 equipment:{kettlebellWeightsKg:[8,12],kettlebellCount:1,kettlebellExperience:'beginner',kettlebellSwingConfirmed:false}}
const isWork=s=>!s.player.prestart&&!s.player.rest&&!s.player.sideChange&&!s.player.done
const weighted=new Set(KETTLEBELL_EXERCISES.map(e=>e.id))

test('30-minute weighted timer plays exactly 4 mobility + 24 weighted + 2 mobility slots',()=>{
 const plan=buildSmartMovementPlan(config)
 assert.ok(plan)
 const expected=plan.steps.filter(s=>s.part==='strength').map(s=>s.exerciseId)
 assert.equal(expected.length,24)
 assert.ok(expected.every(id=>weighted.has(id)))
 let session=startPlannedMovementSession(plan),first=null,seen=new Map()
 for(let seconds=0;!session.player.done&&seconds<1810;seconds++){
  session=tickPlannedMovementSession(session)
  assert.equal(session.plan,plan)
  const step=session.plan.steps[session.player.index]
  if(isWork(session)&&step.part==='strength'){
   if(first===null)first=seconds+1
   seen.set(session.player.index,step.exerciseId)
  }
 }
 assert.equal(first,245)
 assert.equal(session.player.done,true)
 assert.deepEqual([...seen.values()],expected)
})

test('manual next phase keeps the exact started preview after equipment becomes unavailable',()=>{
 const plan=buildSmartMovementPlan(config)
 const session0=startPlannedMovementSession(plan)
 // The next preview may become unstartable after a failed equipment refresh.
 assert.equal(buildSmartMovementPlan({...config,equipment:null}),null)
 const unweighted=buildSmartMovementPlan({...config,focus:'combined',includeKettlebell:false,equipment:null})
 assert.ok(!unweighted.exerciseIds.some(id=>weighted.has(id)))
 let session=session0,seen=new Map()
 for(let i=0;i<160&&!session.player.done;i++){
  session=advancePlannedMovementSession(session)
  assert.equal(session.plan,plan)
  assert.deepEqual(session.plan.kettlebellWeightsKg,[8,12])
  const step=session.plan.steps[session.player.index]
  if(isWork(session)&&step.part==='strength')seen.set(session.player.index,step.exerciseId)
 }
 assert.equal(session.player.done,true)
 assert.deepEqual([...seen.values()],plan.steps.filter(s=>s.part==='strength').map(s=>s.exerciseId))
 assert.equal(seen.size,24)
})

test('a started combined or mobility session remains independent of future selection',()=>{
 for(const focus of ['combined','mobility','stabi']){
  const plan=buildSmartMovementPlan({...config,focus,includeKettlebell:focus==='combined'})
  let session=startPlannedMovementSession(plan)
  const future=buildSmartMovementPlan({...config,rotation:9})
  assert.notEqual(future,session.plan)
  for(let i=0;!session.player.done&&i<160;i++)session=advancePlannedMovementSession(session)
  assert.equal(session.player.done,true)
  assert.equal(session.plan,plan)
  assert.equal(session.plan.focus,focus)
 }
})
