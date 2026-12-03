import {useEffect,useState} from 'react'
import {emptyHealthPreferences,normalizeHealthPreferences,ageOnDate} from '../lib/healthPreferences.mjs'
import type {HealthPreferences} from '../lib/healthPreferences.mjs'
import {healthPreferencesRequest} from '../lib/healthPreferencesApi'
export function HealthProfileCard({active,onPreferences}:{active:boolean;onPreferences?:(p:HealthPreferences|null)=>void}){
 const [prefs,setPrefs]=useState<HealthPreferences>(emptyHealthPreferences),[height,setHeight]=useState(''),[birthDate,setBirthDate]=useState(''),[removeBirth,setRemoveBirth]=useState(false)
 const [date,setDate]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 useEffect(()=>{if(!active)return;const c=new AbortController();setReady(false);setNotice('');onPreferences?.(null)
  void healthPreferencesRequest(undefined,c.signal).then(d=>{if(c.signal.aborted)return;const p=normalizeHealthPreferences(d.preferences,d.date);if(!p)throw Error('Invalid profile');setPrefs(p);setDate(d.date);setHeight(p.heightCm===null?'':String(p.heightCm));setBirthDate(p.birthDate||'');setRemoveBirth(false);onPreferences?.(p);setReady(true)}).catch(()=>{if(!c.signal.aborted)setNotice('Gesundheitsprofil konnte nicht geladen werden.')})
  return()=>c.abort()
 },[active,onPreferences])
 async function save(){
  if(!ready||busy)return
  const next=normalizeHealthPreferences({...prefs,heightCm:height.trim()===''?null:Number(height),birthDate:birthDate||null,birthYear:birthDate?Number(birthDate.slice(0,4)):removeBirth||prefs.birthDate?null:prefs.birthYear},date)
  if(!next){setNotice('Bitte Eingaben und Altersbestätigung prüfen.');return}
  setBusy(true);setNotice('')
  try{const d=await healthPreferencesRequest({action:'save_health',preferences:next});if(!d.saved||!normalizeHealthPreferences(d.preferences,d.date))throw Error('Save failed');const saved=normalizeHealthPreferences(d.preferences,d.date)!;setPrefs(saved);setBirthDate(saved.birthDate||'');setRemoveBirth(false);onPreferences?.(saved);setNotice('Gesundheitsprofil gespeichert.');window.dispatchEvent(new Event('garmin-ai-health-preferences-changed'))}catch{setNotice('Speicherung nicht bestätigt.')}finally{setBusy(false)}
 }
 async function prefill(){
  if(!ready||busy)return
  setBusy(true);setNotice('')
  try{const d=await healthPreferencesRequest({action:'prefill_health'});if(d.status==='profile-prefill'&&d.candidate){const c=d.candidate;let used=false;if(!height.trim()&&c.heightCm!==null){setHeight(String(c.heightCm));used=true}if(!birthDate&&c.birthDate&&ageOnDate(c.birthDate,date)!==null&&(prefs.birthYear===null||Number(c.birthDate.slice(0,4))===prefs.birthYear)){setBirthDate(c.birthDate);setRemoveBirth(false);used=true}setNotice(used?'Garmin-Vorschlag übernommen. Bitte prüfen und selbst speichern.':'Keine eindeutigen fehlenden Profilwerte gefunden. Du kannst sie freiwillig ergänzen.')}else setNotice(d.status==='garmin-rate-limited'?'Garmin-Abfragen vorübergehend begrenzt.':'Garmin-Profil aktuell nicht verfügbar.')}catch{setNotice('Garmin-Profil konnte nicht gelesen werden.')}finally{setBusy(false)}
 }
 return <article className="health-profile-card"><h3>Dein Gesundheitsprofil</h3><p>Freiwillige Angaben. Der BMI ist nur eine grobe Orientierung bei Erwachsenen und unterscheidet nicht zwischen Muskel- und Fettmasse.</p>
  {(prefs.heightCm===null||prefs.birthDate===null)&&<button type="button" className="secondary" disabled={!ready||busy} onClick={()=>void prefill()}>Aus Garmin übernehmen (Vorschlag)</button>}
  <fieldset disabled={!ready||busy} className="health-profile-fields"><legend>Persönliche Angaben</legend>
   <label>Körpergröße (cm) <input type="number" min="100" max="250" step="0.1" value={height} onChange={e=>setHeight(e.target.value)} placeholder="Optional"/></label>
   <label>Geburtsdatum (freiwillig) <input type="date" min="1900-01-01" max={date||undefined} value={birthDate} onChange={e=>{setBirthDate(e.target.value);setRemoveBirth(false)}}/></label>
   {!birthDate&&prefs.birthDate===null&&prefs.birthYear!==null&&!removeBirth&&<div className="health-legacy-year"><small>Bisher gespeichert: nur Jahr {prefs.birthYear}. Ergänze freiwillig das vollständige Datum; Tag und Monat werden nicht geschätzt.</small><button type="button" className="secondary" onClick={()=>setRemoveBirth(true)}>Geburtsjahr entfernen</button></div>}
   {birthDate&&ageOnDate(birthDate,date)!==null&&<small>Alter: {ageOnDate(birthDate,date)} Jahre</small>}
   <label><input type="checkbox" checked={prefs.adultConfirmed} onChange={e=>setPrefs(p=>({...p,adultConfirmed:e.target.checked}))}/> Ich bin mindestens 18 Jahre alt und möchte die Gewichtsfunktionen nutzen.</label>
   <label>Wiege-Erinnerung im Coach <select value={prefs.weighReminder} onChange={e=>setPrefs(p=>({...p,weighReminder:e.target.value as HealthPreferences['weighReminder']}))}><option value="off">Aus</option><option value="daily">Täglich</option><option value="three-weekly">Mo / Mi / Fr</option></select></label>
  </fieldset><p>Keine Zielvorgabe, keine Push-Nachrichten. Du kannst Messungen jederzeit auslassen oder die Erinnerung abschalten.</p>
  <button type="button" className="primary" disabled={!ready||busy} onClick={()=>void save()}>{busy?'Prüfe …':'Profil speichern'}</button>
  {notice&&<p role="status">{notice}</p>}
 </article>
}
