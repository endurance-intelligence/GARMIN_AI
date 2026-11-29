import test from 'node:test'
import assert from 'node:assert/strict'
import {exactOrcFloatOffset,individualOrcFloatGroup,isOrcFloatStep} from '../src/lib/orcFloatPace.mjs'
const entry={number:20,sourceNotes:'Wettkampfläufer maximal 3 Wiederholungen; Float zwischen Intervallen.',individualRule:{anchor:'threshold',recoveryOffsetFromWork:[25,25]}}
const run=()=>({kind:'run',distanceMeters:1600,durationSeconds:null,paceSecondsPerKm:270,notes:'',endMode:'lap'})
const rest=()=>({kind:'recovery',distanceMeters:400,durationSeconds:null,paceSecondsPerKm:295,notes:'Aktive Pause',endMode:'lap'})
const group={name:'Wolf',notes:'4–5 Wiederholungen laut Vorlage; obere Grenze als Beispiel.',steps:[run(),rest(),run(),rest(),run()]}
test('explicit variant keeps 25-second float offset, preserves source and finish',()=>{
 const before=structuredClone(group)
 assert.equal(exactOrcFloatOffset(entry,group),null)
 assert.equal(exactOrcFloatOffset(entry,group,true),25)
 const v=individualOrcFloatGroup(entry,group,330,true)
 assert.equal(v.error,null)
 assert.deepEqual(v.group.steps.map(s=>s.paceSecondsPerKm),[330,355,330,355,330])
 assert.deepEqual(v.group.steps.map(s=>s.distanceMeters),[1600,400,1600,400,1600])
 assert.deepEqual(group,before)
 assert.equal(isOrcFloatStep(rest()),true)
 assert.equal(isOrcFloatStep({...rest(),notes:'Trinkpause'}),false)
})
test('30-second float contract preserves 200-meter rests',()=>{
 const e={number:22,sourceNotes:'',individualRule:{anchor:'threshold',recoveryOffsetFromWork:[30,30]}}
 const g={name:'Test',notes:'',steps:Array.from({length:5},(_,i)=>[{...run(),distanceMeters:800},...(i===4?[]:[{...rest(),distanceMeters:200,paceSecondsPerKm:300}])]).flat()}
 assert.equal(exactOrcFloatOffset(e,g),30)
 const v=individualOrcFloatGroup(e,g,320)
 assert.equal(v.group.steps[1].paceSecondsPerKm,350)
 assert.equal(v.group.steps[1].distanceMeters,200)
})
test('ranges, unknown rules, changed original, extra drink, timed rests and invalid pace fail closed',()=>{
 for(const e of [{...entry,number:8},{...entry,individualRule:{anchor:'threshold',recoveryOffsetFromWork:[20,25]}},{...entry,sourceNotes:'different'}])assert.equal(exactOrcFloatOffset(e,group,true),null)
 for(const change of [s=>{s[1].paceSecondsPerKm=296},s=>{s[1].notes='Trinkpause'},s=>{s[1].durationSeconds=60},s=>{s.push(rest())},s=>{s[2].notes='Bergauf'}]){
  const g=structuredClone(group);change(g.steps)
  assert.equal(exactOrcFloatOffset(entry,g,true),null)
 }
 assert.equal(individualOrcFloatGroup(entry,group,890,true).group,null)
 assert.equal(individualOrcFloatGroup(entry,group,null,true).group,null)
})
