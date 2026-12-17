import {useEffect,useRef,useState} from 'react'
import {Icon} from '../components/Icon'
import {RaceEventDossier} from '../components/RaceEventDossier'
import {RaceForecastCompact} from '../components/RaceForecastCompact'
import {RaceRouteViewer} from '../components/RaceRouteViewer'
import {EventRacePlanCard} from '../components/EventRacePlanCard'
import {buildEventRacePlan} from '../lib/raceEventPlan.mjs'
import {RaceStrategyCard} from '../components/RaceStrategyCard'
import {useRacePortfolio} from '../lib/useRacePortfolio'
import {upcomingRaceGoals,goalIdentity,raceGoalMeta,racePreparationLabel} from '../lib/goalPortfolio.mjs'
import type {PortfolioGoal} from '../lib/goalPortfolio.mjs'
import {berlinDateToday} from '../lib/coachGoal'
import type {Forecast} from '../lib/weatherIntelligence'
import type {RouteEvidence} from '../lib/raceRouteEvidence.mjs'
import type {Page} from '../navigation'
import type {RaceLocation} from '../lib/workspaceRoute.mjs'
import '../styles/goals-page.css'
import '../styles/race-prep-layout.css'

type Modal='fuel'|'strategy'
const actions=[
 {id:'fuel',label:'Verpflegung',icon:'droplets'},
 {id:'strategy',label:'Wettkampfstrategie',icon:'clipboard-list'}
] as const

export function RacePage({active,onGo,location,navigationToken,onLocation}:{active:boolean;onGo:(page:Page)=>void;location:RaceLocation|null;navigationToken:number;onLocation:(location:RaceLocation,mode?:'push'|'replace')=>void}){
 const {goals,loading,error,retry}=useRacePortfolio(active,0,true)
 const [focusWeather,setFocusWeather]=useState(false)
 const [revision,setRevision]=useState(0)
 const lastWeatherFocus=useRef(0)
 useEffect(()=>{
  const changed=()=>setRevision(x=>x+1)
  window.addEventListener('garmin-ai-coach-changed',changed)
  return ()=>window.removeEventListener('garmin-ai-coach-changed',changed)
 },[])
 useEffect(()=>{
  if(!active){setFocusWeather(false);return}
  if(navigationToken!==lastWeatherFocus.current){
   lastWeatherFocus.current=navigationToken
   setFocusWeather(location?.weather===true)
  }
 },[active,navigationToken,location?.weather])
 const today=berlinDateToday(),upcoming=upcomingRaceGoals(goals,today)
 const requested=location?.goalId
 const selected=requested?goals.find(g=>g.id===requested&&(!location?.goalKey||location.goalKey===goalIdentity(g)))??null:upcoming[0]??null
 const unavailable=!!requested&&!selected&&!loading&&!error
 const past=goals.filter(g=>g.race_date<today).reverse()
 useEffect(()=>{
  // Bind even the default/primary role to the confirmed event identity. A
  // deleted or replaced primary must not silently open a different event.
  if(active&&!loading&&!error&&selected&&(!location?.goalId||!location?.goalKey))
   onLocation({goalId:selected.id,goalKey:goalIdentity(selected),...(location?.weather?{weather:true}:{})},'replace')
 },[active,loading,error,selected?.id,selected?.race_date,selected?.race_name,location?.goalId,location?.goalKey])
 function selectGoal(id:string){
  const goal=goals.find(g=>g.id===id)
  if(goal){setFocusWeather(false);onLocation({goalId:goal.id,goalKey:goalIdentity(goal)})}
 }
 return <section className={active?'page active race-prep-page':'page race-prep-page'} aria-label="Vorbereitung auf das kommende Event">
  <header className="page-intro race-prep-intro">
   <div><div className="eyebrow">GARMIN_AI / RACE PREP</div><h1>Bereit für den Start.</h1><p>Deine Veranstaltung. Dein Plan.</p></div>
   <button type="button" className="race-prep-goals-link" onClick={()=>onGo('goals')}><Icon name="target"/> Ziele verwalten <Icon name="arrow-up-right"/></button>
  </header>
  {active&&(loading?<p role="status">Veranstaltungen werden geladen …</p>:error?<div role="alert" className="race-prep-empty"><p>{error}</p><button type="button" onClick={retry}>Erneut laden</button></div>:!selected?<div className="race-prep-empty"><strong>{unavailable?'Das ausgewählte Event ist nicht mehr verfügbar.':'Kein kommendes Event gespeichert.'}</strong><p>{unavailable?'Der gespeicherte Navigationskontext stimmt nicht mehr mit deinem Zielportfolio überein. Wähle bewusst ein anderes Event.':'Lege unter Goals eine Veranstaltung an.'}</p>{unavailable&&upcoming.length>0&&<button type="button" onClick={()=>selectGoal(upcoming[0].id)}>Nächstes Event öffnen</button>}{past.length>0&&<button type="button" onClick={()=>selectGoal(past[0].id)}>Letztes Event ansehen</button>}</div>:
   <RaceWorkspace key={selected.id+goalIdentity(selected)} goal={selected} upcoming={upcoming} past={past} revision={revision}
    focusWeather={focusWeather} onInitialHandled={()=>setFocusWeather(false)}
    onSelect={selectGoal} onGo={onGo}/>)}
 </section>
}

type Course={courseType:string|null;finishCity:string|null;startLatitude?:number|null;startLongitude?:number|null;startName?:string|null}
type EventDetails={ascentM?:number|null;city?:string|null;courseType?:string|null;officialLoopKm?:number|null;startTime?:string|null;endTime?:string|null;routeNotes?:string|null}
function RaceWorkspace({goal,upcoming,past,revision,focusWeather,onInitialHandled,onSelect,onGo}:{goal:PortfolioGoal;upcoming:PortfolioGoal[];past:PortfolioGoal[];revision:number;focusWeather:boolean;onInitialHandled:()=>void;onSelect:(id:string)=>void;onGo:(page:Page)=>void}){
 const [modal,setModal]=useState<Modal|null>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const opener=useRef<HTMLButtonElement|null>(null)
 const [raceForecast,setRaceForecast]=useState<Forecast|null>(null)
 const [eventCity,setEventCity]=useState<string|null>(null)
 const [course,setCourse]=useState<Course|null>(null)
 const [details,setDetails]=useState<EventDetails|null>(null)
 const [routeEvidence,setRoutePoints]=useState<RouteEvidence>({status:'loading',points:null})
 const routePoints=routeEvidence.points
 const [openedStrategy,setOpenedStrategy]=useState(false)
 const open=(id:Modal)=>{setModal(id);setOpenedStrategy(true)}
 useEffect(()=>{
  if(focusWeather){const target=document.getElementById('race-detailed-forecast');target?.scrollIntoView({block:'start'});target?.focus({preventScroll:true});onInitialHandled()}
 },[focusWeather])
 useEffect(()=>{
  const el=dialog.current
  if(modal&&el&&!el.open)el.showModal()
  if(!modal&&el?.open)el.close()
 },[modal])
 const close=()=>{setModal(null);opener.current?.focus()}
 const selectedLabel=actions.find(a=>a.id===modal)?.label||'Race Prep'
 const mode=goal.preparation_mode??(goal.primary?'classic':'participation')
 const active=true
 const eventPlan=buildEventRacePlan({goal,details,points:routePoints,forecast:raceForecast})
 return <RaceEventDossier active={active} refreshKey={revision} selectedGoal={goal} compact
  onEventCityChange={setEventCity} onCourseChange={setCourse} onDetails={setDetails}>
  <div className="race-b1">
   <label className="race-b1-select">Veranstaltung auswählen
    <select value={goal.id} onChange={e=>onSelect(e.target.value)}>{upcoming.length>0&&<optgroup label="Kommende Events">{upcoming.map(event=><option key={event.id} value={event.id}>{event.race_date.split('-').reverse().join('.')} – {event.race_name}</option>)}</optgroup>}{past.length>0&&<optgroup label="Vergangene Events">{past.map(event=><option key={event.id} value={event.id}>{event.race_date.split('-').reverse().join('.')} – {event.race_name}</option>)}</optgroup>}</select>
   </label>
   <div className="red-header race-b1-title">
    <small>{past.some(x=>x.id===goal.id)?'VERGANGENES EVENT':goal.id===upcoming[0]?.id?'NÄCHSTES EVENT':goal.primary?'HAUPTZIEL':'WEITERES ZIEL'}{goal.primary&&goal.id===upcoming[0]?.id?' · HAUPTZIEL':''}</small>
    <div className="race-b1-identity">{goal.goal_logo?<img className="race-b1-logo" src={goal.goal_logo} alt=""/>:<span className="race-b1-logo"><Icon name="flag"/></span>}<h2>{goal.race_name}</h2></div><p>{raceGoalMeta(goal)}{goal.race_location?' · '+goal.race_location:''}</p>
   </div>
   <RaceForecastCompact active={active} eventCity={eventCity} selectedGoal={goal} eventEndTime={details?.endTime}
    course={course} routePoints={routePoints} refreshKey={revision} onForecast={setRaceForecast}/>
   <RaceRouteViewer active={active} refreshKey={revision} targetGoalId={goal.id} raceName={goal.race_name} raceDate={goal.race_date}
    forecast={raceForecast} onTrack={setRoutePoints} readOnly/>
   <div className="race-b1-actions">{actions.map(a=><button type="button" key={a.id} onClick={e=>{opener.current=e.currentTarget;open(a.id)}}><Icon name={a.icon}/><span>{a.label}</span><Icon name="arrow-up-right"/></button>)}</div>
  </div>
  <dialog ref={dialog} className="race-b1-modal" aria-labelledby="race-b1-modal-title" onClose={close}>
   <header className="race-b1-modal-header"><div><small>{goal.race_name}</small><h2 id="race-b1-modal-title">{selectedLabel}</h2></div><button type="button" className="goals-dialog-close" aria-label="Detailansicht schließen" onClick={()=>dialog.current?.close()}><Icon name="x"/></button></header>
   <div hidden={modal!=='fuel'&&modal!=='strategy'}>
    {modal==='strategy'&&<div className="race-b1-guidance"><strong>{racePreparationLabel(goal)}</strong><p>{mode==='participation'?'Mitlaufen statt Leistung erzwingen. Den Renntag in die normale Trainingswoche integrieren und die Belastung anhand des aktuellen Coach-Checks anpassen.':mode==='adapted'?'Gezielt entlasten, ohne den langfristigen Trainingsfokus zu ändern. Tagesform und Erholung haben Vorrang.':'Trainingsaufbau und Entlastung am persönlichen Ziel ausrichten. Aktuelle Coach-Empfehlungen und Erholung beachten.'}</p>{goal.coach_note&&<p>{goal.coach_note}</p>}</div>}
    {modal&&<EventRacePlanCard plan={eventPlan} section={modal} routeStatus={routeEvidence.status}/>}
    {openedStrategy&&<RaceStrategyCard active={active} forecast={raceForecast} onCoach={()=>onGo('home')} selectedGoal={goal} targetGoalId={goal.id} cockpitActive={modal==='strategy'} eventPlan={eventPlan} section={modal==='fuel'?'fuel':'strategy'}/>}
   </div>
  </dialog>
 </RaceEventDossier>
}
