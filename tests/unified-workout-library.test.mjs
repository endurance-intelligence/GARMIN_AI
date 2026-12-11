import test from 'node:test'
import assert from 'node:assert/strict'
import {unifiedLibraryItems,libraryItemMatches} from '../src/lib/unifiedWorkoutLibrary.mjs'
const originalHash='c'.repeat(64),source={id:'s1',title:'Extensiv & zügig – 1000 m + 200 m',source_sha256:originalHash}
const row={id:'a1',title:'Extensiv & zügig - 1000 m + 200 m',source_kind:'orc_reference',source_image_sha256:originalHash,coach_name:'ORC',source_label:'Trainer',workout:{groups:[{name:'Wolf'}]}}
test('unique legacy ORC fingerprint plus compatible title groups without modifying either record',()=>{
 const items=unifiedLibraryItems([source],[row])
 assert.equal(items.length,1)
 assert.equal(items[0].source,source)
 assert.deepEqual(items[0].versions,[row])
 assert.ok(libraryItemMatches(items[0],'wolf'))
 assert.ok(libraryItemMatches(items[0],'1000 m'))
})
test('different original IDs and unrelated manual entries stay independently selectable',()=>{
 const items=unifiedLibraryItems([source,{...source,id:'s2'}],[row,{...row,id:'a2',source_kind:'manual'}])
 assert.equal(items.length,4)
 assert.equal(new Set(items.map(i=>i.key)).size,4)
 assert.equal(unifiedLibraryItems([source],[{...row,source_kind:'manual'}]).length,2)
})
test('new photo and manual workouts without original stay in the same list',()=>{
 const items=unifiedLibraryItems([source],[{...row,title:'New',source_kind:'trainer_photo'},{...row,id:'a2',title:'Manual',source_kind:'manual'}])
 assert.equal(items.length,3)
 assert.equal(items[1].versions[0].title,'New')
})

test('legacy short ORC title can sit under a unique expanded title, never an ambiguous one',()=>{
 const legacy={...row,title:'Schwelle im Wechsel'}
 const full={id:'s7',title:'Schwelle im Wechsel – 3 × (3 × 1000 m)',source_sha256:originalHash}
 const items=unifiedLibraryItems([full],[legacy])
 assert.equal(items.length,1)
 assert.deepEqual(items[0].versions,[legacy])
 assert.equal(unifiedLibraryItems([full,{id:'s8',title:'Schwelle im Wechsel – anderes Training',source_sha256:originalHash}],[legacy]).length,3)
})

const hash='a'.repeat(64),photoSource={...source,source_sha256:hash},photo={...row,source_kind:'trainer_photo',client_request_id:source.id,source_image_sha256:hash}
test('exact photo UUID and hash produce one card with original and reviewed version',()=>{
 const items=unifiedLibraryItems([photoSource],[photo])
 assert.equal(items.length,1);assert.equal(items[0].source,photoSource);assert.deepEqual(items[0].versions,[photo])
 assert.ok(libraryItemMatches(items[0],'Wolf'))
})
test('same title or same image alone never identifies an unrelated photo review',()=>{
 for(const bad of [{...photo,client_request_id:'another'},{...photo,source_image_sha256:'b'.repeat(64)},{...photo,client_request_id:undefined},{...photo,source_kind:'manual'}]){
  assert.equal(unifiedLibraryItems([photoSource],[bad]).length,2)
 }
 assert.equal(unifiedLibraryItems([source],[photo]).length,2)
 assert.equal(unifiedLibraryItems([photoSource,{...photoSource,id:'s2'}],[photo]).length,2)
})

test('legacy title alone, missing or different hash and ambiguous fingerprints stay separate',()=>{
 for(const bad of [{...row,source_image_sha256:null},{...row,source_image_sha256:'d'.repeat(64)},{...row,title:'Independent workout'}])
  assert.equal(unifiedLibraryItems([source],[bad]).length,2)
 const versions=[row,{...row,id:'a2',workout:{groups:[{name:'Tiger'}]}}]
 const items=unifiedLibraryItems([source],versions)
 assert.equal(items.length,1);assert.deepEqual(items[0].versions,versions)
 assert.deepEqual(items[0].versions.map(v=>v.id),['a1','a2'])
})
