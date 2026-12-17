import {useEffect,useMemo,useState} from 'react'
import {coachAddDays,coachMonday} from '../lib/coachSevenDay.mjs'
import {validFlexibleWeek,flexibleMinutes} from '../lib/flexibleWeek.mjs'
import type {FlexibleWeek,FlexibleWeekRecord,FlexibleSummary} from '../lib/flexibleWeek.mjs'
import {Icon} from './Icon'
import '../styles/flexible-week.css'

export type FlexibleWeekAction={action:'set_flexible_week';weekStart:string;expectedRevision:string|null;week:FlexibleWeek|null;confirm:true}
type EditableDay={date:string;start:string;end:string;max:string}
const label=(s:string)=>s.slice(8,10)+'.'+s.slice(5,7)+'.'
const dayLabel=(s:string)=>new Intl.DateTimeFormat('de-DE',{weekday:'short',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z'))+' '+label(s)
const blankDays=(start:string,week:FlexibleWeek|null)=>Array.from({length:7},(_,i)=>{
 const date=coachAddDays(start,i),d=week?.days.find(x=>x.date===date)
 return {date,start:d?.start||'',end:d?.end||'',max:d?.maxMinutes==null?'':String(d.maxMinutes)}
})
const weekKey=(week:FlexibleWeek|null)=>week===null?'null':JSON.stringify([week.weekStart,week.targetKm,[...week.days].sort((a,b)=>a.date.localeCompare(b.date)).map(d=>[d.date,d.start,d.end,d.maxMinutes])])
function WeekEditor({today,start,record,busy,onAction,onDirty}:{today:string;start:string;record:FlexibleWeekRecord|undefined;busy:boolean;onAction:(a:FlexibleWeekAction)=>Promise<void>;onDirty:(dirty:boolean)=>void}){
 const [rows,setRows]=useState<EditableDay[]>(()=>blankDays(start,record?.week??null))
 const [target,setTarget]=useState(record?.week?.targetKm==null?'':String(record.week.targetKm))
 const [revision,setRevision]=useState(record?.revision??null)
 const [submitted,setSubmitted]=useState<string|null>(null)
 const [dirty,setDirty]=useState(false)
 const reset=()=>{
  setRows(blankDays(start,record?.week??null));setTarget(record?.week?.targetKm==null?'':String(record.week.targetKm));setRevision(record?.revision??null)
  setDirty(false);setSubmitted(null)
 }
 const changed=(record?.revision??null)!==revision
 useEffect(()=>{
  if(changed&&submitted!==null&&weekKey(record?.week??null)===submitted){reset()}
  else if(changed&&!dirty){reset()}
 },[record?.revision,submitted,dirty])
 useEffect(()=>onDirty(dirty),[dirty,onDirty])
 const week:FlexibleWeek=useMemo(()=>({weekStart:start,targetKm:target.trim()===''?null:Number(target.replace(',','.')),days:rows.filter(r=>r.start||r.end||r.max.trim()).map(r=>({date:r.date,start:r.start||null,end:r.end||null,maxMinutes:r.max.trim()===''?null:Number(r.max)}))}),[rows,target,start])
 const valid=validFlexibleWeek(week)
 const empty=week.targetKm===null&&!week.days.length
 const send=async(value:FlexibleWeek|null)=>{
  setSubmitted(weekKey(value))
  await onAction({action:'set_flexible_week',weekStart:start,expectedRevision:revision,week:value,confirm:true})
 }
 const update=(date:string,k:'start'|'end'|'max',v:string)=>{setDirty(true);setSubmitted(null);setRows(old=>old.map(r=>r.date===date?{...r,[k]:v}:r))}
 return <>
  <label className="fw-target">Optionaler Laufumfangswunsch (km/Woche)
   <input type="number" step="0.1" min="0" max="250" inputMode="decimal" placeholder="Nicht festgelegt" value={target} disabled={busy} onChange={e=>{setTarget(e.target.value);setDirty(true);setSubmitted(null)}}/>
  </label>
  <div className="fw-days">
   {rows.map(r=>{
    const d=week.days.find(x=>x.date===r.date),canCheck=d&&validFlexibleWeek({weekStart:start,targetKm:null,days:[d]})
    return <details key={r.date} className="fw-day">
     <summary><strong>{dayLabel(r.date)}</strong><span>{r.date<today?'Vergangen':d?canCheck?(d.start?d.start+'–'+d.end+' · ':'')+flexibleMinutes(d)+' Min.':'Eingabe prüfen':'Keine Einschränkung'}</span></summary>
     <div className="fw-fields">
      <label>Von<input type="time" aria-label={'Von '+dayLabel(r.date)} value={r.start} disabled={busy||r.date<today} onChange={e=>update(r.date,'start',e.target.value)}/></label>
      <label>Bis<input type="time" aria-label={'Bis '+dayLabel(r.date)} value={r.end} disabled={busy||r.date<today} onChange={e=>update(r.date,'end',e.target.value)}/></label>
      <label>Max. Minuten<input type="number" min="10" max="600" step="1" inputMode="numeric" aria-label={'Max. Minuten '+dayLabel(r.date)} value={r.max} placeholder="Optional" disabled={busy||r.date<today} onChange={e=>update(r.date,'max',e.target.value)}/></label>
     </div>
    </details>
   })}
  </div>
  {changed&&dirty&&(submitted===null||weekKey(record?.week??null)!==submitted)&&<p role="alert">Die Wochenvorgabe wurde zwischenzeitlich geändert. Lade bewusst den aktuellen Stand, bevor du erneut bearbeitest.</p>}
  {dirty&&!valid&&<p role="alert">Bitte ein vollständiges Zeitfenster am selben Tag oder mindestens 10 Minuten eintragen; Wochenwunsch 0 bis 250 km.</p>}
  <div className="fw-actions">
   <button type="button" disabled={busy||changed||!valid||empty||!dirty} onClick={()=>void send(week)}>Wochenvorgabe speichern</button>
   {record?.week&&<button type="button" className="clc-secondary" disabled={busy||changed} onClick={()=>{if(window.confirm('Diese temporäre Wochenvorgabe entfernen? Bestehende Trainings bleiben erhalten.'))void send(null)}}>Wochenvorgabe entfernen</button>}
   {(dirty||changed)&&<button type="button" className="clc-secondary" disabled={busy} onClick={reset}>Entwurf verwerfen und aktuellen Stand laden</button>}
  </div>
  <p role="status">{record?.week?(dirty?'Änderung noch nicht bestätigt.':'Wochenvorgabe gespeichert.'):dirty?'Noch nicht gespeichert.':'Keine temporäre Wochenvorgabe gespeichert.'}</p>
 </>
}
export function FlexibleWeekCard({today,records,busy,onAction,initialWeek}:{today:string;records:FlexibleWeekRecord[]|undefined;busy:boolean;onAction:(a:FlexibleWeekAction)=>Promise<void>;initialWeek?:string}){
 const first=coachMonday(today)
 const starts=Array.from({length:53},(_,i)=>coachAddDays(first,i*7))
 const [start,setStart]=useState(initialWeek&&starts.includes(initialWeek)?initialWeek:first)
 const [changed,setChanged]=useState(false)
 if(!records)return <p role="status">Temporäre Wochenverfügbarkeit derzeit nicht bestätigt.</p>
 const record=records.find(r=>r.weekStart===start)
 return <details className="clc-card fw-card">
  <summary className="clc-card-title"><Icon name="calendar-days"/> <strong>Flexible Trainingswoche</strong></summary>
  <p>Wähle die Woche und begrenze einzelne Tage auf verfügbare Zeitfenster oder Dauer. Ganztägige Sperren bleiben unter Urlaub &amp; nicht verfügbare Tage. Der Coach zeigt eine machbare Vorschau; bereits gespeicherte Termine werden nicht geändert.</p>
  <label className="fw-target">ISO-Woche
   <select aria-label="ISO-Woche" value={start} disabled={busy} onChange={e=>{if(changed&&!window.confirm('Woche wechseln? Nicht gespeicherte Eingaben werden verworfen.'))return;setStart(e.target.value);setChanged(false)}}>
    {starts.map(s=><option key={s} value={s}>{label(s)} – {label(coachAddDays(s,6))} {s.slice(0,4)}{records.some(r=>r.week&&r.weekStart===s)?' · gespeichert':''}</option>)}
   </select>
  </label>
  <WeekEditor key={start} today={today} record={record} start={start} busy={busy} onAction={onAction} onDirty={setChanged}/>
 </details>
}
export function FlexibleWeekSummary({summary}:{summary:FlexibleSummary|undefined}){
 if(!summary)return null
 return <section className="fw-summary" aria-label="Vorschau flexible Trainingswoche">
  <strong>Flexible Woche · {label(summary.weekStart)} – {label(coachAddDays(summary.weekStart,6))}</strong>
  <div className="fw-summary-metrics">
   {summary.targetKm!==null&&<span>Wunsch <b>{summary.targetKm.toLocaleString('de-DE')} km</b></span>}
   <span>{summary.complete?'Bekannte Prognose':'Bekannter Teil'} <b>{summary.forecastKm===null?'Unbekannt':summary.forecastKm.toLocaleString('de-DE')+' km'}</b></span>
  </div>
  <p>{summary.note}</p>
  {summary.conflicts.length>0&&<ul>{summary.conflicts.map(c=><li key={c.date+':'+c.reason}><strong>{dayLabel(c.date)}:</strong> {c.reason}</li>)}</ul>}
 </section>
}
