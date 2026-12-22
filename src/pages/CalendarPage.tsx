import {useEffect,useMemo,useRef,useState} from 'react'
import {workspaceDate} from '../lib/workspaceRoute.mjs'
import type {CalendarLocation,CalendarView} from '../lib/workspaceRoute.mjs'
import type {ReactNode} from 'react'
import type {Session} from '@supabase/supabase-js'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {Icon} from '../components/Icon'
import {calendarPlanCompletion,completionLabel,calendarLogicalProjection} from '../lib/calendarPlanCompletion.mjs'
import {fixedTrackAppointment,isArchiveTrainingPlan,photoTrackSource,storedTrackAppointment,trackAppointmentRequest,trackLinksForSnapshot} from '../lib/trackPlanLink.mjs'
import {TrackAppointmentFields} from '../components/TrackAppointmentFields'
import {FixedTrainingWeather} from '../components/FixedTrainingWeather'
import {TrainingWeekArchive} from '../components/TrainingWeekArchive'
import {makePlanSnapshot} from '../lib/trainingHistory.mjs'
import {TrainingQualityMark} from '../components/TrainingQualityMark'
import {WeeklyTrainingOptions} from '../components/WeeklyTrainingOptions'
import {trainingAlternativeForDate} from '../lib/goalTrainingFocus.mjs'
import {quickCoachAction,quickDecisionAvailable} from '../lib/calendarQuickAccept.mjs'
import type {QuickDecisionChoice} from '../lib/calendarQuickAccept.mjs'
import type {CoachContextPayload} from '../components/CoachLifeContext'
import {CalendarMonthBoard} from '../components/CalendarMonthBoard'
import {useRacePortfolio,openRaceGoal} from '../lib/useRacePortfolio'
import {calendarRaceGoals,raceGoalMeta,goalIdentity} from '../lib/goalPortfolio.mjs'
import {calendarWeekOffset,isRecordedRestDay} from '../lib/calendarMonth.mjs'
import {saveTrainingWeek} from '../lib/trainingHistoryApi'
import {CalendarWeekBoard} from '../components/CalendarWeekBoard'
import {IntervalsCalendarProjection} from '../components/IntervalsCalendarProjection'
import type {CalendarActivity} from '../components/CalendarWeekBoard'
import {normalizeGarminRpe} from '../lib/garminPerception.mjs'
import {FlexibleWeekSummary} from '../components/FlexibleWeekCard'
import {flexibleScheduledStarts,flexibleSessionFits} from '../lib/flexibleWeek.mjs'
import {CoachSevenDay} from '../components/CoachSevenDay'
import type {Page} from '../navigation'
import {loadCoachSnapshot} from '../lib/coachSnapshot'
import {CoachUnitOverride} from '../components/CoachUnitOverride'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import {buildSevenDayCoach} from '../lib/coachSevenDay.mjs'
import {boundedCoachReason} from '../lib/coachMemory.mjs'
import type {CoachDay} from '../lib/coachSevenDay.mjs'
import {coachDayPresentation} from '../lib/coachDayPresentation.mjs'
import {canMoveCalendarPlan,validCalendarMove} from '../lib/calendarMove.mjs'
import '../styles/horizon-calendar.css'

type Plan={
 id:string;training_date:string;title:string;state:string;session_type:string;
 sport:string;archive_workout_id?:string|null;archive_snapshot?:unknown;garmin_workout_id:number|null;notes:string;revision:number;
 intervals_event_id:number|null;intervals_published_revision:number|null;intervals_sync_status:string;intervals_export_version:number|null;
 garmin_remote_id?:number|null;confirmed_at?:string|null
}
type CalendarEntry={key:string;date:string;title:string;sub:string;note:string;source:'plan';status:string}
type IntervalsPublication={id:string;revision:number;intervals_published_revision:number|null;intervals_sync_status:string;intervals_event_id:number|null;intervals_export_version:number|null}
const LOCAL_TZ='Europe/Berlin'
function todayBerlin(){
 const parts=new Intl.DateTimeFormat('de-DE',{
  timeZone:LOCAL_TZ,year:'numeric',month:'2-digit',day:'2-digit'
 }).formatToParts(new Date())
 const value=(key:string)=>parts.find(part=>part.type===key)?.value||''
 return [value('year'),value('month'),value('day')].join('-')
}
function moveDay(iso:string,delta:number){
 return new Date(Date.parse(iso+'T12:00:00Z')+delta*86400000).toISOString().slice(0,10)
}
function monday(iso:string){
 const d=new Date(iso+'T12:00:00Z').getUTCDay()
 return moveDay(iso,-((d+6)%7))
}
function monthTitle(iso:string){
 return new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',month:'long',year:'numeric'}).format(
  new Date(iso+'T12:00:00Z'))
}
function longDate(iso:string){
 return new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long'}).format(
  new Date(iso+'T12:00:00Z'))
}
function readState(state:string){
 switch(state){
  case 'confirmed':return {text:'Mit Garmin bestätigt',type:'verified'}
  case 'pending':return {text:'Freigegeben · Intervals.icu ausstehend',type:'waiting'}
  case 'sending':return {text:'Übertragung läuft',type:'waiting'}
  case 'needs_review':return {text:'Prüfung erforderlich',type:'warning'}
  case 'cancelled':return {text:'Abgesagt',type:'muted'}
  default:return {text:'Entwurf · nicht übertragen',type:'draft'}
 }
}
async function ownerPost<T>(session:Session,endpoint:string,body:Record<string,unknown>):Promise<T>{
 const res=await fetch(garminSupabaseUrl+'/functions/v1/'+endpoint,{
  method:'POST',cache:'no-store',
  headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},
  body:JSON.stringify(body)
 })
 const payload=await res.json().catch(()=>({})) as Record<string,unknown>
 if(!res.ok)throw Error(typeof payload.error==='string'?payload.error:'HTTP '+res.status)
 return payload as T
}
async function ownerGet<T>(session:Session,endpoint:string):Promise<T>{
 const res=await fetch(garminSupabaseUrl+'/functions/v1/'+endpoint,{
  cache:'no-store',
  headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}
 })
 if(!res.ok)throw Error('HTTP '+res.status)
 return await res.json() as T
}

export function CalendarPage({active,focus,onOpenCoach,decisionFocus,onGo,onOpenSession,onOpenLibrary,onLocation,onDismissDecision}:{
 active:boolean;focus:{date:string;token:number;view?:CalendarView;month?:string}|null;onOpenCoach:(date?:string)=>void;decisionFocus?:{date:string;token:number}|null;onGo:(page:Page)=>void;onOpenSession:(id:string)=>void;onOpenLibrary:(date:string)=>void;onLocation:(location:CalendarLocation,mode?:'push'|'replace')=>void;onDismissDecision:()=>void
}){
 const today=useMemo(todayBerlin,[])
 const [selected,setSelected]=useState(today)
 const [focusError,setFocusError]=useState('')
 const [weekActivities,setWeekActivities]=useState<{start:string;activities:CalendarActivity[];manualDates:string[];logicalGroups?:unknown[]}|null>(null)
 const [week,setWeek]=useState(0)
 const [calendarView,setCalendarView]=useState<'week'|'month'>('week')
 const [visibleMonth,setVisibleMonth]=useState(today.slice(0,7))
 const [plans,setPlans]=useState<Plan[]>([])
 const [planHistoryFrom,setPlanHistoryFrom]=useState<string|null>(null)
 const [intervalsConnected,setIntervalsConnected]=useState(false)
 const [eligiblePlanIds,setEligiblePlanIds]=useState<string[]>([])
 const [published,setPublished]=useState<Record<string,IntervalsPublication>>({})
 const [acting,setActing]=useState<string|null>(null)
 const [repairArmed,setRepairArmed]=useState<string|null>(null)
 const [deleteArmed,setDeleteArmed]=useState<string|null>(null)
 const [moveArmed,setMoveArmed]=useState<string|null>(null)
 const [moveTarget,setMoveTarget]=useState('')
 const [moveError,setMoveError]=useState('')
 const [moveTime,setMoveTime]=useState('')
 const [moveLocation,setMoveLocation]=useState('')
 useEffect(()=>{setMoveTime('');setMoveLocation('')},[moveArmed,moveTarget])
 const [moving,setMoving]=useState(false)
 const moveLock=useRef(false)
 const dayDetail=useRef<HTMLDivElement>(null)
 const [cleanupArmed,setCleanupArmed]=useState<string|null>(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [coachSnapshot,setCoachSnapshot]=useState<CoachSnapshot|null>(null)
 const [snapshotStart,setSnapshotStart]=useState<string|null>(null)
 const [coachError,setCoachError]=useState('')
 const [coachLoading,setCoachLoading]=useState(false)
 const [coachReview,setCoachReview]=useState<string|null>(null)
 const [coachStartTime,setCoachStartTime]=useState('18:00')
 const [showWeekOptions,setShowWeekOptions]=useState(false)
 const groupDialog=useRef<HTMLDialogElement>(null)
 const openGroupWeek=()=>{const el=groupDialog.current;if(el&&!el.open){setShowWeekOptions(true);el.showModal()}}
 useEffect(()=>{if(!active){groupDialog.current?.close();setShowWeekOptions(false)}},[active])
 const [decisionOpen,setDecisionOpen]=useState(false)
 const decisionDialog=useRef<HTMLDialogElement>(null)
 const lastDecisionToken=useRef<number|null>(null)
 useEffect(()=>{
  if(!active||!decisionFocus){decisionDialog.current?.close();setDecisionOpen(false);return}
  if(decisionFocus.date<today||decisionFocus.date>moveDay(today,13)){
   setFocusError('Die gespeicherte Coach-Entscheidung liegt außerhalb des aktuellen Entscheidungszeitraums.')
   onDismissDecision();return
  }
  if(lastDecisionToken.current!==decisionFocus.token){
   lastDecisionToken.current=decisionFocus.token;setDecisionOpen(true)
   if(decisionDialog.current&&!decisionDialog.current.open)decisionDialog.current.showModal()
  }
 },[active,decisionFocus,today])
 const coachRequestIds=useRef<Record<string,string>>({})
 const quickLock=useRef(false)
 const lastFocusToken=useRef<number|null>(null)
 const [refresh,setRefresh]=useState(0)
 const racePortfolio=useRacePortfolio(active,refresh)
 const raceGoals=racePortfolio.goals
 const selectedRaces=calendarRaceGoals(raceGoals,selected)
 const maxWeek=Math.max(6,week,...raceGoals.map(g=>calendarWeekOffset(g.race_date,today)??0))
 const start=moveDay(monday(today),week*7)
 const projectionRevision=JSON.stringify([refresh,plans.filter(p=>p.training_date>today&&p.training_date<=moveDay(today,14)).map(p=>[p.id,p.training_date,p.state,p.revision,p.intervals_event_id,p.intervals_published_revision,p.intervals_sync_status]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))])
 // Current week: forward-looking seven days. Following week: the full
 // visible Monday-Sunday, so Saturday race day cannot fall off the edge.
 const planStart=week>0?start:today
 const coachPlan=useMemo(()=>coachSnapshot&&!coachLoading&&!coachError?buildSevenDayCoach({
  today,startDate:planStart,health:coachSnapshot.health,boards:coachSnapshot.boards,
  options:coachSnapshot.options,plans:coachSnapshot.plans,
  goal:coachSnapshot.goal,life:coachSnapshot.life,racePortfolio:coachSnapshot.racePortfolio,goalRoute:coachSnapshot.goalRoute
 }):null,[coachSnapshot,today,planStart,coachLoading,coachError])
 const raceInWeek=coachPlan?.days.find(d=>d.kind==='race')||null
 const coachDay=coachPlan?.days.find(d=>d.date===selected)||null
 const alternative=trainingAlternativeForDate(coachPlan,selected)
 const currentBudget=coachPlan?.weeklyBudgets?.find(w=>w.start===start)
 const archiveSnapshot=currentBudget&&coachPlan&&coachSnapshot?makePlanSnapshot({budget:currentBudget,days:coachPlan.days,plans:coachSnapshot.plans.entries,options:coachSnapshot.options.options,choices:coachSnapshot.options.choices,today,goalName:coachPlan.goalProfile?.name??null}):null
 const canReviewSelected=selected>=today&&selected<=moveDay(today,13)
 const decisionReady=!!coachSnapshot&&!coachLoading&&!coachError&&snapshotStart===start&&!!coachPlan?.days.some(d=>d.date===decisionFocus?.date)
 const coachPreview=coachDay&&!selectedRaces.length&&(coachDay.selectedGroup||(!['existing','completed','chosen','option'].includes(coachDay.kind)&&
  !plans.some(p=>p.training_date===selected&&p.state!=='cancelled')))?coachDay:null
 const coachPresentation=coachPreview?coachDayPresentation(coachPreview):null
 const days=Array.from({length:7},(_,i)=>moveDay(start,i))
 const entries=useMemo<CalendarEntry[]>(()=>plans.filter(p=>p.state!=='cancelled').map(p=>({
  key:'p-'+p.id,date:p.training_date,title:p.title,
  sub:p.title.startsWith('ORC · ')?'ORC Bahntraining':eligiblePlanIds.includes(p.id)?'Strukturiertes Lauftraining · Intervals.icu bereit':p.session_type==='workout'?'Strukturiertes Training':'GARMIN_AI Planung',
  note:p.notes||'',source:'plan' as const,status:p.state
 })),[plans,eligiblePlanIds])
 const trackLinks=useMemo(()=>trackLinksForSnapshot(coachSnapshot,plans),[coachSnapshot,plans])
 const movingPlan=plans.find(p=>p.id===moveArmed)
 const movingArchive=movingPlan&&isArchiveTrainingPlan(movingPlan)
 const movingSource=coachSnapshot?.life.workoutArchive?.find(a=>a.id===movingPlan?.archive_workout_id)
 const moveFixed=movingArchive&&(photoTrackSource(movingSource?.source_kind)||storedTrackAppointment(movingPlan?.archive_snapshot)?.mode==='fixed')?fixedTrackAppointment({date:moveTarget,options:coachSnapshot?.options.options,choices:coachSnapshot?.options.choices,plans,ignorePlanId:movingPlan?.id}):null
 const moveAppointment=trackAppointmentRequest(moveFixed,moveTime,moveLocation)
 const matching=entries.filter(e=>e.date===selected)
 const originalActivities=weekActivities?.start===start?weekActivities.activities.filter(a=>a.start_time_local?.slice(0,10)===selected):[]
 const completionSnapshot=planHistoryFrom&&!coachLoading&&!coachError?coachSnapshot:null
 const rawDayCompletion=calendarPlanCompletion({date:selected,today,plans,activities:originalActivities,snapshot:completionSnapshot,trackLinks})
 const {activities:completedActivities,completion:dayCompletion}=calendarLogicalProjection(originalActivities,weekActivities?.start===start?weekActivities.logicalGroups:[],rawDayCompletion)
 const unmatchedActivities=completedActivities.filter(a=>!dayCompletion.byActivity.has(String(a.activity_id)))
 const openPlanCount=matching.filter(e=>!dayCompletion.byPlan.has(e.key.slice(2))).length
 const manualOnSelected=weekActivities?.start===start&&weekActivities.manualDates.includes(selected)
 const restDay=!selectedRaces.length&&isRecordedRestDay(selected,today,weekActivities?.start===start,planHistoryFrom,completedActivities.length+(manualOnSelected?1:0),matching.length)
 const cleanupPending=plans.filter(p=>p.state==='cancelled'&&p.intervals_event_id&&p.intervals_sync_status==='needs_review')
 const countInWeek=entries.filter(e=>e.date>=start&&e.date<=days[6]).length
 const suggestionsInWeek=coachPlan?.days.filter(d=>d.date>=start&&d.date<=days[6]&&
  d.approvable&&!plans.some(p=>p.training_date===d.date&&p.state!=='cancelled')).length||0

 useEffect(()=>{
  if(!active)return
  const changed=()=>{setCoachSnapshot(null);setCoachLoading(true);setCoachReview(null);setRefresh(n=>n+1)}
  window.addEventListener('garmin-ai-weekly-choice-changed',changed)
  window.addEventListener('garmin-ai-coach-changed',changed)
  return ()=>{window.removeEventListener('garmin-ai-weekly-choice-changed',changed);window.removeEventListener('garmin-ai-coach-changed',changed)}
 },[active])
 useEffect(()=>{
  if(!active||!focus||lastFocusToken.current===focus.token)return
  if(!workspaceDate(focus.date))return
  const targetWeek=Math.round((Date.parse(monday(focus.date)+'T12:00:00Z')-
   Date.parse(monday(today)+'T12:00:00Z'))/(7*86400000))
  if(!Number.isFinite(targetWeek)||targetWeek< -25||targetWeek>maxWeek){
   if(targetWeek>maxWeek&&racePortfolio.loading)return
   lastFocusToken.current=focus.token
   setFocusError('Der gespeicherte Kalendertag '+longDate(focus.date)+' liegt außerhalb des verfügbaren Kalenderbereichs. Historische Einheiten bleiben im Trainingsarchiv erreichbar.')
   setWeek(0);setSelected(today);setVisibleMonth(today.slice(0,7));setCalendarView('week');setCoachReview(null)
   onLocation({date:today,view:'week'},'replace')
   return
  }
  lastFocusToken.current=focus.token
  setFocusError('')
  setWeek(targetWeek);setSelected(focus.date);setVisibleMonth(focus.month||focus.date.slice(0,7));setCalendarView(focus.view||'week');setCoachReview(null)
 },[active,focus,today,maxWeek,racePortfolio.loading])
 useEffect(()=>{
  if(!active||!garminSupabase)return
  let mounted=true
  if(start>moveDay(today,180)){setCoachSnapshot(null);setCoachLoading(false);setCoachError('Wettkampf außerhalb des aktuellen Trainingsplanungshorizonts.');return}
  const controller=new AbortController()
  setCoachLoading(true);setCoachError('');setCoachSnapshot(null)
  void (async()=>{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const snapshot=await loadCoachSnapshot(session,today,controller.signal,start,4)
   if(mounted){setCoachSnapshot(snapshot);setSnapshotStart(start)}
  })().catch(e=>{
   if(mounted&&!(e instanceof Error&&e.name==='AbortError')){
    setCoachSnapshot(null)
    setCoachError(e instanceof Error?e.message:'Coach-Vorschläge nicht verfügbar.')
   }
  }).finally(()=>{if(mounted)setCoachLoading(false)})
  return ()=>{mounted=false;controller.abort()}
 },[active,today,refresh,start])

 useEffect(()=>{
  if(!active||!garminSupabase)return
  const client=garminSupabase
  setPlanHistoryFrom(null)
  let mounted=true
  async function load(){
   setBusy(true)
   try{
    const {data:{session}}=await client.auth.getSession()
    if(!session)throw Error('Bitte zuerst anmelden')
    const outcomes=await Promise.allSettled([
     ownerGet<{entries:Plan[];historyFrom?:string}>(session,'garmin-training-plan'),
     ownerGet<{configured:boolean;eligiblePlanIds:string[];publications:IntervalsPublication[]}>(session,'garmin-intervals')
    ])
    if(!mounted)return
    if(outcomes[0].status==='fulfilled'){
     const result=outcomes[0].value
     setPlans(result.entries||[])
     setPlanHistoryFrom(Array.isArray(result.entries)&&result.entries.length<180&&typeof result.historyFrom==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(result.historyFrom)?result.historyFrom:null)
    }
    if(outcomes[1].status==='fulfilled'){
     const status=outcomes[1].value
     setIntervalsConnected(status.configured===true)
     setEligiblePlanIds(status.eligiblePlanIds||[])
     setPublished(Object.fromEntries((status.publications||[]).map(p=>[p.id,p])))
    }
    if(outcomes.some(outcome=>outcome.status==='rejected')){
     setError('Ein Teil der Kalenderdaten ist gerade nicht erreichbar.')
    }
   }catch{
    if(mounted)setError('Kalender nicht abrufbar. Prüfe die Anmeldung unter Mehr → Einstellungen.')
   }finally{if(mounted)setBusy(false)}
  }
  void load()
  return ()=>{mounted=false}
 },[active,refresh])

 async function acceptCoach(day:CoachDay,quick=false){
  if(!garminSupabase||acting||quickLock.current||!day.approvable||day.decision||day.selectedGroup||(!quick&&coachReview!==day.date)||
   coachPlan?.days.find(d=>d.date===day.date)!==day)return
  if(plans.some(p=>p.training_date===day.date&&p.state!=='cancelled'))return
  quickLock.current=true
  setActing('coach-'+day.date);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   {
    const fresh=await loadCoachSnapshot(session,today,undefined,start,4)
    const next=buildSevenDayCoach({today,startDate:planStart,health:fresh.health,boards:fresh.boards,options:fresh.options,plans:fresh.plans,goal:fresh.goal,life:fresh.life,racePortfolio:fresh.racePortfolio,goalRoute:fresh.goalRoute})
    const current=next.days.find(d=>d.date===day.date)
    if(!current||JSON.stringify(current)!==JSON.stringify(day)||(quick&&quickCoachAction(next,day.date,today)!=='draft')||fresh.plans.entries.some(p=>p.training_date===day.date&&p.state!=='cancelled')){setRefresh(n=>n+1);throw Error('Coach-Empfehlung hat sich geändert. Bitte den aktualisierten Tag prüfen.')}
   }
   const chosenTime=quick?'18:00':coachStartTime
   const structured=day.sport==='running'&&
    ['easy','long','return_easy'].includes(day.kind)&&Number.isSafeInteger(day.minutes)
   if(day.availabilityMaxMinutes!=null&&!flexibleSessionFits({date:day.date,maxMinutes:day.availabilityMaxMinutes,start:day.availabilityStart??null,end:day.availabilityEnd??null},day.minutes,structured?chosenTime:null))throw Error('Diese Einheit passt nicht in dein verfügbares Zeitfenster.')
   if(structured&&!flexibleScheduledStarts(day).includes(chosenTime))throw Error('Bitte eine passende Startzeit wählen.')
   const key=[day.date,day.kind,day.minutes,structured?chosenTime:'event'].join(':')
   const requestId=coachRequestIds.current[key]||
    (coachRequestIds.current[key]=crypto.randomUUID())
   const payload=structured?{
    action:'create_coach_workout',clientRequestId:requestId,
    date:day.date,title:day.title,kind:day.kind,minutes:day.minutes,
    startTime:chosenTime,coachReason:boundedCoachReason(day.reason)
   }:{
    action:'create',clientRequestId:requestId,date:day.date,
    title:day.title,sessionType:'event',
    sport:day.kind==='mobility'?'strength':day.sport,coachMinutes:day.minutes,
    notes:'Coach Intelligence · '+day.minutes+
     ' Minuten. Nur Kalendereintrag, kein strukturiertes Lauftraining.'+(['mobility','gym','rowing'].includes(day.kind)?' '+boundedCoachReason(day.reason):'')
   }
   const result=await ownerPost<{saved:boolean;id:string;revision:number;state:string}>(
    session,'garmin-training-plan',payload)
   if(!result.saved||!result.id)throw Error('Coach-Entwurf nicht bestätigt.')
   const newPlan:Plan={
    id:result.id,training_date:day.date,title:day.title,state:result.state||'draft',
    session_type:'event',sport:day.kind==='mobility'?'strength':day.sport,
    garmin_workout_id:null,revision:result.revision||1,
    intervals_event_id:null,intervals_published_revision:null,
    intervals_sync_status:'not_published',intervals_export_version:null,
    notes:structured?'Coach-Workout · '+day.minutes+' Min. · Start '+chosenTime+
     ' · 3 Zeitabschnitte':'Coach-Kalenderentwurf'
   }
   setPlans(old=>old.some(p=>p.id===newPlan.id)?old:[...old,newPlan])
   if(structured)setEligiblePlanIds(old=>old.includes(newPlan.id)?old:[...old,newPlan.id])
   setCoachSnapshot(old=>old?{
    ...old,plans:{...old.plans,entries:[...old.plans.entries.filter(x=>x.id!==newPlan.id),
     {id:newPlan.id,training_date:day.date,state:newPlan.state,
      sport:newPlan.sport,title:day.title}]}
   }:old)
   setCoachReview(null)
   setNotice(structured?
    'Lauf-Workout als Entwurf übernommen. Direkt hier freigeben und anschließend an Intervals.icu senden.':
    'Coach-Vorschlag als Kalendereintrag übernommen. Keine automatische Übertragung.')
  }catch(e){
   setError(e instanceof Error?e.message:'Vorschlag konnte nicht übernommen werden.')
  }finally{quickLock.current=false;setActing(null)}
 }
 async function quickAccept(day:CoachDay,choice:QuickDecisionChoice){
  if(!garminSupabase||acting||quickLock.current||coachLoading||coachError||!coachPlan||coachPlan.days.find(d=>d.date===day.date)!==day)return
  const action=quickCoachAction(coachPlan,day.date,today)
  if(!quickDecisionAvailable(coachPlan,day.date,today))return
  selectCalendarDay(day.date)
  if((day.decision||'open')===choice)return
  if(choice==='accepted'&&action==='choose'){onOpenCoach(day.date);return}
  if(choice==='accepted'&&action==='draft'){await acceptCoach(day,true);return}
  // Reopening a rejected training must not bypass a new Coach assessment.
  const reopenForReview=choice==='accepted'&&day.kind!=='recovery'
  const storedChoice=reopenForReview?'open':choice
  quickLock.current=true;setActing('coach-'+day.date);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const fresh=await loadCoachSnapshot(session,today,undefined,start,4)
   const next=buildSevenDayCoach({today,startDate:planStart,health:fresh.health,boards:fresh.boards,options:fresh.options,plans:fresh.plans,goal:fresh.goal,life:fresh.life,racePortfolio:fresh.racePortfolio,goalRoute:fresh.goalRoute})
   const current=next.days.find(d=>d.date===day.date)
   if(!current||JSON.stringify(current)!==JSON.stringify(day)||!quickDecisionAvailable(next,day.date,today)||fresh.plans.entries.some(p=>p.training_date===day.date&&p.state!=='cancelled')){setRefresh(n=>n+1);throw Error('Coach-Empfehlung hat sich geändert. Bitte den aktualisierten Tag prüfen.')}
   const result=await ownerPost<{saved:boolean;context:CoachContextPayload['context'];runs:CoachContextPayload['runs']}>(session,'garmin-coach-context',{action:'set_day_decision',date:day.date,choice:storedChoice})
   const savedChoice=result.context?.day_decisions?.find(d=>d.date===day.date)?.choice||'open'
   if(result.saved!==true||!result.context||!Array.isArray(result.runs)||savedChoice!==storedChoice)throw Error('Entscheidung nicht bestätigt.')
   setCoachSnapshot({...fresh,life:{...fresh.life,context:result.context,runs:result.runs}})
   window.dispatchEvent(new Event('garmin-ai-coach-changed'))
   setNotice(storedChoice==='accepted'?'Erholungstag angenommen. Kein zusätzlicher Kalendereintrag.':storedChoice==='declined'?'Empfehlung abgelehnt. Kein Ersatztraining automatisch geplant.':'Entscheidung wieder offen (50:50). Kein Training gespeichert.')
   if(reopenForReview&&day.date<=moveDay(today,13))onOpenCoach(day.date)
  }catch(e){setError(e instanceof Error?e.message:'Entscheidung konnte nicht gespeichert werden.')}
  finally{quickLock.current=false;setActing(null)}
 }
 async function movePlan(plan:Plan){
  if(!garminSupabase||acting||moveLock.current||!validCalendarMove(plan,today,moveTarget)||isArchiveTrainingPlan(plan)&&!moveAppointment)return
  moveLock.current=true;setMoving(true);setActing(plan.id);setMoveError('');setError('');setNotice('')
  const target=moveTarget
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const result=await ownerPost<{saved:boolean;id:string;revision:number;state:string;training_date:string;appointment?:unknown}>(session,'garmin-training-plan',{action:'move',id:plan.id,revision:plan.revision,date:target,...(isArchiveTrainingPlan(plan)?{appointment:moveAppointment}:{})})
   if(!result.saved||result.id!==plan.id||result.training_date!==target||result.state!=='draft'||result.revision!==plan.revision+1)throw Error('Verschieben nicht bestätigt. Bitte aktualisieren.')
   const confirmedAppointment=storedTrackAppointment({trainingAppointment:result.appointment})
   setPlans(old=>old.map(p=>p.id===plan.id?{...p,training_date:target,state:result.state,revision:result.revision,...(confirmedAppointment?{archive_snapshot:{...(p.archive_snapshot as Record<string,unknown>),trainingAppointment:confirmedAppointment}}:{})}:p))
   setMoveArmed(null);setWeek(Math.round((Date.parse(monday(target)+'T12:00:00Z')-Date.parse(monday(today)+'T12:00:00Z'))/(7*86400000)));setSelected(target);setVisibleMonth(target.slice(0,7));setCoachReview(null);onLocation({date:target,view:calendarView,...(calendarView==='month'?{month:target.slice(0,7)}:{})})
   setCoachSnapshot(null);setCoachLoading(true);setRefresh(n=>n+1)
   setNotice('Training verschoben: '+longDate(target)+'. Gleiche Einheit, neue Freigabe erforderlich. Coach aktualisiert.')
   window.dispatchEvent(new Event('garmin-ai-coach-changed'))
   // Moving out of the current week must not leave the archived current plan
   // stale just because the user is now viewing a different week.
   if(monday(plan.training_date)===monday(today)&&monday(target)!==monday(today)){
    try{
     const fresh=await loadCoachSnapshot(session,today,undefined,monday(today),4)
     const revised=buildSevenDayCoach({today,startDate:today,health:fresh.health,boards:fresh.boards,options:fresh.options,plans:fresh.plans,goal:fresh.goal,life:fresh.life,racePortfolio:fresh.racePortfolio,goalRoute:fresh.goalRoute})
     const budget=revised.weeklyBudgets?.find(b=>b.start===monday(today))
     if(!budget)throw Error('Wochenbilanz fehlt')
     const snapshot=makePlanSnapshot({budget,days:revised.days,plans:fresh.plans.entries,options:fresh.options.options,choices:fresh.options.choices,today,goalName:revised.goalProfile?.name??null})
     if(!snapshot)throw Error('Wochenstand fehlt')
     await saveTrainingWeek(snapshot,crypto.randomUUID())
     window.dispatchEvent(new Event('garmin-ai-training-history-changed'))
    }catch{setNotice('Training verschoben. Aktualisierung des Wochenarchivs nicht bestätigt; aktuelle Woche erneut öffnen.')}
   }
  }catch(e){setMoveError(e instanceof Error?e.message:'Verschieben fehlgeschlagen.')}
  finally{moveLock.current=false;setMoving(false);setActing(null)}
 }
 function selectCalendarDay(day:string,view:CalendarView=calendarView,month=visibleMonth){
  setSelected(day);setCoachReview(null);setMoveArmed(null);setMoveError('');setFocusError('')
  onLocation({date:day,view,...(view==='month'?{month}:{})})
  if(window.matchMedia('(max-width:1366px)').matches)requestAnimationFrame(()=>dayDetail.current?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}))
 }
 async function approvePlan(plan:Plan){
  if(acting||!garminSupabase)return
  setActing(plan.id);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte zuerst anmelden')
   const result=await ownerPost<{saved:boolean;revision:number;state:string}>(session,'garmin-training-plan',{
    action:'approve',id:plan.id,revision:plan.revision
   })
   if(!result.saved)throw Error('Freigabe nicht bestätigt')
   setPlans(old=>old.map(p=>p.id===plan.id?{...p,revision:result.revision,state:result.state}:p))
   setNotice('Training freigegeben. Jetzt kannst du es an Intervals.icu übertragen.')
  }catch(e){setError(e instanceof Error?e.message:'Freigabe fehlgeschlagen')}
  finally{setActing(null)}
 }
 async function publishPlan(plan:Plan){
  if(acting||!garminSupabase||!intervalsConnected)return
  setActing(plan.id);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte zuerst anmelden')
   try{
    const result=await ownerPost<{published:boolean;intervalsConfirmed:boolean;intervalsEventId:number}>(session,
     'garmin-intervals',{action:'publish',planId:plan.id})
    if(!result.published||!result.intervalsConfirmed)throw Error('Intervals-Bestätigung fehlt')
    // Legacy idempotent replies may omit the event ID. Reconcile with the
    // persisted owner record instead of marking an undefined remote ID sent.
    if(!Number.isSafeInteger(result.intervalsEventId)||result.intervalsEventId<=0)throw Error('Intervals-Event-ID fehlt')
    setPublished(old=>({...old,[plan.id]:{
     id:plan.id,revision:plan.revision,intervals_published_revision:plan.revision,
     intervals_sync_status:'confirmed',intervals_event_id:result.intervalsEventId,intervals_export_version:2}}))
    setPlans(old=>old.map(p=>p.id===plan.id?{...p,
     intervals_event_id:result.intervalsEventId,intervals_published_revision:p.revision,
     intervals_sync_status:'confirmed',intervals_export_version:2}:p))
    setNotice('Intervals.icu hat das Workout bestätigt. Bitte anschließend auf deiner Garmin-Uhr prüfen.')
   }catch(e){
    // Browser network errors do not prove that a remote write failed.
    // Re-read the owner record before offering another publish action.
    try{
     const fresh=await ownerGet<{entries:Plan[]}>(session,'garmin-training-plan')
     const verified=fresh.entries?.find(p=>p.id===plan.id&&
      p.revision===plan.revision&&p.intervals_sync_status==='confirmed'&&
      p.intervals_published_revision===p.revision&&
      Number(p.intervals_event_id)>0&&Number(p.intervals_export_version)>=2)
     if(!verified)throw e
     setPlans(old=>old.map(p=>p.id===plan.id?verified:p))
     setPublished(old=>({...old,[plan.id]:{
      id:plan.id,revision:plan.revision,
      intervals_published_revision:verified.intervals_published_revision,
      intervals_sync_status:'confirmed',intervals_event_id:verified.intervals_event_id,
      intervals_export_version:verified.intervals_export_version}}))
     setNotice('Übertragung bestätigt – die Browserantwort war unterbrochen. Workout ist bei Intervals.icu gespeichert. Keine erneute Übertragung nötig.')
    }catch{
     throw Error('Intervals-Status noch unklar. Bitte erst Kalender aktualisieren, nicht erneut senden.')
    }
   }
  }catch(e){setError(e instanceof Error?e.message:'Übertragungsstatus nicht bestätigt')}
  finally{setActing(null)}
 }
 async function repairPublishedWorkout(plan:Plan){
  if(acting||!garminSupabase||!intervalsConnected)return
  setActing(plan.id);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte zuerst anmelden')
   const result=await ownerPost<{published:boolean;intervalsConfirmed:boolean;intervalsEventId:number;validatedStructure:boolean}>(session,
    'garmin-intervals',{action:'repair',planId:plan.id,acknowledge:true})
   if(!result.published||!result.intervalsConfirmed||!result.validatedStructure||!Number.isSafeInteger(result.intervalsEventId)||result.intervalsEventId<=0)
    throw Error('Die korrigierte Trainingsstruktur wurde nicht bestätigt.')
   setPublished(old=>({...old,[plan.id]:{
    id:plan.id,revision:plan.revision,intervals_published_revision:plan.revision,
    intervals_sync_status:'confirmed',intervals_event_id:result.intervalsEventId,intervals_export_version:2
   }}))
   setRepairArmed(null)
   setNotice('Korrigierte Intervalle sind in Intervals.icu gespeichert und geprüft. Bitte auch Garmin Connect kontrollieren.')
  }catch(e){setError(e instanceof Error?e.message:'Korrektur fehlgeschlagen')}
  finally{setActing(null)}
 }
 async function deletePlan(plan:Plan){
  if(acting||!garminSupabase||deleteArmed!==plan.id)return
  setActing(plan.id);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte erneut anmelden.')
   // Published workouts must be removed from Intervals.icu before local cancel.
   const remote=Number.isSafeInteger(plan.intervals_event_id)&&Number(plan.intervals_event_id)>0
   const result=remote?
    await ownerPost<{saved:boolean;remoteRemoved:boolean;remoteRemovalPending?:boolean;remoteProblem?:string|null}>(session,'garmin-intervals',{
     action:'delete_published',planId:plan.id,revision:plan.revision,acknowledge:true
    }):
    await ownerPost<{saved:boolean;remoteRemoved?:boolean}>(session,'garmin-training-plan',{
     action:'cancel',id:plan.id,revision:plan.revision
    })
   if(result.saved!==true)throw Error('Trainingslöschung nicht bestätigt.')
   setPlans(old=>old.map(p=>p.id===plan.id?{...p,state:'cancelled',revision:p.revision+1,
    intervals_event_id:remote&&result.remoteRemoved?null:p.intervals_event_id,
    intervals_sync_status:remote&&!result.remoteRemoved?'needs_review':'not_published'}:p))
   setPublished(old=>{const next={...old};delete next[plan.id];return next})
   setDeleteArmed(null);setRepairArmed(null)
   setNotice(remote&&!result.remoteRemoved?
    'Training aus GARMIN_AI entfernt. Die Löschung bei Intervals.icu konnte nicht bestätigt werden – unten als offene Bereinigung sichtbar.':
    remote?
    'Training aus GARMIN_AI und Intervals.icu entfernt. Bereits übertragene Garmin-Kopien separat prüfen.':
    'Trainingsentwurf aus GARMIN_AI entfernt. Garmin-Aktivitäten bleiben erhalten.')
  }catch(e){setError(e instanceof Error?e.message:'Training konnte nicht gelöscht werden.')}
  finally{setActing(null)}
 }
 async function verifyRemoteCleanup(plan:Plan){
  if(acting||!garminSupabase)return
  setActing(plan.id);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const result=await ownerPost<{checked?:boolean;saved:boolean;remoteRemoved:boolean;
    remoteAlreadyAbsent?:boolean;remoteStillPresent?:boolean;remoteProblem?:string|null}>(
    session,'garmin-intervals',{action:'verify_cleanup',planId:plan.id,
     revision:plan.revision,acknowledge:true})
   if(result.saved&&result.remoteRemoved){
    setPlans(old=>old.map(p=>p.id===plan.id?{...p,revision:p.revision+1,
     intervals_event_id:null,intervals_sync_status:'not_published'}:p))
    setCleanupArmed(null)
    setNotice('Bei Intervals.icu geprüft: Das Training war bereits gelöscht. Die offene Bereinigung ist abgeschlossen. Garmin Connect gegebenenfalls separat prüfen.')
   }else if(result.remoteStillPresent){
    setCleanupArmed(plan.id)
    setNotice('Das Training existiert bei Intervals.icu noch. Falls du es entfernen möchtest, bestätige die Löschung unten.')
   }else{
    setError(result.remoteProblem||'Der externe Löschstatus ist weiterhin unklar. Bitte später erneut prüfen.')
   }
  }catch(e){setError(e instanceof Error?e.message:'Externer Abgleich fehlgeschlagen.')}
  finally{setActing(null)}
 }
 async function cleanupRemote(plan:Plan){
  if(acting||!garminSupabase||cleanupArmed!==plan.id)return
  setActing(plan.id);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const result=await ownerPost<{saved:boolean;remoteRemoved:boolean;remoteAlreadyAbsent?:boolean;remoteProblem?:string|null}>(session,
    'garmin-intervals',{action:'cleanup_published',planId:plan.id,revision:plan.revision,acknowledge:true})
   if(!result.saved)throw Error('Bereinigung nicht gespeichert.')
   setPlans(old=>old.map(p=>p.id===plan.id?{...p,revision:p.revision+1,
    intervals_event_id:result.remoteRemoved?null:p.intervals_event_id,
    intervals_sync_status:result.remoteRemoved?'not_published':'needs_review'}:p))
   setCleanupArmed(null)
   setNotice(result.remoteRemoved?
    (result.remoteAlreadyAbsent?
     'Bei Intervals.icu geprüft: Das Training war bereits gelöscht. Offene Bereinigung abgeschlossen. Garmin Connect gegebenenfalls separat prüfen.':
     'Intervals.icu hat die Entfernung bestätigt. Garmin Connect gegebenenfalls separat prüfen.'):
    'Intervals.icu konnte erneut nicht bestätigt werden. Der Eintrag bleibt als offene Bereinigung sichtbar.')
  }catch(e){setError(e instanceof Error?e.message:'Bereinigung fehlgeschlagen.')}
  finally{setActing(null)}
 }
 function selectMonthDay(day:string){
  const offset=calendarWeekOffset(day,today)
  if(offset===null||offset< -25||offset>maxWeek)return
  setWeek(offset);setVisibleMonth(day.slice(0,7));selectCalendarDay(day,'month',day.slice(0,7))
 }
 function changeWeek(delta:number){
  const next=Math.max(-25,Math.min(maxWeek,week+delta))
  setWeek(next)
  const date=next===0?today:moveDay(monday(today),next*7)
  setSelected(date);setCoachReview(null);setFocusError('');onLocation({date,view:'week'})
  setNotice('')
 }
 return <section className={active?'page active':'page'} aria-label="Trainingskalender">
  <div className="hc-intro">
   <div className="hc-eyebrow"><span className="hc-pulse"/> DEINE TRAININGSWOCHE</div>
   <h1>Trainingskalender</h1>
   <p>Deine Einheiten, Termine und nächsten Schritte.</p>
  </div>
  <div className="hc-overview">
   <div><small>WOCHE</small><strong>{monthTitle(start)}</strong><span>{countInWeek} gespeicherte Trainings · {suggestionsInWeek} Coach-Vorschläge</span></div>
  <button type="button" className="hc-refresh" onClick={()=>onGo('settings')}><Icon name="settings"/> Trainingsrhythmus in Einstellungen</button>
   <button type="button" className="hc-refresh hc-group-action" onClick={openGroupWeek}><Icon name="calendar-days"/> Gruppentermine planen</button>
   <button type="button" className="hc-refresh" onClick={()=>setRefresh(v=>v+1)} disabled={busy}>
    <Icon name="refresh-cw"/>{busy?'Prüfe …':'Aktualisieren'}
   </button>
  </div>
  {cleanupPending.length>0&&<div className="hc-remote-pending" role="status">
   <div><strong>Intervals.icu · {cleanupPending.length} offene Bereinigung{cleanupPending.length===1?'':'en'}</strong>
    <p>Diese Trainings sind aus GARMIN_AI ausgeblendet. Klicke auf „Bei Intervals.icu abgleichen“, um eine manuelle Löschung zu erkennen. Der Abgleich löscht nichts bei Intervals.icu.</p>
    {cleanupPending.map(plan=><div key={plan.id} className="hc-remote-pending-item">
     <strong>{plan.title} · {plan.training_date}</strong>
     {cleanupArmed===plan.id?<div className="hc-remote-actions">
      <button type="button" disabled={acting!==null} onClick={()=>void cleanupRemote(plan)}>
       {acting===plan.id?'Prüfe …':'Jetzt bei Intervals.icu entfernen'}</button>
      <button type="button" disabled={acting!==null} onClick={()=>setCleanupArmed(null)}>Abbrechen</button>
     </div>:<button type="button" disabled={acting!==null}
      onClick={()=>void verifyRemoteCleanup(plan)}>
      {acting===plan.id?'Prüfe Intervals.icu …':'Bei Intervals.icu abgleichen'}</button>}
    </div>)}
   </div>
  </div>}
  {error&&<p className="hc-error" role="alert">{error}</p>}
  {notice&&<p className="hc-notice" role="status">{notice}</p>}
   {racePortfolio.error&&<p className="hc-error" role="alert">Zielportfolio: {racePortfolio.error} <button type="button" className="hc-refresh" onClick={racePortfolio.retry}>Erneut laden</button></p>}
   {raceInWeek&&!raceGoals.some(g=>g.race_date===raceInWeek.date)&&<div className="hc-race-priority" role="status">
    <span className="hc-race-priority-label"><Icon name="flag-triangle-right"/> COACH / RENNTAG</span>
    <strong>{raceInWeek.title}</strong>
    <p>{longDate(raceInWeek.date)} · {raceInWeek.reason}</p>
    <small>Der Wettkampf ist bereits als Coach-Ziel hinterlegt. Keine zusätzliche Freigabe oder
     ORC-Einheit am Renntag. Die vorgeschlagenen Trainingstage sind auf den Start ausgerichtet.</small>
   </div>}

  <IntervalsCalendarProjection active={active} today={today} weekStart={monday(today)} revision={projectionRevision} pending={busy||acting!==null||moving}/>
  <div className="hc-weekpanel">
   <div className="hc-toolbar">
    <div><small>DEIN TRAININGSKALENDER</small><h2>{calendarView==='week'?'Wochenansicht':'Monatsansicht'}</h2><div className="cmb-switch" role="group" aria-label="Kalenderansicht"><button type="button" aria-pressed={calendarView==='week'} onClick={()=>{setCalendarView('week');onLocation({date:selected,view:'week'})}}>Woche</button><button type="button" aria-pressed={calendarView==='month'} onClick={()=>{setVisibleMonth(selected.slice(0,7));setCalendarView('month');onLocation({date:selected,view:'month',month:selected.slice(0,7)})}}>Monat</button></div></div>
    <div className="hc-weekactions" hidden={calendarView==='month'}>
     <button type="button" aria-label="Vorherige Woche" onClick={()=>changeWeek(-1)} disabled={week<=-25}>‹</button>
     <button type="button" aria-label="Zur aktuellen Woche" onClick={()=>{setWeek(0);setSelected(today);setCoachReview(null);setFocusError('');onLocation({date:today,view:'week'})}}>Heute</button>
     <button type="button" aria-label="Nächste Woche" onClick={()=>changeWeek(1)} disabled={week>=maxWeek}>›</button>
    </div>
   </div>
   {focusError&&<p role="status" className="hc-error">{focusError}</p>}
   <div className="hc-coach-legend" aria-label="Kalenderstatus erklärt">
    <span><i className="hc-key-actual"/> Garmin · gemacht</span>
    <span><i className="hc-key-plan"/> GARMIN_AI · gespeichert</span>
    <span><i className="hc-key-coach"/> Coach · Vorschlag</span>
    <span><i className="hc-key-option"/> ORC · optional</span>
   </div>
   {calendarView==='month'&&<CalendarMonthBoard active={active} month={visibleMonth} selected={selected} today={today} plans={plans} planHistoryFrom={planHistoryFrom} trackLinks={trackLinks} completionSnapshot={completionSnapshot} coachDays={coachPlan?.days||[]} raceGoals={raceGoals} maxWeek={maxWeek} options={Array.isArray(coachSnapshot?.options.options)?coachSnapshot.options.options:[]} choices={Array.isArray(coachSnapshot?.options.choices)?coachSnapshot.options.choices:[]} refreshKey={refresh} onMonth={month=>{setVisibleMonth(month);onLocation({date:selected,view:'month',month})}} onSelect={selectMonthDay}/>}
   <div hidden={calendarView==='month'}><CalendarWeekBoard active={active} start={start} selected={selected}
    today={today} onSelect={selectCalendarDay}
    onActivities={setWeekActivities} plans={plans} planHistoryFrom={planHistoryFrom} trackLinks={trackLinks} completionSnapshot={completionSnapshot} coachDays={coachPlan?.days||[]} raceGoals={raceGoals} refreshKey={refresh} quickAction={date=>quickCoachAction(coachPlan,date,today)} quickDecision={date=>quickDecisionAvailable(coachPlan,date,today)} onQuickAccept={(day,choice)=>void quickAccept(day,choice)} quickBusy={acting!==null||coachLoading||!!coachError||busy}/></div>
   <button type="button" className="hc-coach-accept" disabled={coachLoading||!!coachError||!coachSnapshot} onClick={()=>onOpenCoach(today)}><Icon name="calendar-days"/> Coach-Einstellungen · Wochenverfügbarkeit</button>
   <FlexibleWeekSummary summary={coachPlan?.flexibleWeeks?.find(s=>s.weekStart===start)}/>
   <div className="hc-day-content" ref={dayDetail}>
    <div className="hc-day-heading">
     <div><span>AUSGEWÄHLTER TAG</span><h3>{longDate(selected)}</h3></div>
     <span className="hc-day-count">{selectedRaces.length>0?selectedRaces.length+' Event'+(selectedRaces.length===1?'':'s')+' · ':''}{openPlanCount} {openPlanCount===1?'offener Termin':'offene Termine'}{completedActivities.length?' · '+completedActivities.length+' absolviert':''}{coachPreview?' · 1 Coach-Hinweis':''}</span>
    </div>
    {selectedRaces.length>0&&<div className="hc-entries" aria-label="Gespeicherte Wettkampfziele">{selectedRaces.map(goal=><article className="hc-entry hc-race-priority" key={goal.id}>
     <div className="hc-entry-symbol"><Icon name="flag"/></div><div className="hc-entry-copy"><span className="hc-entry-state">{selected<today?'Vergangenes Ziel':goal.primary?'Hauptziel · Event':'Weiteres Ziel · Event'}</span><strong>{goal.race_name}</strong><small>{raceGoalMeta(goal)}{goal.race_location?' · '+goal.race_location:''}</small>
      {selected>=today&&<button type="button" className="hc-coach-accept" onClick={()=>{openRaceGoal(goal.id,goalIdentity(goal));onGo('race')}}><Icon name="arrow-up-right"/> Race Prep öffnen</button>}
     </div></article>)}{coachDay?.kind==='race'&&<small>{coachDay.reason}</small>}{matching.length>0&&selected>=today&&<p className="hc-coach-unavailable">Zusätzlich gespeichertes Training am Renntag. Belastung prüfen; bestehende Einheiten werden nicht automatisch gelöscht oder übertragen.</p>}</div>}
    {unmatchedActivities.length>0&&<div className="hc-entries" aria-label="Absolvierte Garmin-Aktivitäten">{unmatchedActivities.map(a=>{
     const isRun=/run|jog|trail|treadmill/i.test(a.sport_type)
     const rpe=normalizeGarminRpe(a.rpe_raw)
     return <article className="hc-entry hc-entry-verified" key={String(a.activity_id)}>
      <div className="hc-entry-symbol"><Icon name="activity"/></div><div className="hc-entry-copy">
       <span className="hc-entry-state verified">Absolviert · Garmin</span><strong>{a.activity_name||a.sport_type}</strong>
       {a.logical_member_ids&&<small>Verbunden · {a.logical_member_ids.length} Originalaufzeichnungen</small>}
       <small>{[a.duration_s!=null?Math.round(a.duration_s/60)+' Min.':null,a.distance_m!=null?(a.distance_m/1000).toLocaleString('de-DE',{maximumFractionDigits:1})+' km':null,a.average_heart_rate!=null?'Ø HF '+Math.round(a.average_heart_rate)+' bpm':null,rpe!==null?'RPE '+rpe+'/10':null].filter(Boolean).join(' · ')}</small>
       {isRun&&<button type="button" className="hc-coach-accept" onClick={()=>onOpenSession(String(a.activity_id))}><Icon name="arrow-up-right"/> Lauf analysieren</button>}
      </div></article>
    })}</div>}
    {coachDay?.rhythm?.filter(e=>e.status!=='suggested').map(e=><div key={e.kind} className="hc-rhythm-note"><strong>{e.title} · {e.minutes} Min. · {e.status==='done'?'Erledigt':'Wunschtag pausiert'}</strong>{e.reason}</div>)}
    {coachLoading&&<p className="hc-coach-loading" role="status">Lade Coach-Empfehlungen …</p>}
    {coachError&&<p className="hc-coach-unavailable" role="status">
     Coach-Empfehlungen derzeit nicht erreichbar. Keine Trainingsvorgaben geschätzt.
    </p>}
    {coachPreview&&coachPresentation?.taperRecovery&&<div className="hc-entry hc-coach-preview" aria-label="Coach-Hinweis für diesen Tag"><div className="hc-entry-symbol"><Icon name="activity"/></div><div className="hc-entry-copy"><span className="hc-entry-state">{coachPresentation.conditional?'Coach · vorläufig':'Coach · Erholung'}</span><strong>{coachPresentation.title}</strong><small>{coachPresentation.conditional?coachPresentation.amount+' · ':''}{coachPresentation.detail}</small>{coachPresentation.guardTitle&&<small>Aktuell: {coachPresentation.guardTitle}</small>}{coachPresentation.conditional&&<small>Noch nicht freigegeben, kein Workout und keine Kilometerprognose.</small>}{canReviewSelected&&<button type="button" className="hc-coach-accept" onClick={()=>onOpenCoach(selected)}><Icon name="arrow-up-right"/> Coach-Begründung ansehen</button>}</div></div>}
    {coachPreview?.weeklyAdjustment&&<div className="hc-rhythm-note"><strong>Coach · Geändert: <del>{coachPreview.weeklyAdjustment.from} Min.</del> → {coachPreview.weeklyAdjustment.to} Min.</strong>{coachPreview.reason}</div>}
    {!coachLoading&&!coachError&&<CoachUnitOverride plan={coachPlan} snapshot={coachSnapshot} date={selected} disabled={acting!==null||busy} compact/>}
    {!coachPreview&&coachDay?.qualityIntent&&<TrainingQualityMark intent={coachDay.qualityIntent} blocked={coachDay.qualityBlocked} today={selected===today}/>}
    {coachPreview?.approvable&&!coachPreview.decision&&canReviewSelected&&<button type="button" className="hc-coach-accept" onClick={()=>onOpenCoach(selected)}><Icon name="arrow-up-right"/> Vorschlag prüfen</button>}
     {coachPreview&&<>
     {coachPreview.approvable&&coachPreview.kind!=='intervals'&&!alternative&&selected>=today&&!canReviewSelected&&
     <details className="hc-coach-manual">
      <summary>Spätere Woche: Entwurf im Kalender vorbereiten</summary>
      {coachReview===selected?
       <div className="hc-coach-confirm">
        <strong>Vorschlag als GARMIN_AI-Entwurf übernehmen?</strong>
        <p>Erst nach deiner Freigabe im Kalender lässt sich das Workout an Intervals.icu senden.</p>
        {coachPreview.sport==='running'&&<label>Startzeit des Workouts
         <select value={coachStartTime} onChange={e=>setCoachStartTime(e.target.value)}
          disabled={acting!==null}>
          {!flexibleScheduledStarts(coachPreview).length&&<option value="">Kein exportierbarer Start im Zeitfenster</option>}
          {flexibleScheduledStarts(coachPreview).map(time=><option value={time} key={time}>{time} Uhr</option>)}
         </select>
        </label>}
        <div className="hc-coach-confirm-actions">
         <button type="button" className="hc-coach-accept"
          disabled={acting!==null||coachPreview.sport==='running'&&!flexibleScheduledStarts(coachPreview).includes(coachStartTime)} onClick={()=>void acceptCoach(coachPreview)}>
          {acting==='coach-'+selected?'Speichere …':'Ja, als Entwurf übernehmen'}
         </button>
         <button type="button" className="hc-coach-cancel"
          disabled={acting!==null} onClick={()=>setCoachReview(null)}>Abbrechen</button>
        </div>
       </div>:
       <button type="button" className="hc-coach-accept"
        disabled={acting!==null} onClick={()=>{setCoachReview(selected);setCoachStartTime(coachPreview.availabilityStart?flexibleScheduledStarts(coachPreview)[0]||'':'18:00')}}>
        <Icon name="check"/> Vorschlag übernehmen
       </button>}
     </details>}
    </>}
    {matching.length?
     <div className="hc-entries">
      {matching.map(entry=>{
       const plan=plans.find(p=>'p-'+p.id===entry.key)
       const trackLink=trackLinks.find(l=>l.planId===plan?.id&&l.date===selected)
       const storedAppointment=storedTrackAppointment(plan?.archive_snapshot)
       const completion=plan?dayCompletion.byPlan.get(plan.id):undefined
       const actual=completion?completedActivities.find(a=>String(a.activity_id)===completion.activityId):undefined
       // The owner calendar is the canonical confirmation. An optional
       // Intervals status GET may fail after a successful POST; never show
       // "unsent" solely because that second endpoint was unreachable.
       const publication=plan?(published[plan.id]||{
        id:plan.id,revision:plan.revision,
        intervals_published_revision:plan.intervals_published_revision,
        intervals_event_id:plan.intervals_event_id,
        intervals_sync_status:plan.intervals_sync_status,
        intervals_export_version:plan.intervals_export_version
       }):undefined
       const previouslyPublished=!!(plan&&publication&&
        publication.intervals_published_revision===plan.revision&&publication.intervals_event_id)
       const needsRepair=previouslyPublished&&!(publication?.intervals_sync_status==='confirmed'&&
        (Number(publication?.intervals_export_version)>=2))
       const sent=previouslyPublished&&!needsRepair
       const eligible=!!plan&&eligiblePlanIds.includes(plan.id)
       const state=sent?{text:'Intervals.icu bestätigt · Garmin prüfen',type:'verified'}:plan?.state==='pending'&&!eligible?{text:'Geplant · nur Kalender',type:'verified'}:readState(entry.status)
       return <article className={'hc-entry hc-entry-'+(actual?'verified':state.type)} key={entry.key} id={plan?'calendar-plan-'+plan.id:undefined}>
        <div className="hc-entry-symbol"><Icon name={actual?'activity':'calendar-days'}/></div>
        <div className="hc-entry-copy">
         <strong>{entry.title}</strong>
         <small>{trackLink?trackLink.title+' · '+trackLink.startTime+' Uhr · '+trackLink.location:storedAppointment?storedAppointment.startTime+' Uhr · '+storedAppointment.location:entry.sub}</small>
         {trackLink&&<FixedTrainingWeather active={active} date={selected} time={trackLink.startTime} location={trackLink.location} latitude={trackLink.latitude} longitude={trackLink.longitude}/>}
         {!trackLink&&storedAppointment?.mode==='fixed'&&<FixedTrainingWeather active={active} date={selected} time={storedAppointment.startTime} location={storedAppointment.location} latitude={storedAppointment.latitude} longitude={storedAppointment.longitude}/>}
         {actual&&completion?<><span className="hc-entry-state verified">Absolviert · Garmin</span><small>{completionLabel(completion)} · {actual.activity_name||actual.sport_type}</small><small>{[actual.duration_s!=null?Math.round(actual.duration_s/60)+' Min.':null,actual.distance_m!=null?(actual.distance_m/1000).toLocaleString('de-DE',{maximumFractionDigits:1})+' km':null,actual.average_heart_rate!=null?'Ø HF '+Math.round(actual.average_heart_rate)+' bpm':null,normalizeGarminRpe(actual.rpe_raw)!==null?'RPE '+normalizeGarminRpe(actual.rpe_raw)+'/10':null].filter(Boolean).join(' · ')}</small><small>Geplante Vorgabe bleibt erhalten. Ob alle Intervalle absolviert wurden, zeigt die Analyse.</small><button type="button" className="hc-coach-accept" onClick={()=>onOpenSession(String(actual.activity_id))}><Icon name="arrow-up-right"/> Lauf analysieren</button></>:<span className={'hc-entry-state '+state.type}>{state.text}</span>}
         <PlanManagement combined={!!actual}>
         {plan&&eligible&&<div className="hc-publish-steps" aria-label="Workout-Freigabeschritte">
          <span className="is-done">1 · Entwurf</span>
          <span className={plan.state==='pending'||sent?'is-done':''}>2 · Freigabe</span>
          <span className={sent?'is-done':''}>3 · Intervals.icu</span>
         </div>}
         {entry.note&&<details className="hc-plan-notes"><summary>Ablauf ansehen</summary><p>{entry.note}</p></details>}
         {plan&&canMoveCalendarPlan(plan,today)&&!publication?.intervals_event_id&&deleteArmed!==plan.id&&<div className="hc-move-area">
          {moveArmed===plan.id?<div className="hc-move-form">
           <strong>Neuer Trainingstag</strong>
           <div className="hc-move-dates">{Array.from({length:7},(_,i)=>moveDay(monday(plan.training_date),i)).filter(d=>d>=today&&d!==plan.training_date).map(d=><button type="button" key={d} aria-pressed={moveTarget===d} disabled={moving} onClick={()=>{setMoveTarget(d);setMoveError('')}}>{new Intl.DateTimeFormat('de-DE',{weekday:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'))}<b>{d.slice(8,10)}.{d.slice(5,7)}.</b></button>)}</div>
           <label>Oder anderes Datum <input aria-label="Neues Trainingsdatum" type="date" min={today} max={moveDay(today,41)} value={moveTarget} disabled={moving} onChange={e=>{setMoveTarget(e.target.value);setMoveError('')}}/></label>
           {plans.some(p=>p.id!==plan.id&&p.training_date===moveTarget&&p.state!=='cancelled')&&<p role="status">Am Zieltag steht bereits ein gespeichertes Training. Bitte einen anderen Tag wählen.</p>}
           <small>Die Einheit bleibt erhalten. Eine vorhandene Freigabe wird zurückgesetzt; nichts wird automatisch übertragen.</small>
           {movingArchive&&<TrackAppointmentFields fixed={moveFixed} time={moveTime} location={moveLocation} onTime={setMoveTime} onLocation={setMoveLocation} disabled={moving}/>}
           {moveError&&<p className="hc-error" role="alert">{moveError}</p>}
           <div className="hc-move-buttons"><button type="button" className="hc-move-confirm" disabled={acting!==null||!validCalendarMove(plan,today,moveTarget)||!!movingArchive&&!moveAppointment||plans.some(p=>p.id!==plan.id&&p.training_date===moveTarget&&p.state!=='cancelled')} onClick={()=>void movePlan(plan)}>{moving?'Verschiebe …':'Verschieben bestätigen'}</button><button type="button" className="hc-delete-cancel" disabled={moving} onClick={()=>{setMoveArmed(null);setMoveError('')}}>Abbrechen</button></div>
          </div>:<button type="button" className="hc-move-trigger" disabled={acting!==null} onClick={()=>{setMoveArmed(plan.id);setMoveTarget(moveDay(plan.training_date,-1)>=today?moveDay(plan.training_date,-1):moveDay(plan.training_date,1));setMoveError('');setDeleteArmed(null);setRepairArmed(null)}}><Icon name="calendar-days"/> Verschieben</button>}
         </div>}
         {plan&&plan.training_date>=today&&!canMoveCalendarPlan(plan,today)&&<small className="hc-move-hint">Bereits übertragen oder Übertragungsstatus unklar. Verschieben erst nach sicherem Abgleich mit Intervals.icu/Garmin.</small>}
         {plan&&<div className="hc-delete-area">
          {deleteArmed===plan.id?<>
            <p className="hc-delete-warning">{plan.intervals_event_id?
             'Dieses geplante Training wird auch bei Intervals.icu gelöscht. Bereits synchronisierte Garmin-Kopien können erhalten bleiben.':
             'Nur dieser GARMIN_AI-Trainingsentwurf wird entfernt. Echte Garmin-Aktivitäten bleiben bestehen.'}</p>
            <button type="button" disabled={acting!==null} className="hc-delete-confirm"
             onClick={()=>void deletePlan(plan)}>{acting===plan.id?'Entferne …':'Ja, Training löschen'}</button>
            <button type="button" disabled={acting!==null} className="hc-delete-cancel"
             onClick={()=>setDeleteArmed(null)}>Abbrechen</button>
           </>:<button type="button" className="hc-delete-trigger"
             disabled={acting!==null} onClick={()=>{setDeleteArmed(plan.id);setRepairArmed(null);setMoveArmed(null)}}>
             <Icon name="trash-2"/> Training löschen</button>}
         </div>}
         {plan&&plan.state==='draft'&&deleteArmed!==plan.id&&<button type="button" className="hc-intervals-button"
           disabled={acting!==null} onClick={()=>void approvePlan(plan)}>
            {acting===plan.id?'Freigabe …':'Training freigeben'}</button>}
         {plan&&eligible&&plan.state==='pending'&&needsRepair&&deleteArmed!==plan.id&&<>
          <p className="hc-error">Der bisherige Intervals-Export hatte ungültige Zeit-/Distanzwerte. Nicht auf Garmin starten.</p>
          {repairArmed!==plan.id?
           <button type="button" className="hc-intervals-button" disabled={acting!==null||!intervalsConnected}
             onClick={()=>{setRepairArmed(plan.id);setDeleteArmed(null)}}>Korrigierten Export vorbereiten</button>:
           <div className="hc-repair-confirm">
            <small>Das bestehende Training bei Intervals.icu wird am selben Termin überschrieben. Kein neues Training wird angelegt.</small>
            <button type="button" disabled={acting!==null} className="hc-intervals-button"
             onClick={()=>void repairPublishedWorkout(plan)}>
             {acting===plan.id?'Korrigiere …':'Ja, vorhandenes Training korrigieren'}</button>
            <button type="button" disabled={acting!==null} className="hc-intervals-button"
             onClick={()=>setRepairArmed(null)}>Abbrechen</button>
           </div>}
         </>}
         {plan&&eligible&&plan.state==='pending'&&!sent&&!needsRepair&&deleteArmed!==plan.id&&<>
          <button type="button" className="hc-intervals-button"
           disabled={!intervalsConnected||acting!==null} onClick={()=>void publishPlan(plan)}>
            {acting===plan.id?'Übertrage …':'An Intervals.icu senden'}</button>
          {!intervalsConnected&&<small>Intervals.icu bitte zuerst unter Einstellungen verbinden.</small>}
         </>}
         </PlanManagement>
        </div>
       </article>
      })}
     </div>:
     !coachPreview&&!coachLoading&&!completedActivities.length&&!selectedRaces.length&&<div className="hc-empty">
      <div className="hc-empty-icon"><Icon name="calendar-days"/></div>
      <strong>{restDay?'Erholung / Regeneration':manualOnSelected?'Ergänzungstraining erfasst':selected<today?'Keine weiteren bestätigten Daten':'Noch kein eigener Trainingsplan.'}</strong>
      <span>{restDay?'Keine Aktivität oder Planung für diesen vergangenen Tag erfasst.':manualOnSelected?'Das absolvierte Ergänzungstraining steht in der Wochenübersicht.':selected<today?'Fehlende Daten werden nicht als Ruhetag gewertet.':'Freiwillige Gruppentermine findest du in der Wochenübersicht.'}</span>
     </div>}
   </div>
    {archiveSnapshot&&week===0&&<TrainingWeekArchive key={start} active={active} snapshot={archiveSnapshot} compact onHistory={()=>{onGo('training');window.dispatchEvent(new Event('garmin-ai-open-training-history'))}}/>}
    {selected>=today&&<button type="button" className="hc-coach-accept" onClick={()=>onOpenLibrary(selected)}><Icon name="calendar-days"/> Workout planen</button>}
  </div>
  <dialog className="hc-group-dialog" ref={groupDialog} aria-labelledby="hc-group-title" onClose={()=>setShowWeekOptions(false)}>
   <header><div><small>GRUPPENTERMINE</small><h2 id="hc-group-title">{monthTitle(start)}</h2></div><button type="button" aria-label="Gruppenplanung schließen" onClick={()=>groupDialog.current?.close()}><Icon name="x"/></button></header>
   {showWeekOptions&&<WeeklyTrainingOptions active={active&&showWeekOptions} weekStart={start} compact coachDays={coachPlan?.days||[]} coachLoading={coachLoading} coachError={coachError}/>}
  </dialog>
  <dialog className="coach-day-dialog" ref={decisionDialog} aria-label="Coach-Tagesentscheidung" onClose={()=>{setDecisionOpen(false);onDismissDecision()}}>
   <header><strong>Coach-Entscheidung</strong><button type="button" onClick={()=>decisionDialog.current?.close()} aria-label="Schließen"><Icon name="x"/></button></header>
   {decisionOpen&&!decisionReady&&<p role="status">{coachError||'Coach-Daten werden aktualisiert …'}</p>}
   {decisionOpen&&<div hidden={!decisionReady}><CoachSevenDay key={decisionFocus?.token||0} active={active&&decisionOpen&&decisionReady} focus={decisionFocus} onCalendar={date=>{decisionDialog.current?.close();if(date){setSelected(date);setCoachReview(null);onLocation({date,view:calendarView,...(calendarView==='month'?{month:date.slice(0,7)}:{})},'replace')}}} sharedSnapshot={coachSnapshot} reviewStart={planStart} snapshotWeek={start} onRacePrep={()=>{decisionDialog.current?.close();onGo('race')}} singleDay/></div>}
  </dialog>

 </section>
}

function PlanManagement({combined,children}:{combined:boolean;children:ReactNode}){return combined?<details className="hc-plan-notes"><summary>Gespeicherten Plan verwalten</summary><p>Der Plan bleibt unverändert. Nur bei Bedarf bearbeiten oder erneut freigeben; die Garmin-Aktivität bleibt erhalten.</p>{children}</details>:<>{children}</>}
