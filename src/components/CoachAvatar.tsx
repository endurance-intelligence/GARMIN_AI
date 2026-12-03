import type {CSSProperties} from 'react'
import type {CoachMood} from '../lib/coachPersonality.mjs'
import '../styles/coach-avatar.css'

// Dedicated original Coach artwork, based on the Stabi comic character.
// Nine individually illustrated portraits; a local 3×3 atlas, not exercise crops.
const portraits={
 friendly:{label:'Offen für deine Fragen',cell:0},
 neutral:{label:'Aufmerksam',cell:1},
 firm:{label:'Sachlich besorgt',cell:2},
 supportive:{label:'An deiner Seite',cell:3},
 focused:{label:'Fokussiert',cell:4},
 reflective:{label:'Nachdenklich',cell:5},
 celebrate:{label:'Stark umgesetzt',cell:6}
} as const
const roles={
 training:{label:'Training',accent:'#8ecaf4'},
 motivation:{label:'Motivation',accent:'#c9b0ff'},
 health:{label:'Erholung & Gesundheit',accent:'#a8e6c0'}
} as const
export type CoachAvatarRole=keyof typeof roles
const base=import.meta.env.BASE_URL.endsWith('/')?import.meta.env.BASE_URL:import.meta.env.BASE_URL+'/'
const url=base+'coach/coach-moods.webp'
export function CoachAvatar({mood='neutral',small=false,health=false,role}:{mood?:CoachMood;small?:boolean;health?:boolean;role?:CoachAvatarRole}){
 const e=portraits[mood]||portraits.neutral
 const mode=health?'health':role||(mood==='celebrate'?'motivation':'training'),r=roles[mode]
 const cell=mode==='health'?(mood==='firm'||mood==='reflective'?8:7):e.cell
 // A 336×336 atlas has only 112×112 source pixels per face. Paint one
 // cell into a bounded square; never place an oversized raster img in layout.
 const style={backgroundImage:`url("${url}")`,backgroundPosition:`${(cell%3)*50}% ${Math.floor(cell/3)*50}%`,borderColor:r.accent} as CSSProperties
 return <div className={'coach-avatar mood-'+mood+' role-'+mode+(small?' is-small':'')} role="img" aria-label={'Coach · '+r.label+' · '+e.label}>
  <div className="p10-coach-portrait" style={style} data-portrait-cell={cell} data-coach-portrait={mood} aria-hidden="true"/>{!small&&<span>{r.label}</span>}
 </div>
}
