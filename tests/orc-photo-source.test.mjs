import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {prepareOrcPhotoSource,saveOrcPhotoSource} from '../src/lib/orcPhotoSource.mjs'
import {validateOrcSource} from '../src/lib/orcSource.mjs'
const bytes=Buffer.from([137,80,78,71,13,10,26,10,1,2,3])
const photo=new Blob([bytes],{type:'image/png'})
const expectedHash=createHash('sha256').update(bytes).digest('hex')
const workout={version:1,title:'Synthetic ORC',trainer:'',sourceLabel:'',warmup:{distanceMeters:null,durationSeconds:null,notes:''},cooldown:{distanceMeters:null,durationSeconds:null,notes:''},groups:['A','B'].map((name,i)=>({name,notes:'',steps:[{kind:'run',distanceMeters:1000,durationSeconds:null,paceSecondsPerKm:275+i*30,notes:''},{kind:'recovery',distanceMeters:null,durationSeconds:30,paceSecondsPerKm:null,notes:'Trinkpause'}]}))}
const input={id:'00000000-0000-4000-8000-000000000001',workout,photo,expectedHash}
test('photo source preserves original bytes, every group and review flag',async()=>{
 const p=await prepareOrcPhotoSource(input)
 assert.equal(p.action,'orc_import')
 const row=await validateOrcSource(p.entry,p.image)
 assert.deepEqual(row.source_entry.workout,workout)
 assert.deepEqual(Buffer.from(row.image_base64,'base64'),bytes)
 assert.equal(row.review_required,true)
 assert.deepEqual(await prepareOrcPhotoSource(input),p)
 const second=await prepareOrcPhotoSource({...input,id:'00000000-0000-4000-8000-000000000002'})
 assert.notEqual(second.entry.id,p.entry.id)
})
test('invalid original and unacknowledged saves fail closed',async()=>{
 let calls=0
 const send=async()=>{calls++;return {saved:true,id:input.id}}
 await assert.rejects(saveOrcPhotoSource({...input,expectedHash:'0'.repeat(64)},send))
 await assert.rejects(saveOrcPhotoSource({...input,photo:new Blob([bytes],{type:'text/plain'})},send))
 await assert.rejects(saveOrcPhotoSource({...input,workout:{...workout,groups:[]}},send))
 assert.equal(calls,0)
 await assert.rejects(saveOrcPhotoSource(input,async()=>({saved:true,id:'other'})))
 assert.equal((await saveOrcPhotoSource(input,send)).id,input.id)
 assert.equal(calls,1)
})
