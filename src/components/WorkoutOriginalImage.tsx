import {useEffect,useState} from 'react'
import '../styles/workout-review-dialog.css'
export function WorkoutOriginalImage({src}:{src:string}){
 const [zoom,setZoom]=useState(false)
 const [failed,setFailed]=useState(false)
 useEffect(()=>{setZoom(false);setFailed(false)},[src])
 if(failed)return <p className="wr-info" role="status">Originalbild konnte nicht dargestellt werden.</p>
 return <div className="wr-original-wrap">
  <img className="wr-original" src={src} alt="Originales Trainerfoto für den Vergleich mit den erkannten Trainingsdaten" onError={()=>setFailed(true)}/>
  <div className="wr-photo-zoom"><button type="button" aria-expanded={zoom} onClick={()=>setZoom(v=>!v)}>{zoom?'Originalbild verkleinern':'Originalbild vergrößern'}</button>
   {zoom&&<div role="region" aria-label="Vergrößertes Originalbild, horizontal und vertikal scrollbar" tabIndex={0}><img src={src} alt="Vergrößertes originales Trainerfoto" onError={()=>setFailed(true)}/></div>}
  </div>
 </div>
}
