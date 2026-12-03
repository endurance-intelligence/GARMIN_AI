import {useEffect,useRef,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {normalizeGarminRpe} from '../lib/garminPerception.mjs'
import {parsePace,formatPace} from '../lib/workoutLibrary'
import type {TrainerGroup,TrainerSegment} from '../lib/workoutLibrary'
import type {PlanActualActivity,PlanActualMatch} from '../lib/planActual.mjs'
import type {AssignmentSource,SessionAssignment,AssignmentSelection} from '../lib/sessionAssignment.mjs'
import {assignmentForActivity} from '../lib/sessionAssignment.mjs'
import {individualOrcGroup,orcAdaptationBlock} from '../lib/orcIndividualPace.mjs'
import '../styles/session-assignment.css'
type Option={source:AssignmentSource;id:string;title:string;revision?:number;groups:TrainerGroup[];warmup:TrainerSegment;cooldown:TrainerSegment;reviewRequired?:boolean}
type Response={assignments:SessionAssignment[];options:Option[];saved?:boolean;workoutsChanged?:boolean;error?:string}
type Props={session:Session;activity:PlanActualActivity&{rpeRaw?:number|null;name?:string};suggestion:PlanActualMatch|null;onAssignments:(rows:SessionAssignment[])=>void;refresh:number;compact?:boolean}
const labels={plan:'Geplant',archive:'Archiv',library:'Bibliothek'}
export function SessionAssignmentPicker({session,activity,suggestion,onAssignments,refresh,compact=false}:Props){
 const [rows,setRows]=useState<SessionAssignment[]>([]),[options,setOptions]=useState<Option[]>([]),[status,setStatus]=useState<'loading'|'ready'|'error'>('loading')
 const [open,setOpen]=useState(false),[source,setSource]=useState<AssignmentSource>('plan'),[chosen,setChosen]=useState(''),[group,setGroup]=useState(0),[personal,setPersonal]=useState(false),[pace,setPace]=useState(''),[jog,setJog]=useState(''),[anchor,setAnchor]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const lock=useRef(false),alive=useRef(true)
 const current=assignmentForActivity(rows,activity)
 const option=options.find(o=>o.source===source&&o.id===chosen)
 const original=option?.groups[group]
 const target=personal&&original?individualOrcGroup(original,anchor,parsePace(pace),jog.trim()?parsePace(jog):null):null
 const blocked=original?orcAdaptationBlock(original,option?.reviewRequired===true):null
 const canSave=!!option&&!!original&&(!personal||(!blocked&&!!target?.group&&(!jog.trim()||parsePace(jog)!==null)))
 const url=garminSupabaseUrl+'/functions/v1/read-garmin-session?id='+encodeURIComponent(activity.id)+'&assignment=1'
 const headers={authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'}
 const apply=(data:Response)=>{setRows(data.assignments);onAssignments(data.assignments)}
 useEffect(()=>{
  alive.current=true
  const c=new AbortController();setStatus('loading');setError('')
  void fetch(url,{headers,cache:'no-store',signal:c.signal}).then(async r=>{
   const d=await r.json() as Response
   if(!r.ok||!Array.isArray(d.assignments)||!Array.isArray(d.options))throw Error(d.error||'Zuordnung nicht verfügbar.')
   if(!c.signal.aborted){apply(d);setOptions(d.options);setStatus('ready')}
  }).catch(e=>{if(!c.signal.aborted){setStatus('error');setError(e instanceof Error?e.message:'Zuordnung nicht verfügbar.')}})
  return ()=>{alive.current=false;c.abort()}
 },[activity.id,session.access_token,refresh])
 function selectOption(id:string){setChosen(id);setGroup(0);setAnchor(0);setPersonal(false);setPace('');setJog('')}
 async function save(remove=false){
  if(lock.current||status!=='ready'||(!remove&&!canSave)||(!remove&&!option))return
  lock.current=true;setBusy(true);setError('')
  try{
   const selection:AssignmentSelection|undefined=option?{source,sourceId:option.id,revision:option.revision,groupIndex:group,...(personal?{personalPace:parsePace(pace),jogPace:parsePace(jog),anchorIndex:anchor}:{})}:undefined
   const response=await fetch(url,{headers,cache:'no-store',method:'POST',body:JSON.stringify({action:remove?'remove':'assign',selection,confirm:true,expectedUpdatedAt:current?.updated_at??null})})
   const data=await response.json() as Response
   if(!response.ok||data.saved!==true||data.workoutsChanged!==false||!Array.isArray(data.assignments))throw Error(data.error||'Zuordnung nicht bestätigt.')
   if(alive.current){apply(data);setOpen(false);window.dispatchEvent(new Event('garmin-ai-coach-changed'))}
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Speichern fehlgeschlagen.')}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 const fmt=(n:number|null)=>n===null?'–':n.toLocaleString('de-DE',{maximumFractionDigits:1})
 return <section className="sap-card" aria-label="Manuelle Trainingszuweisung">
  <header><div><h3>Training zuweisen</h3>{(!compact||open)&&<p>{activity.name||'Garmin-Lauf'} · {activity.distanceM===null?'Distanz –':fmt(activity.distanceM/1000)+' km'} · {activity.durationS===null?'Dauer –':Math.round(activity.durationS/60)+' Min.'} · RPE {normalizeGarminRpe(activity.rpeRaw)??'–'}</p>}</div><button type="button" className="secondary" disabled={status!=='ready'||busy} onClick={()=>setOpen(!open)}>{open?'Schließen':current?'Ändern':'Training zuweisen'}</button></header>
  {status==='loading'&&<p role="status">Prüfe gespeicherte Zuordnung …</p>}
  {status==='error'&&<p>Manuelle Zuordnung derzeit nicht verfügbar. Automatische Analyse bleibt unverändert.</p>}
  {current?<div><strong>Von dir bestätigt: {current.title} · {current.target_snapshot.group?.name}</strong><p>{labels[current.source_kind]} · gespeicherte Sollvorgabe</p><button type="button" className="secondary" disabled={busy||status!=='ready'} onClick={()=>void save(true)}>Zuordnung aufheben</button></div>:suggestion?.plan?<p>Vorschlag: {suggestion.plan.title}. Bitte bestätigen, falls dies dein Solltraining war.</p>:suggestion?.status==='ambiguous'?<p>{suggestion.reason} Wähle die tatsächlich gemeinte Vorgabe.</p>:null}
  {open&&status==='ready'&&<div className="sap-editor">
   <label>Quelle<select aria-label="Quelle" value={source} disabled={busy} onChange={e=>{setSource(e.target.value as AssignmentSource);selectOption('')}}>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   <label>Solltraining<select aria-label="Solltraining" disabled={busy} value={chosen} onChange={e=>selectOption(e.target.value)}><option value="">Bitte auswählen</option>{options.filter(o=>o.source===source&&(!rows.some(r=>r.source_kind==='plan'&&r.source_id===o.id&&r.activity_id!==activity.id)||source!=='plan')).map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
   {option&&<><label>Gruppe<select aria-label="Gruppe" value={group} disabled={busy||source==='plan'} onChange={e=>{setGroup(Number(e.target.value));setAnchor(0);setPersonal(false)}}>{option.groups.map((g,i)=><option value={i} key={i}>{g.name}</option>)}</select></label>
   {source!=='plan'&&<label><input type="checkbox" checked={personal} disabled={busy||!!blocked} onChange={e=>{setPersonal(e.target.checked);setAnchor(original?.steps.findIndex(s=>s.kind==='run'&&s.paceSecondsPerKm!==null)??0)}}/> Eigene Pace</label>}
   {source!=='plan'&&blocked&&<small>{blocked}</small>}
   {personal&&original&&<><label>Referenzbelastung<select aria-label="Referenzbelastung" value={anchor} onChange={e=>setAnchor(Number(e.target.value))}>{original.steps.map((s,i)=>s.kind==='run'&&s.paceSecondsPerKm!==null?<option key={i} value={i}>Schritt {i+1} · {formatPace(s.paceSecondsPerKm)} /km</option>:null)}</select></label><label>Belastungs-Pace (min/km)<input value={pace} onChange={e=>setPace(e.target.value)} placeholder="4:35"/></label><label>Trab-Pace optional (min/km)<input value={jog} onChange={e=>setJog(e.target.value)} placeholder="5:10"/></label>{target?.error&&<small>{target.error}</small>}</>}
   {original&&<details><summary>Gewählte Sollvorgabe prüfen</summary><ol>{(target?.group??original).steps.map((s,i)=><li key={i}>{s.kind==='run'?'Belastung':s.kind==='recovery'?'Pause':s.kind} · {s.distanceMeters??'–'} m · {s.durationSeconds??'–'} s · {formatPace(s.paceSecondsPerKm)||'–'} /km {s.notes}</li>)}</ol></details>}
   </>}
   <button type="button" disabled={!canSave||busy} onClick={()=>void save()}>{busy?'Speichere …':'Zuordnung bestätigen'}</button>
   <small>Keine neue Kalendereinheit und keine Übertragung an Garmin oder Intervals.icu.</small>
  </div>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
