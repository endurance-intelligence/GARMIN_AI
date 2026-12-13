import {useEffect,useRef,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {roleLabel} from '../lib/workoutStructure.mjs'
import type {WorkoutRole} from '../lib/workoutStructure.mjs'
import {archiveDeadline} from '../lib/archiveSaveLifecycle.mjs'
type Candidate={id:string;name:string;date:string;sport:string;distanceM:number|null;durationS:number|null;fitVerified:boolean}
type Membership={id:string;memberIds:string[]}
type PlanAlignment={status:'partial'|'unavailable';reason:string;title?:string;matched?:number;plannedSteps?:number;unassignedSteps?:number;unassignedLaps?:number;hints?:{kind:'split'|'merged';steps:number[];laps:number[]}[];boundaries?:{beforeLap:number;gapS:number;restartPossible:boolean}[];rows?:{activityId:string;originalLap:number;step:number|null;plannedRole:WorkoutRole|null;timerStoppedS:number}[]}
type Aggregate={groupId:string;memberIds:string[];distanceM:number;timerS:number;elapsedS:number;unrecordedS:number;weightedAvgHr:number|null;planAlignment?:PlanAlignment;fitSections?:{status:'ready'|'unavailable';reason:string;sections:{activityId:string;lap:number;elapsedS:number;timerS:number;distanceM:number;intensity:string;avgHr:number|null}[]}}
type DayEvidence={day:string;activities:Candidate[];confirmed:Membership[];groups:Aggregate[];conflicts:{id:string;reason:string}[];suggestions:{memberIds:string[];reason:string}[]}
const time=(v:number)=>{const s=Math.round(v);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' min'}
const km=(m:number|null)=>m===null?'–':(m/1000).toLocaleString('de-DE',{maximumFractionDigits:2})+' km'
async function call<T>(session:Session,id:string,body?:Record<string,unknown>):Promise<T>{
 return archiveDeadline(async signal=>{
  const r=await fetch(garminSupabaseUrl+'/functions/v1/read-garmin-session?logical=1&id='+encodeURIComponent(id),{method:body?'POST':'GET',signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
  const d=await r.json().catch(()=>({}))
  if(!r.ok)throw Error(d.error||'Trainingsverknüpfung nicht verfügbar.')
  return d
 },25000)
}
export function LogicalTrainingPanel({session,activityId,onChanged}:{session:Session;activityId:string;onChanged:()=>void}){
 const [open,setOpen]=useState(false),[evidence,setEvidence]=useState<DayEvidence|null>(null),[chosen,setChosen]=useState<string[]>([]),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0)
 const lock=useRef(false),requestGroup=useRef('')
 const alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 useEffect(()=>{
  if(!open)return
  let current=true
  setLoading(true);setEvidence(null);setError('');setChosen([])
  void call<DayEvidence>(session,activityId).then(d=>{
   if(!Array.isArray(d.activities)||!Array.isArray(d.confirmed)||!Array.isArray(d.groups)||!Array.isArray(d.conflicts)||!Array.isArray(d.suggestions)||!d.activities.some(a=>a.id===activityId))throw Error('Trainingsnachweis unvollständig.')
   if(current){setEvidence(d);const group=d.confirmed.find(g=>g.memberIds.includes(activityId));setChosen(group?.memberIds??[activityId]);requestGroup.current=group?.id??crypto.randomUUID()}
  }).catch(e=>{if(current)setError(e instanceof Error?e.message:'Verknüpfung nicht verfügbar.')}).finally(()=>{if(current)setLoading(false)})
  return()=>{current=false}
 },[open,activityId,session.access_token,reload])
 const membership=evidence?.confirmed.find(g=>g.memberIds.includes(activityId)),aggregate=evidence?.groups.find(g=>g.groupId===membership?.id),conflict=evidence?.conflicts.find(g=>g.id===membership?.id)
 const candidate=evidence?.suggestions.find(s=>s.memberIds.includes(activityId))
 const same=JSON.stringify([...chosen].sort())===JSON.stringify([...(membership?.memberIds??[])].sort())
 function toggle(id:string,checked:boolean){setChosen(old=>checked?[...new Set([...old,id])]:old.filter(x=>x!==id))}
 async function save(memberIds:string[]){
  if(!evidence||lock.current||!requestGroup.current)return
  lock.current=true;setSaving(true);setError('');setNotice('')
  try{
   const expected=membership?.memberIds??[]
   const r=await call<{saved:boolean;groupId:string;memberIds:string[]}>(session,activityId,{action:'replace',confirm:true,groupId:requestGroup.current,expectedMembers:expected,memberIds})
   if(r.saved!==true||r.groupId!==requestGroup.current||!Array.isArray(r.memberIds)||JSON.stringify([...r.memberIds].sort())!==JSON.stringify([...memberIds].sort()))throw Error('Speicherung nicht bestätigt.')
   if(alive.current){setNotice(memberIds.length?'Verknüpfung gespeichert. Originalaufzeichnungen bleiben erhalten.':'Verknüpfung aufgehoben.');setReload(n=>n+1);onChanged()}
  }catch(e){if(alive.current){setError((e instanceof Error?e.message:'Verknüpfung nicht bestätigt.')+' Vor erneutem Speichern neu laden.');setEvidence(null)}}
  finally{lock.current=false;if(alive.current)setSaving(false)}
 }
 return <details className="lsa-logical-training" open={open} onToggle={e=>{if(!saving)setOpen(e.currentTarget.open)}}>
  <summary>Zusammengehörige Garmin-Aufzeichnungen <span>Training verbinden</span></summary>
  <div className="lsa-deep-dive-content">
   <p className="lsa-note">Ein Training kann aus mehreren Originalaufzeichnungen bestehen. Verbinde nur tatsächlich zusammengehörige Teile. Garmin-Dateien bleiben unverändert.</p>
   {loading&&<p role="status">Original-FIT-Nachweise werden geladen …</p>}
   {error&&<p className="lsa-error" role="alert">{error}</p>}
   {notice&&<p role="status">{notice}</p>}
   {aggregate&&<div className="lsa-run-summary">
    <strong>Verbundenes Training · {aggregate.memberIds.length} Aufzeichnungen</strong>
    <div className="lsa-logical-metrics"><div><span>Distanz</span><strong>{km(aggregate.distanceM)}</strong></div><div><span>Timerzeit</span><strong>{time(aggregate.timerS)}</strong></div><div><span>Gesamtzeit</span><strong>{time(aggregate.elapsedS)}</strong></div><div><span>Nicht aufgezeichnet</span><strong>{time(aggregate.unrecordedS)}</strong></div></div>
    <p className="lsa-note">Zeit zwischen den Dateien ist nicht aufgezeichnet. Die Einzelanalyse unten zeigt weiterhin das gewählte Original. Persönliche Pausenangaben gehören immer zur jeweiligen Originalaufzeichnung.</p>
    {aggregate.weightedAvgHr!==null&&<p className="lsa-note">Ø HF {aggregate.weightedAvgHr} bpm · timergewichtete Originalwerte</p>}
    {aggregate.planAlignment?.status==='partial'?<p className="lsa-note">{aggregate.planAlignment.title} · {aggregate.planAlignment.matched} von {aggregate.planAlignment.plannedSteps} Soll-Schritten eindeutig zuordenbar. {aggregate.planAlignment.reason}</p>:<small>{aggregate.planAlignment?.reason||'Keine gemeinsame Soll-Zuordnung bestätigt.'}</small>}
    {aggregate.planAlignment?.status==='partial'&&<div className="lsa-note">
     {aggregate.planAlignment.unassignedSteps!=null&&<p>{aggregate.planAlignment.unassignedSteps} Soll-Schritte und {aggregate.planAlignment.unassignedLaps} Original-Runden offen.</p>}
     {aggregate.planAlignment.hints?.map((h,i)=><p key={i}>{h.kind==='split'?'Möglicherweise geteilte Runde':'Möglicherweise zusammengefasste Runden'} · Soll {h.steps.join(' + ')} · gemeinsame FIT-Folge {h.laps.join(' + ')}. Keine bestätigte Zuordnung.</p>)}
     {aggregate.planAlignment.boundaries?.map(b=><p key={b.beforeLap}>Neue Originaldatei vor gemeinsamer Runde {b.beforeLap} · {time(b.gapS)} nicht aufgezeichnet. {b.restartPossible?'Neustart möglich, nicht bestätigt.':'Grund unbekannt.'}</p>)}
    </div>}
    {aggregate.fitSections?.status==='ready'?<details className="lsa-logical-sections"><summary>Original-FIT-Abschnitte · {aggregate.fitSections.sections.length} Runden</summary>
     <p className="lsa-note">Geräte-Intensität und Soll-Zuordnung werden getrennt angezeigt. Nicht aufgezeichnete Zwischenzeit zählt nicht als Runde.</p>
     {aggregate.memberIds.map((id,i)=><div key={id}><strong>Teil {i+1} · {evidence?.activities.find(a=>a.id===id)?.name||'Garmin-Aufzeichnung'}</strong>
      {aggregate.fitSections?.sections.filter(s=>s.activityId===id).map(s=>{const target=aggregate.planAlignment?.rows?.find(r=>r.activityId===id&&r.originalLap===s.lap);return <div className="lsa-target-row" key={s.lap}><div><strong>Runde {s.lap}</strong><small>{({warmup:'Einlaufen',cooldown:'Auslaufen',active:'Aktiv',interval:'Intervall',recovery:'Erholung',rest:'Pause',other:'Sonstige',unknown:'Unbekannt'} as Record<string,string>)[s.intensity]||'Unbekannt'}</small>{target&&<small>{target.step!==null&&target.plannedRole?'Soll '+target.step+' · '+roleLabel(target.plannedRole):'Soll-Zuordnung offen'}</small>}</div><div><small>Timer / verstrichen</small><strong>{time(s.timerS)} / {time(s.elapsedS)}</strong>{s.elapsedS-s.timerS>2&&<small>Timer aus: {time(s.elapsedS-s.timerS)} · mögliche Pause</small>}</div><div><strong>{Math.round(s.distanceM)} m</strong><small>{s.avgHr===null?'HF –':Math.round(s.avgHr)+' bpm'}</small></div></div>})}
     </div>)}</details>:<small>{aggregate.fitSections?.reason||'Gemeinsame FIT-Runden derzeit nicht verfügbar.'}</small>}
   </div>}
   {conflict&&<p className="lsa-error" role="alert">{conflict.reason} Die Originale bleiben einzeln erhalten.</p>}
   {candidate&&!membership&&<button type="button" className="secondary" style={{minHeight:44}} disabled={saving} onClick={()=>setChosen(candidate.memberIds)}>{candidate.reason==='restart'?'Möglichen Neustart prüfen':'Einlaufen und Hauptteil prüfen'}</button>}
   {evidence&&<fieldset disabled={saving} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <legend>Aufzeichnungen dieses Trainingstags</legend>
    {evidence.activities.map(a=>{
     const elsewhere=evidence.confirmed.some(g=>g.id!==membership?.id&&g.memberIds.includes(a.id))
     return <label key={a.id} style={{display:'flex',gap:10,alignItems:'center',minHeight:44,overflowWrap:'anywhere'}}><input type="checkbox" checked={chosen.includes(a.id)} disabled={a.id===activityId||elsewhere||!a.fitVerified&&!chosen.includes(a.id)} onChange={e=>toggle(a.id,e.target.checked)}/><span><strong>{a.name||'Garmin-Lauf'}</strong><br/><small>{a.date.slice(11,16)} · {km(a.distanceM)} · {a.fitVerified?'Original-FIT verfügbar':'FIT-Nachweis fehlt'}{elsewhere?' · bereits verbunden':''}</small></span></label>
    })}
    <button className="secondary" type="button" style={{minHeight:44}} disabled={chosen.length<2||chosen.length>8||same||chosen.some(id=>!evidence.activities.find(a=>a.id===id)?.fitVerified)} onClick={()=>void save(chosen)}>{saving?'Speichern …':membership?'Verknüpfung aktualisieren':'Als ein Training verbinden'}</button>
    {membership&&<button className="secondary" type="button" style={{minHeight:44}} onClick={()=>void save([])}>Verknüpfung aufheben</button>}
   </fieldset>}
   {!loading&&!saving&&<button className="secondary" type="button" style={{minHeight:44}} onClick={()=>{setNotice('');setReload(n=>n+1)}}>Verknüpfungen neu laden</button>}
  </div>
 </details>
}
