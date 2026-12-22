import {useEffect,useMemo,useState} from 'react'
import type {SevenDayPlan} from '../lib/coachSevenDay.mjs'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {selectCoachDecision} from '../lib/coachDecision.mjs'
import {coachDayPresentation} from '../lib/coachDayPresentation.mjs'
import {replacementImpact} from '../lib/weeklyTraining.mjs'
import {trainingAlternativeForDate} from '../lib/goalTrainingFocus.mjs'
import {TrainingQualityMark} from './TrainingQualityMark'
import {Icon} from './Icon'
import {CoachAvatar} from './CoachAvatar'
import {CoachUnitOverride} from './CoachUnitOverride'
import {coachMood} from '../lib/coachPersonality.mjs'
import '../styles/coach-decision-live.css'

const dated=(date:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',
 weekday:'long',day:'2-digit',month:'2-digit'}).format(new Date(date+'T12:00:00Z'))
type Props={plan:SevenDayPlan;snapshot:CoachSnapshot;reviewDate:string|null;saving:boolean;
 onReview:(date:string)=>void;onCalendar:(date:string)=>void;onPlan:()=>void;
 selectedDate:string;onDecline:(date:string)=>void;onAcceptRest:(date:string)=>void;
 onReset:(date:string)=>void;onCustom:(date:string)=>void}
export function CoachDecisionLive({plan,snapshot,reviewDate,saving,onReview,onCalendar,onPlan,
 selectedDate,onDecline,onAcceptRest,onReset,onCustom}:Props){
 const [review,setReview]=useState<Record<string,unknown>|null>(null)
 const [intervals,setIntervals]=useState<Record<string,unknown>|null>(null)
 const [evidenceLoading,setEvidenceLoading]=useState(false)
 const lastRun=useMemo(()=>{
  const activities=snapshot.boards.flatMap(board=>Array.isArray(board.activities)?board.activities:[])
  return activities.filter(a=>/run|jog|trail|treadmill/i.test(String(a.sport_type||''))&&
   String(a.start_time_local||'').slice(0,10)<=plan.today)
   .sort((a,b)=>String(b.start_time_local||'').localeCompare(String(a.start_time_local||'')))[0]||null
 },[snapshot.boards,plan.today])
 const lastId=String(lastRun?.activity_id||'')
 useEffect(()=>{
  if(!/^\d{6,20}$/.test(lastId)||!garminSupabase){setReview(null);setIntervals(null);return}
  const controller=new AbortController()
  let mounted=true
  setEvidenceLoading(true);setReview(null);setIntervals(null)
  void garminSupabase.auth.getSession().then(async({data:{session}})=>{
   if(!session)throw Error('Not authenticated')
   const headers={authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}
   const get=async(path:string)=>{
    const response=await fetch(garminSupabaseUrl+'/functions/v1/'+path,{
     cache:'no-store',headers,signal:controller.signal})
    if(!response.ok)throw Error('Coach source unavailable')
    return await response.json() as Record<string,unknown>
   }
   const [fit,icu]=await Promise.allSettled([
    get('garmin-coach-review?id='+encodeURIComponent(lastId)),
    get('garmin-intervals-insights?id='+encodeURIComponent(lastId))
   ])
   if(!mounted)return
   if(fit.status==='fulfilled'){
    const entries=fit.value.reviews
    if(Array.isArray(entries))setReview((entries.find(x=>String(x.activityId)===lastId)||null) as Record<string,unknown>|null)
   }
   if(icu.status==='fulfilled')setIntervals(icu.value)
  }).catch(()=>{}).finally(()=>{if(mounted)setEvidenceLoading(false)})
  return ()=>{mounted=false;controller.abort()}
 },[lastId])
 const options=Array.isArray(snapshot.options?.options)?snapshot.options.options:[]
 const choices=Array.isArray(snapshot.options?.choices)?snapshot.options.choices:[]
 const x=selectCoachDecision(plan,{options,choices,lastRun,review,intervals,selectedDate})
 if(!x)return null
 const {day}=x
 const presentation=coachDayPresentation(day)
 const alternative=trainingAlternativeForDate(plan,day.date)
 const budget=plan.weeklyBudgets?.find(w=>day.date>=w.start&&day.date<=w.end)
 const impact=alternative&&day.kind==='easy'?replacementImpact(budget,day.date):null
 const reviewIsOpen=reviewDate===day.date
 const canChoose=!day.selectedGroup&&!['illness','blocked','race','existing','completed'].includes(day.kind)
 const alreadyDecided=day.decision==='declined'||day.decision==='accepted'
 return <section className="cdl-root" aria-label="Echte Coach-Entscheidung mit Begründung">
  <header className="cdl-head">
   <div><span className="cdl-kicker"><Icon name="sparkles"/> DEIN TAG</span>
    <h3>Deine nächste Entscheidung</h3></div>
   <span className="cdl-owner">Du entscheidest. Keine automatische Änderung.</span>
  </header>
  <div className="cdl-grid">
   <article className="cdl-choice">
    <div className="cdl-choice-top">
     <span className="cdl-overline"><span className="cdl-led"/> VORSCHLAG / {dated(day.date).toUpperCase()}</span>
     <span className={'cdl-status cdl-status-'+x.state}>
      {presentation.conditional?'Nur nach Neubewertung':day.selectedGroup?'Teilnahme bestätigt':day.decision==='accepted'?'Von dir angenommen':day.decision==='declined'?'Von dir abgelehnt':
       x.actionable?'Prüfung offen':x.state==='calendar'?'Bereits eingetragen':'Kein Entwurf nötig'}
     </span>
    </div>
    <div className="cdl-choice-body">
     <div className="cdl-comic-heading"><CoachAvatar small mood={coachMood(plan,day.date)} health={['illness','recovery','return_easy'].includes(day.kind)} role={day.kind==='completed'?'motivation':'training'}/><div>
     <span className="cdl-plan-kicker"><Icon name="activity"/> DEIN PLAN FÜR DIESEN TAG</span>
     {day.selectedGroup?<h4>{day.selectedGroup.title}</h4>:presentation.taperRecovery?<h4>{presentation.title}</h4>:<h4>{day.title}</h4>}</div></div>
     <TrainingQualityMark intent={day.qualityIntent} blocked={day.qualityBlocked} today={day.date===plan.today}/>
     <p className="cdl-decision-note">{x.summary}</p>
     {presentation.taperRecovery&&<div className="cdl-context-line" data-taper-guard><span>{presentation.detail}</span>{presentation.conditional&&<strong>{presentation.amount} · vorläufig, nicht freigegeben</strong>}{presentation.guardTitle&&<small>Aktuell: {presentation.guardTitle}</small>}{presentation.conditional&&<small>Die untenstehende Entscheidung betrifft nur die aktuelle Erholung, nicht die vorläufige Laufeinheit.</small>}</div>}
     {day.weeklyAdjustment&&<div className="cdl-context-line"><span>GEÄNDERT</span><strong><del>{day.weeklyAdjustment.from} Min.</del> → {day.weeklyAdjustment.to} Min.</strong><small>{day.reason}</small></div>}
     {day.rhythm?.filter(e=>e.status==='paused').map(e=><div key={e.kind} className="cdl-context-line"><span>WUNSCHTAG · PAUSIERT</span><strong>{e.title} · {e.minutes} Min.</strong><small>{e.reason}</small></div>)}
     {day.complementaryLoad&&<div className="cdl-context-line"><span>{day.complementaryLoad.loadFamily==='muscular'?'MUSKULÄRE VORBELASTUNG':'ERGÄNZENDE BELASTUNG'}</span><strong>{day.complementaryLoad.description}</strong><small>{day.complementaryLoad.blocksQuality?'Der unmittelbar betroffene Qualitätsreiz wird geschützt. Bestehende Kalendereinträge werden nicht automatisch verändert.':'Im Coach berücksichtigt; keine automatische Sperre oder künstliche Laufkilometer.'}</small></div>}
     {day.qualityArchive&&<div className="cdl-duration"><span>ARCHIV · {day.qualityArchive.group}</span><strong>{(day.qualityArchive.totalMeters/1000).toLocaleString('de-DE')} km</strong><small>{day.qualityArchive.efforts} Intervalle · {(day.qualityArchive.effortMeters/1000).toLocaleString('de-DE')} km Belastungsdistanz · geprüfte Vorlage</small></div>}
     {day.minutes!==null&&!day.selectedGroup&&<div className="cdl-duration">
      <span>COACH-UMFANG</span><strong>{day.minutes} Min.</strong>
      <small>Vorschlag, noch kein freigegebenes Workout</small>
     </div>}
     {alternative&&<div className="cdl-context-line"><span>ODER · TRAININGSALTERNATIVE</span><strong>{alternative.title} · {alternative.minutes} Min.</strong><small>Eine Variante auswählen, nicht beide trainieren.</small>{impact?.allowed&&<p className="wti-alternative-impact">Wochenprognose: {impact.afterKm?.toLocaleString('de-DE')} km statt {budget?.forecastKm?.toLocaleString('de-DE')} km.</p>}</div>}
     {x.current!=='Kein Training eingetragen'&&<div className="cdl-context-line">
      <span>{x.state==='calendar'?'IM KALENDER':'DEIN GRUPPENTERMIN'}</span>
      <strong>{x.current}</strong>
      {x.state==='calendar'&&<small>Bestehender Eintrag wird nicht überschrieben</small>}
     </div>}
     <div className="cdl-actions">
      {day.selectedGroup?<button className="cdl-primary" type="button" onClick={()=>onCalendar(day.date)}>
        <Icon name="calendar-days"/> Teilnahme im Kalender prüfen <Icon name="arrow-up-right"/></button>:
       alreadyDecided?
       <button className="cdl-primary" type="button" disabled={saving}
        onClick={()=>onReset(day.date)}><Icon name="rotate-ccw"/> Umentscheiden</button>:
       x.actionable?
       <button className="cdl-primary" type="button" disabled={saving}
        onClick={()=>onReview(day.date)}>
        <Icon name="check"/> {reviewIsOpen?'Entwurf unten bestätigen':alternative?'Trainingsvariante auswählen':'Annehmen · Entwurf prüfen'}
        <Icon name="arrow-up-right"/></button>:
       x.state==='calendar'?
       <button className="cdl-primary" type="button" onClick={()=>onCalendar(day.date)}>
        <Icon name="calendar-days"/> Im Kalender prüfen <Icon name="arrow-up-right"/></button>:
       day.kind==='recovery'?
       <button className="cdl-primary cdl-nonwrite" type="button" disabled={saving}
        onClick={()=>onAcceptRest(day.date)}><Icon name="check"/> Erholungstag annehmen</button>:
       <button className="cdl-primary cdl-nonwrite" type="button" onClick={onPlan}>
        <Icon name="calendar-days"/> Wochenplan ansehen</button>}
      {canChoose&&!alreadyDecided&&<>
       <button className="cdl-secondary cdl-decline" type="button" disabled={saving}
        onClick={()=>onDecline(day.date)}><Icon name="x"/> Ablehnen</button>
       <button className="cdl-secondary cdl-custom" type="button" disabled={saving}
        onClick={()=>onCustom(day.date)}><Icon name="pencil"/> Eigener Vorschlag</button>
      </>}

     </div>
     <CoachUnitOverride plan={plan} snapshot={snapshot} date={day.date} disabled={saving}/>
     <p className="cdl-smallprint">Ein Workout bleibt bis zur separaten Freigabe ein Entwurf.</p>
    </div>
   </article>
   <article className="cdl-why">
    <div className="cdl-why-head"><span className="cdl-overline">THE REASONING / ECHTE DATEN</span>
     <span className="cdl-star" aria-hidden="true">✦</span></div>
    <h4>Warum dieser Vorschlag?</h4>
    <div className="cdl-specific"><strong>Für {dated(day.date)}:</strong> {x.reason}</div>
    {evidenceLoading&&<p className="cdl-evidence-loading">Prüfe die letzte Garmin-Einheit und Intervals.icu …</p>}
    <details className="cdl-why-detail">
     <summary>Trainingsdaten und Begründung aufklappen <Icon name="chevron-down"/></summary>
    <div className="cdl-factors">
     {x.causes.map((c,i)=><div className="cdl-factor" key={c.key}>
      <span className="cdl-factor-number">{String(i+1).padStart(2,'0')}</span>
      <div><strong>{c.title}</strong><p>{c.text}</p></div>
      <span className={'cdl-factor-dot cdl-factor-'+c.key} aria-hidden="true"/>
     </div>)}
    </div>
    {x.flags.length>0&&<p className="cdl-flags"><strong>Zusätzliche Signale:</strong> {x.flags.join(' · ')}</p>}
    </details>
    <p className="cdl-why-foot">{x.attentionText} Kein künstlicher Readiness-Wert und keine medizinische Freigabe.</p>
   </article>
  </div>
 </section>
}
