import {useState} from 'react'
import assets from '../lib/exerciseComicAssets.json'
import '../styles/exercise-comics.css'

const IMAGE_BY_ID:Readonly<Record<string,string>>=assets
const KETTLEBELL_IDS=new Set([
 'goblet-squat','kettlebell-deadlift','kettlebell-swing',
 'single-leg-romanian-deadlift','suitcase-carry','farmer-carry',
 'kettlebell-reverse-lunge','kettlebell-split-squat',
 'kettlebell-single-arm-row','kettlebell-halo','half-kneeling-press',
 'kettlebell-around-the-world'
])
const base=import.meta.env.BASE_URL.endsWith('/')?import.meta.env.BASE_URL:
 import.meta.env.BASE_URL+'/'
export function exerciseComicUrl(id:string):string|null{
 const asset=IMAGE_BY_ID[id]
 // All images are original, versioned local assets; no external image hosts.
 return asset&&/^\/exercise-comics\/[a-z0-9-]+\.(svg|webp)$/.test(asset)?
  base+asset.slice(1):null
}
export function ExerciseComic({id,name,priority=false,compact=false}:{
 id:string;name:string;priority?:boolean;compact?:boolean
}){
 const src=exerciseComicUrl(id)
 const [failedSrc,setFailedSrc]=useState<string|null>(null)
 const failed=!!src&&failedSrc===src
 const premium=!!src&&src.endsWith('.webp')
 if(!src||failed)return <div className="ec-missing" role="status">
  Illustration noch nicht verfügbar. Technikhinweise stehen darunter.
 </div>
 return <figure className={'ec-figure'+(compact?' is-compact':'')+
  (premium?' is-premium':' is-vector')}>
  <img src={src}
   alt={'Original-Übungscomic für '+name+
    (premium?': richtige Körperposition und Bewegungshinweise':
     ': Ausgangsposition links, kontrollierte Bewegung rechts')}
   width={premium?840:900} height={premium?1050:480}
   loading={priority?'eager':'lazy'} decoding="async"
   onError={e=>{
    // Preserve the established SVG fallback for non-Kettlebell premium cards.
    // Kettlebell SVG guides were retired after premium visual acceptance.
    if(e.currentTarget.src.endsWith('.webp')&&!KETTLEBELL_IDS.has(id))
     e.currentTarget.src=base+'exercise-comics/'+id+'.svg'
    else setFailedSrc(src)
   }}/>
 </figure>
}