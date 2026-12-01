import {useId} from 'react'
import type {CoachMood} from '../lib/coachPersonality.mjs'
import {exerciseComicUrl} from './ExerciseComic'
import '../styles/coach-avatar.css'

// Use the ACTUAL original Stabi portraits, not an independently drawn face.
// These crop coordinates refer to the versioned 840 × 1050 comic originals.
const portraits={
 friendly:{label:'Offen für deine Fragen',asset:'single-leg-balance',crop:'284 272 168 181'},
 neutral:{label:'Aufmerksam',asset:'single-leg-balance',crop:'284 272 168 181'},
 firm:{label:'Klare Ansage',asset:'bodyweight-squat',crop:'224 290 190 205'},
 supportive:{label:'An deiner Seite',asset:'single-leg-balance',crop:'284 272 168 181'},
 focused:{label:'Fokussiert',asset:'bodyweight-squat',crop:'224 290 190 205'},
 reflective:{label:'Nachdenklich',asset:'bodyweight-squat',crop:'224 290 190 205'},
 celebrate:{label:'Stark umgesetzt',asset:'side-plank',crop:'23 391 187 201'}
} as const
const roles={
 training:{label:'Training',accent:'#8ecaf4'},
 motivation:{label:'Motivation',accent:'#c9b0ff'},
 health:{label:'Erholung & Gesundheit',accent:'#a8e6c0'},
} as const
export type CoachAvatarRole=keyof typeof roles
export function CoachAvatar({mood='neutral',small=false,health=false,role}:{mood?:CoachMood;small?:boolean;health?:boolean;role?:CoachAvatarRole}){
 const id=useId().replace(/:/g,''),e=portraits[mood]||portraits.neutral
 const mode=health?'health':role||(mood==='celebrate'?'motivation':'training'),r=roles[mode]
 const url=exerciseComicUrl(e.asset)
 return <div className={'coach-avatar mood-'+mood+' role-'+mode+(small?' is-small':'')} role="img" aria-label={'Coach · '+r.label+' · '+e.label}>
  <svg viewBox="0 0 130 140" aria-hidden="true" data-original-comic={e.asset}>
   <defs><clipPath id={id+'clip'}><rect x="1" y="1" width="128" height="138" rx="18"/></clipPath></defs>
   <g clipPath={'url(#'+id+'clip)'}>
    <rect width="130" height="140" fill="#264966"/>
    {url&&<svg x="1" y="1" width="128" height="138" viewBox={e.crop} preserveAspectRatio="xMidYMid slice"><image href={url} x="0" y="0" width="840" height="1050"/></svg>}
    <circle cx="109" cy="118" r="15" fill="#142138" stroke={r.accent} strokeWidth="2"/>
    {mode==='health'?<path d="M101 118h16m-8-8v16" stroke={r.accent} strokeWidth="3" strokeLinecap="round"/>:mode==='motivation'?<path d="M109 109l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill={r.accent}/>:<path d="M99 118h6l3-7 4 14 3-7h4" fill="none" stroke={r.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>}
   </g>
   <rect x="1" y="1" width="128" height="138" rx="18" fill="none" stroke={r.accent} strokeWidth="2"/>
  </svg>{!small&&<span>{r.label}</span>}
 </div>
}
