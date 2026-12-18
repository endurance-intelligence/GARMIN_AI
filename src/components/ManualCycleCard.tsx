import {useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import type {ManualCycleContext} from '../lib/manualCycle.mjs'
import {normalizeCycleStarts} from '../lib/manualCycle.mjs'
type CycleData={enabled:boolean;date:string;starts:string[];revision:string|null;context:ManualCycleContext|null;contextAvailable:boolean;saved?:boolean}
async function requestCycle(body?:Record<string,unknown>,signal?:AbortSignal):Promise<CycleData>{
 const session=(await garminSupabase?.auth.getSession())?.data.session
 if(!session)throw Error('Anmeldung erforderlich')
 const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-athlete-profile?cycle=1',{method:body?'POST':'GET',cache:'no-store',signal,headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify({...body,confirm:true})}:{})})
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'Zyklusdaten derzeit nicht erreichbar')
 if(typeof data.enabled!=='boolean'||!normalizeCycleStarts(data.starts,data.date)||data.enabled&&(typeof data.revision!=='string'||!data.context))throw Error('Zyklusdaten ungültig')
 return data
}
function CycleSummary({data}:{data:CycleData}){
 const c=data.context
 if(!c||!data.enabled)return null
 const number=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
 return <div className="cycle-summary">
  {c.lastStart&&<p>Letzter eingetragener Beginn: <strong>{c.lastStart}</strong> · {c.daysSince} Tage seit Beginn.</p>}
  {c.status==='empty'?<p>Trage freiwillig den ersten Tag deiner Blutung ein.</p>:c.status==='learning'?<p>Der Coach lernt noch: {c.intervalCount} von mindestens 3 abgeschlossenen Intervallen. Noch keine Zyklusannahme.</p>:c.status==='variable'?<p>Die eingetragenen Abstände sind unterschiedlich. Keine zuverlässige aktuelle Zyklusschätzung.</p>:c.status==='stale'?<p>Der letzte Eintrag liegt außerhalb deines bisherigen üblichen Abstands. Bitte nur tatsächliche neue Daten ergänzen; keine aktuelle Zyklusannahme.</p>:<p>Bisher beobachtete Abstände: <strong>{c.typical?.low}–{c.typical?.high} Tage</strong> (Median {c.typical?.median}). Kein vorhergesagter Eisprung oder sicherer Phasenbeginn.</p>}
  {c.observations.length>0?<><p><strong>Deine wiederholt beobachteten Unterschiede</strong></p><ul>{c.observations.map(o=><li key={o.key}>{o.label}: {o.delta>0?'+':''}{number(o.delta)} {o.unit} · {o.count} abgeschlossene Zyklen</li>)}</ul><small>Vergleich Tage 1–3 mit Tagen 7–14 nach eingetragenem Beginn; keine nachgewiesene Ursache. Schlaf, Training und andere Einflüsse bleiben relevant.</small></>:<p>Noch kein ausreichend belegtes wiederkehrendes Muster in HRV, Ruhepuls, Stress oder Gewicht.</p>}
  {!data.contextAvailable&&<p>Ein Teil der Messhistorie war nicht verfügbar.</p>}
  <p>Der Coach berücksichtigt diese Zusammenhänge als Kontext. Auffällige Werte, Beschwerden und Sicherheitsregeln werden dadurch nicht relativiert. Keine Aussage über Fruchtbarkeit.</p>
 </div>
}
export function ManualCycleCard({active,coach=false,promptOnly=false,onHealth}:{active:boolean;coach?:boolean;promptOnly?:boolean;onHealth?:()=>void}){
 // Explicit instance routing, not inferred sex or identity. Both use the same source.
 const eligible=import.meta.env.VITE_GARMIN_INSTANCE==='secondary'
 const [data,setData]=useState<CycleData|null>(null),[consent,setConsent]=useState(false),[date,setDate]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0),[deleting,setDeleting]=useState(false)
 useEffect(()=>{const changed=()=>setRevision(n=>n+1);window.addEventListener('garmin-ai-manual-cycle-changed',changed);return()=>window.removeEventListener('garmin-ai-manual-cycle-changed',changed)},[])
 useEffect(()=>{setData(null);setConsent(false);setDeleting(false);setNotice('');if(!active||!eligible)return;const c=new AbortController();void requestCycle(undefined,c.signal).then(d=>{if(!c.signal.aborted){setData(d);setDate(d.date)}}).catch(()=>{if(!c.signal.aborted&&!coach)setNotice('Zyklusdaten derzeit nicht erreichbar. Bitte erneut laden.')});return()=>c.abort()},[active,coach,revision,eligible])
 async function save(body:Record<string,unknown>){
  if(busy||!data)return
  setBusy(true);setNotice('')
  try{const d=await requestCycle(body);if(!d.saved)throw Error('Speicherung nicht bestätigt');setData(d);setDate(d.date);setConsent(false);setDeleting(false);window.dispatchEvent(new Event('garmin-ai-manual-cycle-changed'))}catch(e){setNotice(e instanceof Error?e.message:'Speicherung fehlgeschlagen.')}finally{setBusy(false)}
 }
 if(!active||!eligible||promptOnly&&!data)return null
 if(promptOnly&&data?.enabled)return <section className="health-section hi-cycle" aria-label="Persönlicher Zykluskontext"><h2>Dein Zyklus im Gesundheitsverlauf</h2><CycleSummary data={data}/><button type="button" className="secondary" onClick={onHealth}>Zyklus in Einstellungen verwalten</button></section>
 if(coach)return data?.enabled&&data.context?<details className="co-saved-note" aria-label="Persönlicher Zykluskontext"><summary>Dein Zyklus · persönlicher Kontext</summary><CycleSummary data={data}/><button type="button" className="secondary" onClick={onHealth}>Zyklus in Einstellungen erfassen</button></details>:null
 return <article className="health-profile-card manual-cycle-card" aria-label="Manueller Zyklus">
  <h3>Dein Zyklus <small>freiwillig</small></h3>
  <p>Nur wenn du selbst möchtest. Erfasst werden ausschließlich tatsächliche Starttage deiner Blutung. Keine automatische Garmin-Übernahme.</p>
  {!data?<><p role="status">{notice||'Einstellung laden …'}</p><button type="button" className="secondary" onClick={()=>setRevision(n=>n+1)}>Erneut laden</button></>:!data.enabled?<fieldset disabled={busy}><label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Ich möchte meine Zyklus-Starttage freiwillig speichern und mit meinen eigenen Gesundheitswerten vergleichen.</label><button type="button" className="primary" disabled={!consent||busy} onClick={()=>void save({action:'enable_manual_cycle',consent:true})}>Zykluserfassung aktivieren</button></fieldset>:<>
   <fieldset disabled={busy}><legend>Beginn erfassen</legend><label>Erster Blutungstag <input aria-label="Erster Blutungstag" type="date" min="2000-01-01" max={data.date} value={date} onChange={e=>setDate(e.target.value)}/></label>
   <button type="button" className="primary" disabled={!date||data.starts.length>=24||!normalizeCycleStarts([...data.starts,date],data.date)} onClick={()=>void save({action:'save_manual_cycle',starts:[...data.starts,date],revision:data.revision})}>Beginn speichern</button></fieldset>
   <details><summary>Gespeicherte Starttage ({data.starts.length}/24)</summary><ul>{[...data.starts].reverse().map(d=><li key={d}>{d} <button type="button" className="secondary" disabled={busy} aria-label={'Starttag '+d+' löschen'} onClick={()=>void save({action:'save_manual_cycle',starts:data.starts.filter(x=>x!==d),revision:data.revision})}>Löschen</button></li>)}</ul></details>
   <CycleSummary data={data}/>
   <button type="button" className="secondary" disabled={busy} onClick={()=>setDeleting(true)}>Zykluserfassung deaktivieren</button>
   {deleting&&<fieldset disabled={busy}><legend>Alle gespeicherten Zyklus-Starttage löschen?</legend><p>Die Einwilligung wird widerrufen und der manuelle Zykluskontext entfernt. Andere Gesundheitsdaten bleiben erhalten.</p><button type="button" className="secondary" onClick={()=>setDeleting(false)}>Abbrechen</button><button type="button" className="secondary" onClick={()=>void save({action:'delete_manual_cycle'})}>Deaktivieren und Daten löschen</button></fieldset>}
  </>}
  {data&&notice&&<p role="alert">{notice}</p>}
 </article>
}
