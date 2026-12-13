import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeIntervalsLoadModel,intervalsLoadContext,intervalsHealthModel} from '../src/lib/intervalsLoadModel.mjs'
import {recoveryRisk} from '../src/lib/recoveryRisk.mjs'
const today='2026-01-20',row=(id,ctl=20,atl=30)=>({id,ctl,atl})
test('completed days only; conflicting and nonnumeric values rejected',()=>{
 const x=normalizeIntervalsLoadModel([row('2026-01-18'),row('2026-01-18',40),row('2026-01-19'),row(today),row('2026-01-17',false),row('2026-01-16',null)],'2026-01-01',today)
 assert.deepEqual(x,[{metric_date:'2026-01-19',ctl:20,atl:30}])
})
test('personal comparison, freshness, no model-only recovery restriction',()=>{
 const rows=Array.from({length:10},(_,i)=>({metric_date:'2026-01-'+String(i+10).padStart(2,'0'),ctl:30,atl:i===9?45:30}))
 const model=intervalsLoadContext(rows,today)
 assert.equal(model.elevated,true)
 assert.equal(model.form,-15)
 assert.equal(intervalsLoadContext(rows,'2026-01-21').elevated,false)
 const history=rows.map(r=>({metric_date:r.metric_date,hrv_ms:50,resting_heart_rate:55,sleep_seconds:28800})).concat({metric_date:today,hrv_ms:50,resting_heart_rate:55,sleep_seconds:28800})
 const normal=recoveryRisk({today,history,training:{intervalsModel:model}})
 assert.equal(normal.restrict,false)
 assert.equal(normal.evidence.some(x=>x.key==='intervals-load'),false)
 history.at(-1).hrv_ms=30
 const strained=recoveryRisk({today,history,training:{intervalsModel:model}})
 assert.equal(strained.restrict,true)
 assert.equal(strained.evidence.some(x=>x.key==='intervals-load'),true)
})

test('Health reuses dated model values, never a guessed zero or current-day sensor value',()=>{
 const rows=Array.from({length:10},(_,i)=>({metric_date:'2026-01-'+String(i+10).padStart(2,'0'),ctl:30,atl:45}))
 const model=intervalsLoadContext(rows,today)
 assert.deepEqual(intervalsHealthModel({intervalsModel:model},today),{asOf:'2026-01-19',ctl:30,atl:45,form:-15,fresh:true})
 assert.equal(intervalsHealthModel({intervalsModel:model},'2026-01-21').fresh,false)
 for(const bad of [{source:'unknown'},{asOf:today},{asOf:'2025-12-01'},{ctl:null},{atl:'45'},{form:15}]){
  assert.equal(intervalsHealthModel({intervalsModel:{...model,...bad}},today),null)
 }
 assert.equal(intervalsHealthModel({},today),null)
 assert.equal(intervalsHealthModel(null,today),null)
 assert.equal(intervalsHealthModel({intervalsModel:model},'invalid'),null)
})
