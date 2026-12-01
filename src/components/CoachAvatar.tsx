import {useId} from 'react'
import type {CoachMood} from '../lib/coachPersonality.mjs'
import '../styles/coach-avatar.css'

// Standalone vector portraits, drawn with the versioned Stabi original
// single-leg-balance.webp as character reference: dark swept hair, warm skin,
// navy athletic shirt, dark linework. No cropped exercise image or remote asset.
const portraits={
 friendly:{label:'Offen für deine Fragen',brows:'M43 40q7-4 14-1 M73 39q7-3 14 1',eyes:'M45 47q5-4 10 0 M75 47q5-4 10 0',mouth:'M55 65q10 10 20 0',tilt:0,smile:true},
 neutral:{label:'Aufmerksam',brows:'M43 40q7-3 14 0 M73 40q7-3 14 0',eyes:'M45 47q5-3 10 0 M75 47q5-3 10 0',mouth:'M57 67q8 3 16 0',tilt:0,smile:false},
 firm:{label:'Sachlich besorgt',brows:'M43 42q7-1 14-4 M73 38q7 3 14 4',eyes:'M45 48q5-3 10 0 M75 48q5-3 10 0',mouth:'M57 69q8-5 16 0',tilt:0,smile:false},
 supportive:{label:'An deiner Seite',brows:'M43 41q7-1 14-4 M73 37q7 3 14 4',eyes:'M45 47q5-3 10 0 M75 47q5-3 10 0',mouth:'M55 66q10 7 20-1',tilt:-4,smile:false},
 focused:{label:'Fokussiert',brows:'M43 39q7-3 14 1 M73 40q7-4 14-1',eyes:'M45 47q5-2 10 0 M75 47q5-2 10 0',mouth:'M57 67q8 1 16-2',tilt:0,smile:false},
 reflective:{label:'Nachdenklich',brows:'M43 41q7-2 14-1 M73 38q7-5 14-1',eyes:'M45 47q5-3 10 0 M75 46q5-4 10 0',mouth:'M57 68q8-2 16 0',tilt:4,smile:false},
 celebrate:{label:'Stark umgesetzt',brows:'M43 38q7-4 14-2 M73 36q7-2 14 2',eyes:'M45 46q5-5 10 0 M75 46q5-5 10 0',mouth:'M52 63q13 6 26 0q-13 19-26 0Z',tilt:-3,smile:true}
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
 const url=(suffix:string)=>'url(#'+id+suffix+')'
 return <div className={'coach-avatar mood-'+mood+' role-'+mode+(small?' is-small':'')} role="img" aria-label={'Coach · '+r.label+' · '+e.label}>
  <svg viewBox="0 0 130 140" aria-hidden="true" data-coach-portrait={mood} data-reference-comic="single-leg-balance">
   <defs>
    <clipPath id={id+'clip'}><rect x="1" y="1" width="128" height="138" rx="18"/></clipPath>
    <linearGradient id={id+'bg'} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#90c9ec"/><stop offset="1" stopColor="#477eac"/></linearGradient>
    <linearGradient id={id+'shirt'} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#515778"/><stop offset="1" stopColor="#242e51"/></linearGradient>
    <linearGradient id={id+'skin'} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#ffdaa9"/><stop offset="1" stopColor="#e9a777"/></linearGradient>
   </defs>
   <g clipPath={url('clip')}>
    <rect width="130" height="140" fill={url('bg')}/>
    <circle cx="65" cy="58" r="44" fill="#d2eaff" opacity=".22"/>
    <path d="M-5 140 23 107M112 3l20 18M2 96l18-14M106 12l18 13" stroke="#d3edff" strokeWidth="2" opacity=".65"/>
    <g transform={'rotate('+e.tilt+' 65 78)'} stroke="#252437" strokeLinejoin="round" strokeLinecap="round">
     <path d="M52 74 51 84 28 92Q8 99 5 140H125Q122 99 102 92L79 84 78 74Z" fill={url('shirt')} strokeWidth="2.4"/>
     <path d="M53 72 52 86Q65 98 78 86L77 72" fill={url('skin')} strokeWidth="2"/>
     <path d="M55 76q10 9 20 0l-1 7q-9 5-18 0Z" fill="#c98762" stroke="none"/>
     <path d="M48 86q17 17 34 0" fill="none" stroke="#212944" strokeWidth="5"/>
     <path d="M25 96q3 19-5 37M105 96q-3 19 5 37M34 118q32 8 62 0" fill="none" stroke="#1b2440" strokeWidth="2" opacity=".65"/>
     {mode==='health'&&<g>
      <path d="M49 85 25 94Q7 102 5 140H60L57 106ZM81 85 105 94Q123 102 125 140H70L73 106Z" fill="#f3f6f7" strokeWidth="2.2"/>
      <path d="M49 85 39 105l14 3-7 12 14 20M81 85l10 20-14 3 7 12-14 20" fill="#dbe5ed" strokeWidth="1.5"/>
      <path d="M91 120h17v15H91Z" fill="#e5edf1" stroke="#8395a3" strokeWidth="1.3"/>
      <path d="M95 126h9m-4.5-4.5v9" stroke="#30846d" strokeWidth="1.9"/>
     </g>}
     <path d="M40 43q-9-5-9 6t10 12M90 43q9-5 9 6T89 61" fill={url('skin')} strokeWidth="1.8"/>
     <path d="M35 48q5-2 5 7m55-7q-5-2-5 7" fill="none" stroke="#b8775c" strokeWidth="1.4"/>
     <path d="M39 36Q40 18 65 18 90 18 91 36L88 60Q86 73 65 82 44 73 42 60Z" fill={url('skin')} strokeWidth="2.1"/>
     <path d="M41 43q-2-10 2-17l10-7Q70 12 84 23l7 17-3 8-4-13q-4-3-7-10-6 7-14 8l2-7q-11 9-22 8Z" fill="#392923" strokeWidth="2"/>
     <path d="M34 35 39 25l-5 1q7-12 21-14l-3-4q15-1 24 6l4-3q13 9 15 22l-5 8-4-11q-5-5-9-7-8 9-15 10l3-7q-13 10-24 8l-1 12Z" fill="#46332b" strokeWidth="2"/>
     <path d="M40 26q11-12 27-9M48 23q13-8 26-3M76 17q8 3 12 12M39 31q9-5 18-7" fill="none" stroke="#775548" strokeWidth="1.6"/>
     <path d="M47 58q3 2 6 1M77 59q3 1 6-1" fill="none" stroke="#dd9c7c" strokeWidth="1.7" opacity=".8"/>
     <path d={e.brows} stroke="#3b2b26" fill="none" strokeWidth="2.7"/>
     <path d="M44 47q6-5 12 0-5 7-12 0Zm30 0q6-5 12 0-5 7-12 0Z" fill="#fff9eb" stroke="#45352e" strokeWidth="1.1"/>
     <path d={e.eyes} fill="none" stroke="#3a2b27" strokeWidth="1.5"/>
     <ellipse cx="50" cy="48" rx="3.1" ry="3.8" fill="#4a332c" stroke="none"/>
     <ellipse cx="80" cy="48" rx="3.1" ry="3.8" fill="#4a332c" stroke="none"/>
     <circle cx="49" cy="47" r="1" fill="#fff" stroke="none"/><circle cx="79" cy="47" r="1" fill="#fff" stroke="none"/>
     <path d="M64 49 61 58q4 3 8 0" fill="none" stroke="#b77960" strokeWidth="1.5"/>
     {e.smile&&mood!=='celebrate'&&<path d="M53 64q12 4 24 0-12 10-24 0Z" fill="#fff8eb" stroke="none"/>}
     <path d={e.mouth} stroke="#653e36" strokeWidth="1.8" fill={mood==='celebrate'?'#fff9ef':'none'}/>
     <path d="M60 74q5 1 10-1" stroke="#c78b6a" strokeWidth="1.1" fill="none"/>
    </g>
    {mood==='celebrate'&&<path d="M16 33v10m-5-5h10M112 48v12m-6-6h12" stroke="#fff5c9" strokeWidth="2.8" strokeLinecap="round"/>}
    <circle cx="109" cy="118" r="15" fill="#142138" stroke={r.accent} strokeWidth="2"/>
    {mode==='health'?<path d="M101 118h16m-8-8v16" stroke={r.accent} strokeWidth="3" strokeLinecap="round"/>:mode==='motivation'?<path d="M109 109l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill={r.accent}/>:<path d="M99 118h6l3-7 4 14 3-7h4" fill="none" stroke={r.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>}
   </g>
   <rect x="1" y="1" width="128" height="138" rx="18" fill="none" stroke={r.accent} strokeWidth="2"/>
  </svg>{!small&&<span>{r.label}</span>}
 </div>
}
