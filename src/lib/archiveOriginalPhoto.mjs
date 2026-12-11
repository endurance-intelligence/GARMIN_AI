import {workoutTitleKey,isReviewedPhotoOf} from './unifiedWorkoutLibrary.mjs'
const validHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
/** Resolve an existing, project-local archive record. Parent IDs are stored by the
 * explicit version RPC, never supplied by the photo request. Legacy ORC rows
 * require a unique image fingerprint and compatible title; no mutation/linking. */
export async function resolveArchivePhotoSource(record,readRecord,readSource,readByHash){
 const seen=new Set()
 let current=record
 for(let depth=0;depth<32;depth++){
  if(!current||!validId(current.id)||seen.has(current.id))return null
  seen.add(current.id)
  if(current.version_of_archive_id!=null){
   if(current.source_kind!=='manual'||!validId(current.version_of_archive_id))return null
   const parent=await readRecord(current.version_of_archive_id)
   if(!parent||parent.id!==current.version_of_archive_id)return null
   current=parent;continue
  }
  const hash=current.source_image_sha256
  if(!validHash(hash))return null
  if(current.source_kind==='trainer_photo'){
   if(!validId(current.client_request_id))return null
   const source=await readSource(current.client_request_id)
   return isReviewedPhotoOf(source,current)?source:null
  }
  if(current.source_kind!=='orc_reference')return null
  const candidates=await readByHash(hash)
  if(!Array.isArray(candidates)||candidates.length!==1)return null
  const source=candidates[0],key=workoutTitleKey(current.title),sourceKey=workoutTitleKey(source?.title)
  return validId(source?.id)&&source.source_sha256===hash&&key&&(sourceKey===key||key.length>=12&&sourceKey.startsWith(key+'-'))?source:null
 }
 return null
}
