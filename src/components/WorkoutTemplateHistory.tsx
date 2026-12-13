import {useEffect,useState} from 'react'
import {formatPace} from '../lib/workoutLibrary'
import type {TemplateHistory,TemplateHistoryRow} from '../lib/workoutTemplateHistory.mjs'
import '../styles/workout-template-history.css'
const date=(x:string)=>x.split('-').reverse().join('.')
const pace=(p:number|null)=>p===null?'–':formatPace(p)+' /km'
const metric=(value:number|null,unit:string)=>value===null?'–':value+' '+unit
const change=(v:number|null,old:number|null,unit:string)=>v===null||old===null?null:(v-old>0?'+':'')+(v-old)+' '+unit
const label:Record<TemplateHistoryRow['status'],string>={completed:'Sollfolge vollständig belegt',deviation:'Abweichende FIT-Anzahl',unverified:'Durchführung nicht vollständig belegt',ambiguous:'Zuordnung nicht eindeutig'}
export function WorkoutTemplateHistory({data,status,retry,identity}:{data:TemplateHistory|null;status:'loading'|'ready'|'error';retry:()=>void;identity:string}){
 const [open,setOpen]=useState(false),[limit,setLimit]=useState(8),[plans,setPlans]=useState(false)
 useEffect(()=>{setOpen(false);setLimit(8);setPlans(false)},[identity])
 const pending=data?.planned.length??0
 return <section className="wth" aria-label="Persönliche Trainingshistorie">
  <button type="button" className="wth-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
   <span><strong>Meine Trainingshistorie</strong><small>{status==='ready'&&data?data.completed+' vollständig belegt · '+data.recorded+' zugeordnet':status==='error'?'Derzeit nicht verfügbar':'Wird geladen …'}</small></span><span aria-hidden="true">{open?'−':'+'}</span>
  </button>
  {open&&<div className="wth-content">
   {status==='loading'&&<p role="status">Persönliche Historie wird geladen …</p>}
   {status==='error'&&<div role="status"><p>Historie konnte nicht geladen werden. Keine Aussage über bisherige Durchführungen.</p><button type="button" onClick={retry}>Historie erneut laden</button></div>}
   {status==='ready'&&data&&<>
    <div className="wth-summary">
     <div><small>Vollständig belegt</small><strong>{data.completed}</strong></div>
     <div><small>Zugeordnete Einheiten</small><strong>{data.recorded}</strong></div>
     <div><small>Zuletzt vollständig</small><strong>{data.lastCompleted?date(data.lastCompleted):'–'}</strong></div>
    </div>
    <p className="wth-hint">Nur bestätigte Zuordnungen zu dieser Vorlage. FIT-Abschnitte entscheiden über den Soll-Ist-Nachweis. Verbundene Aufzeichnungen zählen einmal. Pace bezieht sich auf die belegten Belastungen, HF auf die gesamte Einheit.</p>
    <button type="button" onClick={retry}>Historie aktualisieren</button>
    {!data.rows.length&&<p>Noch keine eindeutig zugeordnete Durchführung gespeichert. In Analyse kann ein Lauf einer Sollvorgabe zugeordnet werden.</p>}
    {data.rows.slice(0,limit).map(row=><article className="wth-record" key={row.id}>
     <div className="wth-record-head"><div><strong>{date(row.date)}</strong><small>{row.group}{row.baseGroup!==row.group?' · Basis '+row.baseGroup:''}{row.parts>1?' · '+row.parts+' Aufzeichnungen':''}</small></div><span className={'wth-status wth-'+row.status}>{label[row.status]}</span></div>
     <div className="wth-metrics"><div><small>Soll / Ist</small><strong>{row.expected} / {row.observed??'–'}</strong></div><div><small>Belastungs-Pace</small><strong>{pace(row.pace)}</strong></div><div><small>Ø HF</small><strong>{metric(row.avgHr,'bpm')}</strong></div><div><small>RPE</small><strong>{row.rpe===null?'–':row.rpe+'/10'}</strong></div></div>
     {row.status==='completed'&&row.previous&&<div className="wth-compare"><strong>Vergleich mit {date(row.previous.date)} · gleiche Variante</strong><small>{[change(row.pace,row.previous.pace,'s/km'),change(row.avgHr,row.previous.avgHr,'bpm'),change(row.rpe,row.previous.rpe,'RPE')].filter(Boolean).join(' · ')||'Keine gemeinsam gemessenen Vergleichswerte.'}</small><small>Unterschiede sind keine isolierte Leistungsdiagnose.</small></div>}
     {row.status==='deviation'&&<small>Weniger oder mehr erkannte Belastungsabschnitte; Abbruch oder Rundentastenfehler nicht automatisch ableitbar.</small>}
     {row.status==='completed'&&row.parts>1&&<small>Die Sollfolge ist über mehrere Originalaufzeichnungen vollständig belegt. Keine gemeinsame Pace- oder Leistungsbewertung.</small>}
     {row.status==='unverified'&&<small>Die Sollfolge ist nicht vollständig nachweisbar. Keine automatische Bewertung.</small>}
    </article>)}
    {data.rows.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+8)}>Weitere Durchführungen anzeigen</button>}
    {pending>0&&<><button type="button" aria-expanded={plans} onClick={()=>setPlans(v=>!v)}>Kalenderpläne ohne bestätigte Durchführung ({pending}) {plans?'ausblenden':'anzeigen'}</button>{plans&&<div className="wth-plans">{data.planned.map(p=><article className="wth-record" key={p.id}><div className="wth-record-head"><div><strong>{date(p.date)}</strong><small>{p.group} · {p.expected} Soll-Belastungen</small></div><span className="wth-status">{p.status==='cancelled'?'Abgesagt':p.status==='planned'?'Geplant':'Zuordnung offen'}</span></div></article>)}</div>}</>}
   </>}
  </div>}
 </section>
}
