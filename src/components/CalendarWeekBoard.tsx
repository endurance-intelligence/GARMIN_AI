/** Seven-day calendar: what happened and what is scheduled.
 * Detailed recovery metrics belong on the Coach page, not in each date cell.
 */
import {useEffect,useMemo,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import '../styles/calendar-week-board.css'
import {completedWeeklyOption} from '../lib/weeklyOptionCompletion'
import {FixedTrainingWeather} from './FixedTrainingWeather'
import type {CoachDay} from '../lib/coachSevenDay.mjs'
import {coachDayPresentation} from '../lib/coachDayPresentation.mjs'
import type {QuickCoachAction,QuickDecisionChoice} from '../lib/calendarQuickAccept.mjs'
import {TrainingQualityMark} from './TrainingQualityMark'
import {savedQualityIntent} from '../lib/trainingIntent.mjs'
import {reconcileActualRows} from '../lib/trainingHistory.mjs'
import {trainingFocusLabel,plannedTrainingFocus} from '../lib/trainingFocusLabel'
import {normalizeGarminRpe} from '../lib/garminPerception.mjs'
import {complementarySessionLoad} from '../lib/goalTrainingFocus.mjs'
import {calendarPlanCompletion,completionLabel,calendarLogicalProjection} from '../lib/calendarPlanCompletion.mjs'
import {storedTrackAppointment} from '../lib/trackPlanLink.mjs'
import type {TrackPlanLink} from '../lib/trackPlanLink.mjs'
import {isRecordedRestDay} from '../lib/calendarMonth.mjs'
import {calendarRaceGoals,raceGoalMeta} from '../lib/goalPortfolio.mjs'
import type {PortfolioGoal} from '../lib/goalPortfolio.mjs'
import {completionPerformanceSummary} from '../lib/movementCompletion.mjs'

export type CalendarActivity={activity_id:string;activity_name:string|null;start_time_local:string;
 sport_type:string;distance_m:number|null;duration_s:number|null;
 average_heart_rate:number|null;rpe_raw:number|null;logical_group_id?:string;logical_member_ids?:string[]}
type Daily={metric_date:string;hrv_ms:number|null;resting_heart_rate:number|null;
 sleep_seconds:number|null;stress_avg:number|null;body_battery_max:number|null}
type Manual={id:string;session_date:string;kind:string;duration_minutes:number;rowing_distance_m:number|null;rpe:number|null;exercise_ids?:string[];exercise_performance?:Array<{exerciseId:string;weightKg:number;reps:number|null;seconds:number|null}>;recording_source?:string;garmin_activity_id?:string|null}
type WeekResponse={start:string;endExclusive:string;activities:CalendarActivity[];health:Daily[];manual:Manual[];logicalGroups?:unknown[];logicalConflicts?:unknown[]}
type Opportunity={code:string;weekday:number;start_time:string;title:string;sport?:string;location_label:string;location_lat:number;location_lon:number;enabled?:boolean}
type Choice={option_code:string;training_date:string;choice:string}
export type BoardPlan={id:string;training_date:string;title:string;state:string;session_type:string;archive_snapshot?:unknown}
type Props={active:boolean;start:string;selected:string;today:string;
 onSelect:(day:string)=>void;plans:BoardPlan[];planHistoryFrom?:string|null;trackLinks?:TrackPlanLink[];completionSnapshot?:unknown;coachDays?:CoachDay[];raceGoals?:PortfolioGoal[];refreshKey?:number;quickAction?:(date:string)=>QuickCoachAction;quickDecision?:(date:string)=>boolean;onQuickAccept?:(day:CoachDay,choice:QuickDecisionChoice)=>void;quickBusy?:boolean;onActivities?:(value:{start:string;activities:CalendarActivity[];manualDates:string[];logicalGroups?:unknown[]}|null)=>void}
const plusDay=(date:string,n:number)=>
 new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
function weekNumber(date:string){
 const d=new Date(date+'T12:00:00Z')
 d.setUTCHours(0,0,0,0)
 d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7))
 const first=new Date(Date.UTC(d.getUTCFullYear(),0,1))
 return 1+Math.floor(((d.getTime()-first.getTime())/86400000)/7)
}
const fmt=(n:number,decimals=0)=>n.toLocaleString('de-DE',{
 minimumFractionDigits:decimals,maximumFractionDigits:decimals})
const minutes=(s:number|null)=>typeof s==='number'&&Number.isFinite(s)&&s>0?Math.round(s/60):0
const sportKind=(s:string)=>/run|jog|trail|treadmill/.test(s.toLowerCase())?'run':
 /soccer|football/.test(s.toLowerCase())?'football':
 /strength|mobility|yoga|pilates/.test(s.toLowerCase())?'strength':
 /rowing/.test(s.toLowerCase())?'rowing':'other'
async function read(endpoint:string){
 if(!garminSupabase)throw Error('Garmin-Anmeldung fehlt.')
 const {data:{session}}=await garminSupabase.auth.getSession()
 if(!session)throw Error('Bitte anmelden.')
 const response=await fetch(garminSupabaseUrl+'/functions/v1/'+endpoint,{
  cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}})
 if(!response.ok)throw Error('Kalenderdaten derzeit nicht erreichbar ('+response.status+')')
 return await response.json() as Record<string,unknown>
}
export function CalendarWeekBoard({active,start,selected,today,onSelect,plans,planHistoryFrom=null,trackLinks=[],completionSnapshot,coachDays=[],raceGoals=[],refreshKey=0,quickAction,quickDecision,onQuickAccept,quickBusy=false,onActivities}:Props){
 const [data,setData]=useState<WeekResponse|null>(null)
 const [options,setOptions]=useState<Opportunity[]>([])
 const [choices,setChoices]=useState<Choice[]>([])
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(false)
 useEffect(()=>{
  if(!active)return
  let mounted=true
  setLoading(true);setError('');setData(null);setOptions([]);setChoices([])
  if(start>plusDay(today,180)){setLoading(false);setError('Außerhalb des aktuellen Trainingsdatenhorizonts. Gespeicherte Ziele bleiben sichtbar.');return}
  void Promise.allSettled([
   read('garmin-week-board?start='+encodeURIComponent(start)),
   read('garmin-weekly-options')
  ]).then(results=>{
   if(!mounted)return
   if(results[0].status==='fulfilled')setData(results[0].value as unknown as WeekResponse)
   else{setData(null);setError('Garmin-Aktivitäten und Tageswerte für diese Woche nicht erreichbar.')}
   if(results[1].status==='fulfilled'){
    const value=results[1].value
    setOptions(Array.isArray(value.options)?value.options as Opportunity[]:[])
    setChoices(Array.isArray(value.choices)?value.choices as Choice[]:[])
   }
  }).finally(()=>{if(mounted)setLoading(false)})
  return ()=>{mounted=false}
 },[active,start,refreshKey,today])
 // Never show another week's activity totals during loading.
 const visibleData=data?.start===start?data:null
 useEffect(()=>{onActivities?.(visibleData?{start:visibleData.start,activities:visibleData.activities,logicalGroups:visibleData.logicalGroups,manualDates:(visibleData.manual||[]).map(m=>m.session_date)}:null)},[visibleData,onActivities])
 const days=useMemo(()=>Array.from({length:7},(_,i)=>plusDay(start,i)),[start])
 const actualRows=useMemo(()=>reconcileActualRows(visibleData?.activities||[],visibleData?.manual||[],today),[visibleData,today])
 const shortDay=(day:string)=>new Intl.DateTimeFormat('de-DE',{weekday:'short',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'))
 const dayLabel=(day:string)=>day.slice(8,10)+'.'+day.slice(5,7)+'.'
 const calendarDays=days.map((day,index)=>{
  const originalActs=actualRows.activities.filter(x=>x.start_time_local?.slice(0,10)===day)
  const manual=actualRows.manual.filter(x=>x.session_date===day)
  const saved=plans.filter(p=>p.training_date===day&&p.state!=='cancelled')
  const rawCompletion=calendarPlanCompletion({date:day,today,plans,activities:visibleData?.activities,snapshot:completionSnapshot,trackLinks})
  const {activities:acts,completion}=calendarLogicalProjection(originalActs,visibleData?.logicalGroups,rawCompletion)
  const local=saved.filter(p=>!completion.byPlan.has(p.id))
  const candidate=coachDays.find(x=>x.date===day)
  const races=calendarRaceGoals(raceGoals,day)
  const raceDay=races.length>0||candidate?.kind==='race'
  const linked=trackLinks.find(l=>l.date===day&&saved.some(p=>p.id===l.planId))
  // The recorded race takes precedence over the regular Saturday club slot.
  const slot=options.filter(x=>x.enabled!==false&&x.weekday===index+1&&day>=today&&
    (!raceDay||choices.some(c=>c.training_date===day&&c.option_code===x.code&&c.choice==='selected'))&&x.code!==linked?.code&&!completedWeeklyOption(x,day,acts,options))
  // Even a conflicting local plan must never hide the real race goal.
  const coach=day>=today&&candidate&&!races.length&&
   (candidate.kind==='race'||(!candidate.selectedGroup&&!local.length&&!acts.length&&!manual.length&&
    !['existing','completed','chosen','option'].includes(candidate.kind)))?candidate:null
  return {day,index,acts,manual,local,slot,linked,completion,coach,presentation:coach?coachDayPresentation(coach):null,races,raceDay,groupAdvice:candidate?.selectedGroup,dayIntent:candidate,rhythm:candidate?.rhythm||[]}
 })
 return <section className="hwb-root" aria-label="Wochenübersicht mit echten Garmin-Aktivitäten und Gesundheitsdaten">
  <div className="hwb-title">
   <div><span className="hwb-eyebrow">DEIN TRAININGSRHYTHMUS</span>
    <h3>Deine Woche auf einen Blick.</h3></div>
   <span className="hwb-period">KW {weekNumber(start)} · {dayLabel(start)} – {dayLabel(days[6])}</span>
  </div>
  <div className="hwb-layout">
   <div className="hwb-scroll" role="region" aria-label="Sieben Wochentage" tabIndex={0}>
    <div className="hwb-days">
     {calendarDays.map(({day,acts,manual,local,slot,linked,completion,coach,presentation,races,raceDay,groupAdvice,dayIntent,rhythm})=>
      <section key={day} className={'hwb-day'+(day===selected?' is-selected':'')+(day===today?' is-today':'')}
       aria-label={shortDay(day)+' '+dayLabel(day)}>
       <button type="button" className="hwb-day-header"
        aria-pressed={day===selected} onClick={()=>onSelect(day)}>
        <span className="hwb-date"><span>{shortDay(day)}</span><b>{day.slice(8,10)}<small>.{day.slice(5,7)}.</small></b></span>
        <span className="hwb-day-hint">{day===today?'Heute':day===selected?'Ausgewählt':''}</span>
       </button>
       <div className="hwb-day-cards">
        {races.map(goal=><button type="button" className="hwb-card is-coach is-race" key={'event-'+goal.id} onClick={()=>onSelect(day)}><span className="hwb-card-label">🏁 {day<today?'VERGANGENES ZIEL':goal.primary?'EVENT / HAUPTZIEL':'EVENT / WEITERES ZIEL'}</span><strong>{goal.race_name}</strong><span>{raceGoalMeta(goal)}</span>{goal.race_location&&<small>{goal.race_location}</small>}</button>)}
        {acts.map(activity=>{
         const type=sportKind(activity.sport_type)
         const match=completion.byActivity.get(String(activity.activity_id))
         const matchedPlayer=actualRows.matchedManual.get(String(activity.activity_id))
         const km=type==='run'&&Number(activity.distance_m)>0?
          fmt(Number(activity.distance_m)/1000,1)+' km':''
         const time=minutes(activity.duration_s)
         return <button type="button" className={'hwb-card is-actual type-'+type}
           onClick={()=>onSelect(day)} key={'a-'+activity.activity_id}>
           <span className="hwb-card-label">● GEMACHT / GARMIN</span>
           <strong>{match?.title||activity.activity_name||activity.sport_type}</strong>
           {activity.logical_member_ids&&<small>Verbunden · {activity.logical_member_ids.length} Originalaufzeichnungen</small>}
           {match&&<small>{completionLabel(match)} · {activity.activity_name||activity.sport_type}</small>}
           <span>{[time?time+' Min.':'',km].filter(Boolean).join(' · ')}</span>
           {typeof activity.average_heart_rate==='number'&&
            <small>Ø HF {Math.round(activity.average_heart_rate)} bpm</small>}
           {normalizeGarminRpe(activity.rpe_raw)!==null&&<small>RPE {normalizeGarminRpe(activity.rpe_raw)}/10</small>}
           {!activity.logical_member_ids&&matchedPlayer?.recording_source==='movement_player'&&<small>Player-Ist: RPE {matchedPlayer.rpe}/10{completionPerformanceSummary(matchedPlayer.exercise_performance)?' · '+completionPerformanceSummary(matchedPlayer.exercise_performance):''}</small>}
          </button>
        })}
        {manual.map(m=>{const load=complementarySessionLoad({kind:m.kind,minutes:m.duration_minutes,rpe:m.rpe,exerciseIds:m.exercise_ids});return <button type="button" className="hwb-card is-manual"
         onClick={()=>onSelect(day)} key={'m-'+m.id}>
          <span className="hwb-card-label">● {m.recording_source==='movement_player'?'PLAYER':'ERFASST'} / {load.intensity==='high'?'INTENSIV':load.intensity==='moderate'?'MODERAT':load.intensity==='light'?'LEICHT':'ERGÄNZEND'}</span>
          <strong>{load.label}</strong>
          <span>{m.duration_minutes} Minuten</span>
          <small>{load.rpe===null?load.intensity==='recovery'?'Regenerativ · keine Belastung erfunden':'RPE nicht erfasst · Belastung nicht erfunden':'RPE '+load.rpe+'/10 · '+(load.intensity==='high'?'intensiv':load.intensity==='moderate'?'moderat':load.intensity==='light'?'leicht':'regenerativ')}</small>
          {completionPerformanceSummary(m.exercise_performance)&&<small>Ist: {completionPerformanceSummary(m.exercise_performance)}</small>}
         </button>})}
        {local.map(plan=><button type="button" className="hwb-card is-planned"
          key={'p-'+plan.id} onClick={()=>onSelect(day)}>
         <span className="hwb-card-label">◌ {linked?.planId===plan.id?'ORC TRACK':'GARMIN_AI'} / {plan.state==='draft'?'ENTWURF':'GEPLANT'}</span>
         <strong>{plan.title}</strong>
         {linked?.planId===plan.id?<><span>{linked.startTime} Uhr · {linked.location}</span><FixedTrainingWeather active={active} compact date={day} time={linked.startTime} location={linked.location} latitude={linked.latitude} longitude={linked.longitude}/></>:<PlanAppointmentLine snapshot={plan.archive_snapshot} date={day} active={active}/>}
         {day>=today&&<TrainingQualityMark compact intent={savedQualityIntent(plan)} blocked={dayIntent?.qualityBlocked}/>}
         <small>{plannedTrainingFocus(plan,dayIntent?.qualityBlocked)}</small>
        </button>)}
        {coach&&presentation&&<div key={'coach-'+day} className="hwb-coach-stack" data-coach-day={day}><button type="button" onClick={()=>onSelect(day)}
         className={'hwb-card is-coach'+(coach.kind==='race'?' is-race':coach.approvable?' is-coach-offer':' is-coach-info')+(coach.decision==='declined'?' is-rejected':'')}>
         <span className="hwb-card-label">{presentation.conditional?'✦ COACH / VORLÄUFIG':coach.kind==='race'?
          '🏁 RENNTAG / COACH':coach.approvable?
          '✦ COACH / VORSCHLAG':coach.decision==='declined'?'✕ COACH / ABGELEHNT':'✦ COACH / ANSAGE'}</span>
         {presentation.taperRecovery?<strong>{presentation.title}</strong>:<strong>{coach.title}</strong>}{coach.kind!=='option'&&<TrainingQualityMark compact intent={coach.qualityIntent} blocked={coach.qualityBlocked}/>}{coach.recoveryMobility&&<small>Optional: 5–10 Min. sanfte Mobility</small>}
         {presentation.conditional?<span>{presentation.amount} · {presentation.detail}</span>:coach.minutes!==null&&<span>{coach.minutes} Minuten{coach.decision?'':' · noch nicht eingetragen'}</span>}
         {presentation.taperRecovery&&<span className="hwb-coach-guard">{presentation.guardTitle?'Aktuell: '+presentation.guardTitle:presentation.detail}{presentation.conditional?' · nicht freigegeben': ''}</span>}
         {coach.weeklyAdjustment&&<span className="hwb-coach-adjustment">Geändert · <del>{coach.weeklyAdjustment.from} Min.</del> → {coach.weeklyAdjustment.to} Min.</span>}
         <small>{trainingFocusLabel(coach)}{coach.decision==='accepted'?' · angenommen':coach.decision==='declined'?' · abgelehnt':''}</small>
        </button>{!presentation.conditional&&quickDecision?.(day)&&onQuickAccept&&<div className="hwb-quick-segment" role="group" aria-label={'Entscheidung '+dayLabel(day)}>
         {([{choice:'accepted',symbol:'✓',label:quickAction?.(day)==='choose'?'Variante wählen':presentation.taperRecovery?'Erholungstag annehmen':'Annehmen'},{choice:'open',symbol:'50:50',label:'Vielleicht'},{choice:'declined',symbol:'✕',label:'Ablehnen'}] as const).map(item=><button key={item.choice} type="button" className={'hwb-quick-accept hwb-quick-'+item.choice} aria-label={item.label+' · '+coach.title+' · '+dayLabel(day)} title={item.label} aria-pressed={(coach.decision||'open')===item.choice} disabled={quickBusy||loading||!visibleData} onClick={()=>onQuickAccept(coach,item.choice)}>{item.symbol}</button>)}
        </div>}{quickDecision?.(day)&&quickAction?.(day)==='draft'&&coach.sport==='running'&&<small className="hwb-quick-note">✓ Entwurf · 18:00</small>}{quickDecision?.(day)&&quickAction?.(day)==='choose'&&<small className="hwb-quick-note">✓ Variante wählen</small>}</div>}
        {rhythm.filter(e=>e.status==='paused').map(e=><button type="button" className="hwb-card is-rhythm is-paused" key={'rhythm-'+e.kind} onClick={()=>onSelect(day)}><span className="hwb-card-label">WUNSCHTAG · PAUSIERT</span><strong>{e.title}</strong><small>{e.minutes} Min. · {e.reason}</small></button>)}
        {slot.map(option=>{
         const choice=groupAdvice?.code===option.code?'selected':choices.find(x=>x.training_date===day&&x.option_code===option.code)?.choice||'open'
         const selected=choice==='selected'
         const guidance=groupAdvice?.code===option.code?groupAdvice:null
         const discouraged=raceDay||guidance?.advice==='skip'||coach?.reason.startsWith('Coach-Entscheidung:')||false
         return <button type="button" key={'o-'+option.code}
           onClick={()=>onSelect(day)} className={'hwb-card '+(selected?'is-confirmed-group':'is-option')+(choice==='skipped'?' is-muted':'')+
            (discouraged?' is-discouraged':'')}>
          <span className="hwb-card-label">{selected?'✓ TEILNAHME BESTÄTIGT':choice==='skipped'?'ABGESAGT / AUSGELASSEN':discouraged?'◇ OPTION / COACH RÄT AB':'◇ OPTION / OFFEN'}</span>
          <strong>{option.title}</strong>
          {choice!=='skipped'&&!discouraged&&(dayIntent?.selectedGroup?.code===option.code||!dayIntent?.selectedGroup&&(dayIntent?.title===option.title||dayIntent?.title===option.title+' (optional)'))&&<TrainingQualityMark compact intent={dayIntent?.qualityIntent} blocked={dayIntent?.qualityBlocked}/>}
          {selected&&raceDay&&<small className="hwb-group-guidance">Zusätzliches Training am Eventtag · Belastung prüfen</small>}
          {selected&&guidance&&<small className="hwb-group-guidance">{guidance.advice==='skip'?'Coach rät ab · Hinweise ansehen':guidance.advice==='easy'?'Coach: verkürzt & sehr locker':'Coach-Hinweise ansehen'}</small>}
          {discouraged&&!selected&&choice!=='skipped'&&<small>Coach-Empfehlung oben hat Vorrang; keine automatische Trainingsfreigabe.</small>}
          {presentation?.taperRecovery&&!discouraged&&choice==='open'&&option.sport==='running'&&<small>{presentation.conditional?'Nur die lockere Variante nach Neubewertung prüfen.':'Aktuell Erholung empfohlen.'} Gruppentermin ist keine Trainingsfreigabe.</small>}
          <span>{option.start_time.slice(0,5)} Uhr · {option.location_label}</span>
          {choice!=='skipped'&&<FixedTrainingWeather active={active} compact date={day} time={option.start_time}
           location={option.location_label} latitude={option.location_lat} longitude={option.location_lon}/>}
         </button>
        })}
        {!acts.length&&!manual.length&&!local.length&&!slot.length&&!coach&&!rhythm.length&&!races.length&&
         <span className="hwb-empty">{loading?"Lade …":!visibleData?"Daten fehlen":isRecordedRestDay(day,today,true,planHistoryFrom,0,0)?"Erholung / Regeneration":day<today?"Planungsdaten nicht vollständig":"Noch nichts eingetragen"}</span>}
       </div>
      </section>
     )}
    </div>
   </div>
  </div>
  {!!visibleData?.logicalConflicts?.length&&<p className="hwb-error" role="status">Einige Trainingsverknüpfungen sind nicht auswertbar. Originalaufzeichnungen bleiben sichtbar.</p>}
  {error&&<p className="hwb-error" role="alert">{error}</p>}
  <p className="hwb-foot">Garmin = tatsächlich absolviert · GARMIN_AI = gespeicherter Plan ·
   Coach-Vorschlag = noch nicht übernommen · Option = freiwilliger Gruppentermin.
   Gespeicherte Wettkampfziele sind eigenständige Termine. Coach-Hinweise sind keine Kalendereinträge. Über die Tagesdetails erreichst du den Coach.</p>
 </section>
}

function PlanAppointmentLine({snapshot,date,active}:{snapshot:unknown;date:string;active:boolean}){const a=storedTrackAppointment(snapshot);return a?<><span>{a.startTime} Uhr · {a.location}</span>{a.mode==='fixed'&&<FixedTrainingWeather active={active} compact date={date} time={a.startTime} location={a.location} latitude={a.latitude} longitude={a.longitude}/>}</>:null}
