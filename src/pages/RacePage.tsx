import {useEffect,useRef,useState} from 'react'
import {Icon} from '../components/Icon'
import {RaceEventDossier} from '../components/RaceEventDossier'
import {RaceForecastCompact} from '../components/RaceForecastCompact'
import {RaceRouteViewer} from '../components/RaceRouteViewer'
import {ChallengeSetup} from '../components/ChallengeSetup'
import {RaceStrategyCard} from '../components/RaceStrategyCard'
import {useRacePortfolio} from '../lib/useRacePortfolio'
import {upcomingRaceGoals,chooseRaceGoal,goalIdentity,raceGoalMeta,racePreparationLabel} from '../lib/goalPortfolio.mjs'
import type {PortfolioGoal} from '../lib/goalPortfolio.mjs'
import {berlinDateToday} from '../lib/coachGoal'
import type {Forecast} from '../lib/weatherIntelligence'
import type {Point} from '../lib/gpxRaceRoute.mjs'
import type {Page} from '../navigation'
import '../styles/goals-page.css'
import '../styles/race-prep-layout.css'

type Modal='weather'|'route'|'fuel'|'strategy'
const actions=[
 {id:'weather',label:'Rennwetter',icon:'wind'},
 {id:'route',label:'Strecke & Höhenprofil',icon:'activity'},
 {id:'fuel',label:'Verpflegung',icon:'droplets'},
 {id:'strategy',label:'Wettkampfstrategie',icon:'clipboard-list'}
] as const

export function RacePage({active,onGo,focusWeatherToken=0}:{active:boolean;onGo:(page:Page)=>void;focusWeatherToken?:number}){
 const {goals,loading,error,retry}=useRacePortfolio(active)
 const [selectedId,setSelectedId]=useState<string|null>(null)
 const [initialModal,setInitialModal]=useState<Modal|null>(null)
 const [revision,setRevision]=useState(0)
 const lastWeatherFocus=useRef(0)
 useEffect(()=>{
  const select=(e:Event)=>{const id=(e as CustomEvent<string>).detail;if(typeof id==='string'){setSelectedId(id);setInitialModal(null)}}
  const changed=()=>setRevision(x=>x+1)
  window.addEventListener('garmin-ai-race-select',select)
  window.addEventListener('garmin-ai-coach-changed',changed)
  return ()=>{window.removeEventListener('garmin-ai-race-select',select);window.removeEventListener('garmin-ai-coach-changed',changed)}
 },[])
 useEffect(()=>{
  if(!active){setSelectedId(null);setInitialModal(null);return}
  if(focusWeatherToken!==0&&focusWeatherToken!==lastWeatherFocus.current){
   lastWeatherFocus.current=focusWeatherToken
   setSelectedId('primary');setInitialModal('weather')
  }
 },[active,focusWeatherToken])
 const today=berlinDateToday(),upcoming=upcomingRaceGoals(goals,today)
 const selected=chooseRaceGoal(goals,today,selectedId)
 const past=goals.filter(g=>g.race_date<today).reverse()
 return <section className={active?'page active race-prep-page':'page race-prep-page'} aria-label="Vorbereitung auf das kommende Event">
  <header className="page-intro race-prep-intro">
   <div><div className="eyebrow">GARMIN_AI / RACE PREP</div><h1>Bereit für den Start.</h1><p>Deine Veranstaltung. Dein Plan.</p></div>
   <button type="button" className="race-prep-goals-link" onClick={()=>onGo('goals')}><Icon name="target"/> Ziele verwalten <Icon name="arrow-up-right"/></button>
  </header>
  {active&&(loading?<p role="status">Veranstaltungen werden geladen …</p>:error?<div role="alert" className="race-prep-empty"><p>{error}</p><button type="button" onClick={retry}>Erneut laden</button></div>:!selected?<div className="race-prep-empty"><strong>Kein kommendes Event gespeichert.</strong><p>Lege unter Goals eine Veranstaltung an.</p>{past.length>0&&<button type="button" onClick={()=>setSelectedId(past[0].id)}>Letztes Event ansehen</button>}</div>:
   <RaceWorkspace key={selected.id+goalIdentity(selected)} goal={selected} upcoming={upcoming} past={past} revision={revision}
    initialModal={initialModal} onInitialHandled={()=>setInitialModal(null)}
    onSelect={id=>{setSelectedId(id);setInitialModal(null)}} onGo={onGo}/>)}
 </section>
}

type Course={courseType:string|null;finishCity:string|null;startLatitude?:number|null;startLongitude?:number|null;startName?:string|null}
type EventDetails={city?:string|null;courseType?:string|null;officialLoopKm?:number|null;startTime?:string|null;endTime?:string|null;routeNotes?:string|null}
function RaceWorkspace({goal,upcoming,past,revision,initialModal,onInitialHandled,onSelect,onGo}:{goal:PortfolioGoal;upcoming:PortfolioGoal[];past:PortfolioGoal[];revision:number;initialModal:Modal|null;onInitialHandled:()=>void;onSelect:(id:string)=>void;onGo:(page:Page)=>void}){
 const [modal,setModal]=useState<Modal|null>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const opener=useRef<HTMLButtonElement|null>(null)
 const [raceForecast,setRaceForecast]=useState<Forecast|null>(null)
 const [eventCity,setEventCity]=useState<string|null>(null)
 const [course,setCourse]=useState<Course|null>(null)
 const [details,setDetails]=useState<EventDetails|null>(null)
 const [routePoints,setRoutePoints]=useState<Point[]|null>(null)
 const [openedWeather,setOpenedWeather]=useState(false)
 const [openedRoute,setOpenedRoute]=useState(false)
 const [openedStrategy,setOpenedStrategy]=useState(false)
 const open=(id:Modal)=>{setModal(id);if(id==='weather')setOpenedWeather(true);if(id==='route'||id==='weather')setOpenedRoute(true);if(id==='fuel'||id==='strategy')setOpenedStrategy(true)}
 useEffect(()=>{
  if(initialModal){open(initialModal);onInitialHandled()}
 },[initialModal])
 useEffect(()=>{
  const el=dialog.current
  if(modal&&el&&!el.open)el.showModal()
  if(!modal&&el?.open)el.close()
  if(modal==='weather'&&el){const target=document.getElementById('race-detailed-forecast');target?.focus({preventScroll:true})}
 },[modal])
 const close=()=>{setModal(null);opener.current?.focus()}
 const selectedLabel=actions.find(a=>a.id===modal)?.label||'Race Prep'
 const mode=goal.preparation_mode??(goal.primary?'classic':'participation')
 const active=true
 return <RaceEventDossier active={active} refreshKey={revision} selectedGoal={goal} compact
  onEventCityChange={setEventCity} onCourseChange={setCourse} onDetails={setDetails}>
  <div className="race-b1">
   <label className="race-b1-select">Veranstaltung auswählen
    <select value={goal.id} onChange={e=>onSelect(e.target.value)}>{upcoming.length>0&&<optgroup label="Kommende Events">{upcoming.map(event=><option key={event.id} value={event.id}>{event.race_date.split('-').reverse().join('.')} – {event.race_name}</option>)}</optgroup>}{past.length>0&&<optgroup label="Vergangene Events">{past.map(event=><option key={event.id} value={event.id}>{event.race_date.split('-').reverse().join('.')} – {event.race_name}</option>)}</optgroup>}</select>
   </label>
   <div className="red-header race-b1-title">
    <small>{past.some(x=>x.id===goal.id)?'VERGANGENES EVENT':goal.id===upcoming[0]?.id?'NÄCHSTES EVENT':goal.primary?'HAUPTZIEL':'WEITERES ZIEL'}{goal.primary&&goal.id===upcoming[0]?.id?' · HAUPTZIEL':''}</small>
    <h2>{goal.race_name}</h2><p>{raceGoalMeta(goal)}{goal.race_location?' · '+goal.race_location:''}</p>
   </div>
   <div className="race-b1-actions">{actions.map(a=><button type="button" key={a.id} onClick={e=>{opener.current=e.currentTarget;open(a.id)}}><Icon name={a.icon}/><span>{a.label}</span><Icon name="arrow-up-right"/></button>)}</div>
  </div>
  <dialog ref={dialog} className="race-b1-modal" aria-labelledby="race-b1-modal-title" onClose={close}>
   <header className="race-b1-modal-header"><div><small>{goal.race_name}</small><h2 id="race-b1-modal-title">{selectedLabel}</h2></div><button type="button" className="goals-dialog-close" aria-label="Detailansicht schließen" onClick={()=>dialog.current?.close()}><Icon name="x"/></button></header>
   <div hidden={modal!=='weather'}>
    <RaceForecastCompact active={openedWeather} eventCity={eventCity} selectedGoal={goal} eventEndTime={details?.endTime}
     course={course} routePoints={routePoints} refreshKey={revision} onForecast={setRaceForecast}/>
   </div>
   <div hidden={modal!=='route'}>
    <RaceRouteViewer active={openedRoute} refreshKey={revision} targetGoalId={goal.id} raceName={goal.race_name} raceDate={goal.race_date}
     forecast={raceForecast} onTrack={setRoutePoints}
     routeEditor={<ChallengeSetup active={modal==='route'} revision={revision} targetGoalId={goal.id} onSaved={()=>window.dispatchEvent(new Event('garmin-ai-coach-changed'))} onEventScout={()=>onGo('goals')}/>}/>
   </div>
   <div hidden={modal!=='fuel'&&modal!=='strategy'}>
    {modal==='strategy'&&<div className="race-b1-guidance"><strong>{racePreparationLabel(goal)}</strong><p>{mode==='participation'?'Mitlaufen statt Leistung erzwingen. Den Renntag in die normale Trainingswoche integrieren und die Belastung anhand des aktuellen Coach-Checks anpassen.':mode==='adapted'?'Gezielt entlasten, ohne den langfristigen Trainingsfokus zu ändern. Tagesform und Erholung haben Vorrang.':'Trainingsaufbau und Entlastung am persönlichen Ziel ausrichten. Aktuelle Coach-Empfehlungen und Erholung beachten.'}</p>{goal.coach_note&&<p>{goal.coach_note}</p>}</div>}
    {openedStrategy&&<RaceStrategyCard active={active} forecast={raceForecast} onCoach={()=>onGo('home')} selectedGoal={goal} section={modal==='fuel'?'fuel':'strategy'}/>}
   </div>
  </dialog>
 </RaceEventDossier>
}
