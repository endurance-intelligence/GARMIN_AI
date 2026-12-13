import {useEffect,useRef,useState} from 'react'
import type {ReactNode} from 'react'
import {createPortal} from 'react-dom'
import type {ArchiveRecord,TrainerWorkout,TrainerGroup,TrainerStep,WorkoutStepKind,PauseRole,WorkoutEndMode} from '../lib/workoutLibrary'
import {blankStep,formatPace,parsePace,workoutSummary,endModeFor} from '../lib/workoutLibrary'
import {splitClock} from '../lib/trackLapGuide'
import {numberedStepComments} from '../lib/workoutSplitNotes'
import {roleLabel,workoutStepRole,pauseRoles} from '../lib/workoutStructure.mjs'
import {summarizeWorkoutDisplayStructure} from '../lib/workoutDisplayStructure.mjs'
import {WorkoutOriginalImage} from './WorkoutOriginalImage'
import {WorkoutTemplateHistory} from './WorkoutTemplateHistory'
import {useWorkoutTemplateHistory} from '../lib/useWorkoutTemplateHistory'
import {spatialPhotoReviewIssues} from '../lib/spatialTrainerPhoto'
import {WorkoutFinishSelector} from './WorkoutFinishSelector'
import '../styles/workout-review-dialog.css'

const integer=(s:string)=>s.trim()===''?null:Number(s)
type Pane='overview'|'edit'|'track'
type Props={
 open:boolean;busy:boolean;localBusy:boolean;ocrProgress:string;savePhase?:string;saveLocked?:boolean;originalConfirmed?:boolean
 editing:TrainerWorkout|null;preview:ArchiveRecord|null
 groupIndex:number;onGroup:(index:number)=>void
 onClose:()=>void;onChange:(fn:(w:TrainerWorkout)=>void)=>void
 onChangeGroup:(fn:(g:TrainerGroup)=>void)=>void
 onChangeStep:(index:number,fn:(s:TrainerStep)=>TrainerStep)=>void
 onSave:()=>void;sharedPhotoImport?:boolean;onAttachOriginal?:(file:File)=>void;onCopy:()=>void;onAdapt?:()=>void;onPlan:()=>void
 libraryPlan?:boolean;onSaveAndPlan?:()=>void;canPlan?:boolean;appointmentFields?:ReactNode
 date:string;error:string;success:string
 ocrRaw:string;ocrWarnings:string[];ocrIdentifiedGroups:number;ocrWasTemplate:boolean
 referenceConfirmed:boolean;onReferenceConfirm:(value:boolean)=>void
 onUseReference:()=>void;onManual:()=>void
 orcSourceContext?:boolean;photoUrl:string|null;previewPhotoState?:'idle'|'loading'|'ready'|'missing'|'error';onLoadPreviewPhoto?:()=>void
}
const shortDistance=(meters:number|null)=>
 meters===null?'Distanz offen':meters+' m'
function paceText(step:TrainerStep){
 return step.paceSecondsPerKm!==null?formatPace(step.paceSecondsPerKm)+'/km':'Tempo offen'
}
export function WorkoutReviewDialog(props:Props){
 const {
  open,busy,localBusy,ocrProgress,editing,preview,groupIndex,onGroup,
  onClose,onChange,onChangeGroup,onChangeStep,onSave,sharedPhotoImport,onAttachOriginal,onCopy,onPlan,date,libraryPlan,onSaveAndPlan,canPlan,
  error,success,ocrRaw,ocrWarnings,ocrIdentifiedGroups,ocrWasTemplate,
  referenceConfirmed,onReferenceConfirm,onUseReference,onManual,photoUrl
 }=props
 const history=useWorkoutTemplateHistory('archive',open&&!editing?preview?.id??null:null)
 const [pane,setPane]=useState<Pane>('overview')
 const [photoShown,setPhotoShown]=useState(false)
 const [stepsShown,setStepsShown]=useState(true)
 const [rawShown,setRawShown]=useState(false)
 const [approved,setApproved]=useState(false)
 const [groupPace,setGroupPace]=useState('')
 useEffect(()=>{const values=[...new Set((editing?.groups[groupIndex]?.steps||[]).filter(s=>s.kind==='run'&&s.paceSecondsPerKm!==null).map(s=>s.paceSecondsPerKm))];setGroupPace(values.length===1?formatPace(values[0]):'')},[groupIndex,open])
 const closeButton=useRef<HTMLButtonElement>(null)
 const dialog=useRef<HTMLDivElement>(null)
 const closeAction=useRef(onClose)
 const canClose=useRef(!busy&&!localBusy)
 closeAction.current=onClose
 canClose.current=!busy&&!localBusy
 useEffect(()=>{
  if(!open)return
  const prior=document.body.style.overflow
  const focusBefore=document.activeElement instanceof HTMLElement?document.activeElement:null
  document.body.style.overflow='hidden'
  const focus=requestAnimationFrame(()=>closeButton.current?.focus())
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==='Escape'&&canClose.current){event.preventDefault();closeAction.current()}
   if(event.key!=='Tab'||!dialog.current)return
   const focusable=Array.from(dialog.current.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]'
   )).filter(el=>el.getClientRects().length>0)
   if(focusable.length===0)return
   const first=focusable[0],last=focusable[focusable.length-1]
   if(event.shiftKey&&document.activeElement===first){
    event.preventDefault();last.focus()
   }else if(!event.shiftKey&&document.activeElement===last){
    event.preventDefault();first.focus()
   }
  }
  document.addEventListener('keydown',onKey)
  return ()=>{
   cancelAnimationFrame(focus)
   document.body.style.overflow=prior
   document.removeEventListener('keydown',onKey)
   focusBefore?.focus()
  }
 },[open])
 useEffect(()=>{if(!open){setPane('overview');setPhotoShown(false);setStepsShown(true);setRawShown(false);setApproved(false)}},[open])
 useEffect(()=>{setApproved(false)},[editing])
 if(!open)return null
 const workout=editing??preview?.workout??null
 const group=workout?.groups[groupIndex]??null
 const comments=numberedStepComments(group?.steps||[])
 const summary=group?workoutSummary(group):null
 const structure=group?summarizeWorkoutDisplayStructure(group,workout?.title,props.orcSourceContext===true):null
 const recovering=structure?.counts.jog??0
 const availableGroups=workout?.groups.length??0
 const missingPaces=group?.steps.filter(s=>s.kind==='run'&&s.paceSecondsPerKm===null).length??0
 const headline=libraryPlan?'Bibliothek · Gruppe prüfen':editing?'Training prüfen':preview?'Training aus dem Archiv':'Trainingsfoto auslesen'
 const canUseReference=!!photoUrl&&!!ocrRaw&&!ocrWasTemplate
 return createPortal(<div className="wr-backdrop"
   onPointerDown={event=>{
    if(event.target===event.currentTarget&&!busy&&!localBusy)onClose()
   }}>
  <div className="wr-modal" role="dialog" aria-modal="true" aria-label="Trainertraining prüfen"
   ref={dialog}>
   <header className="wr-header">
    <div className="wr-header-title">
     <span className="wr-eyebrow">GARMIN_AI · TRAININGSBIBLIOTHEK</span>
     <h2>{headline}</h2>
     <p>{libraryPlan?'Diese Gruppe nur für den gewählten Tag prüfen und übernehmen. Keine neue Bibliotheksvorlage.':'Ein Fenster. Alle Gruppen. Erst prüfen, dann speichern.'}</p>
    </div>
    <button type="button" className="wr-close" ref={closeButton}
     disabled={busy||localBusy} aria-label="Trainingsfenster schließen" onClick={onClose}>×</button>
   </header>
   <div className="wr-scroll">
    {props.appointmentFields}
    {localBusy&&<div role="status" className="wr-info">
     <strong>Foto wird auf deinem Gerät gelesen</strong>
     <p>{ocrProgress||'Erkannte Trainingsdaten werden vorbereitet …'}</p>
    </div>}
    {props.savePhase&&<div className="wr-info" role="status" aria-live="polite"><strong>{props.savePhase}</strong><p>Der gleiche Auftrag wird bestätigt; keine zweite Vorlage wird angelegt.</p></div>}
    {props.saveLocked&&!busy&&<div className="wr-info"><strong>Speicherauftrag prüfen</strong><p>Die Antwort fehlt. Der geprüfte Entwurf bleibt unverändert. Erneut speichern verwendet dieselbe ID.</p></div>}
    {sharedPhotoImport&&!props.originalConfirmed&&!photoUrl&&onAttachOriginal&&<label className="wr-photo-row">Originalfoto erneut anhängen<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||localBusy} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)onAttachOriginal(file)}}/></label>}
    {preview&&!photoUrl&&<div className="wr-photo-row"><span role="status">{props.previewPhotoState==='missing'?'Kein eindeutig verknüpftes Originalbild':props.previewPhotoState==='error'?'Originalbild derzeit nicht verfügbar':props.previewPhotoState==='loading'?'Originalbild wird geladen …':'Originalbild zur Vorlage'}</span>{props.previewPhotoState!=='missing'&&<button type="button" disabled={props.previewPhotoState==='loading'||busy} onClick={()=>{setPhotoShown(true);props.onLoadPreviewPhoto?.()}}>{props.previewPhotoState==='error'?'Erneut versuchen':'Originalbild anzeigen'}</button>}</div>}
    {photoUrl&&<div className="wr-photo-row">
     <span>Originalfoto zum Vergleichen</span>
     <button type="button" aria-pressed={photoShown}
      onClick={()=>setPhotoShown(v=>!v)}>{photoShown?'Foto ausblenden':'Foto anzeigen'}</button>
    </div>}
    {photoShown&&photoUrl&&<WorkoutOriginalImage src={photoUrl}/>}
    {libraryPlan&&ocrWarnings.length>0&&<div className="wr-ocr-info"><strong>Hinweise zum Original</strong>{ocrWarnings.map((warning,i)=><p key={i} className="wr-warning">{warning}</p>)}</div>}
    {!!ocrRaw&&<div className="wr-ocr-info">
     <div className="wr-ocr-head">
      <span>{ocrWasTemplate?'Geprüfte ORC-Referenz übernommen':
       'Lokale Texterkennung: '+ocrIdentifiedGroups+' Gruppe(n) erkannt'}</span>
      <button type="button" onClick={()=>setRawShown(v=>!v)} aria-pressed={rawShown}>
       {rawShown?'OCR-Text ausblenden':'Erkannten Text ansehen'}
      </button>
     </div>
     {rawShown&&<pre className="wr-ocr-text">{ocrRaw}</pre>}
     {ocrWarnings.length>0&&<p className="wr-warning">{ocrWarnings[0]}</p>}
    </div>}
    {canUseReference&&<div className="wr-reference">
      <strong>Das ist die bekannte ORC-Grafik „Schwelle im Wechsel“?</strong>
      <p>Die lokale Texterkennung liest die Grafik nicht vollständig.
       Für <strong>genau dieses</strong> Training können wir alle fünf Gruppen
       aus der bereits geprüften Originalvorlage laden, statt Paces zu raten.</p>
      <label><input type="checkbox" checked={referenceConfirmed}
       onChange={event=>onReferenceConfirm(event.target.checked)}/>
       Ich bestätige, dass es dieselbe ORC-Grafik ist.</label>
      <button type="button" disabled={!referenceConfirmed||busy||localBusy}
       onClick={()=>{onUseReference();setPane('overview');setApproved(false)}}>
       Alle 5 Gruppen übernehmen
      </button>
     </div>}
    {workout&&group&&<fieldset className="wr-workout" disabled={busy||props.saveLocked}>
      <div className="wr-name-row">
       <div>
        <span className="wr-caption">{workout.trainer||'Trainertraining'}</span>
        <h3>{workout.title||'Neues Training'}</h3>
       </div>
       <span className="wr-group-count">{availableGroups} {availableGroups===1?'Gruppe':'Gruppen'}</span>
      </div>
      <div className="wr-select-group">
       <span>Deine Gruppe wählen</span>
       <div className="wr-group-chips" role="group" aria-label="Trainingsgruppe auswählen">
        {workout.groups.map((g,i)=><button type="button" key={i}
         className={groupIndex===i?'selected':''} aria-pressed={groupIndex===i}
         onClick={()=>{onGroup(i);setPane('overview');setApproved(false)}}>
         {g.name||'Gruppe '+(i+1)}</button>)}
       </div>
      </div>
      <div className={'wr-switcher'+(!editing?' wr-switcher-two':'')} role="group" aria-label="Ansicht">
       <button type="button" className={pane==='overview'?'selected':''}
        aria-pressed={pane==='overview'} onClick={()=>setPane('overview')}>Ablauf</button>
       <button type="button" className={pane==='track'?'selected':''}
        aria-pressed={pane==='track'} onClick={()=>setPane('track')}>Bahn / Distanz</button>
       {editing&&<button type="button" className={pane==='edit'?'selected':''}
        aria-pressed={pane==='edit'} onClick={()=>setPane('edit')}>Bearbeiten</button>}
      </div>
      {pane==='overview'&&<>
       <div className="wr-metrics">
        <div><span>Belastungen</span><strong>{summary?.intervals??0}</strong></div>
        <div><span>Belastungsstrecke</span><strong>{summary?.distanceMeters?
         (summary.distanceMeters/1000).toLocaleString('de-DE')+' km':'offen'}</strong></div>
        <div><span>Trabpausen</span><strong>{recovering}</strong></div>
       </div>
       {structure&&<div className="wr-info"><strong>{structure.structure}</strong><p>{structure.counts.drink??0} Trinkpausen · {structure.counts.float??0} Float-Pausen · {(structure.counts['set-active']??0)+(structure.counts['set-passive']??0)+(structure.counts['set-unknown']??0)} Serienpausen</p>{structure.warning&&<p role="status">{structure.warning}</p>}</div>}
       {!editing&&preview&&<WorkoutTemplateHistory {...history} identity={preview.id} />}
       {group.notes&&<p className="wr-group-notes">{group.notes}</p>}
       <div className="wr-step-details"><button type="button" className="wr-step-toggle" aria-expanded={stepsShown} onClick={()=>setStepsShown(v=>!v)}>Alle Soll-Schritte ({group.steps.length}) {stepsShown?'ausblenden':'anzeigen'}</button>{stepsShown&&<div className="wr-intervals">
        {group.steps.map((step,i)=><div key={i}
         className={'wr-interval '+(step.kind==='run'?'wr-interval-run':'')}>
         <span className="wr-interval-index">{String(i+1).padStart(2,'0')}</span>
         <span className="wr-interval-kind">{roleLabel(structure?.roles[i]??workoutStepRole(step))}</span>
         <strong>{step.distanceMeters!==null?shortDistance(step.distanceMeters):'Distanz offen'}{step.durationSeconds!==null&&<small> · {splitClock(step.durationSeconds)}</small>}</strong>
         <span className="wr-interval-pace">{step.paceSecondsPerKm!==null?paceText(step):step.kind==='run'?'Tempo offen':'Kein Solltempo'}</span>
         {(comments[i]||step.notes)&&<small className="wr-auto-split">{comments[i]}{step.notes&&!comments[i]?.includes(step.notes)?' · '+step.notes:''}</small>}
        </div>)}
       </div>}</div>
       <p className="wr-muted">Einlaufen: {shortDistance(workout.warmup.distanceMeters)}{workout.warmup.durationSeconds!==null?' · '+splitClock(workout.warmup.durationSeconds):''}
        {workout.warmup.notes?' · '+workout.warmup.notes:''}
        {' · '}Auslaufen: {shortDistance(workout.cooldown.distanceMeters)}{workout.cooldown.durationSeconds!==null?' · '+splitClock(workout.cooldown.durationSeconds):''}{workout.cooldown.notes?' · '+workout.cooldown.notes:''}</p>
      </>}
      {pane==='track'&&workout&&<WorkoutFinishSelector
       workout={workout} groupIndex={groupIndex} editable={!!editing}
       onChange={onChange} onChangeStep={onChangeStep}/>}
      {pane==='edit'&&editing&&<>
       <div className="wr-edit-meta">
        <label>Training<input maxLength={120} value={editing.title} readOnly={libraryPlan}
         onChange={e=>onChange(w=>{w.title=e.target.value})}/></label>
        <label>Trainer / Verein<input maxLength={100} value={editing.trainer} readOnly={libraryPlan}
         onChange={e=>onChange(w=>{w.trainer=e.target.value})}/></label>
        <label>Quelle<input maxLength={120} value={editing.sourceLabel} readOnly={libraryPlan}
         onChange={e=>onChange(w=>{w.sourceLabel=e.target.value})}/></label>
       </div>
       <div className="wr-edit-meta wr-edit-segments">
        {(['warmup','cooldown'] as const).map(part=><div key={part}>
         <b>{part==='warmup'?'Einlaufen':'Auslaufen'}</b>
         <label>Meter<input type="number" inputMode="numeric" min={20} max={50000}
          value={editing[part].distanceMeters??''}
          onChange={e=>onChange(w=>{w[part].distanceMeters=integer(e.target.value)})}/></label>
         <label>Sekunden<input type="number" inputMode="numeric" min={20} max={10800} value={editing[part].durationSeconds??''} onChange={e=>onChange(w=>{w[part].durationSeconds=integer(e.target.value)})}/></label>
         <label>Ende<select aria-label={(part==='warmup'?'Einlaufen':'Auslaufen')+' beenden mit'} value={endModeFor(editing[part])} onChange={e=>onChange(w=>{w[part].endMode=e.target.value as WorkoutEndMode})}><option value="lap">LAP-Taste</option><option value="distance" disabled={editing[part].distanceMeters===null||editing[part].distanceMeters<20}>Distanz</option><option value="time" disabled={editing[part].durationSeconds===null||editing[part].durationSeconds<20||editing[part].durationSeconds>10800}>Zeit</option></select></label>
         <label className="wr-segment-notes">Notizen<input maxLength={250} value={editing[part].notes}
          onChange={e=>onChange(w=>{w[part].notes=e.target.value})}/></label>
        </div>)}
       </div>
       <div className="wr-edit-meta">
        <label>Name der Gruppe<input maxLength={50} value={group.name}
         onChange={e=>onChangeGroup(g=>{g.name=e.target.value})}/></label>
        <label>Hinweise der Gruppe<input maxLength={350} value={group.notes}
         onChange={e=>onChangeGroup(g=>{g.notes=e.target.value})}/></label>
       </div>
       <div className="wr-group-pace">
        <label>Zielpace für die ganze Gruppe<input aria-label="Gruppen-Zielpace" placeholder="5:35" value={groupPace} maxLength={5} onChange={e=>setGroupPace(e.target.value)}/></label>
        <button type="button" disabled={parsePace(groupPace)===null||!missingPaces} onClick={()=>onChangeGroup(g=>{for(const step of g.steps)if(step.kind==='run'&&step.paceSecondsPerKm===null)step.paceSecondsPerKm=parsePace(groupPace)})}>Fehlende Tempi ergänzen ({missingPaces})</button>
        <button type="button" disabled={parsePace(groupPace)===null} onClick={()=>onChangeGroup(g=>{for(const step of g.steps)if(step.kind==='run')step.paceSecondsPerKm=parsePace(groupPace)})}>Alle Belastungen auf dieses Tempo setzen</button>
       </div>
       <div className="wr-edit-steps">
        {group.steps.map((step,i)=><div className="wr-edit-step" key={i}>
         <div className="wr-edit-step-header"><b>Schritt {i+1}</b>
          <button type="button" disabled={group.steps.length<=1}
           onClick={()=>onChangeGroup(g=>{g.steps.splice(i,1)})}>Entfernen</button>
         </div>
         <div className="wr-edit-step-fields">
          <label>Art<select value={step.kind}
           onChange={e=>onChangeStep(i,s=>{const next={...s,kind:e.target.value as WorkoutStepKind};if(next.kind!=='recovery')delete next.pauseRole;return next})}>
           <option value="run">Belastung</option>
           <option value="recovery">Pause</option>
           <option value="drill">Übung</option>
           <option value="warmup">Einlaufen</option>
           <option value="cooldown">Auslaufen</option>
          </select></label>
          {step.kind==='recovery'&&<label className="wr-pause-role">Pausenart<select aria-label={'Pausenart Schritt '+(i+1)} value={step.pauseRole??''} onChange={e=>onChangeStep(i,s=>{const next={...s};if(!e.target.value)delete next.pauseRole;else {next.pauseRole=e.target.value as PauseRole;if(['drink','standing','set-passive'].includes(next.pauseRole))next.paceSecondsPerKm=null}return next})}><option value="">Aus Originalhinweis · {roleLabel(workoutStepRole(step))}</option>{pauseRoles.map(role=><option key={role} value={role}>{roleLabel(role)}</option>)}</select></label>}
          <label>Meter<input type="number" inputMode="numeric" min={20} max={50000}
           value={step.distanceMeters??''}
           onChange={e=>onChangeStep(i,s=>({...s,distanceMeters:integer(e.target.value)}))}/></label>
          <label>Tempo/km<input type="text" inputMode="text"
           key={groupIndex+'-'+i+'-'+step.paceSecondsPerKm+'-'+step.pauseRole} placeholder={step.kind==='recovery'&&['drink','standing','set-passive'].includes(step.pauseRole??'')?'Kein Solltempo':'4:20'} maxLength={5}
           disabled={step.kind==='recovery'&&['drink','standing','set-passive'].includes(step.pauseRole??'')}
           defaultValue={formatPace(step.paceSecondsPerKm)}
           onBlur={e=>onChangeStep(i,s=>({...s,paceSecondsPerKm:s.kind==='recovery'&&['drink','standing','set-passive'].includes(s.pauseRole??'')?null:parsePace(e.target.value)}))}/></label>
          <label>Sekunden<input type="number" inputMode="numeric" min={10} max={14400}
           value={step.durationSeconds??''}
           onChange={e=>onChangeStep(i,s=>({...s,durationSeconds:integer(e.target.value)}))}/></label>
          {step.kind!=='drill'&&<label className="wr-end-mode">Ende<select aria-label={'Endmodus Schritt '+(i+1)} value={endModeFor(step)} onChange={e=>onChangeStep(i,s=>({...s,endMode:e.target.value as WorkoutEndMode}))}><option value="lap">LAP-Taste</option><option value="distance" disabled={step.distanceMeters===null||step.distanceMeters<20}>Distanz</option><option value="time" disabled={step.durationSeconds===null||step.durationSeconds<10||step.durationSeconds>10800}>Zeit</option></select></label>}
          {comments[i]&&<small className="wr-auto-split">{comments[i]}</small>}
          <label>Kommentar / zusätzliche Notizen<input maxLength={180} value={step.notes}
           onChange={e=>onChangeStep(i,s=>({...s,notes:e.target.value}))}/></label>
         </div>
        </div>)}
       </div>
       <div className="wr-edit-actions">
        <button type="button" onClick={()=>onChangeGroup(g=>g.steps.push(blankStep('run')))}>+ Belastung</button>
        <button type="button" onClick={()=>onChangeGroup(g=>g.steps.push(blankStep('recovery')))}>+ Trabpause</button>
        {!libraryPlan&&editing.groups.length<12&&<button type="button"
         onClick={()=>{
          const i=editing.groups.length
          onChange(w=>w.groups.push({name:'Gruppe '+(i+1),notes:'',steps:[blankStep()]}))
          onGroup(i)
         }}>+ Gruppe</button>}
        {!libraryPlan&&editing.groups.length>1&&<button type="button"
         onClick={()=>{
          onChange(w=>w.groups.splice(groupIndex,1))
          onGroup(Math.max(0,groupIndex-1))
         }}>Gruppe entfernen</button>}
       </div>
      </>}
     </fieldset>}
    {!workout&&!localBusy&&<div className="wr-empty">
     <strong>Keine vollständige Intervallgruppe erkannt.</strong>
     <p>Die lokale OCR ist bei Balkengrafiken unzuverlässig.
      Nutze die bereits geprüfte ORC-Vorlage, wenn es genau dieses Bild ist,
      oder übertrage die Werte manuell anhand des Originalfotos.</p>
     <button type="button" onClick={()=>{onManual();setPane('edit')}}>Training manuell erfassen</button>
    </div>}
    {error&&<p className="wr-error" role="alert">{error}</p>}
    {editing&&error&&spatialPhotoReviewIssues(editing).length>0&&<div className="wr-issue-links">{editing.groups.map((g,i)=>{const issues=spatialPhotoReviewIssues({...editing,groups:[g]});return issues.length?<button type="button" key={i} onClick={()=>{onGroup(i);setPane('edit');dialog.current?.querySelector('.wr-scroll')?.scrollTo({top:0})}}>{issues[0]}</button>:null})}</div>}
    {success&&<p className="wr-success" role="status">{success}</p>}
   </div>
   <footer className="wr-footer">
    {editing&&<>
     <label className="wr-confirm"><input type="checkbox" checked={approved} disabled={busy||localBusy}
      onChange={event=>setApproved(event.target.checked)}/>
      {libraryPlan?'Ich habe diese Gruppe anhand des Originals geprüft.':sharedPhotoImport?'Ich habe alle Gruppen geprüft. Das allgemeine Trainingsfoto und die Vorgaben enthalten keine persönlichen Daten und werden in beiden Bibliotheken gespeichert.':'Ich habe die Trainerangaben und alle Gruppen geprüft.'}</label>
     {!libraryPlan&&<button type="button" className="wr-save" disabled={busy||localBusy||!approved}
      onClick={onSave}>{busy?'Speichern …':props.saveLocked?'Speicherung erneut prüfen':sharedPhotoImport?'In beide Bibliotheken speichern':'Geprüfte Vorlage archivieren'}</button>}
     {libraryPlan&&<button type="button" className="wr-save" disabled={busy||localBusy||!approved||!canPlan} onClick={onSaveAndPlan}>{busy?'Speichern …':'Für '+date.split('-').reverse().join('.')+' übernehmen'}</button>}
    </>}
    {preview&&<>
     {props.onAdapt&&<button type="button" disabled={busy||localBusy} onClick={props.onAdapt}>Für diesen Termin anpassen</button>}
     <button type="button" onClick={onCopy}>Als neue Version bearbeiten</button>
     <button type="button" className="wr-save" disabled={busy||canPlan===false} onClick={onPlan}>
      Für {date.split('-').reverse().join('.')} vormerken</button>
    </>}
    {!editing&&!preview&&<span className="wr-footer-muted">Noch keine Vorlage zum Speichern bereit.</span>}
   </footer>
  </div>
 </div>,document.body)
}
