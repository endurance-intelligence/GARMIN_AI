import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {EI_EXERCISES,KETTLEBELL_EXERCISES,kettlebellDoseLabel} from '../src/lib/eiExercises.ts'
import {buildMovementPlan,buildFocusedMovementPlan} from '../src/lib/movementSession.ts'
const mapping=JSON.parse(readFileSync(new URL('../src/lib/exerciseComicAssets.json',import.meta.url),'utf8'))
const expected=[["goblet-squat",3,10,12,"reps"],["kettlebell-deadlift",3,10,12,"reps"],["kettlebell-swing",3,12,15,"reps"],["single-leg-romanian-deadlift",3,8,8,"reps","side"],["suitcase-carry",3,30,30,"seconds","side"],["farmer-carry",3,30,45,"seconds"],["kettlebell-reverse-lunge",3,8,8,"reps","side"],["kettlebell-split-squat",3,8,8,"reps","side"],["kettlebell-single-arm-row",3,10,10,"reps","side"],["kettlebell-halo",2,8,8,"reps","direction"],["half-kneeling-press",3,8,8,"reps","side"],["kettlebell-around-the-world",2,10,10,"reps","direction"]]
const approvedPremium=['goblet-squat','kettlebell-deadlift','kettlebell-swing','single-leg-romanian-deadlift','suitcase-carry','kettlebell-reverse-lunge','kettlebell-split-squat','kettlebell-single-arm-row','kettlebell-halo']
const pendingPremium=['farmer-carry','half-kneeling-press','kettlebell-around-the-world']
const allKettlebellIds=expected.map(([id])=>id)
function webpDimensions(b){
 assert.equal(b.toString('ascii',0,4),'RIFF')
 assert.equal(b.toString('ascii',8,12),'WEBP')
 const vp8=b.indexOf(Buffer.from('VP8 '))
 assert.ok(vp8>=0,'lossy VP8 WebP chunk expected')
 const p=vp8+8
 assert.equal(b[p+3],0x9d);assert.equal(b[p+4],0x01);assert.equal(b[p+5],0x2a)
 return [b.readUInt16LE(p+6)&0x3fff,b.readUInt16LE(p+8)&0x3fff]
}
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
test('nine approved premium WebPs are exact local 840x1050 assets; three remain intentionally missing',()=>{
 for(const id of approvedPremium){
  assert.equal(mapping[id],'/exercise-comics/'+id+'.webp')
  const p=new URL('../public'+mapping[id],import.meta.url)
  const b=readFileSync(p)
  assert.ok(b.length>10000,id)
  assert.deepEqual(webpDimensions(b),[840,1050],id)
 }
 for(const id of pendingPremium)assert.equal(mapping[id],undefined,id)
 for(const id of allKettlebellIds){
  const svg=new URL('../public/exercise-comics/'+id+'.svg',import.meta.url)
  assert.equal(existsSync(svg),false,id+' legacy SVG must be removed')
 }
})
test('Kettlebell premium cards never fall back to retired SVGs; non-Kettlebell fallback remains',()=>{
 const component=readFileSync(new URL('../src/components/ExerciseComic.tsx',import.meta.url),'utf8')
 assert.match(component,/KETTLEBELL_IDS/)
 assert.match(component,/!KETTLEBELL_IDS\.has\(id\)/)
 assert.match(component,/exercise-comics\/['"]?\+id\+['"]?\.svg/)
 assert.match(component,/Illustration noch nicht verfügbar/)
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