import {useEffect,useRef,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {actualFuelFingerprint,actualFuelTargetDelta,fuelProductSnapshot,inventoryFuelProducts,summarizeActualFuel,validActualFuelRequest} from '../lib/racePortions.mjs'
import type {ActualPortion,FuelProduct,PortionTotals} from '../lib/racePortions.mjs'
import '../styles/fuel-actual-review.css'

type Review={activityId:string;revision:string|null;entries:ActualPortion[];recordingCount:number;actualOnly:true;saved?:boolean}
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:2})
const toleranceLabels={unknown:'Nicht bewertet',good:'Gut vertragen',watch:'Auffällig',bad:'Nicht gut vertragen'} as const
const metrics=[['carbsG','Kohlenhydrate','g'],['sodiumMg','Natrium','mg'],['caffeineMg','Koffein','mg'],['fluidMl','Flüssigkeit','ml']] as const
async function reviewRequest(session:Session,id:string,body?:Record<string,unknown>,signal?:AbortSignal):Promise<Review>{
 const r=await fetch(garminSupabaseUrl+'/functions/v1/read-garmin-session?fuel_review=1&id='+encodeURIComponent(id),{
  method:body?'POST':'GET',signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},
  ...(body?{body:JSON.stringify(body)}:{})
 })
 const data=await r.json().catch(()=>({}))
 if(!r.ok)throw Error(typeof data.error==='string'?data.error:'Verpflegungsangaben nicht verfügbar.')
 if(data.activityId!==id||data.actualOnly!==true||!Number.isInteger(data.recordingCount)||data.recordingCount<1||data.recordingCount>80||
  !validActualFuelRequest({action:'replace',confirm:true,expectedRevision:data.revision,entries:data.entries}))throw Error('Verpflegungsantwort unvollständig.')
 return data as Review
}
function TotalMetrics({totals}:{totals:PortionTotals}){
 return <dl className="far-metrics">{metrics.map(([key,label,unit])=><div key={key}><dt>{label}</dt><dd>{fmt(totals[key].known)} {unit}</dd>{!totals[key].complete&&<small>Bekannter Teil · weitere Angaben offen</small>}</div>)}</dl>
}
export function FuelActualReview({session,activityId,plannedCarbsG=null}:{session:Session;activityId:string;plannedCarbsG?:number|null}){
 const [open,setOpen]=useState(false),[reload,setReload]=useState(0)
 const [data,setData]=useState<Review|null>(null),[draft,setDraft]=useState<ActualPortion[]>([])
 const [products,setProducts]=useState<FuelProduct[]>([]),[selected,setSelected]=useState('')
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false)
 const [error,setError]=useState(''),[inventoryError,setInventoryError]=useState(''),[notice,setNotice]=useState('')
 const loaded=useRef(-1),mounted=useRef(true),operation=useRef<AbortController|null>(null)
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;operation.current?.abort()}},[])
 useEffect(()=>{
  if(!open||loaded.current===reload)return
  let current=true
  const controller=new AbortController()
  setLoading(true);setError('');setInventoryError('');setNotice('')
  const timer=window.setTimeout(()=>controller.abort(),30000)
  const inventoryPromise=garminSupabase?Promise.all([
   garminSupabase.from('garmin_gel_inventory').select('*').eq('user_id',session.user.id).abortSignal(controller.signal),
   garminSupabase.from('garmin_gel_catalog').select('*').eq('active',true).abortSignal(controller.signal)
  ]).then(([owned,catalog])=>{
   if(owned.error||catalog.error)throw Error('Produkte derzeit nicht verfügbar.')
   return inventoryFuelProducts(owned.data||[],catalog.data||[]).flatMap(p=>{const snapshot=fuelProductSnapshot(p);return snapshot?[snapshot]:[]})
  }):Promise.reject(Error('Produkte derzeit nicht verfügbar.'))
  void Promise.allSettled([reviewRequest(session,activityId,undefined,controller.signal),inventoryPromise]).then(([review,inventory])=>{
   if(!current)return
   if(review.status==='fulfilled'){setData(review.value);setDraft(review.value.entries);loaded.current=reload}
   else{setData(null);setDraft([]);setError(controller.signal.aborted?'Laden hat zu lange gedauert. Bitte erneut versuchen.':review.reason instanceof Error?review.reason.message:'Verpflegungsangaben nicht verfügbar.')}
   if(inventory.status==='fulfilled'){const next=inventory.value;setProducts(next);setSelected(old=>next.some(p=>p.id===old)?old:next[0]?.id??'')}
   else{setProducts([]);setSelected('');setInventoryError('Dein Produktvorrat konnte nicht geladen werden. Bereits gespeicherte Angaben bleiben bearbeitbar.')}
  }).finally(()=>{clearTimeout(timer);if(current)setLoading(false)})
  return ()=>{current=false;clearTimeout(timer);controller.abort()}
 },[open,reload,activityId,session.access_token,session.user.id])
 const summary=summarizeActualFuel(draft),savedSummary=summarizeActualFuel(data?.entries??[])
 const dirty=!!data&&actualFuelFingerprint(draft)!==actualFuelFingerprint(data.entries)
 const disabled=loading||saving||!data
 const delta=actualFuelTargetDelta(data?.entries??[],plannedCarbsG)
 function edit(id:string,patch:Partial<Pick<ActualPortion,'quantity'|'tolerance'|'note'>>){
  if(disabled)return
  setNotice('');setDraft(old=>old.map(e=>e.id===id?{...e,...patch}:e))
 }
 function add(){
  const product=products.find(p=>p.id===selected)
  if(disabled||!product||draft.length>=300)return
  setNotice('');setDraft(old=>[...old,{id:crypto.randomUUID(),product:{...product},quantity:1,tolerance:'unknown',note:''}])
 }
 function reread(){
  if(saving)return
  loaded.current=-1;setData(null);setDraft([]);setReload(n=>n+1)
 }
 async function save(){
  if(disabled||!dirty||!data||summary.status==='invalid')return
  const entries=draft,body={action:'replace',confirm:true,expectedRevision:data.revision,entries}
  if(!validActualFuelRequest(body))return
  setSaving(true);setNotice('');setError('')
  const controller=new AbortController();operation.current=controller
  const timer=window.setTimeout(()=>controller.abort(),30000)
  try{
   const result=await reviewRequest(session,activityId,body,controller.signal)
   if(result.saved!==true||actualFuelFingerprint(result.entries)!==actualFuelFingerprint(entries))throw Error('Speicherung nicht eindeutig bestätigt.')
   const verified=await reviewRequest(session,activityId,undefined,controller.signal)
   if(verified.revision!==result.revision||actualFuelFingerprint(verified.entries)!==actualFuelFingerprint(entries))throw Error('Readback abweichend. Bitte neu laden.')
   if(mounted.current){setData(verified);setDraft(verified.entries);setNotice(entries.length?'Tatsächliche Verpflegung gespeichert und bestätigt.':'Verpflegungsangaben entfernt und bestätigt.')}
  }catch(e){if(mounted.current)setError(controller.signal.aborted?'Speicherung nicht bestätigt – bitte neu laden und prüfen.':e instanceof Error?e.message:'Speicherung nicht bestätigt.')}
  finally{clearTimeout(timer);if(mounted.current)setSaving(false);if(operation.current===controller)operation.current=null}
 }
 return <details className="far-root" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>Tatsächliche Verpflegung und Verträglichkeit</summary>
  <div className="far-content" aria-label="Tatsächliche Verpflegung">
   <p>Nur selbst bestätigte Aufnahme für diese Garmin-Aufzeichnung. Kein Übernehmen aus dem Rennplan, keine Bestandsabbuchung.</p>
   {loading&&<p role="status">Verpflegung wird geladen …</p>}
   {error&&<p role="alert" className="far-error">{error}</p>}
   {notice&&<p role="status" className="far-confirmed">{notice}</p>}
   {inventoryError&&<p role="status">{inventoryError}</p>}
   {data&&data.recordingCount>1&&<p className="far-context">Dieses Training besteht aus {data.recordingCount} verbundenen Originalaufzeichnungen. Hier nur die Aufnahme während dieser Aufzeichnung erfassen, nicht die Gesamtmenge erneut eintragen.</p>}
   {data&&<div className="far-saved">
    <strong>{savedSummary.status==='recorded'?'Gespeicherte Aufnahme · selbst berichtet':'Noch keine tatsächliche Aufnahme erfasst'}</strong>
    {savedSummary.totals&&<TotalMetrics totals={savedSummary.totals}/>}
    {plannedCarbsG!==null&&<p>Gespeicherter rechnerischer KH-Planwert: {fmt(plannedCarbsG)} g. {delta===null?'Keine vollständige tatsächliche Vergleichsmenge.':'Erfasst gegenüber diesem Zielwert: '+(delta>0?'+':'')+fmt(delta)+' g.'}</p>}
    {!!savedSummary.toleranceEvidence?.length&&<p>Persönliche Erfahrung: {savedSummary.toleranceEvidence.map(e=>toleranceLabels[e.tolerance]).join(' · ')}. Nur Erfahrungswerte für diese Aufnahme; keine medizinische Garantie oder automatische Trainingsfreigabe.</p>}
   </div>}
   {data&&<>
    <div className="far-add"><label>Produkt aus Vorrat<select aria-label="Produkt aus Vorrat" value={selected} disabled={disabled||!products.length} onChange={e=>setSelected(e.target.value)}>
     {!products.length&&<option value="">Keine Produkte verfügbar</option>}{products.map(p=><option key={p.id} value={p.id}>{p.name} · {p.unit}</option>)}
    </select></label><button type="button" disabled={disabled||!selected||draft.length>=300} onClick={add}>Aufnahme hinzufügen</button></div>
    {draft.map(e=><fieldset key={e.id} className="far-entry" disabled={disabled}>
     <legend>{e.product.name} · {e.product.unit}</legend>
     <label>Tatsächliche Portionen<input type="number" step=".001" min=".001" max="500" inputMode="decimal" value={e.quantity||''} onChange={event=>edit(e.id,{quantity:Number(event.target.value)})}/></label>
     <label>Verträglichkeit<select aria-label="Verträglichkeit" value={e.tolerance} onChange={event=>edit(e.id,{tolerance:event.target.value as ActualPortion['tolerance']})}>
      {Object.entries(toleranceLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}
     </select></label>
     <label>Eigene Beobachtung (optional)<textarea value={e.note} maxLength={300} rows={2} onChange={event=>edit(e.id,{note:event.target.value})}/></label>
     <button type="button" onClick={()=>{setNotice('');setDraft(old=>old.filter(p=>p.id!==e.id))}}>Aufnahme entfernen</button>
    </fieldset>)}
    {dirty&&<div className="far-draft"><strong>Ungespeicherte Angaben</strong>{summary.totals&&<TotalMetrics totals={summary.totals}/>}
     {summary.status==='invalid'&&<p role="alert">Bitte Portionsmengen und Eingaben prüfen.</p>}</div>}
    <div className="far-actions"><button type="button" className="far-save" disabled={disabled||!dirty||summary.status==='invalid'} onClick={()=>void save()}>{saving?'Speichert …':draft.length?'Tatsächliche Verpflegung speichern':'Verpflegungsangaben löschen'}</button>
     <button type="button" disabled={saving||loading} onClick={reread}>{dirty?'Entwurf verwerfen und neu laden':'Neu laden'}</button></div>
   </>}
   {!data&&!loading&&<button type="button" onClick={reread}>Erneut laden</button>}
  </div>
 </details>
}
