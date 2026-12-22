import type {ReactNode} from 'react'
import type {CockpitView} from '../lib/athleteCockpit.mjs'
import {racePreparationLabel} from '../lib/goalPortfolio.mjs'
import {Icon} from './Icon'
import '../styles/athlete-cockpit.css'

const date=(v:string)=>v.split('-').reverse().join('.')
const km=(m:number|null)=>m===null?'Keine Distanz':(m/1000).toLocaleString('de-DE',{maximumFractionDigits:2})+' km'
const duration=(s:number|null)=>s===null?'Keine Dauer':s<60?s+' s':Math.floor(s/60)+' min'
type RaceRoute=NonNullable<NonNullable<CockpitView['nextRace']>['route']>

export function AthleteCockpit({today,view,children,onRace,onRaceOverview,onSession,onHistory}:{
 today:string;view:CockpitView;children:ReactNode;onRace:(route:RaceRoute)=>void;
 onRaceOverview:()=>void;onSession:(id:string)=>void;onHistory:()=>void
}){
 const race=view.nextRace
 return <div className="athlete-cockpit" aria-label="Tagesübersicht">
  <div className="athlete-cockpit-brief">{children}</div>
  <div className="athlete-cockpit-side">
   <section className="athlete-cockpit-card" aria-label="Nächster Wettkampf">
    <div className="athlete-cockpit-label"><Icon name="flag"/> Nächster Wettkampf</div>
    {race?<><div className="athlete-race-countdown">
      <strong>{race.days===0?'Heute':race.days}</strong>{race.days!==0&&<span>{race.days===1?'Tag':'Tage'}</span>}
     </div>
     <h3>{race.goal.race_name}</h3>
     <p><time dateTime={race.goal.race_date}>{date(race.goal.race_date)}</time> · {km(Number(race.goal.distance_km)*1000)}{race.goal.race_start_time?' · '+race.goal.race_start_time.slice(0,5)+' Uhr':''}</p>
     <p>{racePreparationLabel(race.goal)}</p>
     <button type="button" className="athlete-cockpit-action" onClick={()=>race.route?onRace(race.route):onRaceOverview()}>Race Prep <Icon name="arrow-up-right"/></button>
    </>:<><h3>{view.portfolioKnown?'Kein kommender Wettkampf':'Zielportfolio nicht verfügbar'}</h3>
      <button type="button" className="athlete-cockpit-action" onClick={onRaceOverview}>Wettkampfübersicht <Icon name="arrow-up-right"/></button></>}
   </section>
   <section className="athlete-cockpit-card" aria-label="Letzte Laufaufzeichnungen">
    <div className="athlete-cockpit-label"><Icon name="footprints"/> Letzte Laufaufzeichnungen</div>
    {view.recent.length>0?<ul className="athlete-run-list">{view.recent.map(run=><li key={run.id}>
     <button type="button" className="athlete-run" onClick={()=>onSession(run.id)} aria-label={run.name+' · '+date(run.date)+' analysieren'}>
      <div><small>{run.date===today?'Heute':date(run.date)}{run.time?' · '+run.time.slice(0,5)+' Uhr':''}</small><strong>{run.name}</strong><span>{km(run.distanceM)} · {duration(run.durationS)}</span></div>
      <Icon name="arrow-up-right"/>
     </button>
    </li>)}</ul>:<p>Keine auswertbare Laufaufzeichnung im verfügbaren Zeitraum.</p>}
    {view.conflictingRecordings>0&&<p role="status">Uneindeutige Aufzeichnungen werden hier nicht angezeigt. Bitte in der Historie prüfen.</p>}
    <button type="button" className="athlete-cockpit-action" onClick={onHistory}>Trainingshistorie <Icon name="arrow-up-right"/></button>
   </section>
  </div>
 </div>
}
