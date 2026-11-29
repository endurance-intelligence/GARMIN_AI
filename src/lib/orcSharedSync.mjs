import {canonicalJson,validOrcId,validateOrcSource} from './orcSource.mjs'
import {validateTrainerWorkout} from '../../supabase/functions/_shared/workout-archive-schema.mjs'
export const ORC_SHARE_SCOPE='both_orc_libraries'
const sha=/^[a-f0-9]{64}$/
const exact=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join('|')===keys.slice().sort().join('|')
export function shareableOrcEntry(entry){
 if(!exact(entry,['id','number','sourceImage','sourceImageSha256','sourceKind','category','workout','individualRule','sourceNotes','reviewRequired','shareScope'])||
  entry.shareScope!==ORC_SHARE_SCOPE||entry.number!==100||entry.sourceKind!=='orc_reference'||entry.category!=='ORC-Foto'||
  entry.sourceNotes!=='Fotoimport – Original mit allen erfassten Gruppen.'||entry.reviewRequired!==true||!exact(entry.individualRule,[])||
  !validOrcId(entry.id)||!sha.test(entry.sourceImageSha256)||!['jpg','png','webp'].some(ext=>entry.sourceImage==='images/'+entry.id+'.'+ext))return false
 const workout=validateTrainerWorkout(entry.workout)
 return !!workout&&canonicalJson(workout)===canonicalJson(entry.workout)
}
export async function sharedOrcFingerprint(entry){
 if(!shareableOrcEntry(entry))throw Error('Source not eligible')
 const bytes=new TextEncoder().encode(canonicalJson(entry))
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
}
export async function validateSharedOrc(entry,image){
 if(!shareableOrcEntry(entry)||typeof image!=='string'||image.length>3_300_000)throw Error('Source not eligible')
 return validateOrcSource(entry,image)
}
// Exactly this main-only hosted workflow, independent of the Garmin credential workers.
export function trustedOrcSyncClaims(p){
 return !!p&&p.repository==='endurance-intelligence/GARMIN_AI'&&String(p.repository_id)==='1443154844'&&
 p.ref==='refs/heads/main'&&p.ref_type==='branch'&&p.workflow_ref==='endurance-intelligence/GARMIN_AI/.github/workflows/orc-library-sync.yml@refs/heads/main'&&
 p.runner_environment==='github-hosted'&&['schedule','workflow_dispatch'].includes(p.event_name)
}
function manifest(rows){
 if(!Array.isArray(rows)||rows.length>1000)throw Error('Incomplete manifest')
 const m=new Map()
 for(const item of rows){
  if(!exact(item,['id','fingerprint'])||!validOrcId(item.id)||!sha.test(item.fingerprint)||m.has(item.id))throw Error('Invalid manifest')
  m.set(item.id,item.fingerprint)
 }
 return m
}
// Two fixed adapters; transport receives only explicitly shared originals. No deletes or updates.
export async function syncSharedOrc(left,right,limit=50){
 if(!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('Invalid limit')
 const [a,b]=await Promise.all([left.list(),right.list()])
 const am=manifest(a),bm=manifest(b)
 const jobs=[]
 let conflicts=0
 for(const [id,fingerprint] of am){if(!bm.has(id))jobs.push({id,fingerprint,from:left,to:right});else if(bm.get(id)!==fingerprint)conflicts++}
 for(const [id,fingerprint] of bm){if(!am.has(id))jobs.push({id,fingerprint,from:right,to:left})}
 let copied=0,failed=0
 for(const job of jobs.slice(0,limit)){
  try{
   const source=await job.from.read(job.id)
   if(source?.entry?.id!==job.id||await sharedOrcFingerprint(source.entry)!==job.fingerprint)throw Error('Source changed')
   await validateSharedOrc(source.entry,source.image)
   const ack=await job.to.save(source)
   if(ack?.saved!==true||ack.id!==job.id||ack.fingerprint!==job.fingerprint)throw Error('Write not confirmed')
   copied++
  }catch{failed++}
 }
 return {copied,failed,conflicts,pending:Math.max(0,jobs.length-limit)}
}
