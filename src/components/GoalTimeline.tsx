import {Icon} from './Icon'
import {berlinDateToday} from '../lib/coachGoal'
import {upcomingRaceGoals,raceGoalMeta,goalIdentity} from '../lib/goalPortfolio.mjs'
import {useRacePortfolio,openRaceGoal} from '../lib/useRacePortfolio'

export function GoalTimeline({active,onOpen,onManage}:{active:boolean;onOpen:()=>void;onManage:()=>void}){
 const {goals,loading,error,retry}=useRacePortfolio(active)
 if(!active)return null
 const today=berlinDateToday(),upcoming=upcomingRaceGoals(goals,today)
 const past=goals.filter(g=>g.race_date<today)
 return <section className="goal-timeline" aria-label="Alle kommenden Ziele">
  <header><div><small>DEIN ZIELFAHRPLAN</small><h2>Deine kommenden Events</h2></div><button type="button" className="goal-timeline-manage" onClick={onManage}><Icon name="target"/> Verwalten</button></header>
  {loading?<p role="status">Ziele werden aktualisiert …</p>:error?<div role="alert"><p>{error}</p><button type="button" onClick={retry}>Erneut laden</button></div>:<>
   {!upcoming.length&&<p>Noch kein kommendes Event. Über Ziele verwalten kannst du eines ergänzen.</p>}
   {upcoming.map((goal,i)=><button type="button" className="goal-timeline-row" key={goal.id} onClick={()=>{openRaceGoal(goal.id,goalIdentity(goal));onOpen()}}>
    <span className="goal-date"><b>{goal.race_date.slice(8)}</b><small>{new Date(goal.race_date+'T12:00:00Z').toLocaleDateString('de-DE',{month:'short',timeZone:'UTC'})}</small></span>
    <span className="goal-timeline-copy"><strong>{goal.race_name}</strong><span>{raceGoalMeta(goal)}</span><small>{i===0?'Nächstes Event · ':''}{goal.primary?'Hauptziel':'Weiteres Ziel'}{goal.race_location?' · '+goal.race_location:''}</small></span><Icon name="arrow-up-right"/>
   </button>)}
   {past.length>0&&<details><summary>Vergangene Ziele ({past.length})</summary>{[...past].reverse().map(goal=><button type="button" className="goal-timeline-row past" key={goal.id} onClick={()=>{openRaceGoal(goal.id,goalIdentity(goal));onOpen()}}><span className="goal-timeline-copy"><strong>{goal.race_name}</strong><small>{goal.race_date.split('-').reverse().join('.')} · {raceGoalMeta(goal)}</small></span><Icon name="arrow-up-right"/></button>)}</details>}
  </>}
 </section>
}
