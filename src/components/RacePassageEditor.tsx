import {blankRacePassage,parseRacePassageDrafts,passageOpeningStatus} from '../lib/racePassageDetails.mjs'
import type {DetailedRacePassage,RacePassageDraft} from '../lib/racePassageDetails.mjs'
import type {RaceExecution} from '../lib/raceExecution.mjs'
import {Icon} from './Icon'
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:3})
const elapsed=(n:number)=>{const m=Math.round(n);return Math.floor(m/60)+':'+String(m%60).padStart(2,'0')+' h'}
export function RacePassageEditor({drafts,distanceKm,execution,disabled,onChange,raceStart,offset,onOffsetChange}:{drafts:RacePassageDraft[];distanceKm:number;execution:RaceExecution|null;disabled:boolean;onChange:(rows:RacePassageDraft[])=>void;raceStart:string|null;offset:string;onOffsetChange:(value:string)=>void}){
 const valid=parseRacePassageDrafts(drafts,distanceKm)
 const timing=execution?.passagePlan?.status==='ready'?execution.passagePlan:null
 const byId=new Map(timing?.passages.map(p=>[p.id,p])??[])
 const update=<K extends keyof RacePassageDraft,>(id:string,key:K,value:RacePassageDraft[K])=>onChange(drafts.map(row=>row.id===id?{...row,[key]:value}:row))
 return <section className="rsp-section rsp-passages" aria-label="Individuelle Versorgungspunkte">
  <h3><Icon name="flag"/> Individuelle Versorgungspunkte</h3>
  <p className="rsp-context">Kilometer entlang deiner gesamten Rennstrecke. Auf Hin- und Rückweg denselben Ort getrennt erfassen. An einer Rundengrenze ersetzt der individuelle Stopp die Standardpause; dazwischen kommt er hinzu.</p>
  {drafts.length>0&&<label className="rsp-wide">Zeitzone am Rennstart (UTC-Offset, optional)<input disabled={disabled} value={offset} maxLength={6} placeholder="z. B. +01:00 oder +02:00" onChange={e=>onOffsetChange(e.target.value)}/><small>Nur nötig für den Abgleich hinterlegter Öffnungszeiten. Keine Zeitzone wird angenommen.</small></label>}
  {!drafts.length&&<p className="rsp-context">Noch keine individuellen Versorgungspunkte hinterlegt.</p>}
  {drafts.map((row,index)=>{
   const p=byId.get(row.id)
   const canonical=valid.ok?valid.passages.find(v=>v.id===row.id):null
   const availability=p&&canonical?passageOpeningStatus(canonical,raceStart,p.arrivalMinutes,p.departureMinutes):row.availability==='unavailable'?'unavailable':'unknown'
   const field=(key:'name'|'direction'|'source'|'opensAt'|'closesAt'|'water'|'food'|'logistics',label:string,max:number,placeholder?:string)=><label>{label}<input disabled={disabled} value={row[key]} maxLength={max} placeholder={placeholder} onChange={e=>update(row.id,key,e.target.value)}/></label>
   return <details key={row.id} className="rsp-edit" open>
    <summary>{row.name||'Versorgungspunkt '+(index+1)}{row.distanceKm?' · km '+row.distanceKm:''}</summary>
    <div className="rsp-section">
     <div className="rsp-grid">
      {field('name','Name',100)}
      <label>km gesamt<input disabled={disabled} type="number" inputMode="decimal" min="0.001" max={distanceKm} step="0.001" value={row.distanceKm} onChange={e=>update(row.id,'distanceKm',e.target.value)}/></label>
      <label>Pause (Min.)<input disabled={disabled} type="number" min="0" max="1440" step="0.1" value={row.pauseMinutes} onChange={e=>update(row.id,'pauseMinutes',e.target.value)}/></label>
      {field('direction','Passage / Richtung',100,'Hinweg, Rückweg, Runde …')}
      <label>Versorgung<select disabled={disabled} value={row.availability} onChange={e=>update(row.id,'availability',e.target.value as RacePassageDraft['availability'])}><option value="unknown">Ungeprüft</option><option value="confirmed">Selbst bestätigt</option><option value="unavailable">Nicht verfügbar</option></select></label>
      {field('source','Quelle / Bestätigung',250)}
      {field('opensAt','Öffnet (Datum + UTC-Offset)',32,'2026-01-01T08:00+01:00')}
      {field('closesAt','Schließt (Datum + UTC-Offset)',32,'2026-01-01T18:00+01:00')}
      {field('water','Wasser / Getränke',150)}
      {field('food','Speisen',250)}
      {field('logistics','Dropbag, Schuhwechsel, Crew',250)}
     </div>
     {p?<p className="rsp-context">km {fmt(p.distanceKm)} · Ankunft +{elapsed(p.arrivalMinutes)} · Weiter +{elapsed(p.departureMinutes)}{p.replacesLapIndex!==null?' · ersetzt Rundenpause '+p.replacesLapIndex:''}. Modellrechnung, keine Verfügbarkeitszusage.</p>:<p className="rsp-context">Zeit noch nicht berechenbar.</p>}
     <p className="rsp-context" role="status">{availability==='unavailable'?'Als nicht verfügbar markiert – alternative Versorgung einplanen.':availability==='within-window'?'Geplante Ankunft und Abfahrt liegen im eingegebenen Öffnungsfenster.':availability==='outside-window'?'Geplante Ankunft oder Abfahrt außerhalb des eingegebenen Öffnungsfensters – prüfen.':'Öffnungsfenster nicht prüfbar (Zeitangaben fehlen oder sind ungültig).'}</p>
     <div className="rsp-actions"><button type="button" className="rsp-passage-remove" disabled={disabled} onClick={()=>onChange(drafts.filter(x=>x.id!==row.id))}>Punkt entfernen</button></div>
    </div>
   </details>
  })}
  {valid.ok===false&&<p role="alert" className="rsp-error">{valid.reason}</p>}
  <div className="rsp-actions"><button type="button" disabled={disabled||drafts.length>=100} onClick={()=>onChange([...drafts,blankRacePassage(crypto.randomUUID())])}><Icon name="plus"/> Versorgungspunkt hinzufügen</button>
   <button type="button" disabled={disabled||!valid.ok||drafts.length<2} className="rsp-passage-secondary" onClick={()=>onChange([...drafts].sort((a,b)=>Number(a.distanceKm.replace(',','.'))-Number(b.distanceKm.replace(',','.'))))}>Nach km sortieren</button></div>
 </section>
}

/** Read-only projection of the exact same strategy row, not another plan. */
export function RacePassageSummary({passages,execution,raceStart,saved}:{passages:DetailedRacePassage[];execution:RaceExecution|null;raceStart:string|null;saved:boolean}){
 if(!passages.length)return null
 const plan=execution?.passagePlan?.status==='ready'?execution.passagePlan:null
 const byId=new Map(plan?.passages.map(p=>[p.id,p])??[])
 return <section className="rsp-section rsp-passages" aria-label="Versorgungspassagen im Rennplan">
  <h3><Icon name="flag"/> Versorgungspassagen</h3>
  <p className="rsp-context">{saved?'Gespeicherte Planung':'Ungespeicherte Vorschau'} · Mengen ohne bestätigte Nährwerte werden nicht angerechnet.</p>
  <div className="rsp-ready-notes">{passages.map(p=>{
   const t=byId.get(p.id),availability=t?passageOpeningStatus(p,raceStart,t.arrivalMinutes,t.departureMinutes):p.availability==='unavailable'?'unavailable':'unknown'
   return <article key={p.id}><strong>km {fmt(p.distanceKm)} · {p.name}</strong>
    {p.direction&&<p>{p.direction}</p>}
    <p>{t?'Ankunft +'+elapsed(t.arrivalMinutes)+' · Weiter +'+elapsed(t.departureMinutes):'Zeit noch offen'} · Pause {fmt(p.pauseMinutes)} Min.</p>
    <p>{p.availability==='confirmed'?'Selbst bestätigte Versorgung':p.availability==='unavailable'?'Nicht verfügbar':'Versorgung ungeprüft'}{availability==='outside-window'?' · außerhalb Öffnungsfenster':availability==='within-window'?' · im angegebenen Öffnungsfenster':availability==='unknown'?' · Öffnungszeit nicht prüfbar':''}</p>
    {p.water&&<p>Getränke: {p.water}</p>}{p.food&&<p>Speisen: {p.food}</p>}{p.logistics&&<p>Logistik: {p.logistics}</p>}{p.source&&<p>Quelle: {p.source}</p>}
   </article>
  })}</div>
 </section>
}
