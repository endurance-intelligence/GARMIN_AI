import type {CSSProperties} from 'react'
import type {CoachMood} from '../lib/coachPersonality.mjs'
import {exerciseComicUrl} from './ExerciseComic'
import '../styles/coach-avatar.css'

// Use the actual approved raster artwork, never a reconstructed face.
// The original 840 x 1050 illustration is displayed in a bounded portrait
// window. Mood is textual until genuinely approved dedicated artwork exists.
const portraits={
 friendly:{label:'Offen für deine Fragen',asset:'single-leg-balance',x:284,y:274,w:168,h:181},
 neutral:{label:'Aufmerksam',asset:'single-leg-balance',x:284,y:274,w:168,h:181},
 firm:{label:'Sachlich besorgt',asset:'bodyweight-squat',x:224,y:290,w:190,h:205},
 supportive:{label:'An deiner Seite',asset:'single-leg-balance',x:284,y:274,w:168,h:181},
 focused:{label:'Fokussiert',asset:'bodyweight-squat',x:224,y:290,w:190,h:205},
 reflective:{label:'Nachdenklich',asset:'bodyweight-squat',x:224,y:290,w:190,h:205},
 celebrate:{label:'Stark umgesetzt',asset:'side-plank',x:23,y:391,w:187,h:201}
} as const
const roles={
 training:{label:'Training',accent:'#8ecaf4'},
 motivation:{label:'Motivation',accent:'#c9b0ff'},
 health:{label:'Erholung & Gesundheit',accent:'#a8e6c0'}
} as const
export type CoachAvatarRole=keyof typeof roles
export function CoachAvatar({mood='neutral',small=false,health=false,role}:{mood?:CoachMood;small?:boolean;health?:boolean;role?:CoachAvatarRole}){
 const e=portraits[mood]||portraits.neutral
 const mode=health?'health':role||(mood==='celebrate'?'motivation':'training'),r=roles[mode]
 const url=exerciseComicUrl(e.asset)
 const style={width:(840/e.w*100)+'%',height:'auto',left:(-e.x/e.w*100)+'%',top:(-e.y/e.h*100)+'%'} as CSSProperties
 return <div className={'coach-avatar mood-'+mood+' role-'+mode+(small?' is-small':'')} role="img" aria-label={'Coach · '+r.label+' · '+e.label}>
  <div className="p10-original-portrait" style={{aspectRatio:e.w+'/'+e.h,borderColor:r.accent}} data-original-comic={e.asset} data-coach-portrait={mood}>
   {url&&<img src={url} alt="" style={style} decoding="async"/>}
  </div>{!small&&<span>{r.label}</span>}
 </div>
}
