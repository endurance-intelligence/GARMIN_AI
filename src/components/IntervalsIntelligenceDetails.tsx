import type {ReactNode} from 'react'
import '../styles/intervals-intelligence.css'
type Period={count:number;load:number|null;minutes:number|null;lthr:number|null;thresholdSpeed:number|null;ftp:number|null;decoupling:number|null}
type Point={date:string;workouts:number;load:number|null;ctl:number|null;atl:number|null;form:number|null}
export type Intelligence={coverage:{asOf:string;start:string;wellnessAvailable:boolean;activityAvailable:boolean;profileAvailable:boolean;capped:boolean;days:number;activities:number;fields:Record<string,number>};sports:{sport:string;recent:Period;previous:Period}[];reconciliation:{start:string;end:string;matched:number;garminOnly:number;unmatched:number;ambiguous:number;duplicates:number;restricted:number}|null;projection:{start:string;end:string;points:Point[];localPlans:number;uncovered:number;conflicting:number;invalidEvents:number}|null;projectionRequested:boolean}
const fmt=(n:number|null|undefined,unit='')=>n===null||n===undefined||!Number.isFinite(n)?'–':n.toLocaleString('de-DE',{maximumFractionDigits:1})+unit
const date=(s:string)=>s.slice(8,10)+'.'+s.slice(5,7)+'.'
const pace=(v:number|null)=>{if(v===null||v<=0)return '–';const n=Math.round(1000/v);return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+' /km'}
const sports:Record<string,string>={Run:'Laufen',TrailRun:'Trail',VirtualRun:'Laufband / virtuell',Ride:'Rad',Rowing:'Rudern',VirtualRow:'Indoor-Rudern',Soccer:'Fußball',WeightTraining:'Kraft',Walk:'Gehen',Hike:'Wandern'}
const tile=(label:string,value:ReactNode)=><div className="ii-tile"><small>{label}</small><strong>{value}</strong></div>
export function IntervalsIntelligenceDetails({value}:{value:Intelligence}){
 const c=value.coverage,p=value.projection,r=value.reconciliation
 return <details className="ii-details">
  <summary>Trainingsentwicklung &amp; Planung</summary>
  <div className="ii-body">
   <div className="ii-section"><h4>Datengrundlage · {date(c.start)}–{date(c.asOf)}</h4><p>Intervals.icu berechnet Fitness, Belastung, Zonen und Entkopplung. Original-FIT, Timer und Geräteschritte bleiben bei Garmin. Health-Kernwerte folgen der bestehenden Intervals-Quellenregel.</p>
    <div className="ii-grid">{tile('Wellness-Tage',c.wellnessAvailable?c.days:'Nicht verfügbar')}{tile('Aktivitäten',c.activityAvailable?c.activities:'Nicht verfügbar')}{tile('Load vorhanden',c.activityAvailable?c.fields.load:'–')}{tile('Fitness / CTL vorhanden',c.wellnessAvailable?c.fields.ctl+' Tage':'–')}</div>
    {c.capped&&<p role="status">Die Aktivitätsabfrage ist begrenzt; kein vollständiger Vergleich ableitbar.</p>}
    <small>Abdeckung der gelieferten Felder, keine Aussage über vollständige Geräteimporte. Garmin-sourced data: Garmin Connect.</small>
   </div>
   <div className="ii-section"><h4>Sportartspezifische Entwicklung</h4><p>Letzte 28 Tage gegenüber den 28 Tagen davor. Nur erfasste Einheiten mit Load; kein Vergleich unterschiedlicher Sportarten als Laufleistung.</p>
    {value.sports.length?value.sports.map(s=><div className="ii-sport" key={s.sport}><strong>{sports[s.sport]||s.sport}</strong><div className="ii-grid">{tile('Load aktuell / davor',fmt(s.recent.load)+' / '+fmt(s.previous.load))}{tile('Einheiten aktuell / davor',s.recent.count+' / '+s.previous.count)}{tile('Minuten aktuell / davor',fmt(s.recent.minutes)+' / '+fmt(s.previous.minutes))}{tile('Ø Schwellenreferenz*',pace(s.recent.thresholdSpeed)+' · '+pace(s.previous.thresholdSpeed))}</div><small>* Median gespeicherter Referenzen, keine neue Schwellenmessung. LTHR {fmt(s.recent.lthr,' bpm')} / {fmt(s.previous.lthr,' bpm')} · FTP {fmt(s.recent.ftp,' W')} / {fmt(s.previous.ftp,' W')}.</small></div>):<p>Keine belastbare Sporthistorie verfügbar.</p>}
   </div>
   {value.projectionRequested&&<div className="ii-section"><h4>Prognose · nächste 14 Tage</h4><p>Modellwerte aus geplanten Intervals-Einheiten, nicht tatsächlich gemessene Fitness. Nicht übertragene oder geänderte GARMIN_AI-Pläne sind nicht vollständig enthalten.</p>
    {p?<>{(p.uncovered>0||p.invalidEvents>0)&&<p role="status">{p.uncovered} lokale Pläne nicht eindeutig enthalten{p.conflicting?' (davon '+p.conflicting+' mit Konflikt)':''}. {p.invalidEvents>0?'Mehrdeutige Provider-Einträge vorhanden. ':''}Prognose unvollständig.</p>}{p.points.length?p.points.map(x=><div className="ii-forecast" key={x.date}><strong>{date(x.date)} · {x.workouts} geplant</strong><div className="ii-grid">{tile('Load geplant',fmt(x.load))}{tile('Fitness modelliert',fmt(x.ctl))}{tile('Fatigue modelliert',fmt(x.atl))}{tile('Form modelliert',fmt(x.form))}</div></div>):<p>Keine geplanten Modellpunkte verfügbar. Fehlende Tage sind keine Ruhetage.</p>}</>:<p>Prognose derzeit nicht verfügbar.</p>}
   </div>}
   {r&&<div className="ii-section"><h4>Abgleich der Aktivitätsquellen</h4><div className="ii-grid">{tile('Eindeutig zugeordnet',r.matched)}{tile('Nur in Garmin',r.garminOnly)}{tile('Nur in Intervals',r.unmatched)}{tile('Zuordnung offen',r.ambiguous)}</div><p>Read-only Abgleich. Keine neuen Garmin-Aktivitäten, keine Duplikate und kein Ersatz für Original-FIT. Nicht gelieferte oder eingeschränkte Quellen werden nicht importiert.</p></div>}
  </div>
 </details>
}
