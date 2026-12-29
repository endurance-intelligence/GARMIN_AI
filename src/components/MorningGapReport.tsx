import {useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {GAP_REASONS,normalizeGapReport,missingMorningFields,healthGapNote} from '../lib/healthGap.mjs'
import type {GapReason,GapReport} from '../lib/healthGap.mjs'
import {Icon} from './Icon'
export function MorningGapReport({today,rows,report}:{today:string;rows:unknown;report:unknown}){
 const canonical=normalizeGapReport(report,today)
 const [saved,setSaved]=useState<GapReport|null>(canonical)
 const [choice,setChoice]=useState<GapReason|''>(canonical?.reason??'')
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{setSaved(canonical);setChoice(canonical?.reason??'');setError('')},[today,canonical?.reason,canonical?.reported_at])
 const missing=missingMorningFields(rows,today)
 if(!missing.length&&!saved)return null
 async function save(reason:GapReason|null){
  if(busy)return
  setBusy(true);setError('')
  try{
   const session=(await garminSupabase?.auth.getSession())?.data.session
   if(!session)throw Error('Bitte erneut anmelden.')
   const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-coach-context',{
    method:'POST',cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},
    body:JSON.stringify({action:'set_health_gap_reason',date:today,reason,confirm:true})})
   const result=await response.json().catch(()=>({}))
   const confirmed=normalizeGapReport(result.gapReport,today)
   if(!response.ok||result.saved!==true||(reason===null?result.gapReport!==null:confirmed?.reason!==reason))
    throw Error(result.error||'Angabe konnte nicht bestätigt werden.')
   setSaved(confirmed);setChoice(confirmed?.reason??'')
   window.dispatchEvent(new Event('garmin-ai-coach-changed'))
  }catch(e){setError(e instanceof Error?e.message:'Speichern fehlgeschlagen.')}
  finally{setBusy(false)}
 }
 return <section className="co-morning-gap" aria-label="Messlücke im Morgencheck">
  <header><Icon name="info"/><strong>Messlücke erklären</strong><small>{today.slice(8,10)}.{today.slice(5,7)}.</small></header>
  {missing.length>0&&<p>Heute fehlen: {missing.join(', ')}. Weißt du, warum? Die Angabe ist freiwillig.</p>}
  {saved&&<p role="status">{healthGapNote(saved,today,rows)}</p>}
  <div className="co-morning-gap-controls"><label>Grund für heute<select aria-label="Grund für heute" value={choice} disabled={busy} onChange={e=>setChoice(e.target.value as GapReason|'')}>
   <option value="">Bitte auswählen</option>{Object.entries(GAP_REASONS).map(([key,label])=><option key={key} value={key}>{label}</option>)}
  </select></label>
  <div className="co-morning-gap-actions">
   <button type="button" className="secondary" disabled={busy||!choice||choice===saved?.reason} onClick={()=>choice&&void save(choice)}>{busy?'Speichere …':'Angabe speichern'}</button>
   {saved&&<button type="button" className="secondary" disabled={busy} onClick={()=>void save(null)}>Angabe entfernen</button>}
  </div>
  </div>
  {error&&<p role="alert">{error}</p>}
  <small>Keine Messwerte werden ersetzt. Beschwerden und tatsächliche Warnzeichen behalten Vorrang.</small>
 </section>
}
