import type {TrainingView,HistoryFocus} from '../lib/workspaceRoute.mjs'
import {TrainingHistory} from '../components/TrainingHistory'
import {LiveSessionAnalyst} from '../components/LiveSessionAnalyst'
import {TrainingDevelopment} from '../components/TrainingDevelopment'
import type {Page} from '../navigation'
import '../styles/training-workspace.css'

const views=[
 {id:'session',title:'Einzelanalyse',description:'Lauf & Coach-Fazit'},
 {id:'development',title:'Entwicklung',description:'Fortschritt & Trends'},
 {id:'history',title:'Historie',description:'Wochen, Monate & Jahre'}
] as const
/** One visible analysis scope and one active reader at a time. */
export function TrainingPage({active,focus,onGo,onOpenSession,onOpenCalendar,view,onView,onSelection,historyFocus,navigationToken,onHistory}:{active:boolean;onGo:(page:Page)=>void;onOpenSession:(id:string)=>void;onOpenCalendar:(date?:string)=>void;view:TrainingView;onView:(view:TrainingView)=>void;onSelection:(id:string,mode:'push'|'replace')=>void;historyFocus?:HistoryFocus;navigationToken:number;onHistory:(focus:HistoryFocus,mode?:'push'|'replace')=>void;
 focus?:{activityId:string;token:number}|null}){
 return <section className={active?'page active':'page'}>
  <div className="page-intro introduction-v3">
   <div><div className="eyebrow">SESSION INTELLIGENCE / ECHTE GARMIN-DATEN</div>
    <h1>Dein Training</h1>
    <p>Analysiere deinen Lauf, verfolge deine Entwicklung oder vergleiche geplantes und absolviertes Training. Dein Coach erkennt den Trainingstyp automatisch.</p>
   </div>
  </div>
  <nav className="training-view-nav" aria-label="Trainingsanalyse auswählen">
   {views.map(item=><button type="button" key={item.id} aria-pressed={view===item.id} onClick={()=>onView(item.id)}>
    <strong>{item.title}</strong><small>{item.description}</small>
   </button>)}
  </nav>
  <TrainingHistory active={active&&view==='history'} location={historyFocus} navigationToken={navigationToken} onLocation={onHistory} onCalendar={onOpenCalendar} onOpenSession={onOpenSession}/>
  <TrainingDevelopment active={active&&view==='development'} onGoals={()=>onGo('goals')} onRacePrep={()=>onGo('race')} onOpenSession={onOpenSession} onOpenCalendar={onOpenCalendar} onStrength={()=>onGo('strength')}/>
  <LiveSessionAnalyst active={active&&view==='session'} focus={focus} onSelection={onSelection}/>
  <p className="page-disclaimer">Nur verfügbare Garmin- und Intervals.icu-Daten. Keine künstlichen Trainingsnoten,
   keine vorgetäuschten Analyseergebnisse und keine automatischen Änderungen am Trainingsplan.</p>
 </section>
}
