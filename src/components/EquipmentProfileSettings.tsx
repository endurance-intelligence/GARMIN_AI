import {useEffect,useState} from 'react'
import {EQUIPMENT_OPTIONS,KETTLEBELL_EXPERIENCE_OPTIONS,normalizeEquipmentProfile} from '../lib/equipmentProfile.mjs'
import type {EquipmentId,EquipmentProfile,KettlebellExperience} from '../lib/equipmentProfile.mjs'
import {loadEquipmentProfile,saveEquipmentProfile} from '../lib/equipmentProfileClient'
import '../styles/equipment-profile.css'

function weightText(profile:EquipmentProfile|null){return profile?.kettlebellWeightsKg.join(', ')||''}
function parseWeights(value:string){
 const parts=value.split(/[;\s]+/).map(x=>x.trim()).filter(Boolean)
 if(!parts.length)return []
 if(parts.some(x=>!/^\d+(?:[.,]\d)?$/.test(x)))return [NaN]
 return parts.map(x=>Number(x.replace(',','.')))
}
export function EquipmentProfileSettings({active}:{active:boolean}){
 const [saved,setSaved]=useState<EquipmentProfile|null>(null),[available,setAvailable]=useState<EquipmentId[]>([]),[incline,setIncline]=useState('')
 const [weights,setWeights]=useState(''),[bellCount,setBellCount]=useState('1'),[experience,setExperience]=useState<KettlebellExperience>('beginner'),[swing,setSwing]=useState(false)
 const [loading,setLoading]=useState(true),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[retry,setRetry]=useState(0)
 useEffect(()=>{if(!active)return;const c=new AbortController();setLoading(true);setReady(false);setError('');setNotice('');void loadEquipmentProfile(c.signal).then(p=>{if(c.signal.aborted)return;setSaved(p);setAvailable(p?.available||[]);setIncline(p?.treadmillMaxInclinePct==null?'':String(p.treadmillMaxInclinePct));setWeights(weightText(p));setBellCount(String(p?.kettlebellCount||1));setExperience(p?.kettlebellExperience||'beginner');setSwing(p?.kettlebellSwingConfirmed===true);setReady(true)}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'Profil nicht verfügbar.')}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[active,retry])
 if(!active)return null
 const hasKettlebell=available.includes('kettlebell')
 const draft=normalizeEquipmentProfile({
  available,
  treadmillMaxInclinePct:available.includes('treadmill')&&incline.trim()!==''?Number(incline):null,
  kettlebellWeightsKg:hasKettlebell?parseWeights(weights):[],
  kettlebellCount:hasKettlebell?Number(bellCount):0,
  kettlebellExperience:hasKettlebell?experience:null,
  kettlebellSwingConfirmed:hasKettlebell?swing:false
 })
 const dirty=!!draft&&(!saved||JSON.stringify(draft)!==JSON.stringify(saved))
 function toggle(id:EquipmentId){
  setAvailable(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id])
  if(id==='treadmill'&&available.includes(id))setIncline('')
  if(id==='kettlebell'&&available.includes(id)){setWeights('');setBellCount('1');setExperience('beginner');setSwing(false)}
  setNotice('')
 }
 async function save(){if(!draft||!ready||busy)return;setBusy(true);setNotice('');setError('');try{const p=await saveEquipmentProfile(draft);if(!p)throw Error('Speicherung nicht bestätigt.');setSaved(p);setAvailable(p.available);setIncline(p.treadmillMaxInclinePct==null?'':String(p.treadmillMaxInclinePct));setWeights(weightText(p));setBellCount(String(p.kettlebellCount||1));setExperience(p.kettlebellExperience||'beginner');setSwing(p.kettlebellSwingConfirmed);setNotice('Profil gespeichert. Der Coach und das Movement Studio berücksichtigen deine bestätigte Ausrüstung.');window.dispatchEvent(new Event('garmin-ai-coach-changed'));window.dispatchEvent(new Event('garmin-ai-equipment-changed'))}catch(e){setError(e instanceof Error?e.message:'Speicherung fehlgeschlagen.')}finally{setBusy(false)}}
 return <section className="eq-profile" aria-label="Persönliche Trainingsausrüstung">
  <header><div><small>DEIN TRAININGSSTUDIO</small><h3>Trainiere mit dem, was du hast.</h3><p>Wähle nur Ausrüstung, die aktuell wirklich verfügbar ist. Alte Aktivitäten oder frühere Einheiten schalten nichts automatisch frei.</p></div><span>{saved?saved.available.length+' verfügbar':'Noch nicht eingerichtet'}</span></header>
  {loading&&<p role="status">Ausrüstungsprofil wird geladen …</p>}
  {error&&<p role="alert" className="eq-error">{error}</p>}
  {!loading&&!ready&&<button type="button" onClick={()=>setRetry(n=>n+1)}>Erneut laden</button>}
  {ready&&<><div className="eq-grid">{EQUIPMENT_OPTIONS.map(item=><label key={item.id} className={'eq-option'+(available.includes(item.id)?' is-on':'')}><input type="checkbox" checked={available.includes(item.id)} onChange={()=>toggle(item.id)} disabled={busy}/><span><strong>{item.label}</strong><small>{item.description}</small></span></label>)}</div>
  {available.includes('treadmill')&&<label className="eq-incline">Maximale Steigung des Laufbands (optional, %)<input type="number" min={0} max={40} step={0.1} value={incline} onChange={e=>{setIncline(e.target.value);setNotice('')}} placeholder="Nicht bekannt" disabled={busy}/><small>Gerätegrenze, kein Trainingsziel. Ohne Angabe wird keine maximale Steigung angenommen.</small></label>}
  {hasKettlebell&&<section className="eq-kettlebell" aria-label="Kettlebell Profil">
   <div><small>KETTLEBELL-PROFIL</small><h4>Gewichte und Erfahrung bestätigen</h4><p>Diese Angaben filtern Übungen und Varianten. GARMIN_AI erhöht dein Gewicht niemals automatisch.</p></div>
   <div className="eq-kettlebell-grid">
    <label>Verfügbare Gewichte (kg)<input value={weights} onChange={e=>{setWeights(e.target.value);setNotice('')}} placeholder="z. B. 8 12 16" inputMode="decimal" disabled={busy}/><small>1–80 kg, Schritte von 0,5 kg. Mehrere Gewichte mit Leerzeichen oder Semikolon trennen; Dezimalwerte z. B. 8,5 kg.</small></label>
    <label>Anzahl Kettlebells<input type="number" min={1} max={8} step={1} value={bellCount} onChange={e=>{setBellCount(e.target.value);setNotice('')}} disabled={busy}/><small>Gesamtzahl der aktuell verfügbaren Kugeln.</small></label>
    <label>Technische Erfahrung<select value={experience} onChange={e=>{setExperience(e.target.value as KettlebellExperience);setNotice('')}} disabled={busy}>{KETTLEBELL_EXPERIENCE_OPTIONS.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select><small>{KETTLEBELL_EXPERIENCE_OPTIONS.find(x=>x.id===experience)?.description}</small></label>
    <label className="eq-swing"><input type="checkbox" checked={swing} onChange={e=>{setSwing(e.target.checked);setNotice('')}} disabled={busy}/><span><strong>Swing-Technik sicher beherrscht</strong><small>Nur dann darf der Swing in einen automatisch zusammengestellten Mix.</small></span></label>
   </div>
   {!draft&&<p className="eq-error">Bitte mindestens ein tatsächliches Gewicht, die Anzahl und deine Erfahrung vollständig angeben.</p>}
  </section>}
  <div className="eq-footer"><p>Deine Auswahl wird privat im jeweiligen Athletenkonto gespeichert. Keine automatische Kalenderänderung und keine Geräteübertragung.</p><button type="button" disabled={!draft||!dirty||busy} onClick={()=>void save()}>{busy?'Speichere …':dirty?'Profil speichern':'Gespeichert'}</button></div>
  {notice&&<p role="status" className="eq-notice">{notice}</p>}</>}
 </section>
}
