import {useEffect,useRef,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {archiveDeadline} from '../lib/archiveSaveLifecycle.mjs'
import {pauseReviewRoles,pauseReviewRoleAllowed,pauseReviewLabel,pauseReviewKey} from '../lib/fitPauseReview.mjs'
import type {PauseReviewResponse,PauseReviewRow,PauseReviewRole} from '../lib/fitPauseReview.mjs'
import '../styles/fit-pause-review.css'
const clock=(s:number)=>Math.floor(Math.round(s)/60)+':'+String(Math.round(s)%60).padStart(2,'0')+' min'
async function call(session:Session,id:string,body?:Record<string,unknown>):Promise<PauseReviewResponse>{
 return archiveDeadline(async signal=>{
  const res=await fetch(garminSupabaseUrl+'/functions/v1/read-garmin-session?pause_review=1&id='+encodeURIComponent(id),{method:body?'POST':'GET',signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
  const d=await res.json() as PauseReviewResponse
  if(!res.ok||!['ready','unavailable'].includes(d.status)||!Array.isArray(d.rows)||!Array.isArray(d.orphaned))throw Error(d.error||'Pausenangaben nicht verfügbar.')
  return d
 },25000)
}
export function FitPauseReview({session,activityId}:{session:Session;activityId:string}){
 const [open,setOpen]=useState(false),[loading,setLoading]=useState(false),[data,setData]=useState<PauseReviewResponse|null>(null),[draft,setDraft]=useState<Record<string,PauseReviewRole>>({}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0)
 const lock=useRef(false),alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 useEffect(()=>{
  if(!open)return
  let current=true
  setLoading(true);setDraft({});setError('')
  void call(session,activityId).then(d=>{if(current)setData(d)}).catch(e=>{if(current){setData(null);setError(e instanceof Error?e.message:'Pausenangaben nicht verfügbar.')}}).finally(()=>{if(current)setLoading(false)})
  return()=>{current=false}
 },[open,activityId,session.access_token,reload])
 async function change(row:Pick<PauseReviewRow,'lap'|'scope'>,revision:string|null,role?:PauseReviewRole,fingerprint?:string){
  if(lock.current||loading||!data)return
  lock.current=true;setBusy(true);setError('');setNotice('')
  try{
   const d=await call(session,activityId,{action:role?'save':'remove',lap:row.lap,scope:row.scope,expectedRevision:revision,confirm:true,...(role?{role,fingerprint}:{})})
   if(d.saved!==true)throw Error('Speicherung nicht bestätigt.')
   const current=d.rows.find(x=>x.lap===row.lap&&x.scope===row.scope)
   if(role?current?.note?.role!==role||current.note.stale:!!current?.note||d.orphaned.some(x=>x.lap===row.lap&&x.scope===row.scope))throw Error('Pausenangabe nicht bestätigt. Bitte neu laden.')
   if(alive.current){setData(d);setDraft({});setNotice(role?'Persönliche Pausenangabe gespeichert.':'Persönliche Pausenangabe entfernt.')}
  }catch(e){if(alive.current){setError((e instanceof Error?e.message:'Speicherung fehlgeschlagen.')+' Bitte neu laden.');setData(null)}}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 return <details className="fit-pause-review" open={open} onToggle={e=>{if(!busy)setOpen(e.currentTarget.open)}}>
  <summary>Persönliche Pausenangaben</summary>
  <div className="fpr-content">
   <p>Ergänze, was du tatsächlich gemacht hast. Deine Angaben bleiben getrennt von Sollvorgabe, Original-FIT und Coach-Bewertung. Timer-Aus ist nur eine mögliche Pause, kein Beweis für Stillstand oder Trinken.</p>
   {(loading||!data&&!error)&&<p role="status">Original-FIT wird geprüft …</p>}
   {data?.status==='unavailable'&&<p>Vollständige Original-FIT-Runden fehlen. Keine neue Zuordnung möglich.</p>}
   {data?.status==='ready'&&!data.rows.length&&<p>Keine eindeutig markierten Pausenrunden oder Timerunterbrechungen gefunden.</p>}
   {data?.rows.map(row=>{
    const key=pauseReviewKey(row.lap,row.scope),value=draft[key]??(row.note&&!row.note.stale?row.note.role:'')
    return <div key={key} className="fpr-row">
     <strong>FIT-Runde {row.lap} · {row.scope==='lap'?'Pausenabschnitt':'Timerunterbrechung'}</strong>
     <small>{row.scope==='lap'?Math.round(row.distanceM)+' m · Timer '+clock(row.timerS)+' / verstrichen '+clock(row.elapsedS):'Timer-Differenz '+clock(row.timerStoppedS)+' innerhalb dieser Runde (Grund unbekannt)'}</small>
     {row.note&&!row.note.stale&&<p>Von dir bestätigt: {pauseReviewLabel(row.note.role)}</p>}
     {row.note?.stale&&<p>Originaldaten geändert. Frühere Angabe ist nicht mehr verifiziert; bitte erneut bestätigen oder entfernen.</p>}
     <label>Was war es?<select aria-label={'Pausenangabe Runde '+row.lap+' '+(row.scope==='lap'?'Abschnitt':'Timerunterbrechung')} value={value} disabled={busy||loading} onChange={e=>setDraft(old=>({...old,[key]:e.target.value as PauseReviewRole}))}><option value="">Bitte auswählen</option>{pauseReviewRoles.filter(role=>pauseReviewRoleAllowed(row.scope,role)).map(role=><option key={role} value={role}>{pauseReviewLabel(role)}</option>)}</select></label>
     <div className="fpr-actions"><button type="button" className="secondary" disabled={busy||loading||!value||!row.note?.stale&&row.note?.role===value} onClick={()=>void change(row,row.note?.revision??null,value as PauseReviewRole,row.fingerprint)}>Angabe bestätigen</button>{row.note&&<button type="button" className="secondary" disabled={busy||loading} onClick={()=>void change(row,row.note?.revision??null)}>Angabe entfernen</button>}</div>
    </div>
   })}
   {data?.orphaned.map(row=><div key={pauseReviewKey(row.lap,row.scope)} className="fpr-row"><p>Frühere Angabe zu Runde {row.lap} · {row.scope==='lap'?'Abschnitt':'Timerunterbrechung'}: Originalnachweis nicht mehr verfügbar.</p><button type="button" className="secondary" disabled={busy||loading} onClick={()=>void change(row,row.revision)}>Angabe entfernen</button></div>)}
   {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
   <button type="button" className="secondary" disabled={busy||loading} onClick={()=>{setLoading(true);setNotice('');setReload(x=>x+1)}}>Pausenangaben neu laden</button>
  </div>
 </details>
}
