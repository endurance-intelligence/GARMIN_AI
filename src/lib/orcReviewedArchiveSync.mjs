import {canonicalJson,validOrcId} from './orcSource.mjs'
import {shareableOrcEntry} from './orcSharedSync.mjs'
import {validateTrainerWorkout} from '../../supabase/functions/_shared/workout-archive-schema.mjs'
export const reviewedArchiveColumns='id,client_request_id,title,coach_name,source_label,source_kind,source_image_sha256,workout,schema_version,reviewed_at,created_at'
const keys=reviewedArchiveColumns.split(',').sort().join('|')
const sha=/^[a-f0-9]{64}$/
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null
// Only the reviewed, unadapted copy of an explicitly shared original may cross instances.
export function reviewedArchiveMatchesSource(row,entry){
 return !!row&&shareableOrcEntry(entry)&&row.source_kind==='trainer_photo'&&
 row.client_request_id===entry.id&&row.source_image_sha256===entry.sourceImageSha256&&
 row.title===entry.workout.title&&row.coach_name===entry.workout.trainer&&row.source_label===entry.workout.sourceLabel&&
 canonicalJson(row.workout)===canonicalJson(entry.workout)
}
export function normalizeSharedReviewedArchive(row){
 if(!row||Object.keys(row).sort().join('|')!==keys||!validOrcId(row.id)||!validOrcId(row.client_request_id)||
 row.source_kind!=='trainer_photo'||!sha.test(row.source_image_sha256)||row.schema_version!==1)throw Error('Invalid reviewed archive')
 const workout=validateTrainerWorkout(row.workout),created=date(row.created_at),reviewed=date(row.reviewed_at)
 if(!workout||canonicalJson(workout)!==canonicalJson(row.workout)||!created||!reviewed||
 row.title!==workout.title||row.coach_name!==workout.trainer||row.source_label!==workout.sourceLabel)throw Error('Invalid reviewed archive')
 return {...row,created_at:created,reviewed_at:reviewed,workout}
}
export async function reviewedArchiveFingerprint(row){
 const normalized=normalizeSharedReviewedArchive(row)
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalJson(normalized)))),x=>x.toString(16).padStart(2,'0')).join('')
}
function manifest(rows){
 if(!Array.isArray(rows)||rows.length>1000)throw Error('Incomplete archive manifest')
 const m=new Map()
 for(const r of rows){
  if(!r||Object.keys(r).sort().join('|')!=='fingerprint|id'||!validOrcId(r.id)||!sha.test(r.fingerprint)||m.has(r.id))throw Error('Invalid archive manifest')
  m.set(r.id,r.fingerprint)
 }
 return m
}
export async function syncSharedReviewedArchives(left,right,limit=50){
 if(!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('Invalid limit')
 const [a,b]=await Promise.all([left.list(),right.list()])
 const am=manifest(a),bm=manifest(b),jobs=[]
 let conflicts=0,copied=0,failed=0
 for(const [id,fingerprint] of am){if(!bm.has(id))jobs.push({id,fingerprint,from:left,to:right});else if(bm.get(id)!==fingerprint)conflicts++}
 for(const [id,fingerprint] of bm)if(!am.has(id))jobs.push({id,fingerprint,from:right,to:left})
 for(const job of jobs.slice(0,limit)){
  try{
   const data=await job.from.read(job.id),row=normalizeSharedReviewedArchive(data?.archive)
   if(row.client_request_id!==job.id||!reviewedArchiveMatchesSource(row,data?.entry)||await reviewedArchiveFingerprint(row)!==job.fingerprint)throw Error('Source changed')
   const ack=await job.to.save({archive:row})
   if(ack?.saved!==true||ack.id!==job.id||ack.fingerprint!==job.fingerprint)throw Error('Archive not confirmed')
   copied++
  }catch{failed++}
 }
 return {copied,failed,conflicts,pending:Math.max(0,jobs.length-limit)}
}
