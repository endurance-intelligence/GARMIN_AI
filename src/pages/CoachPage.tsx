import {useEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Icon} from '../components/Icon'
import {CoachRecoveryResponseCard} from '../components/CoachRecoveryResponseCard'
import {ManualCycleCard} from '../components/ManualCycleCard'
import {HealthCoachContextCard} from '../components/HealthCoachContextCard'
import {WeighReminder} from '../components/WeighReminder'
import {SyncCenter} from '../components/SyncCenter'
import {CoachTodayWeather} from '../components/CoachTodayWeather'
import {CoachGlance} from '../components/CoachGlance'
import {CoachHealthStatus} from '../components/CoachHealthStatus'
import {ArchivedWeekLearningCard} from '../components/ArchivedWeekLearningCard'
import {showArchivedLearning} from '../lib/learningVisibility.mjs'
import {TrainingWeekArchive} from '../components/TrainingWeekArchive'
import {makePlanSnapshot} from '../lib/trainingHistory.mjs'
import {CoachHeaderWeather} from '../components/CoachHeaderWeather'
import {WeeklyTrainingCard} from '../components/WeeklyTrainingCard'
import {coachDayPresentation} from '../lib/coachDayPresentation.mjs'
import {CoachWeeklyCheckin} from '../components/CoachWeeklyCheckin'
import {CoachDailyBrief} from '../components/CoachDailyBrief'
import {AthleteCockpit} from '../components/AthleteCockpit'
import {dailyAssessmentTone} from '../lib/workspaceAssessment.mjs'
import {WorkspaceHeader,WorkspaceSections} from '../components/WorkspaceSections'
import {snapshotTrainingIntelligence} from '../lib/trainingIntelligence.mjs'
import {athleteCockpit} from '../lib/athleteCockpit.mjs'
import type {RaceLocation,CoachView,SessionSection} from '../lib/workspaceRoute.mjs'
import {trainingAlternativeForDate} from '../lib/goalTrainingFocus.mjs'
import {AskCoachCard} from '../components/AskCoachCard'
import {trainingFocusLabel,plannedTrainingFocus} from '../lib/trainingFocusLabel'
import {coachAddDays} from '../lib/coachSevenDay.mjs'
import {buildCoachDailyBrief} from '../lib/coachDailyBrief.mjs'
import {useCurrentCoachSnapshot} from '../components/CurrentCoachSnapshot'
import '../styles/coach-glance.css'
import '../styles/coach-roadmap.css'
import type {Page} from '../navigation'

const views=[{id:'today',label:'Heute'},{id:'morning',label:'Morgencheck'},{id:'week',label:'Trainingswoche'}] as const
export function CoachPage({active,onGo,onOpenCalendar,onOpenDecision,onOpenSession,onOpenRace,view,onView,onOpenRoadmap}: {
 active:boolean;view:CoachView;onView:(v:CoachView)=>void;onOpenRoadmap:()=>void;onGo:(page:Page)=>void;onOpenCalendar:(date?:string)=>void;onOpenDecision:(date:string)=>void;onOpenSession:(id:string,section?:SessionSection)=>void;onOpenRace:(route:RaceLocation)=>void
}) {
  const [weightOpen,setWeightOpen]=useState(false)
  const [askOpen,setAskOpen]=useState(false)
  const askDialog=useRef<HTMLDialogElement|null>(null)
  const askTrigger=useRef<HTMLButtonElement|null>(null)
  const [healthOpenToken,setHealthOpenToken]=useState(0)
  const [savedWeight,setSavedWeight]=useState<number|null>(null)
  const [savedWeightDelivery,setSavedWeightDelivery]=useState<'not_published'|'confirmed'|'needs_review'>('not_published')
  const {snapshot:sharedSnapshot,plan:dailyPlan,today:coachToday,error:snapshotError,loading:snapshotLoading}=useCurrentCoachSnapshot()
 const [weatherAnswer,setWeatherAnswer]=useState<{date:string;text:string}|null>(null)
  const currentBudget=dailyPlan?.weeklyBudgets?.find(w=>w.current)
  const archiveSnapshot=currentBudget&&dailyPlan&&sharedSnapshot?makePlanSnapshot({budget:currentBudget,days:dailyPlan.days,plans:sharedSnapshot.plans.entries,options:sharedSnapshot.options.options,choices:sharedSnapshot.options.choices,today:coachToday,goalName:dailyPlan.goalProfile?.name??null}):null
  const fuelEvidence=sharedSnapshot?.recentFuelEvidence
  const fuelLabels={good:'Gut vertragen',watch:'Auffällig',bad:'Nicht gut vertragen'} as const
  const showFuelEvidence=!!fuelEvidence&&/^[0-9]{5,20}$/.test(fuelEvidence.activityId)&&/^\d{4}-\d{2}-\d{2}$/.test(fuelEvidence.date)&&Array.isArray(fuelEvidence.tolerances)&&fuelEvidence.tolerances.length>0&&fuelEvidence.tolerances.every(t=>Object.prototype.hasOwnProperty.call(fuelLabels,t))
  const dailyBrief=useMemo(()=>dailyPlan&&sharedSnapshot?
   buildCoachDailyBrief({today:coachToday,plan:dailyPlan,health:sharedSnapshot.health}):null,
   [dailyPlan,sharedSnapshot,coachToday])
  const intelligence=useMemo(()=>snapshotTrainingIntelligence(sharedSnapshot,coachToday),[sharedSnapshot,coachToday])
  const cockpit=useMemo(()=>athleteCockpit(sharedSnapshot,coachToday),[sharedSnapshot,coachToday])
  const todayLoad=dailyPlan?.days.find(day=>day.date===coachToday)?.complementaryLoad||null
  const openCoachDecision=()=>onOpenDecision(coachToday)
  const openAskCoach=()=>setAskOpen(true)
  const closeAskCoach=()=>{askDialog.current?.close();setAskOpen(false)}
  useEffect(()=>{
    if(!active||!askOpen){if(!active)setAskOpen(false);return}
    const dialog=askDialog.current
    if(dialog&&!dialog.open)dialog.showModal()
    return ()=>{if(dialog?.open)dialog.close()}
  },[active,askOpen])
  const tomorrow=coachAddDays(coachToday,1)
  const nextDay=dailyPlan?.days.find(day=>day.date===tomorrow)
  const tomorrowEntries=useMemo(()=>{
   const entries:{key:string;title:string;focus:string;meta:string}[]=[]
   if(!nextDay||!sharedSnapshot)return entries
   for(const p of sharedSnapshot.plans.entries){
    if(p.training_date!==tomorrow||!['draft','pending','confirmed'].includes(String(p.state)))continue
    const snapshot=p.archive_snapshot&&typeof p.archive_snapshot==='object'?p.archive_snapshot as Record<string,unknown>:{}
    const time=typeof snapshot.startTime==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(snapshot.startTime)?snapshot.startTime+' Uhr':''
    entries.push({key:'plan-'+String(p.id),title:String(p.title||'Geplantes Training'),focus:plannedTrainingFocus(p,nextDay.qualityBlocked),meta:[time,p.state==='draft'?'Entwurf':p.state==='pending'?'Freigabe erteilt':'Im Kalender'].filter(Boolean).join(' · ')})
   }
   const group=nextDay.selectedGroup
   const options=Array.isArray(sharedSnapshot.options.options)?sharedSnapshot.options.options as Record<string,unknown>[]:[]
   const choices=Array.isArray(sharedSnapshot.options.choices)?sharedSnapshot.options.choices as Record<string,unknown>[]:[]
   for(const option of options){
    if(option.enabled===false||!choices.some(choice=>choice.training_date===tomorrow&&choice.option_code===option.code&&choice.choice==='selected'))continue
    const code=String(option.code),title=String(option.title||'Gruppentraining')
    const advice=group?.code===code?group:undefined
    const time=typeof option.start_time==='string'?option.start_time.slice(0,5)+' Uhr':''
    entries.push({key:'group-'+code,title,focus:advice?trainingFocusLabel(nextDay):trainingFocusLabel({sport:String(option.sport||''),selectedGroup:{code,title}}),meta:[time,typeof option.location_label==='string'?option.location_label:'','Zugesagt'].filter(Boolean).join(' · ')})
   }
   if(group&&!entries.some(p=>p.key==='group-'+group.code))entries.push({key:'group-'+group.code,title:group.title,focus:trainingFocusLabel(nextDay),meta:[group.startTime?group.startTime+' Uhr':'',group.location,'Zugesagt'].filter(Boolean).join(' · ')})
   if(nextDay.kind==='race')entries.unshift({key:'race',title:nextDay.title,focus:'Wettkampf',meta:''})
   if(!entries.length){
    const v=coachDayPresentation(nextDay)
    entries.push({key:'coach',title:v.title,focus:v.taperRecovery?v.detail:trainingFocusLabel(nextDay),meta:v.conditional?v.amount+' · vorläufig':[nextDay.minutes?nextDay.minutes+' Min.':'',nextDay.approvable?'Coach-Vorschlag':'Ausblick'].filter(Boolean).join(' · ')})
   }
   return entries
  },[nextDay,sharedSnapshot,tomorrow])
  const openProgressHistory=()=>{onGo('training');window.dispatchEvent(new Event('garmin-ai-open-training-development'))}
  const closeRef=useRef<HTMLButtonElement|null>(null)
  useEffect(()=>{
    if(!weightOpen)return
    const previous=document.body.style.overflow
    document.body.style.overflow='hidden'
    const focus=requestAnimationFrame(()=>closeRef.current?.focus())
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();setWeightOpen(false)}
    }
    window.addEventListener('keydown',onKey)
    return ()=>{
      cancelAnimationFrame(focus)
      document.body.style.overflow=previous
      window.removeEventListener('keydown',onKey)
    }
  },[weightOpen])

  return (
<section className={active?'page active co-home':'page co-home'}>
 <WorkspaceHeader title="Dein Coach" className="co-header" actions={<div className="co-header-actions">
   <CoachHeaderWeather active={active}/>
   <button type="button" className="co-ask-action" ref={askTrigger} aria-haspopup="dialog" disabled={!dailyPlan||snapshotLoading||snapshotError} onClick={openAskCoach}><Icon name="message-circle"/> Coach fragen</button>
   <CoachHealthStatus active={active} openToken={healthOpenToken} life={sharedSnapshot?.life}
    onChanged={()=>window.dispatchEvent(new Event('garmin-ai-coach-changed'))}/>
   <button type="button" className="co-weight-action" aria-haspopup="dialog"
    onClick={()=>setWeightOpen(true)} title="Gewicht hinzufügen">
    <Icon name="scale"/> Gewicht
   </button>
  </div>}><time className="co-header-date" dateTime={coachToday}>{new Intl.DateTimeFormat("de-DE",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}).format(new Date(coachToday+"T12:00:00Z"))}</time>
 {view==='today'&&<p>I fall. I rise. I show up. I improve.</p>}</WorkspaceHeader>
 <WorkspaceSections label="Coach-Bereich" items={views} value={view} onChange={onView}/>
 <WeighReminder active={active} today={coachToday} onWeigh={()=>setWeightOpen(true)}/>
 {savedWeight!==null&&<p role="status" className="co-saved-note">
  {savedWeight.toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})} kg gespeichert ·
  {savedWeightDelivery==='confirmed'?' Intervals.icu bestätigt, nicht Garmin Connect':
   savedWeightDelivery==='needs_review'?' Intervals.icu-Übertragung prüfen':' nur in GARMIN_AI gespeichert'}
  
 </p>}

 {view==='today'&&dailyBrief&&!snapshotLoading&&!snapshotError&&cockpit&&<AthleteCockpit today={coachToday} view={cockpit} onRace={onOpenRace} onRaceOverview={()=>onGo('race')} onSession={onOpenSession} onHistory={()=>{onGo('training');window.dispatchEvent(new Event('garmin-ai-open-training-history'))}}>
  <CoachDailyBrief brief={dailyBrief} tone={dailyAssessmentTone(dailyPlan?.days.find(day=>day.date===coachToday)??null)}
  onDecision={openCoachDecision} supplement={trainingAlternativeForDate(dailyPlan,coachToday)||(dailyPlan?.supplement?.suggestion?.date===coachToday&&dailyPlan.supplement.suggestion.mode==='existing-slot'?dailyPlan.supplement.suggestion:null)}
  weather={<CoachTodayWeather active={active} snapshot={sharedSnapshot!} plan={dailyPlan!} onReport={setWeatherAnswer}/>}/></AthleteCockpit>}

 {view==='today'&&todayLoad&&!snapshotLoading&&!snapshotError&&<section className="co-daily-followup co-load-context" aria-label="Ergänzende Belastung heute">
  <span className="co-eyebrow">{todayLoad.loadFamily==='muscular'?'MUSKULÄRE VORBELASTUNG':'ERGÄNZENDE BELASTUNG'}</span>
  <h2>{todayLoad.description}</h2>
  <p>{todayLoad.blocksQuality?
   'Der unmittelbar betroffene Qualitätsreiz wird geschützt. Bestehende Kalendereinträge werden nicht automatisch verändert.':
   'Der Coach berücksichtigt die Vorbelastung beim nächsten Laufreiz. Keine automatische Sperre und keine künstlichen Laufkilometer.'}</p>
  <button type="button" className="secondary" onClick={openCoachDecision}>Coach-Entscheidung ansehen <Icon name="arrow-up-right"/></button>
 </section>}

 {view==='today'&&nextDay&&!snapshotLoading&&!snapshotError&&<section className="co-daily-followup" aria-label="Ausblick auf morgen">
  <header className="p10-tomorrow-head"><div><span className="co-eyebrow">{tomorrow.slice(8,10)}.{tomorrow.slice(5,7)}.</span><h2>Morgen</h2></div><button type="button" className="secondary" onClick={()=>onOpenCalendar(tomorrow)}>Kalender <Icon name="arrow-up-right"/></button></header>
  <div className="p10-tomorrow-list">{tomorrowEntries.map(entry=><div className="p10-tomorrow-item" key={entry.key}><div><strong>{entry.title}</strong><small>{entry.meta}</small></div><span className="p10-focus">{entry.focus}</span></div>)}</div>
 </section>}

 {view==='week'&&(!snapshotLoading&&!snapshotError&&(intelligence||currentBudget&&dailyPlan))&&<div className="co-performance-grid">
  {currentBudget&&dailyPlan&&<WeeklyTrainingCard budget={currentBudget} days={dailyPlan.days} onOpenDay={onOpenDecision} onGoals={onOpenRoadmap}/>}
  {intelligence&&<article className="workspace-summary"><h2>Trainingsentwicklung</h2><strong>{intelligence.finding?.title??'Noch kein eindeutiger Trainingsbefund.'}</strong><button type="button" className="secondary" onClick={openProgressHistory}>Trainingsentwicklung öffnen <Icon name="arrow-up-right"/></button></article>}
 </div>}
 {(view==='morning'||snapshotError)&&(!snapshotLoading||sharedSnapshot||snapshotError)&&
  <CoachGlance active={active} onCalendar={()=>onOpenCalendar()} sharedSnapshot={snapshotError?null:sharedSnapshot} dailyPlan={snapshotLoading||snapshotError?null:dailyPlan} recoveryOnly metricsOnly compactToday={!!dailyBrief&&!snapshotLoading&&!snapshotError}>
   <span/>
  </CoachGlance>}

 {sharedSnapshot&&dailyPlan&&!snapshotError&&<CoachWeeklyCheckin active={active} today={coachToday} snapshot={sharedSnapshot} plan={dailyPlan} onCalendar={()=>onOpenCalendar()}/>}
 {view==='week'&&showFuelEvidence&&fuelEvidence&&!snapshotLoading&&!snapshotError&&<section className="co-daily-followup" aria-label="Dokumentierte Verpflegungserfahrung">
  <h2>Verpflegungserfahrung</h2>
  <p>{fuelEvidence.date.split('-').reverse().join('.')} · {fuelEvidence.tolerances.map(t=>fuelLabels[t]).join(' · ')}</p>
  <p>Deine persönliche Rückmeldung zu einer konkreten Aufzeichnung. Keine automatische Änderung deiner Trainingsempfehlung oder Verpflegungsplanung.</p>
  <button type="button" className="secondary" onClick={()=>onOpenSession(fuelEvidence.activityId,'comparison')}>Aufzeichnung ansehen <Icon name="arrow-up-right"/></button>
 </section>}
 {view==='morning'&&<ManualCycleCard active={active&&!snapshotLoading&&!snapshotError} coach onHealth={()=>onGo('settings')}/>}
 {view==='morning'&&<HealthCoachContextCard active={active&&!snapshotLoading&&!snapshotError} today={coachToday} health={sharedSnapshot?.health.metrics} onHealth={()=>onGo('health')}/>}
 {view==='morning'&&<CoachRecoveryResponseCard active={active&&!snapshotLoading&&!snapshotError} today={coachToday} boards={sharedSnapshot?.boards} health={sharedSnapshot?.health} onHealth={()=>onGo('health')}/>}
 {view==='week'&&dailyPlan?.archivedLearning&&!snapshotLoading&&!snapshotError&&showArchivedLearning(dailyPlan.archivedLearning,sharedSnapshot?.health.metrics,sharedSnapshot?.boards,coachToday)&&<ArchivedWeekLearningCard review={dailyPlan.archivedLearning}/>}
 {archiveSnapshot&&!snapshotLoading&&!snapshotError&&<div hidden={view!=='week'}><TrainingWeekArchive key={archiveSnapshot.weekStart} active={active} snapshot={archiveSnapshot} compact onHistory={()=>{onGo('training');window.dispatchEvent(new Event('garmin-ai-open-training-history'))}}/></div>}
 {snapshotLoading&&!sharedSnapshot&&!snapshotError&&<p className="co-data-note" role="status">
  Lade deine Garmin-, Kalender- und Coach-Daten gemeinsam …</p>}
 {snapshotError&&<p className="co-data-note" role="status">
  Gemeinsamer Coach-Snapshot nicht vollständig erreichbar. Die einzelnen Bereiche prüfen ihre Daten separat.</p>}
 {askOpen&&active&&createPortal(<dialog id="coach-ask" ref={askDialog} className="co-dialog co-ask-dialog"
  aria-label="Coach fragen" onClose={()=>{setAskOpen(false);askTrigger.current?.focus()}}
  onClick={event=>{if(event.target===event.currentTarget)closeAskCoach()}}>
   <div className="co-dialog-head"><strong>Coach fragen</strong><button type="button" autoFocus className="co-dialog-close" aria-label="Coach-Fragen schließen" onClick={closeAskCoach}>×</button></div>
   {sharedSnapshot&&dailyPlan&&!snapshotLoading&&!snapshotError?<AskCoachCard
    active={active} today={coachToday} snapshot={sharedSnapshot} plan={dailyPlan} weather={weatherAnswer}
    onDecision={()=>{closeAskCoach();openCoachDecision()}} onProgress={()=>{closeAskCoach();openProgressHistory()}}
    onGoals={()=>{closeAskCoach();onGo('goals')}} onSymptoms={()=>{closeAskCoach();setHealthOpenToken(n=>n+1)}}/>:<p role="status">Die Coach-Daten werden aktualisiert. Bitte erneut versuchen.</p>}
 </dialog>,document.body)}
 {weightOpen&&createPortal(<div className="co-dialog-backdrop"
   onPointerDown={event=>{if(event.currentTarget===event.target)setWeightOpen(false)}}>
   <div className="co-dialog" role="dialog" aria-modal="true" aria-label="Gewicht speichern">
    <div className="co-dialog-head"><strong>Gewicht eintragen</strong>
     <button type="button" className="co-dialog-close" ref={closeRef}
      aria-label="Gewichtsfenster schließen" onClick={()=>setWeightOpen(false)}>×</button>
    </div>
    <SyncCenter active={active&&weightOpen} mode="weight" inlineWheel onSaved={(kg,status,deliveryAttemptFailed)=>{
      setSavedWeight(kg);setSavedWeightDelivery(status)
      // Keep the dialog visible on failed remote delivery so the error is readable.
      if(!deliveryAttemptFailed)setWeightOpen(false)
    }}/>
   </div>
  </div>,document.body)}
 </section>
  )
}
