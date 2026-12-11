import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveArchivePhotoSource} from '../src/lib/archiveOriginalPhoto.mjs'
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const hash='a'.repeat(64), source={id:id(1),title:'Fixture – 2 × 10 × 200 m',source_sha256:hash}
const base={id:id(2),client_request_id:source.id,title:source.title,source_kind:'trainer_photo',source_image_sha256:hash}
const legacy={...base,id:id(3),source_kind:'orc_reference',client_request_id:id(9)}
const variant={...base,id:id(4),source_kind:'manual',source_image_sha256:null,title:'Renamed version',version_of_archive_id:base.id}
const resolve=(record,records=[base],sources=[source])=>resolveArchivePhotoSource(record,async k=>records.find(r=>r.id===k)||null,async k=>sources.find(r=>r.id===k)||null,async h=>sources.filter(r=>r.source_sha256===h).slice(0,2))
test('confirmed source identity and explicit parent chain survive rename without guessing',async()=>{
 assert.deepEqual(await resolve(base),source)
 assert.deepEqual(await resolve(variant),source)
 assert.deepEqual(await resolve({...variant,id:id(5),version_of_archive_id:variant.id},[base,variant]),source)
 assert.equal(await resolve({...base,source_image_sha256:'b'.repeat(64)}),null)
 assert.equal(await resolve({...base,client_request_id:id(8)}),null)
})
test('legacy ORC original requires one hash and compatible title; ambiguous or unrelated private rows stay unavailable',async()=>{
 assert.deepEqual(await resolve(legacy),source)
 assert.equal(await resolve(legacy,[base],[source,{...source,id:id(6)}]),null)
 assert.equal(await resolve({...legacy,title:'Unrelated'}),null)
 assert.equal(await resolve({...legacy,source_kind:'manual'}),null)
 assert.equal(await resolve({...variant,version_of_archive_id:id(9)}),null)
 assert.equal(await resolve({...variant,version_of_archive_id:variant.id},[variant]),null)
})
test('provider/read errors propagate rather than being presented as a missing original',async()=>{
 await assert.rejects(resolveArchivePhotoSource(base,async()=>null,async()=>{throw Error('unavailable')},async()=>[]),/unavailable/)
})
