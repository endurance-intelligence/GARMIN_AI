import {useId} from 'react'
import type {CoachMood} from '../lib/coachPersonality.mjs'
import '../styles/coach-avatar.css'

// One original, scalable comic character, modelled on the existing Stabi
// exercise artwork: dark swept hair, navy sports shirt, warm skin and ink lines.
// Expressions and clothing change, not the character's identity.
const expressions={
 friendly:{label:'Offen für deine Fragen',brow:'M43 57q7 -5 14 -1 M74 56q7 -4 14 1',eyes:'M46 66q5 -6 10 0 M75 66q5 -6 10 0',mouth:'M54 82Q65 96 76 82Z'},
 neutral:{label:'Aufmerksam',brow:'M43 58l14 -2 M74 56l14 2',eyes:'M47 66h8 M76 66h8',mouth:'M58 84Q65 87 72 84'},
 firm:{label:'Klare Ansage',brow:'M42 54l15 5 M74 59l15 -5',eyes:'M46 67h10 M75 67h10',mouth:'M56 86Q65 81 74 86'},
 supportive:{label:'An deiner Seite',brow:'M43 57q7 -5 14 -2 M74 55q7 -3 14 2',eyes:'M46 67q5 -4 10 0 M75 67q5 -4 10 0',mouth:'M55 83Q65 93 75 83'},
 focused:{label:'Fokussiert',brow:'M43 56l14 1 M74 57l14 -1',eyes:'M46 66h10 M75 66h10',mouth:'M58 85h14'},
 reflective:{label:'Nachdenklich',brow:'M43 58q7 -5 14 0 M74 55l14 3',eyes:'M46 67h10 M75 67h10',mouth:'M57 87Q65 81 73 86'},
 celebrate:{label:'Stark umgesetzt',brow:'M43 57q7 -5 14 0 M74 57q7 -5 14 0',eyes:'M45 67q5 -8 11 0 M74 67q5 -8 11 0',mouth:'M53 81Q65 100 77 81Z'}
} as const
const roles={
 training:{label:'Training',accent:'#8ecaf4',background:'#264966'},
 motivation:{label:'Motivation',accent:'#c9b0ff',background:'#40375e'},
 health:{label:'Erholung & Gesundheit',accent:'#a8e6c0',background:'#284d48'},
} as const
export type CoachAvatarRole=keyof typeof roles
export function CoachAvatar({mood='neutral',small=false,health=false,role}:{mood?:CoachMood;small?:boolean;health?:boolean;role?:CoachAvatarRole}){
 const id=useId().replace(/:/g,''),e=expressions[mood]||expressions.neutral
 const mode=health?'health':role||(mood==='celebrate'?'motivation':'training'),r=roles[mode]
 const ink='#192237'
 return <div className={'coach-avatar mood-'+mood+' role-'+mode+(small?' is-small':'')} role="img" aria-label={'Coach · '+r.label+' · '+e.label}>
  <svg viewBox="0 0 130 140" aria-hidden="true">
   <defs>
    <linearGradient id={id+'bg'} x1="0" y1="0" x2="1" y2="1"><stop stopColor={r.background}/><stop offset="1" stopColor="#142138"/></linearGradient>
    <linearGradient id={id+'shirt'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#465581"/><stop offset="1" stopColor="#222b4b"/></linearGradient>
    <clipPath id={id+'clip'}><rect x="1" y="1" width="128" height="138" rx="20"/></clipPath>
   </defs>
   <g clipPath={'url(#'+id+'clip)'}>
    <rect width="130" height="140" fill={'url(#'+id+'bg)'}/>
    <path d="M-5 119L39 75 54 75 0 136ZM95 0h19L79 35H61ZM110 7h20L105 32H89Z" fill={r.accent} opacity=".2"/>
    <circle cx="65" cy="61" r="48" stroke={r.accent} fill="none" strokeWidth="1.5" opacity=".34"/>
    {Array.from({length:12},(_,i)=><circle key={i} cx={8+i%4*5} cy={8+Math.floor(i/4)*5} r="1.5" fill={r.accent} opacity=".32"/>)}
    <path d="M11 142Q12 112 44 106l7-14h28l7 14q32 6 33 36Z" fill={'url(#'+id+'shirt)'} stroke={ink} strokeWidth="3" strokeLinejoin="round"/>
    <path d="M52 93v13q13 13 26 0V93" fill="#e9b489" stroke={ink} strokeWidth="2.5"/><path d="M52 96q13 10 26 0v6q-14 8-26 0Z" fill="#b8795d"/>
    <path d="M43 107q22 20 44 0M22 124l16 16M108 124l-16 16" stroke="#151e36" strokeWidth="3" fill="none" strokeLinecap="round"/>
    <path d="M38 57q-11 -4 -10 8 1 11 12 13M92 57q11-4 10 8-1 11-12 13" fill="#d89a73" stroke={ink} strokeWidth="2.5"/>
    <path d="M36 48q1-29 29-29t29 29l-2 30Q87 98 65 103 43 98 38 78Z" fill="#efb98e" stroke={ink} strokeWidth="3"/>
    <path d="M88 46q7 31-4 43-7 9-19 14-13-3-20-10 19 5 31-12 10-13 12-35Z" fill="#d38f6b" opacity=".65"/>
    <path d="M37 61q-9-6-10-19l-4 2q-3-10 8-20l-5 1q2-9 14-14l-2 5Q49 4 65 6l-3 5q16-10 26-5l-4 6q14-3 20 5l-8 1q12 4 11 15l-6-2q3 10-8 19l-4-14q-10 3-16-3l1-5q-15 10-27 4l-7 13Z" fill="#3e302e" stroke={ink} strokeWidth="2.8" strokeLinejoin="round"/>
    <path d="M31 34Q45 13 68 16M48 22q20-13 39-5M71 24q14-6 26 0" fill="none" stroke="#776052" strokeWidth="3" strokeLinecap="round"/>
    <path d={e.brow} fill="none" stroke="#382d2e" strokeWidth="3.3" strokeLinecap="round"/>
    <path d={e.eyes} fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round"/>
    {(mood==='neutral'||mood==='focused'||mood==='firm'||mood==='reflective')&&<g><circle cx="51" cy="67" r="2.4" fill={ink}/><circle cx="80" cy="67" r="2.4" fill={ink}/></g>}
    <path d="M65 67l-3 9 5 1" stroke="#ab7158" strokeWidth="1.8" fill="none" strokeLinecap="round"/>
    <path d={e.mouth} fill={(mood==='celebrate'||mood==='friendly')?'#fff5e8':'none'} stroke="#58382f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
    {mode==='health'&&<g><path d="M11 142Q14 111 44 106l21 24 21-24q30 6 33 36Z" fill="#e6edf2" stroke={ink} strokeWidth="2.5"/><path d="M44 106l-8 13 14 5-4 9 19 9-10-24m31-12 8 13-14 5 4 9-19 9 10-24" fill="#becdd9" stroke="#51677d" strokeWidth="1.6"/><path d="M90 128h10m-5-5v10" stroke="#39766b" strokeWidth="2.5" strokeLinecap="round"/></g>}
    {mode==='motivation'&&<path d="M97 105l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill={r.accent} stroke={ink} strokeWidth="1.8"/>}
    {mode==='training'&&<path d="M86 126h7l4-7 5 12 4-5h7" fill="none" stroke={r.accent} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"/>}
   </g>
   <rect x="1" y="1" width="128" height="138" rx="20" fill="none" stroke={r.accent} strokeWidth="2" opacity=".8"/>
  </svg>{!small&&<span>{r.label}</span>}
 </div>
}
