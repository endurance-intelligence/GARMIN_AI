import type {ReactNode} from 'react'
import '../styles/intervals-intelligence.css'
type Period={count:number;load:number|null;minutes:number|null;lthr:number|null;thresholdSpeed:number|null;ftp:number|null;decoupling:number|null}
type Point={date:string;workouts:number;load:number|null;ctl:number|null;atl:number|null;form:number|null}
export type Projection={start:string;end:string;points:Point[];localPlans:number;uncovered:number;conflicting:number;orphaned?:number;invalidEvents:number}
type PowerComparison={sport:string;start:string;asOf:string;recentCount:number;previousCount:number;points:{seconds:number;recent:number|null;previous:number|null}[]}
type PaceComparison={start:string;asOf:string;points:{meters:number;recent:number|null;previous:number|null}[]}
export type Intelligence={paceRequested?:boolean;pace?:PaceComparison|null;powerRequested?:boolean;power?:{sport:string;comparison:PowerComparison|null}[];coverage:{asOf:string;start:string;wellnessAvailable:boolean;activityAvailable:boolean;profileAvailable:boolean;capped:boolean;days:number;activities:number;fields:Record<string,number>};sports:{sport:string;recent:Period;previous:Period}[];reconciliation:{start:string;end:string;matched:number;garminOnly:number;unmatched:number;ambiguous:number;duplicates:number;restricted:number;unsupported?:number;conflictingIds?:number;replacement?:{enabled:false;reason:string}}|null;projection:Projection|null;projectionRequested:boolean}
const fmt=(n:number|null|undefined,unit='')=>n===null||n===undefined||!Number.isFinite(n)?'–':n.toLocaleString('de-DE',{maximumFractionDigits:1})+unit
const effortTime=(n:number|null)=>{if(n===null||!Number.isSafeInteger(n)||n<=0)return '–';const h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=String(n%60).padStart(2,'0');return h?h+':'+String(m).padStart(2,'0')+':'+s:m+':'+s}
const effortDistance=(m:number)=>m===1609.344?'1 Meile':m===21097.5?'Halbmarathon':m===42195?'Marathon':m<1000?m+' m':m/1000+' km'
const date=(s:string)=>s.slice(8,10)+'.'+s.slice(5,7)+'.'
const pace=(v:number|null)=>{if(v===null||!Number.isFinite(v)||v<=0)return '–';const n=Math.round(1000/v);return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+' /km'}
const sports:Record<string,string>={Run:'Laufen',TrailRun:'Trail',VirtualRun:'Laufband / virtuell',Ride:'Rad',Rowing:'Rudern',VirtualRow:'Indoor-Rudern',Soccer:'Fußball',WeightTraining:'Kraft',Walk:'Gehen',Hike:'Wandern'}
const tile=(label:string,value:ReactNode)=><div className="ii-tile"><small>{label}</small><strong>{value}</strong></div>
export function IntervalsIntelligenceDetails({value,inline=false}:{value:Intelligence;inline?:boolean}){
 const c=value.coverage,p=value.projection,r=value.reconciliation
 const content=<div className="ii-body">
   <div className="ii-section"><h4>Datengrundlage · {date(c.start)}–{date(c.asOf)}</h4><p>Intervals.icu berechnet Fitness, Belastung, Zonen und Entkopplung. Original-FIT, Timer und Geräteschritte bleiben bei Garmin. Health-Kernwerte folgen der bestehenden Intervals-Quellenregel.</p>
    <div className="ii-grid">{tile('Wellness-Tage',c.wellnessAvailable?c.days:'Nicht verfügbar')}{tile('Aktivitäten',c.activityAvailable?c.activities:'Nicht verfügbar')}{tile('Load vorhanden',c.activityAvailable?c.fields.load:'–')}{tile('Fitness / CTL vorhanden',c.wellnessAvailable?c.fields.ctl+' Tage':'–')}</div>
    {c.capped&&<p role="status">Die Aktivitätsabfrage ist begrenzt; kein vollständiger Vergleich ableitbar.</p>}
    <div className="ii-grid">{tile('HRV',c.wellnessAvailable?c.fields.hrv+' Tage':'–')}{tile('Ruhepuls',c.wellnessAvailable?c.fields.restingHR+' Tage':'–')}{tile('Schlafdauer',c.wellnessAvailable?c.fields.sleepSecs+' Tage':'–')}{tile('Schlafscore',c.wellnessAvailable?c.fields.sleepScore+' Tage':'–')}{tile('Fatigue / ATL',c.wellnessAvailable?c.fields.atl+' Tage':'–')}{tile('Entkopplung',c.activityAvailable?c.fields.decoupling+' Aktivitäten':'–')}{tile('Schwellenpuls',c.activityAvailable&&typeof c.fields.lthr==='number'?c.fields.lthr+' Aktivitäten':'–')}{tile('Schwellengeschwindigkeit',c.activityAvailable&&typeof c.fields.thresholdSpeed==='number'?c.fields.thresholdSpeed+' Aktivitäten':'–')}{tile('FTP',c.activityAvailable&&typeof c.fields.ftp==='number'?c.fields.ftp+' Aktivitäten':'–')}</div>
    <small>Abdeckung der gelieferten Felder, keine Aussage über vollständige Geräteimporte. Garmin-sourced data: Garmin Connect.</small>
   </div>
   <div className="ii-section"><h4>Sportartspezifische Entwicklung</h4><p>Letzte 28 Tage gegenüber den 28 Tagen davor. Nur erfasste Einheiten mit Load; kein Vergleich unterschiedlicher Sportarten als Laufleistung.</p>
    {value.sports.length?value.sports.map(s=><div className="ii-sport" key={s.sport}><strong>{sports[s.sport]||s.sport}</strong><div className="ii-grid">{tile('Load aktuell / davor',fmt(s.recent.load)+' / '+fmt(s.previous.load))}{tile('Einheiten aktuell / davor',s.recent.count+' / '+s.previous.count)}{tile('Minuten aktuell / davor',fmt(s.recent.minutes)+' / '+fmt(s.previous.minutes))}{/^(Run|TrailRun|VirtualRun)$/.test(s.sport)&&tile('Schwellenpace*',pace(s.recent.thresholdSpeed)+' / '+pace(s.previous.thresholdSpeed))}{tile('Schwellenpuls*',fmt(s.recent.lthr,' bpm')+' / '+fmt(s.previous.lthr,' bpm'))}{tile('FTP*',fmt(s.recent.ftp,' W')+' / '+fmt(s.previous.ftp,' W'))}{tile('Entkopplung*',fmt(s.recent.decoupling,' %')+' / '+fmt(s.previous.decoupling,' %'))}</div><small>* Median der verfügbaren Werte, keine neue Schwellenmessung oder Einzelbewertung. Aktuell / davor.</small></div>):<p>Keine belastbare Sporthistorie verfügbar.</p>}
   </div>
   {value.powerRequested&&<div className="ii-section"><h4>Leistungsbestwerte · 28 / 28 Tage</h4>
    <p>Beste von Intervals.icu gelieferte Leistung je Dauer, nur eindeutig zugeordnete, verfügbare Aktivitäten. Keine Allzeit-PB oder modellierte FTP.</p>
    {value.power?.length?value.power.map(({sport,comparison})=><div className="ii-sport" key={sport}><strong>{sports[sport]||sport}</strong>{comparison?<><small>{comparison.recentCount} / {comparison.previousCount} zugeordnete Kurven · aktuell / davor</small><div className="ii-grid">{comparison.points.map(p=><div className="ii-tile" key={p.seconds}><small>{p.seconds<60?p.seconds+' s':p.seconds/60+' min'}</small><strong>{fmt(p.recent,' W')} / {fmt(p.previous,' W')}</strong></div>)}</div></>:<p>Leistungskurve derzeit nicht verfügbar.</p>}</div>):<p>Keine belegten Leistungsdaten für Laufen oder Rad verfügbar.</p>}
    <small>Fehlende Kurven sind keine Nullwerte. Garmin-sourced data: Garmin Connect.</small>
   </div>}
   {value.paceRequested&&<div className="ii-section"><h4>Laufbestzeiten · 28 / 28 Tage</h4>
    <p>Bestzeiten über exakt gelieferte Distanzen, Laufen (Run), aktuell / davor. Keine Hochrechnung, GAP oder Allzeit-Rekorde.</p>
    {value.pace?.points.some(p=>p.recent!==null||p.previous!==null)?<div className="ii-grid">{value.pace.points.map(p=><div className="ii-tile" key={p.meters}><small>{effortDistance(p.meters)}</small><strong>{effortTime(p.recent)} / {effortTime(p.previous)}</strong></div>)}</div>:<p role="status">Keine verifizierbaren Pace-Bestwerte verfügbar.</p>}
    <small>Nur eindeutig zugeordnete, verfügbare Intervals-Aktivitäten. Garmin-sourced data: Garmin Connect.</small>
   </div>}
   {value.projectionRequested&&<IntervalsProjection value={p}/>}
   {r&&<div className="ii-section"><h4>Abgleich der Aktivitätsquellen</h4><div className="ii-grid">{tile('Eindeutig zugeordnet',r.matched)}{tile('Nur in Garmin',r.garminOnly)}{tile('Nur in Intervals',r.unmatched)}{tile('Zuordnung offen',r.ambiguous)}{tile('Doppelte Einträge',r.duplicates)}{tile('Eingeschränkte / unvollständige Quelle',r.restricted)}{tile('Sportart nicht zuordenbar',r.unsupported??'–')}{tile('Widersprüchliche Identität',r.conflictingIds??'–')}</div><p>Lesender Abgleich, kein automatischer Ersatzimport. Intervals-Aktivitäten ohne bestätigte Garmin-Identität werden nicht als Garmin-Aufzeichnung gespeichert. Original-FIT und exakte Trainingsschritte bleiben unverändert.</p></div>}
  </div>
 return inline?content:<details className="ii-details"><summary>Trainingsentwicklung &amp; Planung</summary>{content}</details>
}

/** Both surfaces render the same provider model, never a local training decision. */
export function IntervalsProjection({value:p}:{value:Projection|null}){
 return <div className="ii-section" aria-label="Intervals-Trainingsprognose"><h4>Prognose · nächste 14 Tage</h4>
  <p>Modellwerte aus geplanten Intervals-Einheiten, keine Messwerte. Nicht übertragene oder geänderte GARMIN_AI-Pläne sind nicht vollständig enthalten.</p>
  {p?<>{(p.uncovered>0||p.invalidEvents>0||(p.orphaned??0)>0)&&<p role="status">{p.uncovered} lokale Pläne nicht eindeutig enthalten{p.conflicting?' (davon '+p.conflicting+' mit Konflikt)':''}. {(p.orphaned??0)>0?p.orphaned+' nicht mehr zugeordnete GARMIN_AI-Termine bei Intervals.icu. ':''}{p.invalidEvents>0?'Mehrdeutige Provider-Einträge vorhanden. ':''}Prognose unvollständig.</p>}
  {p.points.length?p.points.map(x=><div className="ii-forecast" key={x.date}><strong>{date(x.date)} · {x.workouts} geplant</strong><div className="ii-grid">{tile('Load geplant',fmt(x.load))}{tile('Fitness modelliert',fmt(x.ctl))}{tile('Fatigue modelliert',fmt(x.atl))}{tile('Form modelliert',fmt(x.form))}</div></div>):<p>Keine geplanten Modellpunkte verfügbar. Fehlende Tage sind keine Ruhetage.</p>}</>:<p>Prognose derzeit nicht verfügbar.</p>}
  <small>Keine automatische Änderung oder Übertragung deiner Einheiten.</small>
 </div>
}
