import {useEffect,useRef,useState} from 'react'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import type {SevenDayPlan} from '../lib/coachSevenDay.mjs'
import {availableCoachQuestions,answerCoachQuestion} from '../lib/askCoach.mjs'
import type {CoachTopic,CoachAnswer} from '../lib/askCoach.mjs'
import {coachChatMood} from '../lib/coachPersonality.mjs'
import {CoachAvatar} from './CoachAvatar'
import {Icon} from './Icon'
import '../styles/ask-coach.css'
type Turn={id:number;query:string;topic:CoachTopic;local:CoachAnswer}
export function AskCoachCard({active,today,snapshot,plan,weather,onDecision,onProgress,onGoals,onSymptoms}:{
 active:boolean;today:string;snapshot:CoachSnapshot;plan:SevenDayPlan;weather?:{date:string;text:string}|null;
 onDecision:()=>void;onProgress:()=>void;onGoals:()=>void;onSymptoms:()=>void
}){
 const [turns,setTurns]=useState<Turn[]>([])
 const questions=availableCoachQuestions({today,snapshot,plan,weather})
 const counter=useRef(0),bottom=useRef<HTMLDivElement|null>(null)
 useEffect(()=>{if(active&&turns.length)bottom.current?.scrollIntoView({block:'nearest',behavior:'smooth'})},[active,turns.length])
 const actions={decision:onDecision,progress:onProgress,goals:onGoals,symptoms:onSymptoms}
 const labels={decision:'Tagesentscheidung prüfen',progress:'Analyse öffnen',goals:'Goals öffnen',symptoms:'Beschwerden / Pause'}
 function clear(){setTurns([])}
 function send(raw:string,topic:CoachTopic){
  const text=raw.trim();if(!text||!questions.some(q=>q.id===topic))return
  const local=answerCoachQuestion({topic,today,snapshot,plan,weather,query:text})
  setTurns(old=>[...old,{id:++counter.current,query:text,topic,local}].slice(-20))
 }
 return <section className="ask-coach ask-chat" aria-label="Frag deinen Coach">
  <header className="ask-chat-header"><CoachAvatar mood={coachChatMood()} small role="motivation"/><div><span>DEIN TRAININGSPARTNER</span><h2>Frag deinen Coach.</h2><p>Wähle eine Frage zu deinem Training.</p></div><button type="button" className="ask-new" disabled={!turns.length} onClick={clear}>Neu</button></header>
  <div className="ask-suggestions">
   <div className="ask-questions" aria-label="Beantwortbare Fragen">
    {questions.map(q=><button key={q.id} type="button" onClick={()=>send(q.label,q.id)}>{q.label}</button>)}
   </div>
   {!questions.length&&<p>Momentan fehlen die Daten für eine persönliche Antwort.</p>}
  </div>
  <div className="ask-thread" aria-live="polite">
   {!turns.length&&<div className="ask-welcome"><p>Was möchtest du heute wissen?</p></div>}
   {turns.map(t=><div className="ask-turn" key={t.id}>
    <p className="ask-user">{t.query}</p>
    <div className="ask-reply"><CoachAvatar mood={coachChatMood(t.topic)} small role={t.topic==='recovery'||t.topic==='symptoms'?'health':t.topic==='progress'?'motivation':'training'}/><div className="ask-bubble">
     <span className="ask-reply-kicker">DEIN COACH</span><strong className="ask-reply-title">{t.local.title}</strong><div className="ask-reply-body">{t.local.body.map((p,i)=><p key={i}>{p}</p>)}</div>{t.local.action&&<button className="ask-reply-action" type="button" onClick={actions[t.local.action]}>{labels[t.local.action]} <Icon name="arrow-up-right"/></button>}<details className="ask-reply-details"><summary>Hintergrund &amp; Datenbasis</summary>{t.local.details?.map((p,i)=><p key={i}>{p}</p>)}<small>Quelle: {t.local.source}</small></details>
    </div></div>
   </div>)}
   <div ref={bottom}/>
  </div>
  <small className="ask-note">Lokaler Coach · Garmin-Daten und Trainingsregeln. Kein externer KI-Dienst. Verlauf nur in dieser Ansicht. Keine automatischen Trainingsänderungen.</small>
 </section>
}
