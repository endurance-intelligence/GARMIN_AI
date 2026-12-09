import {useState} from 'react'
import {ChallengeSetup} from './ChallengeSetup'
import {RaceRouteViewer} from './RaceRouteViewer'

/** One saved event, one course editor. Goal identity changes must be saved first. */
export function GoalCourseEditor({id,raceName,raceDate,onSaved}:{id:string;raceName:string;raceDate:string;onSaved?:()=>void}){
 const [revision,setRevision]=useState(0)
 const changed=()=>{setRevision(n=>n+1);window.dispatchEvent(new Event('garmin-ai-course-changed'));window.dispatchEvent(new Event('garmin-ai-coach-changed'));onSaved?.()}
 return <section className="goal-course-editor" aria-label="Strecke des ausgewählten Ziels bearbeiten">
  <h3>Strecke &amp; Runden</h3><p>Komoot, Rundenlänge, Höhenmeter und GPX für dieses gespeicherte Event. Die persönliche Zieldistanz bleibt unverändert. Streckendaten separat speichern.</p>
  <ChallengeSetup active revision={revision} targetGoalId={id} onSaved={changed} embedded/>
  <RaceRouteViewer active refreshKey={revision} forecast={null} targetGoalId={id} raceName={raceName} raceDate={raceDate} editorOnly onSaved={changed}/>
 </section>
}
