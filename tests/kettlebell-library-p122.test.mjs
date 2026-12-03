import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {EI_EXERCISES,KETTLEBELL_EXERCISES,kettlebellDoseLabel} from '../src/lib/eiExercises.ts'
import {buildMovementPlan,buildFocusedMovementPlan} from '../src/lib/movementSession.ts'
const mapping=JSON.parse(readFileSync(new URL('../src/lib/exerciseComicAssets.json',import.meta.url),'utf8'))
const expected=[["goblet-squat",3,10,12,"reps"],["kettlebell-deadlift",3,10,12,"reps"],["kettlebell-swing",3,12,15,"reps"],["single-leg-romanian-deadlift",3,8,8,"reps","side"],["suitcase-carry",3,30,30,"seconds","side"],["farmer-carry",3,30,45,"seconds"],["kettlebell-reverse-lunge",3,8,8,"reps","side"],["kettlebell-split-squat",3,8,8,"reps","side"],["kettlebell-single-arm-row",3,10,10,"reps","side"],["kettlebell-halo",2,8,8,"reps","direction"],["half-kneeling-press",3,8,8,"reps","side"],["kettlebell-around-the-world",2,10,10,"reps","direction"]]
test('exactly 12 canonical kettlebell definitions with requested reference doses',()=>{
 assert.equal(KETTLEBELL_EXERCISES.length,12)
 assert.equal(new Set(EI_EXERCISES.map(e=>e.id)).size,EI_EXERCISES.length)
 for(const [id,sets,min,max,unit,per] of expected){
  const e=KETTLEBELL_EXERCISES.find(x=>x.id===id)
  assert.ok(e,id);const d=e.kettlebellDose
  assert.deepEqual([d.sets,d.min,d.max,d.unit,d.per],[sets,min,max,unit,per])
  assert.deepEqual(e.equipment,['kettlebell'])
  assert.ok(e.steps.length>=3&&e.cues.length>=3&&e.mistakes.length>=3&&e.easier&&e.harder)
  assert.ok(kettlebellDoseLabel(e).includes('×'))
 }
 assert.equal(KETTLEBELL_EXERCISES.find(x=>x.id==='farmer-carry').kettlebellDose.bells,2)
 assert.equal(KETTLEBELL_EXERCISES.find(x=>x.id==='kettlebell-swing').kettlebellDose.techniqueRequired,true)
 assert.equal(EI_EXERCISES.find(x=>x.id==='reverse-lunge').kettlebellDose,undefined)
})
test('twelve distinct offline vector guides, explicit correct IDs, no external art',()=>{
 const hashes=[]
 for(const e of KETTLEBELL_EXERCISES){
  assert.equal(mapping[e.id],'/exercise-comics/'+e.id+'.svg')
  const s=readFileSync(new URL('../public'+mapping[e.id],import.meta.url),'utf8')
  assert.match(s,/01 START/);assert.match(s,/02 BEWEGUNG/);assert.ok(s.includes(e.name))
  assert.match(s,/class="kettlebell"/);assert.doesNotMatch(s,/<image|<script|https?:\/\/[^" ]+\.(png|webp|jpg)/i)
  hashes.push(createHash('sha256').update(s).digest('hex'))
 }
 assert.equal(new Set(hashes).size,12)
})
test('bodyweight plans unchanged; weighted player requires future equipment confirmation',()=>{
 const ids=new Set(KETTLEBELL_EXERCISES.map(e=>e.id))
 for(let i=0;i<12;i++){
  for(const f of ['stabi','mobility','combined']){
   const p=buildFocusedMovementPlan('2026-12-03',i,f)
   assert.ok(p.exerciseIds.every(id=>!ids.has(id)))
  }
 }
 assert.equal(buildFocusedMovementPlan('2026-12-03',0,'kettlebell'),null)
 assert.equal(buildMovementPlan('2026-12-03').minutes,30)
})
