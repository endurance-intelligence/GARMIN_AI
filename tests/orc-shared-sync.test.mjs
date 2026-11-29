import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {prepareOrcPhotoSource} from '../src/lib/orcPhotoSource.mjs'
import {ORC_SHARE_SCOPE,shareableOrcEntry,sharedOrcFingerprint,validateSharedOrc,syncSharedOrc,trustedOrcSyncClaims} from '../src/lib/orcSharedSync.mjs'
const bytes=Buffer.from([137,80,78,71,13,10,26,10,1,2,3])
const photo=new Blob([bytes],{type:'image/png'})
const expectedHash=createHash('sha256').update(bytes).digest('hex')
const workout={version:1,title:'Synthetic ORC',trainer:'',sourceLabel:'',warmup:{distanceMeters:null,durationSeconds:null,notes:''},cooldown:{distanceMeters:null,durationSeconds:null,notes:''},groups:[{name:'A',notes:'',steps:[{kind:'run',distanceMeters:1000,durationSeconds:null,paceSecondsPerKm:275,notes:''}]}]}
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
async function source(n,shareWithBoth=true){const {entry,image}=await prepareOrcPhotoSource({id:id(n),workout,photo,expectedHash,shareWithBoth});return {entry,image}}
function adapter(initial=[]){
 const rows=new Map(initial.map(x=>[x.entry.id,x]))
 let writes=0
 return {rows,get writes(){return writes},
  list:async()=>Promise.all([...rows.values()].filter(x=>shareableOrcEntry(x.entry)).map(async x=>({id:x.entry.id,fingerprint:await sharedOrcFingerprint(x.entry)}))),
  read:async id=>structuredClone(rows.get(id)),
  save:async x=>{
   await validateSharedOrc(x.entry,x.image)
   const old=rows.get(x.entry.id)
   if(old&&!shareableOrcEntry(old.entry))throw Error('Private source conflict')
   if(old&&await sharedOrcFingerprint(old.entry)!==await sharedOrcFingerprint(x.entry))throw Error('Conflict')
   if(!old){rows.set(x.entry.id,structuredClone(x));writes++}
   return {saved:true,id:x.entry.id,fingerprint:await sharedOrcFingerprint(x.entry)}
  }}
}
test('shared originals opt in explicitly; unshared and unexpected fields cannot be transferred',async()=>{
 const a=await source(1),privateSource=await source(2,false)
 assert.equal(a.entry.shareScope,ORC_SHARE_SCOPE)
 assert.equal(shareableOrcEntry(privateSource.entry),false)
 assert.equal(shareableOrcEntry({...a.entry,privateNote:'x'}),false)
 assert.equal(shareableOrcEntry({...a.entry,individualRule:{personal:'x'}}),false)
 assert.equal(shareableOrcEntry({...a.entry,workout:{...a.entry.workout,extra:'x'}}),false)
 await assert.rejects(validateSharedOrc(a.entry,'AAAA'))
 assert.equal((await validateSharedOrc(a.entry,a.image)).source_sha256,expectedHash)
})
test('bidirectional transfer preserves images, original IDs, and private isolation; retries are idempotent',async()=>{
 const a=await source(1),b=await source(2),p=await source(3,false)
 const left=adapter([a,p]),right=adapter([b])
 assert.deepEqual(await syncSharedOrc(left,right),{copied:2,failed:0,conflicts:0,pending:0})
 assert.deepEqual(right.rows.get(a.entry.id),a)
 assert.deepEqual(left.rows.get(b.entry.id),b)
 assert.equal(right.rows.has(p.entry.id),false)
 assert.deepEqual(await syncSharedOrc(left,right),{copied:0,failed:0,conflicts:0,pending:0})
 assert.equal(left.writes,1);assert.equal(right.writes,1)
})
test('conflicting and failed acknowledgements never report success',async()=>{
 const a=await source(1),b=structuredClone(a);b.entry.workout.title='Other'
 assert.deepEqual(await syncSharedOrc(adapter([a]),adapter([b])),{copied:0,failed:0,conflicts:1,pending:0})
 const dest=adapter();dest.save=async()=>({saved:true,id:a.entry.id,fingerprint:'0'.repeat(64)})
 assert.equal((await syncSharedOrc(adapter([a]),dest)).failed,1)
 const privateSameId=await source(1,false)
 assert.equal((await syncSharedOrc(adapter([a]),adapter([privateSameId]))).failed,1)
 const bad=adapter([a]);bad.read=async()=>({...a,image:'AAAA'})
 assert.equal((await syncSharedOrc(bad,adapter())).failed,1)
})
test('bounded batches leave pending work visible and refuse malformed manifests',async()=>{
 const left=adapter([await source(1),await source(2)]),right=adapter()
 assert.deepEqual(await syncSharedOrc(left,right,1),{copied:1,failed:0,conflicts:0,pending:1})
 assert.deepEqual(await syncSharedOrc(left,right,1),{copied:1,failed:0,conflicts:0,pending:0})
 await assert.rejects(syncSharedOrc({list:async()=>[{id:id(1),fingerprint:'bad'}]},right))
})
test('only dedicated main hosted schedule or dispatch identity accepted',()=>{
 const p={repository:'endurance-intelligence/GARMIN_AI',repository_id:'1443154844',ref:'refs/heads/main',ref_type:'branch',workflow_ref:'endurance-intelligence/GARMIN_AI/.github/workflows/orc-library-sync.yml@refs/heads/main',runner_environment:'github-hosted',event_name:'schedule'}
 assert.equal(trustedOrcSyncClaims(p),true)
 for(const changed of [{ref:'refs/heads/feature'},{event_name:'pull_request'},{repository_id:'2'},{workflow_ref:'other'},{runner_environment:'self-hosted'}])assert.equal(trustedOrcSyncClaims({...p,...changed}),false)
})
