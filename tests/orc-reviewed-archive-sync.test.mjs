import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {prepareOrcPhotoSource} from '../src/lib/orcPhotoSource.mjs'
import {reviewedArchiveMatchesSource,normalizeSharedReviewedArchive,reviewedArchiveFingerprint,syncSharedReviewedArchives} from '../src/lib/orcReviewedArchiveSync.mjs'
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const bytes=Buffer.from([137,80,78,71,13,10,26,10,1,2,3])
const photo=new Blob([bytes],{type:'image/png'})
const hash=createHash('sha256').update(bytes).digest('hex')
const workout={version:1,title:'Synthetic trainer template',trainer:'',sourceLabel:'',warmup:{distanceMeters:null,durationSeconds:null,notes:''},cooldown:{distanceMeters:null,durationSeconds:null,notes:''},groups:['Fuchs','Wolf','Tiger','Bären','Capybara'].map((name,i)=>({name,notes:'',steps:[{kind:'run',distanceMeters:1600,durationSeconds:null,paceSecondsPerKm:250+i*10,notes:''},{kind:'recovery',distanceMeters:null,durationSeconds:30,paceSecondsPerKm:null,notes:'Trinkpause'}]}))}
async function source(n,shareWithBoth=true){
 const p=await prepareOrcPhotoSource({id:id(n),workout,photo,expectedHash:hash,shareWithBoth})
 const w=shareWithBoth?p.entry.workout:(await prepareOrcPhotoSource({id:id(n),workout,photo,expectedHash:hash,shareWithBoth:true})).entry.workout
 return {entry:p.entry,archive:{id:id(n+100),client_request_id:p.entry.id,title:w.title,coach_name:w.trainer,source_label:w.sourceLabel,source_kind:'trainer_photo',source_image_sha256:hash,workout:w,schema_version:1,reviewed_at:'2026-12-01T10:00:00Z',created_at:'2026-12-01T10:00:00Z'}}
}
function adapter(initial,originals){
 const entries=new Map(originals.map(x=>[x.entry.id,x.entry])),rows=new Map(initial.map(x=>[x.archive.client_request_id,x.archive]))
 let writes=0
 return {rows,get writes(){return writes},list:async()=>Promise.all([...rows.values()].filter(r=>reviewedArchiveMatchesSource(r,entries.get(r.client_request_id))).map(async r=>({id:r.client_request_id,fingerprint:await reviewedArchiveFingerprint(r)}))),
 read:async id=>({entry:structuredClone(entries.get(id)),archive:structuredClone(rows.get(id))}),
 save:async({archive})=>{
  const r=normalizeSharedReviewedArchive(archive),id=r.client_request_id
  if(!reviewedArchiveMatchesSource(r,entries.get(id)))throw Error('Missing matching shared original')
  const existing=rows.get(id),fingerprint=await reviewedArchiveFingerprint(r)
  if(existing&&await reviewedArchiveFingerprint(existing)!==fingerprint)throw Error('Conflict')
  if(!existing){rows.set(id,r);writes++}
  return {saved:true,id,fingerprint}
 }}
}
test('generic reviewed photo preserves every group, pace and pause; private and adapted variants cannot cross',async()=>{
 const x=await source(1),p=await source(2,false)
 assert.ok(reviewedArchiveMatchesSource(x.archive,x.entry))
 assert.equal(reviewedArchiveMatchesSource(p.archive,p.entry),false)
 assert.equal(reviewedArchiveMatchesSource({...x.archive,source_kind:'orc_reference'},x.entry),false)
 assert.equal(reviewedArchiveMatchesSource({...x.archive,workout:{...x.archive.workout,groups:[x.archive.workout.groups[0]]}},x.entry),false)
 assert.throws(()=>normalizeSharedReviewedArchive({...x.archive,user_id:'private'}))
 assert.throws(()=>normalizeSharedReviewedArchive({...x.archive,source_kind:'manual'}))
 assert.equal(normalizeSharedReviewedArchive(x.archive).workout.groups.length,5)
})
test('both directions mirror exact archived workout; repeated reconciliation is idempotent',async()=>{
 const a=await source(1),b=await source(2),p=await source(3,false)
 const left=adapter([a,p],[a,b,p]),right=adapter([b],[a,b])
 assert.deepEqual(await syncSharedReviewedArchives(left,right),{copied:2,failed:0,conflicts:0,pending:0})
 assert.deepEqual(right.rows.get(a.entry.id).workout,a.archive.workout)
 assert.deepEqual(left.rows.get(b.entry.id).workout,b.archive.workout)
 assert.equal(right.rows.has(p.entry.id),false)
 assert.deepEqual(await syncSharedReviewedArchives(left,right),{copied:0,failed:0,conflicts:0,pending:0})
 assert.equal(left.writes,1);assert.equal(right.writes,1)
})
test('missing verified original, failed readback and conflicts remain pending instead of reporting success',async()=>{
 const a=await source(1),left=adapter([a],[a]),right=adapter([],[])
 assert.equal((await syncSharedReviewedArchives(left,right)).failed,1)
 assert.equal(right.writes,0)
 const dest=adapter([],[a]);dest.save=async()=>({saved:true,id:a.entry.id,fingerprint:'0'.repeat(64)})
 assert.equal((await syncSharedReviewedArchives(left,dest)).failed,1)
 const b=structuredClone(a);b.archive.id=id(999)
 assert.equal((await syncSharedReviewedArchives(left,adapter([b],[a]))).conflicts,1)
})
test('one reviewed photo save requires shared original and both transfer stages are wired',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const panel=read('src/components/WorkoutArchivePanel.tsx'),dialog=read('src/components/WorkoutReviewDialog.tsx'),edge=read('supabase/functions/garmin-workout-archive/index.ts'),worker=read('supabase/functions/orc-library-sync/index.ts'),sync=read('scripts/cloud/sync-orc-library.mjs')
 assert.match(panel,/sharedPhoto=sourceKind==='trainer_photo'&&!libraryPlan/)
 assert.match(panel,/shareWithBoth:true/)
 assert.ok(panel.indexOf('await saveOrcPhotoSource({id:requestId.current,workout')<panel.indexOf("action:'save',clientRequestId:requestId.current"))
 assert.doesNotMatch(panel,/onSaveOriginal=/)
 assert.match(dialog,/In beide Bibliotheken speichern/)
 assert.match(edge,/reviewedArchiveMatchesSource\(row,original.source_entry\)/)
 assert.match(worker,/reviewedArchiveMatchesSource\(row,entry\)/)
 assert.match(sync,/syncSharedReviewedArchives\(left.reviewed,right.reviewed\)/)
})
