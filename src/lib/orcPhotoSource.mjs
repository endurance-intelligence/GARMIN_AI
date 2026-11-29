import {validateOrcSource} from './orcSource.mjs'
import {encodeOrcImage} from './orcZip.mjs'
import {validateTrainerWorkout} from '../../supabase/functions/_shared/workout-archive-schema.mjs'
import {ORC_SHARE_SCOPE,validateSharedOrc} from './orcSharedSync.mjs'
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}
// Future photos use display bucket 100; identity is the independent UUID, not the number.
export async function prepareOrcPhotoSource({id,workout,photo,expectedHash,shareWithBoth=false}){
 if(!photo||!extensions[photo.type]||photo.size<1||photo.size>2_450_000)
  throw Error('Originalbild fehlt oder ist größer als 2,45 MB.')
 const bytes=new Uint8Array(await photo.arrayBuffer())
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
 if(hash!==expectedHash)throw Error('Originalbild stimmt nicht mit dem Trainingsentwurf überein.')
 const normalized=shareWithBoth?validateTrainerWorkout(workout):structuredClone(workout)
 if(!normalized)throw Error('Trainingsstruktur ungültig.')
 const entry={id,number:100,sourceImage:'images/'+id+'.'+extensions[photo.type],
  sourceImageSha256:hash,sourceKind:'orc_reference',category:'ORC-Foto',
  workout:normalized,individualRule:{},sourceNotes:'Fotoimport – Original mit allen erfassten Gruppen.',
  reviewRequired:true,...(shareWithBoth?{shareScope:ORC_SHARE_SCOPE}:{})}
 const image=encodeOrcImage(bytes)
 if(shareWithBoth)await validateSharedOrc(entry,image)
 else await validateOrcSource(entry,image)
 const payload={action:'orc_import',entry,image}
 if(new TextEncoder().encode(JSON.stringify(payload)).length>3_750_000)throw Error('Trainingspaket zu groß.')
 return payload
}
// An acknowledgement must identify this exact source. Retrying the same payload is safe.
export async function saveOrcPhotoSource(input,send){
 const payload=await prepareOrcPhotoSource(input)
 const result=await send(payload)
 if(result?.saved!==true||result.id!==payload.entry.id)throw Error('Original nicht bestätigt.')
 return result
}
