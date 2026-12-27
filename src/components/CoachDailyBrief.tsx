import type {CoachDailyBrief as Brief} from '../lib/coachDailyBrief.mjs'
import {Icon} from './Icon'
import type {ReactNode} from 'react'
import type {GoalSupplementSuggestion} from '../lib/goalTrainingFocus.mjs'
import {SupplementSessionDetails} from './SupplementSessionDetails'
import {TrainingQualityMark} from './TrainingQualityMark'
import {AssessmentMark} from './AssessmentMark'
import {dailyAssessmentTone} from '../lib/workspaceAssessment.mjs'
import type {AssessmentTone} from '../lib/workspaceAssessment.mjs'
import '../styles/coach-daily-brief.css'

const dateLabel=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)+'.'+d.slice(0,4)
export function CoachDailyBrief({brief,tone,onDecision,onReportSymptoms,weather,supplement}:{
 brief:Brief;tone?:AssessmentTone;onDecision:()=>void;onReportSymptoms?:()=>void;weather?:ReactNode;supplement?:GoalSupplementSuggestion|null
}){
 const cautious=['illness','recovery','blocked'].includes(brief.kind)||
  Boolean(brief.race?.daysSince!==undefined&&brief.race.daysSince<=5)
 return <section className={'cdb-root'+(cautious?' cdb-cautious':'')}
  aria-label="Dein Coach heute: Empfehlung, Begründung und nächster Schritt">
  <div className="cdb-heading">
   <span className="cdb-eyebrow">Training heute</span>
   <time dateTime={brief.date}>{dateLabel(brief.date)}</time>
  </div>
  <div className="cdb-hero-main">
   <div className="cdb-context">
    <AssessmentMark tone={tone??dailyAssessmentTone(brief)} label={brief.label}/>
    <h2>{brief.title}</h2>
    <p className="cdb-guidance">{brief.guidance}</p>
    {brief.shortReason&&<p className="p10-short-reason">{brief.shortReason}</p>}
   </div>
   {brief.minutes!==null&&brief.label!=='TEILNAHME BESTÄTIGT'&&<div className="cdb-hero-duration"><strong>{brief.minutes}<em> min</em></strong><small>Vorschlag</small></div>}
  </div>
  <TrainingQualityMark intent={brief.qualityIntent} blocked={brief.qualityBlocked} compact today/>
  <div className="cdb-next">
   <strong>Dein nächster Schritt</strong>
   <p>{brief.next}</p>
  </div>
  {supplement&&<div className="cdb-supplement"><small>{supplement.mode==='alternative'?'ODER · TRAININGSALTERNATIVE':'ZIELGERICHTETER SCHWERPUNKT'}</small><strong>{supplement.title} · {supplement.minutes} Min.</strong><p>{supplement.reason}</p><SupplementSessionDetails suggestion={supplement}/><small>{supplement.intensity} · {supplement.mode==='alternative'?'Über die Tagesentscheidung eine Variante auswählen.':'Keine automatische Planänderung.'}</small></div>}
  <div className="cdb-actions">
   <button type="button" className="cdb-primary" onClick={onDecision}>
    {brief.actionLabel} <Icon name="arrow-up-right"/>
   </button>
   {onReportSymptoms&&<button type="button" className="cdb-secondary" onClick={onReportSymptoms}>
    <Icon name="heart-pulse"/> Beschwerden / Pause melden
   </button>}
  </div>
  {weather&&<div className="cdb-weather">{weather}</div>}
  <details className="cdb-reason cdb-reason-detail">
   <summary><Icon name="activity"/> Coach-Einschätzung <Icon name="chevron-down"/></summary>
   <p>{brief.reason}</p><p className="cdb-source">{brief.source}. Keine automatische Planänderung, kein künstlicher Readiness-Score.</p>
  </details>
  {brief.dataNote&&<p className="cdb-data-note"><Icon name="alert-triangle"/>{brief.dataNote}</p>}
  {brief.symptomNote&&<p className="cdb-symptom-note"><Icon name="info"/>{brief.symptomNote}</p>}
  {brief.race&&<details className="p10-data-details"><summary>{brief.race?.routine?'Datenbasis & Rennrückblick':'Datenbasis & Erholungsphase'}</summary>
  {brief.race&&<p className="cdb-race">
   <Icon name="flag"/>
   <span>{brief.race.name}: {brief.race.daysSince===0?'Renntag':
    brief.race.daysSince+'. Tag nach dem Rennen'}.
    {brief.race.actualKm!==null?
     ' '+brief.race.actualKm.toLocaleString('de-DE',{maximumFractionDigits:1})+
     ' km aus Garmin'+(brief.race.linkConfirmed?' von dir zugeordnet.':'.'):
     ' Noch keine eindeutig zugeordnete Garmin-Rennaufzeichnung.'}
    {' '}{brief.race.routine?'Trainingsroutine wieder aufgenommen – heutige Erholung separat prüfen.':'Erholungsphase – keine automatische Trainingsfreigabe.'}
   </span>
  </p>}
  </details>}
 </section>
}
