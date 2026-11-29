import test from 'node:test'
import assert from 'node:assert/strict'
import {orcRepeatVariants} from '../src/lib/orcRepeatVariants.mjs'
const run=(d=800,p=300)=>({kind:'run',distanceMeters:d,durationSeconds:null,paceSecondsPerKm:p,notes:'',endMode:'lap'})
const rest=(notes='Locker traben',p=null,d=200)=>({kind:'recovery',distanceMeters:d,durationSeconds:null,paceSecondsPerKm:p,notes,endMode:'lap'})
const group=(runs,notes='',recovery=rest(),name='Wolf')=>({name,notes,steps:runs.flatMap((s,i)=>i===runs.length-1?[s]:[s,structuredClone(recovery)])})
const count=g=>g.steps.filter(s=>s.kind==='run').length
test('two independent block counts preserve order, recoveries and immutable source',()=>{
 const g=group([...Array.from({length:4},()=>run(600)),...Array.from({length:5},()=>run(400))],'Tiger: 3–4 × 600 + 4–5 × 400; hier obere Grenze.',rest(),'Tiger')
 const before=structuredClone(g),v=orcRepeatVariants({number:18},g)
 assert.equal(v.length,4)
 const selected=v.find(x=>x.id==='blocks-3-4').group
 assert.deepEqual(selected.steps.filter(s=>s.kind==='run').map(s=>s.distanceMeters),[600,600,600,400,400,400,400])
 assert.equal(selected.steps.length,13)
 assert.equal(selected.steps.at(-1).kind,'run')
 assert.deepEqual(g,before)
})
test('race cap retains exact float pace and does not append final recovery',()=>{
 const g=group(Array.from({length:5},()=>run(1600,270)),'4–5 Wiederholungen laut Vorlage; obere Grenze als Beispiel.',rest('Aktive Pause',295,400))
 const v=orcRepeatVariants({number:20,sourceNotes:'Wettkampfläufer maximal 3 Wiederholungen; Float zwischen Intervallen.'},g)
 assert.deepEqual(v.map(x=>count(x.group)),[4,5,3])
 assert.deepEqual(v[2].group.steps.filter(s=>s.kind==='recovery').map(s=>s.paceSecondsPerKm),[295,295])
 assert.equal(v[2].group.steps.at(-1).kind,'run')
})
test('varying effort pace follows original ordered cycle; no scalar reinterpretation',()=>{
 const g=group(Array.from({length:8},(_,i)=>run(1000,[260,250,270][i%3])),'',rest('200 m Trabpause'))
 const v=orcRepeatVariants({number:23,sourceNotes:'Wolf/Tiger 7–8 (hier 8), Wettkampfläufer 4.'},g)
 assert.deepEqual(v.map(x=>count(x.group)),[7,8,4])
 assert.deepEqual(v[2].group.steps.filter(s=>s.kind==='run').map(s=>s.paceSecondsPerKm),[260,250,270,260])
})
test('standard 6–8 and 5–6 options preserve exact original step data',()=>{
 const g=group(Array.from({length:8},()=>run()),'Standard: insgesamt 6–8 × 800, hier 8.')
 assert.deepEqual(orcRepeatVariants({number:26},g).map(x=>count(x.group)),[6,7,8])
 const f=group(Array.from({length:6},()=>run()),'5–6 Wiederholungen laut Vorlage; obere Grenze als Beispiel.',rest('Aktive Pause',330))
 assert.deepEqual(orcRepeatVariants({number:22},f).map(x=>count(x.group)),[5,6])
})
test('unknown metadata, changed step structure, extra drinks and unequal rests fail closed',()=>{
 const g=group(Array.from({length:8},()=>run()),'Standard: insgesamt 6–8 × 800, hier 8.')
 assert.deepEqual(orcRepeatVariants({number:99},g),[])
 assert.deepEqual(orcRepeatVariants({number:26},{...g,notes:'different'}),[])
 for(const change of [s=>{s[1].notes='Trinkpause'},s=>{s[3].distanceMeters=300},s=>{s[0].durationSeconds=240},s=>{s.pop()}]){
  const copy=structuredClone(g);change(copy.steps)
  assert.deepEqual(orcRepeatVariants({number:26},copy),[])
 }
})
