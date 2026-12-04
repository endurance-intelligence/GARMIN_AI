import {useEffect,useState} from 'react'
import {StrengthPage} from './StrengthPage'
import {WorkoutArchivePanel} from '../components/WorkoutArchivePanel'
import {useCurrentCoachSnapshot} from '../components/CurrentCoachSnapshot'
import {coachAddDays} from '../lib/coachSevenDay.mjs'
import {calendarDay} from '../lib/calendarMove.mjs'
import {Icon} from '../components/Icon'
import '../styles/training-library-page.css'
type Focus={date:string;token:number}|null
export function TrainingLibraryPage({active,focus,onCalendar}:{active:boolean;focus:Focus;onCalendar:(date:string)=>void}){
 const {today,snapshot,plan,loading,error,refresh}=useCurrentCoachSnapshot()
 const [tab,setTab]=useState<'strength'|'running'>('strength')
 const [date,setDate]=useState(today)
 useEffect(()=>{if(focus&&calendarDay(focus.date)){setDate(focus.date<today?today:focus.date);setTab('running')}},[focus,today])
 const candidate=plan?.days.find(d=>d.date===date)
 const eligible=Boolean(!loading&&!error&&plan&&!plan.attention&&plan.basedOnActual&&date>=today&&candidate?.qualityIntent&&!candidate.qualityBlocked&&!candidate.decision&&candidate.kind!=='existing')
 return <section className={active?"page active library-page":"page library-page"} aria-label="Workouts und Übungen">
  <header className="page-intro"><div><div className="eyebrow">GARMIN_AI · WORKOUTS</div><h1>Deine Workouts.</h1><p>Stabi, Mobility, Kettlebell sowie Lauf- und Intervall-Workouts ansehen, starten oder bewusst in deinen Kalender übernehmen.</p></div></header>
  <div className="library-tabs" role="group" aria-label="Workout-Bereich">
   <button type="button" aria-pressed={tab==='strength'} onClick={()=>setTab('strength')}><Icon name="dumbbell"/> Stabi &amp; Mobility</button>
   <button type="button" aria-pressed={tab==='running'} onClick={()=>setTab('running')}><Icon name="activity"/> Lauftraining &amp; Intervalle</button>
  </div>
  <StrengthPage active={active&&tab==='strength'}/>
  {active&&tab==='running'&&<>
   <div className="library-date"><label>Training für Kalendertag <input type="date" min={today} max={coachAddDays(today,41)} value={date} onChange={e=>{const d=e.target.value;if(calendarDay(d)&&d>=today&&d<=coachAddDays(today,41))setDate(d)}}/></label><button type="button" className="secondary" onClick={()=>onCalendar(date)}>Kalender öffnen</button></div>
   <p className="wa-hint">Vorlagen kannst du unabhängig von einem Coach-Vorschlag ansehen. Übernahme erzeugt nur einen Entwurf. Die Freigabe und Übertragung erfolgen im Kalender.</p>
   <WorkoutArchivePanel showLibrary active={active} date={date} today={today} coachSnapshot={snapshot} coachPaceAllowed={eligible} onPlanned={()=>{refresh();window.dispatchEvent(new Event('garmin-ai-coach-changed'))}} onPlanAcknowledged={(d)=>onCalendar(d)}/>
  </>}
 </section>
}
