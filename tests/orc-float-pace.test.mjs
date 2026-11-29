import test from 'node:test'
import assert from 'node:assert/strict'
import {exactOrcFloatOffset,individualOrcFloatGroup,isOrcFloatStep,orcFloatRange,individualOrcFloatRangeGroup} from '../src/lib/orcFloatPace.mjs'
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

const rangeEntry={number:8,sourceNotes:'Je Paar 400 m schnell + 400 m Float. Trinkpause nach Hälfte zusätzlich, nicht Ersatz der Float-Strecke; Grafik zeigt Paare. Vor Export prüfen.',individualRule:{anchor:'work_pace',offsetSecondsPerKm:0,recoveryOffsetFromWork:[20,25]}}
const rangeGroup={name:'Test',notes:'',steps:Array.from({length:12},(_,i)=>[
 {...run(),distanceMeters:400},
 {...rest(),distanceMeters:400,paceSecondsPerKm:290,notes:'Zügige Pause: 4:50–4:55 min/km'},
 ...(i===5?[{kind:'recovery',distanceMeters:null,durationSeconds:60,paceSecondsPerKm:null,notes:'Trinkpause'}]:[])
]).flat()}
test('range preview preserves all pairs and midpoint drink and requires explicit target',()=>{
 const before=structuredClone(rangeGroup)
 assert.deepEqual(orcFloatRange(rangeEntry,rangeGroup),{min:20,max:25})
 for(const x of [null,19,26,22.5])assert.equal(individualOrcFloatRangeGroup(rangeEntry,rangeGroup,330,x).group,null)
 const v=individualOrcFloatRangeGroup(rangeEntry,rangeGroup,330,23)
 assert.equal(v.error,null)
 assert.equal(v.group.steps.length,25)
 assert.equal(v.group.steps.filter(isOrcFloatStep).length,12)
 assert.equal(v.group.steps[1].paceSecondsPerKm,353)
 assert.match(v.group.steps[1].notes,/5:50–5:55.*5:53/)
 assert.deepEqual(v.group.steps[12],rangeGroup.steps[12])
 assert.deepEqual(rangeGroup,before)
})
test('inconsistent range, missing float, or moved drink cannot be adapted',()=>{
 for(const mutate of [
 s=>{s[1].notes='Zügige Pause: 4:50–5:00 min/km'},
 s=>{s.splice(1,1)},
 s=>{s.push(s.splice(12,1)[0])},
 s=>{s[12].durationSeconds=30}
 ]){
 const g=structuredClone(rangeGroup);mutate(g.steps)
 assert.equal(orcFloatRange(rangeEntry,g),null)
 }
 assert.equal(individualOrcFloatRangeGroup(rangeEntry,rangeGroup,880,20).group,null)
})
