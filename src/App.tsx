import {useContext,useEffect,useRef,useState} from 'react'
import {OnlineAccessGate,VerifiedWorkspaceScope} from './components/OnlineAccessGate'
import {Icon} from './components/Icon'
import {AppVersion} from './components/AppVersion'
import {CurrentCoachSnapshot} from './components/CurrentCoachSnapshot'
import {CoachPage} from './pages/CoachPage'
import {TrainingPage} from './pages/TrainingPage'
import {CalendarPage} from './pages/CalendarPage'
import {MorePage} from './pages/MorePage'
import {LiveGarminActivities} from './components/LiveGarminActivities'
import {RacePage} from './pages/RacePage'
import {GoalsPage} from './pages/GoalsPage'
import {GearPage} from './pages/GearPage'
import {SettingsPage} from './pages/SettingsPage'
import {HealthPage} from './pages/HealthPage'
import {TrainingLibraryPage} from './pages/TrainingLibraryPage'
import type {Page} from './navigation'
import {berlinDateToday} from './lib/coachGoal'
import {homeRoute,normalizeWorkspaceRoute,readWorkspaceState,sameWorkspaceRoute,workspaceDate,workspaceState} from './lib/workspaceRoute.mjs'
import type {WorkspaceRoute,WorkspaceEntry,CalendarLocation,RaceLocation,LibraryLocation,TrainingView,HistoryFocus,SessionSection} from './lib/workspaceRoute.mjs'
import './styles/horizon.css'
import './styles/mobile-first.css'
import './styles/mobile-ux-v084.css'
import './styles/navigation-goals.css'
import './styles/design-system.css'
import './styles/navigation-mobile.css'
import './styles/app-version.css'
import './styles/product-reboot.css'

const navigation: {id:Page; name:string; icon:string; mobile:string}[] = [
  {id:'home',name:'Coach',icon:'layout-dashboard',mobile:'Coach'},
  {id:'health',name:'Health',icon:'heart-pulse',mobile:'Health'},
  {id:'goals',name:'Goals',icon:'target',mobile:'Goals'},
  {id:'calendar',name:'Kalender',icon:'calendar-days',mobile:'Kalender'},
  {id:'training',name:'Analyse',icon:'chart-no-axes-combined',mobile:'Analyse'},
  {id:'strength',name:'Workouts',icon:'library',mobile:'Workouts'},
  {id:'more',name:'Mehr',icon:'more-horizontal',mobile:'Mehr'}
]
const navActive=(page:Page,id:Page)=>page===id||
  (id==='more'&&(page==='gear'||page==='settings'))||(id==='goals'&&page==='race')

type NavEntry=WorkspaceEntry&{token:number}
const fallbackLabel:Record<Page,string>={home:'Coach',health:'Health',goals:'Goals',calendar:'Kalender',training:'Analyse',race:'Race Prep',strength:'Workouts',more:'Mehr',gear:'Equipment',settings:'Einstellungen'}
function App(){
 return <OnlineAccessGate><Workspace/></OnlineAccessGate>
}
function Workspace(){
 const scope=useContext(VerifiedWorkspaceScope)
 if(!scope)throw Error('Verified workspace scope required')
 const initial=()=>({...(readWorkspaceState(window.history.state,scope)??{route:homeRoute(),backPage:null}),token:1})
 const [entry,setEntry]=useState<NavEntry>(initial)
 const current=useRef(entry)
 const recent=useRef<Partial<Record<Page,WorkspaceRoute>>>({})
 const trainingViews=useRef<Partial<Record<TrainingView,WorkspaceRoute>>>({})
 const page=entry.route.page
 const today=berlinDateToday()
 function remember(route:WorkspaceRoute){
  recent.current[route.page]=route
  if(route.page==='training')trainingViews.current[route.view||'session']=route
 }
 function mirror(route:WorkspaceRoute){
  // Legacy non-private page hint stays scoped for existing consumers, never
  // used to restore an unverified owner or any private focus.
  try{sessionStorage.setItem('garmin-ai:last-page:v1',route.page)}catch{}
 }
 function apply(route:WorkspaceRoute,mode:'push'|'replace'='push',scroll=true){
  const next=normalizeWorkspaceRoute(route)
  if(!next||sameWorkspaceRoute(current.current.route,next))return
  const previous=current.current
  remember(previous.route)
  let backPage=mode==='push'?previous.route.page:previous.backPage
  try{
   if(mode==='push')window.history.pushState(workspaceState(scope!,next,backPage),'')
   else window.history.replaceState(workspaceState(scope!,next,backPage,window.history.state),'')
  }catch{backPage=null}
  const value={route:next,backPage,token:previous.token+(mode==='push'?1:0)}
  current.current=value;remember(next);setEntry(value);mirror(next)
  if(scroll)window.scrollTo({top:0,behavior:'instant'})
 }
 useEffect(()=>{
  // Only after OnlineAccessGate verifies the owner. Never restore an unrelated
  // history entry or trust a URL/query string as private navigation.
  const e=current.current
  try{window.history.replaceState(workspaceState(scope,e.route,e.backPage,window.history.state),'')}catch{}
  remember(e.route);mirror(e.route)
  const pop=(event:PopStateEvent)=>{
   remember(current.current.route)
   const restored=readWorkspaceState(event.state,scope)??{route:homeRoute(),backPage:null}
   if(!readWorkspaceState(event.state,scope)){try{window.history.replaceState(workspaceState(scope,restored.route,null,window.history.state),'')}catch{}}
   const value={...restored,token:current.current.token+1}
   current.current=value;remember(value.route);setEntry(value);mirror(value.route)
   window.scrollTo({top:0,behavior:'instant'})
  }
  const race=(event:Event)=>{
   const detail=(event as CustomEvent<unknown>).detail
   const target=typeof detail==='string'?{page:'race',goalId:detail}:{page:'race',...(detail&&typeof detail==='object'?detail:{})}
   const route=normalizeWorkspaceRoute(target)
   if(route?.page==='race')apply(route)
  }
  const history=()=>apply({page:'training',view:'history',history:{mode:'month',month:berlinDateToday().slice(0,7)}},current.current.route.page==='training'&&current.current.backPage&&current.current.backPage!=='training'?'replace':'push')
  const development=()=>apply({page:'training',view:'development'},current.current.route.page==='training'&&current.current.backPage&&current.current.backPage!=='training'?'replace':'push')
  window.addEventListener('popstate',pop)
  window.addEventListener('garmin-ai-race-select',race)
  window.addEventListener('garmin-ai-open-training-history',history)
  window.addEventListener('garmin-ai-open-training-development',development)
  return ()=>{window.removeEventListener('popstate',pop);window.removeEventListener('garmin-ai-race-select',race);window.removeEventListener('garmin-ai-open-training-history',history);window.removeEventListener('garmin-ai-open-training-development',development)}
 },[scope])
 function go(next:Page){
  if(current.current.route.page===next)return
  if(next==='calendar'){const last=recent.current.calendar;if(last?.page==='calendar'){const {coach,...rest}=last;apply(rest)}else apply({page:'calendar',date:today,view:'week'})}
  else if(next==='training')apply(recent.current.training??{page:'training',view:'session'})
  else if(next==='strength')apply(recent.current.strength??{page:'strength',tab:'strength'})
  else if(next==='race')apply({page:'race'})
  else apply({page:next})
 }
 function back(fallback:Page){
  if(current.current.backPage){try{window.history.back();return}catch{}}
  go(fallback)
 }
 function openLibrary(date:string){if(workspaceDate(date))apply({page:'strength',tab:'running',date})}
 function openCoach(date?:string){if(date&&workspaceDate(date))apply({page:'calendar',date,view:'week',coach:true});else openCalendar()}
 function openSession(activityId:string,sessionSection?:SessionSection){const route=normalizeWorkspaceRoute({page:'training',view:'session',activityId,...(sessionSection?{sessionSection}:{})});if(route)apply(route)}
 function openRace(location:RaceLocation){const route=normalizeWorkspaceRoute({page:'race',...location});if(route)apply(route)}
 function openRaceWeather(){apply({page:'race',goalId:'primary',weather:true})}
 function openCalendar(date?:string){if(date&&workspaceDate(date))apply({page:'calendar',date,view:'week'});else go('calendar')}
 function changeCalendar(location:CalendarLocation,mode:'push'|'replace'='push'){
  if(current.current.route.page==='calendar')apply({page:'calendar',...location},mode,false)
 }
 function dismissCoach(){
  const route=current.current.route
  if(route.page==='calendar'&&route.coach){const {coach,...rest}=route;apply(rest,'replace',false)}
 }
 function changeRace(location:RaceLocation,mode:'push'|'replace'='push'){
  if(current.current.route.page==='race')apply({page:'race',...location},mode,false)
 }
 function changeLibrary(location:LibraryLocation){
  if(current.current.route.page==='strength')apply({page:'strength',...location},'push',false)
 }
 function changeTrainingView(view:TrainingView){if(current.current.route.page==='training')apply(trainingViews.current[view]??{page:'training',view},'push',false)}
 function changeSession(activityId:string,mode:'push'|'replace'){
  const route=current.current.route
  if(route.page==='training'&&(route.view||'session')==='session')apply({page:'training',view:'session',activityId,...(mode==='replace'&&route.sessionSection?{sessionSection:route.sessionSection}:{})},mode,false)
 }
 function changeHistory(history:HistoryFocus,mode:'push'|'replace'='replace'){
  if(current.current.route.page==='training'&&current.current.route.view==='history')apply({page:'training',view:'history',history},mode,false)
 }
 const calendar=entry.route.page==='calendar'?entry.route:null
 const calendarFocus=calendar?{date:calendar.date||today,token:entry.token,view:calendar.view||'week',month:calendar.month}:null
 const coachFocus=calendar?.coach&&calendar.date?{date:calendar.date,token:entry.token}:null
 const library=entry.route.page==='strength'?entry.route:null
 const libraryFocus=library?{date:library.date||today,token:entry.token,tab:library.tab||'strength'}:null
 const training=entry.route.page==='training'?entry.route:null
 const sessionFocus=training&&(training.view||'session')==='session'?{activityId:training.activityId||'',token:entry.token}:null
 const race=entry.route.page==='race'?entry.route:null
  return <CurrentCoachSnapshot active={['home','health','strength'].includes(page)}>
  <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brand-logo"><Icon name="activity"/></div><div className="brand-copy"><strong>GARMIN<span>_AI</span></strong><small>EAT YOUR MILES</small></div></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="nav" aria-label="Navigation">
        {navigation.map(item=><button type="button" key={item.id} className={navActive(page,item.id)?'active':''} aria-current={navActive(page,item.id)?'page':undefined} onClick={()=>go(item.id)}><Icon name={item.icon}/><span>{item.name}</span></button>)}
      </nav>
      <div className="sidebar-fill"/>
      
      <div className="profile"><div className="avatar">DK</div><div><b>Personal workspace</b><span>Single athlete · Privat</span></div></div>
    </aside>
    <main className="main"><div className="main-in">
      <header className="topbar"><div className="crumbs"><span>WORKSPACE</span><span className="slash">/</span><strong>{(page==='gear'?'Equipment':page==='settings'?'Einstellungen':page==='race'?'Race Prep':page==='strength'?'Workouts':page==='health'?'Health':navigation.find(n=>n.id===page)?.name)}</strong></div><div className="top-actions"><div className="mobile-brand" style={{display:'none'}}><div className="brand-logo"><Icon name="activity"/></div>GARMIN_AI</div><AppVersion/></div></header>
      {['gear','settings'].includes(page)&&<button type="button" className="workspace-back" onClick={()=>back('more')}><Icon name="chevron-left"/> {entry.backPage===page?'Zurück':'Zurück zu '+fallbackLabel[entry.backPage||'more']}</button>}
      <CoachPage active={page==='home'} onGo={go} onOpenRoadmap={()=>apply({page:'goals',view:'roadmap'},'push')} view={entry.route.page==='home'?entry.route.view||'today':'today'} onView={view=>apply({page:'home',view},'push')} onOpenCalendar={openCalendar} onOpenDecision={openCoach} onOpenSession={openSession} onOpenRace={openRace}/>
      <CalendarPage active={page==='calendar'} focus={calendarFocus} decisionFocus={coachFocus} onOpenCoach={openCoach} onOpenTrainingSettings={()=>apply({page:'settings',section:'training'},'push')} onOpenLibrary={openLibrary} onGo={go} onOpenSession={openSession} onLocation={changeCalendar} onDismissDecision={dismissCoach}/>
      <GoalsPage active={page==='goals'} onGo={go} view={entry.route.page==='goals'?entry.route.view||'events':'events'} onView={view=>apply({page:'goals',view},'push')} onOpenRaceWeather={openRaceWeather}/>
      <TrainingPage active={page==='training'} sessionSection={training?.sessionSection||'overview'} onSessionSection={sessionSection=>{const route=current.current.route;if(route.page==='training'&&(route.view||'session')==='session')apply({...route,view:'session',sessionSection},'replace',false)}} development={training?.development||'volume'} onDevelopment={development=>apply({page:'training',view:'development',development},'push')} onGo={go} focus={sessionFocus} onOpenSession={openSession} onOpenCalendar={openCalendar} view={training?.view||'session'} onView={changeTrainingView} onSelection={changeSession} historyFocus={training?.history} navigationToken={entry.token} onHistory={changeHistory}/>
      <TrainingLibraryPage active={page==='strength'} focus={libraryFocus} onCalendar={openCalendar} onLocation={changeLibrary}/>
      {import.meta.env.DEV && <LiveGarminActivities active={page==='training'}/>}
      {page==='race'&&<button type="button" className="workspace-back" onClick={()=>back('goals')}><Icon name="chevron-left"/> Zurück zu {fallbackLabel[entry.backPage||'goals']}</button>}
      <RacePage active={page==='race'} onGo={go} location={race} navigationToken={entry.token} onLocation={changeRace}/>
      <GearPage active={page==='gear'} onGo={go}/>
      <SettingsPage active={page==='settings'} section={entry.route.page==='settings'?entry.route.section||'health':'health'} onSection={section=>apply({page:'settings',section},'push')} onGo={go}/>
      <HealthPage active={page==='health'} view={entry.route.page==='health'?entry.route.view||'overview':'overview'} onView={view=>apply({page:'health',view},'push')} onGo={go}/>
      <MorePage active={page==='more'} onGo={go}/>
      <div className="footer"><span>GARMIN_AI / PERSONAL TRAINING</span><span>GARMIN-DATEN · COACH MIT DEINER FREIGABE</span></div>
    </div></main>
  </div>
  <nav className="footmobile" aria-label="Mobile Navigation">
    {navigation.map(item=><button type="button" key={item.id} className={navActive(page,item.id)?'active':''} aria-current={navActive(page,item.id)?'page':undefined} onClick={()=>go(item.id)}><Icon name={item.icon}/><span>{item.mobile}</span></button>)}
  </nav>
  </CurrentCoachSnapshot>
}
export default App
