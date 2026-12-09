import test from 'node:test'
import assert from 'node:assert/strict'
import {provisionBodyBatteryMax} from '../src/lib/intervalsWellnessSetup.mjs'
const existing={type:'INPUT_FIELD',visibility:'PRIVATE',content:{code:'BodyBatteryMax',type:'numeric'}}
test('only missing body battery definition, private, no duplicate, readback',async()=>{
 const calls=[];let verified=0
 const request=async(method,body)=>{calls.push({method,body});return method==='GET'?(calls.length===1?[]:[existing]):null}
 assert.equal(await provisionBodyBatteryMax(request,async()=>{verified++}),'created')
 assert.deepEqual(calls.map(x=>x.method),['GET','POST','GET'])
 assert.equal(calls[1].body.visibility,'PRIVATE')
 assert.deepEqual(calls[1].body.content,{code:'BodyBatteryMax',name:'Body Battery Max',type:'numeric'})
 assert.equal(verified,2)
})
test('existing definition never overwritten and no duplicate on ambiguous or incompatible response',async()=>{
 assert.equal(await provisionBodyBatteryMax(async method=>{assert.equal(method,'GET');return [existing]},async()=>assert.fail()),'existing')
 for(const list of [[existing,existing],[{...existing,content:{code:'BodyBatteryMax',type:'text'}}],null]){
  await assert.rejects(provisionBodyBatteryMax(async method=>{assert.equal(method,'GET');return list},async()=>assert.fail()))
 }
})
test('uncertain write is not retried, owner check prevents write',async()=>{
 let posts=0
 await assert.rejects(provisionBodyBatteryMax(async method=>{if(method==='GET')return [];posts++;throw Error('timeout')},async()=>{}))
 assert.equal(posts,1)
 await assert.rejects(provisionBodyBatteryMax(async method=>{assert.equal(method,'GET');return []},async()=>{throw Error('connection changed')}))
})
