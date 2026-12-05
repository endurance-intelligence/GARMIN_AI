import test from 'node:test'
import assert from 'node:assert/strict'
import {archiveDeadline,runReviewedArchiveSave,refreshAfterArchiveSave} from '../src/lib/archiveSaveLifecycle.mjs'
test('deadline bounds a hanging operation and aborts its signal',async()=>{
 let signal
 await assert.rejects(archiveDeadline(s=>{signal=s;return new Promise(()=>{})},5),/Zeitlimit/)
 assert.equal(signal.aborted,true)
})
test('lost archive acknowledgement reconciles the SAME identity without a duplicate',async()=>{
 const rows=new Map(),phases=[]
 const request={id:'synthetic-uuid',workout:'frozen'}
 let original=0,calls=0
 const save=async()=>{calls++;rows.set(request.id,request.workout);if(calls===1)throw Error('lost response');return {saved:true,id:request.id}}
 await assert.rejects(runReviewedArchiveSave({phase:p=>phases.push(p),original:async()=>{original++},save}),/lost response/)
 assert.equal((await runReviewedArchiveSave({phase:p=>phases.push(p),save})).id,request.id)
 assert.equal(rows.size,1);assert.equal(original,1)
 assert.deepEqual(phases,['Originalbild wird gespeichert …','Geprüftes Training wird gespeichert …','Geprüftes Training wird gespeichert …'])
})
test('original must be confirmed before archive write, and missing acknowledgement fails closed',async()=>{
 let writes=0
 await assert.rejects(runReviewedArchiveSave({phase:()=>{},original:async()=>{throw Error('original not confirmed')},save:async()=>{writes++;return {saved:true,id:'a'}}}))
 assert.equal(writes,0)
 await assert.rejects(runReviewedArchiveSave({phase:()=>{},save:async()=>({saved:false,id:'a'})}),/nicht bestätigt/)
})
test('confirmed save stays confirmed when refresh fails',async()=>{
 const saved=await runReviewedArchiveSave({phase:()=>{},save:async()=>({saved:true,id:'synthetic'})})
 assert.equal(await refreshAfterArchiveSave(async()=>{throw Error('offline')}),false)
 assert.equal(await refreshAfterArchiveSave(async()=>false),false)
 assert.equal(await refreshAfterArchiveSave(async()=>true),true)
 assert.equal(saved.saved,true)
})
