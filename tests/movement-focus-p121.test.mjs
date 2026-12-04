import test from 'node:test'
import assert from 'node:assert/strict'
import {buildMovementPlan,buildFocusedMovementPlan,MOVEMENT_FOCUSES,movementFocusKind,startMovementPlayer,tickMovementPlayer} from '../src/lib/movementSession.ts'
import {EI_EXERCISES} from '../src/lib/eiExercises.ts'
import {readFileSync} from 'node:fs'
const assets=JSON.parse(readFileSync(new URL('../src/lib/exerciseComicAssets.json',import.meta.url),'utf8'))
const byId=new Map(EI_EXERCISES.map(e=>[e.id,e]))
const studio=readFileSync(new URL('../src/pages/StrengthPage.tsx',import.meta.url),'utf8')
test('four distinct studio focuses, unchanged combined and safe kettlebell gate',()=>{
 assert.deepEqual(MOVEMENT_FOCUSES.map(x=>x.id),['stabi','mobility','kettlebell','combined'])
 assert.deepEqual(buildFocusedMovementPlan('2026-12-03',0,'combined'),buildMovementPlan('2026-12-03',0))
 assert.equal(buildFocusedMovementPlan('2026-12-03',0,'kettlebell'),null)
 assert.equal(movementFocusKind('mobility'),'mobility')
 assert.equal(movementFocusKind('stabi'),'strength')
 assert.equal(movementFocusKind('combined'),'strength')
})
test('real distinct 30 minute plans use existing local comics and exact same player',()=>{
 for(let rotation=0;rotation<12;rotation++){
  for(const mode of ['stabi','mobility','combined']){
   const p=buildFocusedMovementPlan('2026-12-03',rotation,mode)
   assert.equal(p.steps.length,30)
   assert.equal(p.steps.reduce((n,s)=>n+s.workSeconds+s.restSeconds,0),1800)
   for(const s of p.steps){assert.ok(assets[s.exerciseId]);assert.ok(byId.get(s.exerciseId))}
   if(mode==='mobility'){assert.equal(p.strengthIds.length,0);assert.ok(p.steps.every(x=>x.part!=='strength'))}
   if(mode==='stabi'){assert.equal(p.strengthIds.length,8);assert.ok(p.strengthIds.some(id=>byId.get(id).focusAreas.includes('core')));assert.notDeepEqual(p.strengthIds,buildMovementPlan('2026-12-03',rotation).strengthIds)}
   let player=startMovementPlayer(),ticks=0
   while(!player.done&&ticks<1830){player=tickMovementPlayer(player,p);ticks++}
   assert.equal(ticks,1805);assert.equal(player.done,true)
  }
 }
})

test('studio removes redundant manual completion form and keeps library compact by default',()=>{
 assert.match(studio,/const \[libraryOpen,setLibraryOpen\]=useState\(false\)/)
 assert.match(studio,/aria-expanded=\{libraryOpen\}/)
 assert.match(studio,/libraryOpen&&<div id="movement-exercise-library"/)
 assert.match(studio,/11 Übungen · Technik/)
 assert.match(studio,/Kettlebell-Mix noch gesperrt/)
 assert.match(studio,/Mit Kettlebell/)
 assert.match(studio,/MOVEMENT_DURATIONS\.map/)
 assert.match(studio,/plan\.strengthIds\.length\+' Kraftbewegungen/)
 assert.doesNotMatch(studio,/Einheit dokumentieren/)
 assert.doesNotMatch(studio,/Absolvierte Einheit speichern/)
 assert.match(studio,/saveCrossTraining/)
 assert.match(studio,/saveCompletedPlayerSession/)
 assert.match(studio,/player\.done&&<section className="ms-completion"/)
})
