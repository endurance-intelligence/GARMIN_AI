import {WorkspaceHeader} from '../components/WorkspaceSections'
import type {TrainingView,HistoryFocus,DevelopmentView,SessionSection} from '../lib/workspaceRoute.mjs'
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
export function TrainingPage({active,focus,onGo,onOpenSession,onOpenCalendar,view,onView,onSelection,historyFocus,navigationToken,onHistory,development,onDevelopment,sessionSection,onSessionSection}:{active:boolean;onGo:(page:Page)=>void;onOpenSession:(id:string)=>void;onOpenCalendar:(date?:string)=>void;view:TrainingView;sessionSection:SessionSection;onSessionSection:(section:SessionSection)=>void;development:DevelopmentView;onDevelopment:(view:DevelopmentView)=>void;onView:(view:TrainingView)=>void;onSelection:(id:string,mode:'push'|'replace')=>void;historyFocus?:HistoryFocus;navigationToken:number;onHistory:(focus:HistoryFocus,mode?:'push'|'replace')=>void;
 focus?:{activityId:string;token:number}|null}){
 return <section className={active?'page active performance-analysis':'page performance-analysis'}>
  <WorkspaceHeader title="Dein Training" className="introduction-v3"/>
  <nav className="training-view-nav" aria-label="Trainingsanalyse auswählen">
   {views.map(item=><button type="button" key={item.id} aria-pressed={view===item.id} onClick={()=>onView(item.id)}>
    <strong>{item.title}</strong><small>{item.description}</small>
   </button>)}
  </nav>
  <TrainingHistory active={active&&view==='history'} location={historyFocus} navigationToken={navigationToken} onLocation={onHistory} onCalendar={onOpenCalendar} onOpenSession={onOpenSession}/>
  <TrainingDevelopment active={active&&view==='development'} view={development} onView={onDevelopment} onGoals={()=>onGo('goals')} onRacePrep={()=>onGo('race')} onOpenSession={onOpenSession} onOpenCalendar={onOpenCalendar} onStrength={()=>onGo('strength')}/>
  <LiveSessionAnalyst active={active&&view==='session'} focus={focus} onSelection={onSelection} section={sessionSection} onSection={onSessionSection}/>
  <p className="page-disclaimer">Nur verfügbare Garmin- und Intervals.icu-Daten. Keine künstlichen Trainingsnoten,
   keine vorgetäuschten Analyseergebnisse und keine automatischen Änderungen am Trainingsplan.</p>
 </section>
}
