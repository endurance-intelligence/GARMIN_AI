import test from 'node:test'
import assert from 'node:assert/strict'
import {partialFitAlignment} from '../src/lib/partialFitAlignment.mjs'
const run=distanceMeters=>({kind:'run',endMode:'distance',distanceMeters})
const rest=(durationSeconds,pauseRole)=>({kind:'recovery',endMode:'time',durationSeconds,pauseRole})
const snapshot={warmup:{endMode:'time',durationSeconds:600},cooldown:{endMode:'time',durationSeconds:300},group:{steps:[run(300),rest(60,'jog'),run(300),rest(30,'drink'),run(500)]}}
function fixture(parts){
 let t=Date.parse('2025-02-01T10:00:00Z')
 const laps=parts.map(([intensity,distanceM,movingS,elapsedS=movingS],i)=>{const start=t;t+=elapsedS*1000;return {index:i+1,intensity,distanceM,movingS,elapsedS,start,end:t,avgHr:140}})
 return {laps,activity:{distanceM:laps.reduce((s,l)=>s+l.distanceM,0),durationS:laps.reduce((s,l)=>s+l.movingS,0)}}
}
test('missing repetition leaves competing identical laps unassigned; unique later pause and effort remain visible',()=>{
 const f=fixture([['warmup',1000,600],['active',300,90],['rest',0,30,43],['active',500,150],['cooldown',500,300]])
 const r=partialFitAlignment(snapshot,f.laps,f.activity)
 assert.equal(r.status,'partial');assert.equal(r.observedEfforts,2);assert.equal(r.plannedEfforts,3)
 assert.equal(r.rows[1].step,null);assert.equal(r.rows[2].plannedRole,'drink')
 assert.equal(r.rows[2].timerStoppedS,13);assert.equal(r.rows[3].plannedRole,'effort');assert.equal(r.rows[3].step,6)
 assert.match(r.reason,/weder Stillstand noch Trinken/)
})
test('extra lap does not shift uniquely anchored steps and no inferred open drink',()=>{
 const f=fixture([['warmup',1000,600],['active',300,90],['recovery',150,60],['active',300,90],['rest',0,20],['rest',0,30],['active',500,150],['cooldown',500,300]])
 const r=partialFitAlignment(snapshot,f.laps,f.activity);assert.equal(r.rows[4].step,null);assert.equal(r.rows[5].plannedRole,'drink')
 const open=structuredClone(snapshot);open.group.steps[3].endMode='lap';open.group.steps[3].durationSeconds=null
 assert.equal(partialFitAlignment(open,f.laps,f.activity).rows[5].plannedRole,null)
})
test('bad distance, time, order or invalid original evidence is not aligned',()=>{
 const f=fixture([['warmup',1000,600],['active',300,90],['cooldown',500,300]])
 assert.equal(partialFitAlignment(snapshot,f.laps,{...f.activity,distanceM:5}),null)
 const wrong=structuredClone(f.laps);wrong[1].start+=90000
 assert.equal(partialFitAlignment(snapshot,wrong,f.activity),null)
})

test('explicit rest is not matched to recovery intensity even at the exact planned time',()=>{
 const f=fixture([['warmup',1000,600],['active',300,90],['recovery',0,30,43],['active',500,150],['cooldown',500,300]])
 assert.equal(partialFitAlignment(snapshot,f.laps,f.activity).rows[2].step,null)
})
