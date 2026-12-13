import {useEffect,useRef,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {
 blankTrainerWorkout,previousOrcFlyer
} from '../lib/workoutLibrary'
import type {ArchiveRecord,TrainerWorkout,TrainerGroup,TrainerStep} from '../lib/workoutLibrary'
import {readTrainerPhotoLocally} from '../lib/localTrainerPhotoOcr'
import {interpretLocalPhotoText} from '../lib/localPhotoWorkout'
import {interpretSpatialTrainerPhoto,spatialPhotoReviewIssues} from '../lib/spatialTrainerPhoto'
import {fixedTrackAppointment,photoTrackSource,trackAppointmentRequest} from '../lib/trackPlanLink.mjs'
import type {TrackAppointmentRequest} from '../lib/trackPlanLink.mjs'
import {TrackAppointmentFields} from './TrackAppointmentFields'
import {WorkoutReviewDialog} from './WorkoutReviewDialog'
import {OrcPrivateLibrary} from './OrcPrivateLibrary'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import {saveOrcPhotoSource} from '../lib/orcPhotoSource.mjs'
import {archiveDeadline,runReviewedArchiveSave,refreshAfterArchiveSave} from '../lib/archiveSaveLifecycle.mjs'
import {validateTrainerWorkout} from '../../supabase/functions/_shared/workout-archive-schema.mjs'
import {withNumberedSplitNotes} from '../lib/workoutSplitNotes'
import {sameTrainerVersion} from '../lib/workoutVersion'
import '../styles/workout-archive.css'

type ArchiveResponse={entries:ArchiveRecord[];hasMore:boolean;nextPage:number|null;visionConfigured:boolean}
type SourceKind='trainer_photo'|'manual'|'orc_reference'
const endpoint=garminSupabaseUrl+'/functions/v1/garmin-workout-archive'
function todayBerlin(){
 const parts=new Intl.DateTimeFormat('en-GB',{
  timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'
 }).formatToParts(new Date())
 const v=(type:string)=>parts.find(p=>p.type===type)?.value||''
 return [v('year'),v('month'),v('day')].join('-')
}
async function callArchive<T>(body?:Record<string,unknown>,page=0):Promise<T>{
 return archiveDeadline(async signal=>{
 if(!garminSupabase)throw Error('Bitte zuerst anmelden.')
 const {data:{session}}=await garminSupabase.auth.getSession()
 if(!session)throw Error('Bitte zuerst anmelden.')
 signal.throwIfAborted()
 const r=await fetch(endpoint+(body?'':'?page='+page),{method:body?'POST':'GET',cache:'no-store',signal,
  headers:{
   authorization:'Bearer '+session.access_token,
   apikey:garminPublishableKey,
   ...(body?{'content-type':'application/json'}:{})
  },...(body?{body:JSON.stringify(body)}:{})})
 const json=await r.json().catch(()=>({})) as Record<string,unknown>
 if(!r.ok){
  if(json.code==='vision_not_configured')
   throw Error('Die Fotoanalyse benötigt noch den privaten KI-Zugang.')
  if(json.code==='vision_needs_manual_review')
   throw Error('Die Trainingsgrafik konnte nicht sicher erkannt werden. Bitte die Vorlage manuell erfassen oder ein klareres Bild verwenden.')
  // Specific and safe status messages: never expose upstream request data.
  const visionErrors:Record<string,string>={
   invalid_image:'Das Fotoformat ist ungültig. Bitte JPG, PNG oder WebP wählen.',
   vision_credentials_rejected:'OpenAI hat den API-Key abgelehnt. Bitte den OPENAI_API_KEY in Supabase prüfen.',
   vision_quota_exceeded:'OpenAI meldet fehlendes API-Guthaben oder ein erreichtes Ausgaben- bzw. Nutzungslimit. Bitte Billing und Projektlimits in platform.openai.com prüfen.',
   vision_rate_limited:'OpenAI hat ein tatsächliches Anfragen- oder Token-Ratenlimit erreicht. Bitte nach der angezeigten Wartezeit erneut versuchen.',
   vision_429_unclear:'OpenAI meldet HTTP 429, ohne eindeutig zwischen Ratenlimit und API-Guthaben zu unterscheiden. Bitte zuerst Billing, Projektlimits und Rate Limits prüfen – nicht wiederholt versuchen.',
   vision_model_unavailable:'Das konfigurierte OpenAI-Modell ist für dieses Projekt nicht verfügbar.',
   vision_request_rejected:'OpenAI hat die Anfrage abgelehnt. Der Bildanalysedienst muss korrigiert werden.',
   vision_timeout:'Die KI-Bildanalyse hat zu lange gedauert. Bitte später erneut versuchen.',
   vision_output_truncated:'Die KI-Antwort war unvollständig. Bitte ein besser zugeschnittenes Bild probieren.',
   vision_incomplete:'Die KI hat keine vollständige Trainingsstruktur geliefert. Bitte das Foto prüfen.',
   vision_invalid_output:'Die KI hat ungültige Trainingsdaten zurückgegeben. Bitte das Foto prüfen.',
   vision_upstream_unavailable:'Der OpenAI-Bildanalysedienst ist derzeit nicht erreichbar.'
  }
  if(typeof json.code==='string'&&visionErrors[json.code])
   throw Error(visionErrors[json.code])
  throw Error(r.status===401?'Bitte neu anmelden.':
   typeof json.error==='string'?json.error:
   'Trainingsarchiv: Anfrage fehlgeschlagen (HTTP '+r.status+').')
 }
 return json as T
 },body?.action==='parse_photo'?125000:body?.action==='orc_import'?45000:25000)
}
export function WorkoutArchivePanel({active,date,onPlanned,onPlanAcknowledged,coachSnapshot,coachPaceAllowed,today,showLibrary=false}:{
 coachSnapshot?:CoachSnapshot|null;coachPaceAllowed?:boolean;today?:string;showLibrary?:boolean;
 active:boolean;date:string;onPlanned:()=>void;onPlanAcknowledged:(date:string,id:string)=>void
}){
 const [open,setOpen]=useState(true)
 const [libraryOpen,setLibraryOpen]=useState(showLibrary)
 const [libraryPlan,setLibraryPlan]=useState(false)
 type LibraryUse={kind:'source'|'archive';id:string;hash:string|null;baseGroup:string}
 const [libraryUse,setLibraryUse]=useState<LibraryUse|null>(null)
 const [versionBase,setVersionBase]=useState<{id:string;workout:TrainerWorkout}|null>(null)
 const [planNotice,setPlanNotice]=useState<{title:string;group:string;date:string;id:string;created:boolean}|null>(null)
 const planNoticeRef=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const dialog=planNoticeRef.current;if(planNotice&&dialog&&!dialog.open)dialog.showModal()},[planNotice])
 function acknowledgePlan(){
  if(!planNotice)return
  planNoticeRef.current?.close();setPlanNotice(null);setLibraryOpen(false)
  onPlanAcknowledged(planNotice.date,planNotice.id)
 }
 const [loading,setLoading]=useState(false)
 const [entries,setEntries]=useState<ArchiveRecord[]>([])
 const [configured,setConfigured]=useState(false)
 const [hasMore,setHasMore]=useState(false)
 const [nextPage,setNextPage]=useState<number|null>(null)
 const [error,setError]=useState('')
 const [success,setSuccess]=useState('')
 const [editing,setEditing]=useState<TrainerWorkout|null>(null)
 const [draftKey,setDraftKey]=useState('')
 const [savedDraft,setSavedDraft]=useState(false)
 const [savedLibraryDraft,setSavedLibraryDraft]=useState(false)
 const [draftScope,setDraftScope]=useState<'import'|'library'>('import')
 const activeDraftKey=draftKey?(draftScope==='library'?draftKey+':library':draftKey):''
 const markDraft=draftScope==='library'?setSavedLibraryDraft:setSavedDraft
 const [sourceKind,setSourceKind]=useState<SourceKind>('manual')
 const [imageHash,setImageHash]=useState<string|null>(null)
 const [editGroup,setEditGroup]=useState(0)
 const [busy,setBusy]=useState(false)
 const saveInFlight=useRef(false)
 const [savePhase,setSavePhase]=useState('')
 const [saveLocked,setSaveLocked]=useState(false)
 const originalConfirmed=useRef(false)
 const [localBusy,setLocalBusy]=useState(false)
 const [ocrProgress,setOcrProgress]=useState('')
 const [ocrRaw,setOcrRaw]=useState('')
 const [ocrWarnings,setOcrWarnings]=useState<string[]>([])
 const [ocrIdentifiedGroups,setOcrIdentifiedGroups]=useState(0)
 const [ocrWasTemplate,setOcrWasTemplate]=useState(false)
 const [referenceConfirmed,setReferenceConfirmed]=useState(false)
 const [localPhotoUrl,setLocalPhotoUrl]=useState<string|null>(null)
 const localPhotoUrlRef=useRef<string|null>(null)
 const originalPhoto=useRef<File|null>(null)
 const [originalRevision,setOriginalRevision]=useState(0)
 const [reviewOpen,setReviewOpen]=useState(false)
 const [previewRecord,setPreviewRecord]=useState<ArchiveRecord|null>(null)
 const [previewPhotoState,setPreviewPhotoState]=useState<'idle'|'loading'|'ready'|'missing'|'error'>('idle')
 const photoReadSequence=useRef(0)
 const requestId=useRef<string>(crypto.randomUUID())
 const planIds=useRef<Map<string,string>>(new Map())
 const [appointmentTime,setAppointmentTime]=useState('')
 const [appointmentLocation,setAppointmentLocation]=useState('')
 useEffect(()=>{setAppointmentTime('');setAppointmentLocation('')},[date,reviewOpen])
 const fixedAppointment=photoTrackSource(previewRecord?.source_kind??sourceKind)?fixedTrackAppointment({date,options:coachSnapshot?.options.options,choices:coachSnapshot?.options.choices,plans:coachSnapshot?.plans.entries}):null
 const appointment=trackAppointmentRequest(fixedAppointment,appointmentTime,appointmentLocation)
 useEffect(()=>{if(!active||!garminSupabase)return;let mounted=true;void garminSupabase.auth.getSession().then(({data:{session}})=>{if(!mounted||!session)return;const key='garmin-ai:workout-draft:v1:'+garminSupabaseUrl+':'+session.user.id;setDraftKey(key);try{setSavedDraft(!!sessionStorage.getItem(key));setSavedLibraryDraft(!!sessionStorage.getItem(key+':library'))}catch{/* storage disabled */}});return()=>{mounted=false}},[active])
 useEffect(()=>{if(!activeDraftKey||!editing)return;try{sessionStorage.setItem(activeDraftKey,JSON.stringify({workout:editing,kind:sourceKind,hash:imageHash,id:requestId.current,libraryPlan,libraryUse,versionBase,warnings:libraryPlan?ocrWarnings:[],locked:saveLocked,originalConfirmed:originalConfirmed.current}));markDraft(true)}catch{/* storage unavailable; editor remains open */}},[activeDraftKey,editing,sourceKind,imageHash,libraryPlan,libraryUse,versionBase,ocrWarnings,saveLocked,markDraft])
 function resumeDraft(scope:'import'|'library'='import'){if(!draftKey)return;originalPhoto.current=null;try{const raw=sessionStorage.getItem(scope==='library'?draftKey+':library':draftKey);if(!raw)return;const draft=JSON.parse(raw);if(!draft.workout||!Array.isArray(draft.workout.groups)||!draft.workout.groups.length||!['manual','trainer_photo','orc_reference'].includes(draft.kind))throw Error();if(draft.libraryPlan===true&&(!draft.libraryUse||!['source','archive'].includes(draft.libraryUse.kind)||typeof draft.libraryUse.id!=='string'||typeof draft.libraryUse.baseGroup!=='string')){setError('Dieser ältere Nutzungsentwurf hat keine eindeutige Vorlagenreferenz. Bitte beiseitelegen und das Original erneut auswählen.');return}begin(draft.workout,draft.kind,draft.hash??null,scope);if(typeof draft.id==='string')requestId.current=draft.id;if(draft.versionBase&&typeof draft.versionBase.id==='string'&&validateTrainerWorkout(draft.versionBase.workout))setVersionBase(draft.versionBase);setSaveLocked(draft.locked===true);originalConfirmed.current=draft.locked===true&&draft.originalConfirmed===true;if(draft.libraryPlan===true&&draft.workout.groups.length===1){setLibraryPlan(true);setLibraryUse(draft.libraryUse);setOcrWarnings(Array.isArray(draft.warnings)?draft.warnings.filter((x:unknown)=>typeof x==='string'):[])}setSuccess('Entwurf wiederhergestellt. Bitte vor dem Speichern prüfen.')}catch{setError('Entwurf konnte nicht geladen werden.')}}
 useEffect(()=>()=>{photoReadSequence.current++;if(localPhotoUrlRef.current)URL.revokeObjectURL(localPhotoUrlRef.current)},[])

 async function refresh(){
  setLoading(true);setError('')
  try{
   const result=await callArchive<ArchiveResponse>()
   setEntries(result.entries||[])
   setConfigured(result.visionConfigured===true)
   setHasMore(result.hasMore===true)
   setNextPage(result.nextPage??null)
   return true
  }catch(e){setError(e instanceof Error?e.message:'Archiv konnte nicht geladen werden.');return false}
  finally{setLoading(false)}
 }
 useEffect(()=>{
  if(!active||!open)return
  void refresh()
 },[active,open])

 async function loadMore(){
  if(nextPage===null||loading)return
  setLoading(true);setError('')
  try{
   const result=await callArchive<ArchiveResponse>(undefined,nextPage)
   setEntries(old=>[...old,...(result.entries||[]).filter(entry=>!old.some(p=>p.id===entry.id))])
   setHasMore(result.hasMore===true)
   setNextPage(result.nextPage??null)
  }catch(e){setError(e instanceof Error?e.message:'Weitere Vorlagen nicht geladen.')}
  finally{setLoading(false)}
 }

 // A pending import is NOT a global library lock. Preserve each request identity.
 function canStartNew(scope:'import'|'library'='import'){
  if(saveInFlight.current||busy||localBusy)return false
  const key=draftKey?(scope==='library'?draftKey+':library':draftKey):''
  if(editing&&saveLocked&&draftScope===scope){setError('Dieser Speicherauftrag ist noch nicht bestätigt. Bitte denselben Entwurf fortsetzen.');return false}
  if(key)try{const previous=JSON.parse(sessionStorage.getItem(key)||'null');if(previous?.locked===true){setError(scope==='import'?'Ein Importauftrag ist noch nicht bestätigt. Du kannst trotzdem vorhandene Workouts nutzen.':'Eine Bearbeitung aus der Bibliothek ist noch nicht bestätigt. Bitte diesen Entwurf fortsetzen oder beiseitelegen.');return false}}catch{/* unavailable storage */}
  return !(scope==='library'?savedLibraryDraft:savedDraft)||window.confirm('Den gesicherten Entwurf in diesem Bereich ersetzen?')
 }
 // Keep an uncertain request recoverable instead of deleting a possible committed record.
 function parkDraft(scope:'import'|'library'){
  if(!draftKey||busy||localBusy||reviewOpen||saveInFlight.current)return
  const key=scope==='library'?draftKey+':library':draftKey
  try{
   const raw=sessionStorage.getItem(key)
   if(!raw)return
   if(!window.confirm('Entwurf beiseitelegen? Ein eventuell bereits gespeichertes Training bleibt in der Bibliothek. Der Auftrag bleibt in dieser Sitzung gesichert.'))return
   const draft=JSON.parse(raw)
   const parkedKey=key+':parked:'+String(draft.id||crypto.randomUUID())
   sessionStorage.setItem(parkedKey,raw)
   sessionStorage.removeItem(key)
   ;(scope==='library'?setSavedLibraryDraft:setSavedDraft)(false)
   setSaveLocked(false);setError('');setSuccess('Entwurf beiseitegelegt. Bereits gespeicherte Trainings bleiben unverändert.')
   void refresh()
  }catch{setError('Entwurf konnte nicht sicher beiseitegelegt werden.')}
 }
 async function localImageSelected(file:File|null){
  if(!file)return
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||
    file.size<1000||file.size>2_450_000){
   setError('Bitte JPG, PNG oder WebP bis 2,45 MB auswählen, damit das Original unverändert gespeichert werden kann.')
   return
  }
  if(!canStartNew())return
  clearPreviewPhoto()
  originalPhoto.current=null
  setReviewOpen(true);setPreviewRecord(null)
  setLocalBusy(true);setOcrProgress('Lokale Texterkennung startet …')
  setOcrRaw('');setOcrWarnings([]);setReferenceConfirmed(false);setError('');setSuccess('')
  try{
   const hashBuffer=await archiveDeadline(async()=>crypto.subtle.digest('SHA-256',await file.arrayBuffer()),10000)
   const hash=Array.from(new Uint8Array(hashBuffer),n=>n.toString(16).padStart(2,'0')).join('')
   if(localPhotoUrlRef.current)URL.revokeObjectURL(localPhotoUrlRef.current)
   const url=URL.createObjectURL(file)
   localPhotoUrlRef.current=url
   setLocalPhotoUrl(url)
   originalPhoto.current=file
   setImageHash(hash);setEditing(null);setSourceKind('trainer_photo');setLibraryPlan(false);setSaveLocked(false);originalConfirmed.current=false
   const ocr=await readTrainerPhotoLocally(file,(phase,value)=>{
    setOcrProgress(phase+(value>0?' · '+Math.round(value*100)+' %':''))
   })
   const interpreted=ocr.rows.length>0?interpretSpatialTrainerPhoto(ocr):interpretLocalPhotoText(ocr.text)
   setOcrIdentifiedGroups(interpreted.detectedGroups);setOcrWasTemplate(false)
   setOcrRaw(interpreted.recognizedText)
   if(interpreted.workout){
    begin(interpreted.workout,'trainer_photo',hash)
    setOcrWarnings(interpreted.warnings)
    setSuccess(interpreted.detectedGroups+' Gruppen aus getrennten Bildzeilen gelesen. Paces und Pausen kontrollieren.')
   }else{
    setEditing(null)
    setSourceKind('trainer_photo')
    setOcrWarnings([...interpreted.warnings,
      'Es wurden keine sicheren Intervalle zugeordnet. Wir öffnen deshalb keinen scheinbar ausgefüllten Entwurf.'])
    setError('Schrift erkannt, aber keine vollständige Intervallstruktur. Originaltext unten ansehen oder manuell anhand des Fotos ergänzen.')
   }
  }catch(e){
   setError(e instanceof Error?e.message:'Lokale Texterkennung fehlgeschlagen.')
  }finally{setLocalBusy(false);setOcrProgress('')}
 }
 function loadReviewedOrcGroups(){
  if(!referenceConfirmed||!localPhotoUrl||!ocrRaw)return
  // Explicit selection of this EXACT, previously human-reviewed poster.
  // OCR did not actually identify all five groups; don't claim otherwise.
  begin(previousOrcFlyer(),'trainer_photo',imageHash)
  setOcrWasTemplate(true)
  setOcrWarnings([
   'Du hast die geprüfte Vorlage „Schwelle im Wechsel“ ausgewählt.',
   'Alle fünf Gruppen stammen aus der bereits kontrollierten Trainer-Grafik.',
   'Vor dem Archivieren die aktuelle Grafik gegen die Pace-Werte prüfen.'
  ])
  setSuccess('Alle fünf Gruppen der geprüften Vorlage geladen. Gruppe auswählen und kontrollieren.')
 }
 function completeOcrManually(){
  const blank=blankTrainerWorkout()
  blank.title='Trainertraining – Angaben aus Foto ergänzen'
  blank.sourceLabel='ORC-Foto · kostenlose lokale OCR'
  blank.groups[0].name='Gruppe prüfen'
  blank.groups[0].steps[0].distanceMeters=null
  begin(blank,'trainer_photo',imageHash)
  setOcrWarnings(old=>[...old,'Alle Schritte müssen anhand des Fotos ergänzt werden.'])
 }
 function begin(workout:TrainerWorkout,kind:SourceKind,hash:string|null=null,scope:'import'|'library'='import'){
  setDraftScope(scope)
  if(kind!=='trainer_photo'||previewRecord){clearPreviewPhoto();originalPhoto.current=null}
  else{photoReadSequence.current++;setPreviewPhotoState('idle')}
  setLibraryPlan(false);setLibraryUse(null);setVersionBase(null);setPreviewRecord(null);setReviewOpen(true)
  setEditing(workout);setSourceKind(kind);setImageHash(hash)
  setEditGroup(workout.groups.findIndex(g=>g.name==='Wolf')>=0?
   workout.groups.findIndex(g=>g.name==='Wolf'):0)
  setError('');setSuccess('')
  requestId.current=crypto.randomUUID()
  setSaveLocked(false);originalConfirmed.current=false;setSavePhase('')
 }
 function reviewLibrarySource(workout:TrainerWorkout,hash:string,groupIndex:number,reviewRequired:boolean,sourceNotes:string,photo:string,sourceId:string,baseGroup:string){
  if(!canStartNew('library'))return
  const selected=workout.groups[groupIndex]
  if(!selected)return
  // A reviewed selection is a private calendar use, not a new archive record.
  begin({...structuredClone(workout),groups:[structuredClone(selected)]},'orc_reference',hash,'library')
  setLibraryPlan(true);setLibraryUse({kind:'source',id:sourceId,hash,baseGroup});setEditGroup(0);setOcrRaw('');setOcrWasTemplate(false)
  setOcrWarnings([...(reviewRequired?['Prüfung offen: Bitte die Angaben dieser Gruppe mit dem Originalbild vergleichen.']:[]),...(sourceNotes?[sourceNotes]:[])])
  if(localPhotoUrlRef.current)URL.revokeObjectURL(localPhotoUrlRef.current)
  localPhotoUrlRef.current=null;setLocalPhotoUrl(photo)
 }
 function clearPreviewPhoto(){
  photoReadSequence.current++;setPreviewPhotoState('idle')
  if(localPhotoUrlRef.current)URL.revokeObjectURL(localPhotoUrlRef.current)
  localPhotoUrlRef.current=null;setLocalPhotoUrl(null)
 }
 async function loadPreviewPhoto(record:ArchiveRecord){
  const seq=++photoReadSequence.current
  setPreviewPhotoState('loading')
  try{
   const result=await callArchive<{available:boolean;image_base64?:string;image_content_type?:string}>({action:'archive_original_photo',id:record.id})
   if(seq!==photoReadSequence.current)return
   if(result.available===false){setPreviewPhotoState('missing');return}
   if(result.available!==true||!result.image_base64||!['image/jpeg','image/png','image/webp'].includes(result.image_content_type||'')||! /^[A-Za-z0-9+/]+={0,2}$/.test(result.image_base64))throw Error('Originalbild nicht bestätigt.')
   setLocalPhotoUrl('data:'+result.image_content_type+';base64,'+result.image_base64);setPreviewPhotoState('ready')
  }catch{if(seq===photoReadSequence.current)setPreviewPhotoState('error')}
 }
 function viewRecord(record:ArchiveRecord,groupName:string){
  clearPreviewPhoto()
  setSaveLocked(false);originalConfirmed.current=false;originalPhoto.current=null
  setLibraryPlan(false);setLibraryUse(null);setVersionBase(null);setEditing(null);setPreviewRecord(record);setReviewOpen(true)
  setEditGroup(Math.max(0,record.workout.groups.findIndex(g=>g.name===groupName)))
  setOcrRaw('');setOcrWarnings([]);setError('');setSuccess('')
 }
 function closeReview(){
  if(busy||localBusy)return
  setSaveLocked(false);originalConfirmed.current=false
  originalPhoto.current=null
  setLibraryPlan(false);setLibraryUse(null);setVersionBase(null);setReviewOpen(false);setPreviewRecord(null);setEditing(null)
  setOcrWarnings([]);setOcrRaw('');setOcrIdentifiedGroups(0)
  setOcrWasTemplate(false);setReferenceConfirmed(false)
  clearPreviewPhoto()
  setError('')
 }
 function change(fn:(w:TrainerWorkout)=>void){
  if(saveInFlight.current||saveLocked)return
  setError(previous=>previous==='Die Vorlage ist unverändert. Für einen Termin übernehmen oder den Inhalt ändern.'?'':previous)
  setEditing(w=>{if(!w)return w;const next=structuredClone(w);fn(next);return next})
 }
 function changeStep(index:number,fn:(s:TrainerStep)=>TrainerStep){
  change(w=>{w.groups[editGroup].steps[index]=fn(w.groups[editGroup].steps[index])})
 }
 function changeGroup(fn:(group:TrainerGroup)=>void){
  change(w=>fn(w.groups[editGroup]))
 }
 async function imageSelected(file:File|null){
  if(!file)return
  if(!configured){setError('Die automatische Fotoanalyse ist noch nicht eingerichtet.');return}
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||
     file.size>2_450_000||file.size<1500){
   setError('Bitte JPG, PNG oder WebP bis 2,45 MB auswählen.')
   return
  }
  if(!canStartNew())return
  clearPreviewPhoto()
  originalPhoto.current=null
  setReviewOpen(true);setPreviewRecord(null)
  setBusy(true);setError('');setSuccess('')
  try{
   const data=await archiveDeadline(()=>new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>typeof reader.result==='string'?
     resolve(reader.result):reject(Error('Dateiformat nicht unterstützt'))
    reader.onerror=()=>reject(Error('Bild konnte nicht gelesen werden'))
    reader.readAsDataURL(file)
   }),10000)
   const result=await callArchive<{
    code:string;workout:TrainerWorkout;sourceImageSha256:string
   }>({action:'parse_photo',image:data})
   if(result.code!=='parsed'||!result.workout)throw Error('Foto nicht eindeutig erkannt')
   begin(result.workout,'trainer_photo',result.sourceImageSha256)
   originalPhoto.current=file
   if(localPhotoUrlRef.current)URL.revokeObjectURL(localPhotoUrlRef.current)
   const url=URL.createObjectURL(file);localPhotoUrlRef.current=url;setLocalPhotoUrl(url)
   setSuccess('Bild ausgelesen. Bitte jede Gruppe und jedes Intervall prüfen, bevor du speicherst.')
  }catch(e){setError(e instanceof Error?e.message:'Bildanalyse fehlgeschlagen')}
  finally{setBusy(false)}
 }
 async function attachOriginal(file:File){
  if(sourceKind!=='trainer_photo'||!imageHash||busy||localBusy)return
  setError('')
  try{
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1000||file.size>2_450_000)throw Error('Bitte das passende Originalbild (maximal 2,45 MB) auswählen.')
   const digest=await archiveDeadline(async()=>crypto.subtle.digest('SHA-256',await file.arrayBuffer()),10000)
   const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
   if(hash!==imageHash)throw Error('Das Bild stimmt nicht mit dem gespeicherten Trainingsentwurf überein.')
   originalPhoto.current=file
   if(localPhotoUrlRef.current)URL.revokeObjectURL(localPhotoUrlRef.current)
   const url=URL.createObjectURL(file)
   localPhotoUrlRef.current=url;setLocalPhotoUrl(url)
  }catch(e){setError(e instanceof Error?e.message:'Originalbild nicht bestätigt.')}
 }
 async function save(planAfter=false){
  if(!editing||busy||saveInFlight.current||planAfter&&(date<todayBerlin()||!appointment))return
  if(sourceKind==='trainer_photo'||libraryPlan){
   const issues=spatialPhotoReviewIssues(editing)
   if(issues.length){
    setError('Noch unvollständige Trainingsgruppen: '+issues.join(' · '))
    return
   }
  }
  if(libraryPlan){
   if(!planAfter||!libraryUse||!appointment){setError('Bitte eine Vorlage und den Kalendertag bestätigen.');return}
   await saveLibraryUse(libraryUse,appointment);return
  }
  const sharedPhoto=sourceKind==='trainer_photo'&&!libraryPlan
  const workout={...editing,groups:editing.groups.map(g=>({...g,steps:withNumberedSplitNotes(g.steps)}))}
  if(!validateTrainerWorkout(workout)){setError('Die Trainingsangaben sind noch unvollständig oder ungültig. Bitte Titel, Gruppen und Schritte prüfen.');return}
  if(versionBase&&sameTrainerVersion(versionBase.workout,workout)){setError('Die Vorlage ist unverändert. Für einen Termin übernehmen oder den Inhalt ändern.');return}
  if(sharedPhoto&&(!imageHash||!originalConfirmed.current&&!originalPhoto.current)){
   setError('Bitte das Originalfoto erneut auswählen. Ein Fotoimport muss bei beiden Nutzern vollständig mit Bild vorliegen.')
   return
  }
  saveInFlight.current=true;setBusy(true);setError('');setSuccess('');setSaveLocked(true)
  const persistAttempt=()=>{if(activeDraftKey)try{sessionStorage.setItem(activeDraftKey,JSON.stringify({workout:editing,kind:sourceKind,hash:imageHash,id:requestId.current,libraryPlan,libraryUse,versionBase,warnings:libraryPlan?ocrWarnings:[],locked:true,originalConfirmed:originalConfirmed.current}));markDraft(true)}catch{/* storage unavailable: keep current draft */}}
  persistAttempt()
  try{
   const result=await runReviewedArchiveSave({phase:setSavePhase,original:sharedPhoto&&!originalConfirmed.current?async signal=>{
    await saveOrcPhotoSource({id:requestId.current,workout,photo:originalPhoto.current!,expectedHash:imageHash!,shareWithBoth:true},
     payload=>{signal.throwIfAborted();return callArchive<{saved:boolean;id:string}>(payload)})
    signal.throwIfAborted()
    originalConfirmed.current=true;persistAttempt()
   }:undefined,save:()=>callArchive<{saved:boolean,id:string}>({
    action:'save',clientRequestId:requestId.current,reviewed:true,
    workout,sourceKind,sourceImageSha256:imageHash,...(versionBase?{versionOf:versionBase.id}:{})
   })})
   if(activeDraftKey)try{sessionStorage.removeItem(activeDraftKey);markDraft(false)}catch{/* storage disabled */}
   const selected=editing.groups[editGroup]
   const record:ArchiveRecord={id:result.id,client_request_id:requestId.current,title:editing.title,coach_name:editing.trainer,source_label:editing.sourceLabel,source_kind:sourceKind,source_image_sha256:imageHash,workout:{...editing,groups:editing.groups.map(g=>({...g,steps:withNumberedSplitNotes(g.steps)}))},created_at:new Date().toISOString()}
   originalPhoto.current=null;originalConfirmed.current=false;setSaveLocked(false)
   setEntries(old=>[record,...old.filter(p=>p.id!==record.id)])
   if(sharedPhoto)setOriginalRevision(n=>n+1)
   setEditing(null);setVersionBase(null);setPreviewRecord(planAfter?record:null);setReviewOpen(planAfter);setLibraryPlan(false)
   setOcrWarnings([]);setOcrRaw('');setOcrIdentifiedGroups(0);setOcrWasTemplate(false)
   setReferenceConfirmed(false)
   clearPreviewPhoto()
   const savedMessage=sharedPhoto?'Training und Originalbild gespeichert. Automatische Spiegelung für beide Nutzer vorgemerkt.':'Trainertraining im Archiv gespeichert.'
   setSuccess(savedMessage)
   setSavePhase('Archiv wird aktualisiert …')
   const refreshed=await refreshAfterArchiveSave(refresh)
   if(!refreshed)setError('Training ist gespeichert. Nur die Bibliotheksaktualisierung ist fehlgeschlagen. Bitte neu laden – nicht erneut speichern.')
   if(planAfter&&selected){
    // After the acknowledged save, a failed plan is retried from preview, never saved twice.
    await plan(record,selected.name,appointment)
   }
  }catch(e){setError((e instanceof Error?e.message:'Speicherung nicht bestätigt')+' Der Entwurf und seine ID bleiben erhalten. Erneut speichern prüft denselben Auftrag; keine neue Kopie erstellen.')}
  finally{saveInFlight.current=false;setBusy(false);setSavePhase('')}
 }
 async function saveLibraryUse(origin:LibraryUse,selectedAppointment:TrackAppointmentRequest){
  if(!editing||busy||saveInFlight.current||date<todayBerlin())return
  const workout={...editing,groups:editing.groups.map(g=>({...g,steps:withNumberedSplitNotes(g.steps)}))}
  if(workout.groups.length!==1||!validateTrainerWorkout(workout)){setError('Bitte eine vollständige Trainingsgruppe prüfen.');return}
  saveInFlight.current=true;setBusy(true);setSaveLocked(true);setSavePhase('Kalenderentwurf wird gespeichert …');setError('');setSuccess('')
  try{
   const response=await callArchive<{saved:boolean;created:boolean;id:string;archiveChanged?:boolean}>({action:'plan_library_use',kind:origin.kind,templateId:origin.id,sourceHash:origin.hash,baseGroup:origin.baseGroup,date,clientRequestId:requestId.current,appointment:selectedAppointment,reviewed:true,workout})
   if(response.saved!==true||!response.id||response.archiveChanged!==false)throw Error('Kalenderentwurf nicht bestätigt.')
   if(activeDraftKey)try{sessionStorage.removeItem(activeDraftKey);markDraft(false)}catch{/* storage unavailable */}
   setSaveLocked(false);setEditing(null);setLibraryPlan(false);setLibraryUse(null);setReviewOpen(false);setPreviewRecord(null)
   setOcrWarnings([]);setOcrRaw('');setSuccess('Training im Kalender gespeichert. Die Vorlage bleibt unverändert.')
   clearPreviewPhoto()
   setPlanNotice({title:workout.title,group:workout.groups[0].name,date,id:response.id,created:response.created===true});onPlanned()
  }catch(e){setError((e instanceof Error?e.message:'Planung nicht bestätigt')+' Derselbe Entwurf bleibt erhalten. Erneut übernehmen prüft dieselbe Auftrags-ID.')}
  finally{saveInFlight.current=false;setBusy(false);setSavePhase('')}
 }
 async function plan(template:ArchiveRecord,group:string,selectedAppointment:TrackAppointmentRequest|null=appointment){
  if(busy||date<todayBerlin()||!selectedAppointment)return
  setBusy(true);setError('');setSuccess('')
  try{
   const key=template.id+'|'+group+'|'+date+'|'+JSON.stringify(selectedAppointment)
   let id=planIds.current.get(key)
   if(!id){id=crypto.randomUUID();planIds.current.set(key,id)}
   const selected=template.workout.groups.find(g=>g.name===group)
   if(!selected)throw Error('Trainingsgruppe nicht verfügbar.')
   const workout={...structuredClone(template.workout),groups:[structuredClone(selected)]}
   const response=await callArchive<{saved:boolean;created:boolean;id:string;archiveChanged?:boolean}>({
    action:'plan_library_use',kind:'archive',templateId:template.id,sourceHash:template.source_image_sha256,baseGroup:group,date,clientRequestId:id,appointment:selectedAppointment,reviewed:true,workout
   })
   if(response.saved!==true||!response.id||response.archiveChanged!==false)throw Error('Einplanen nicht bestätigt')
   setSuccess((response.created?'Als Entwurf eingetragen: ':'Bereits im Kalender: ')+
    template.title+' · '+group+'. Kein Garmin-Schreibzugriff.')
   clearPreviewPhoto()
   setReviewOpen(false);setPreviewRecord(null)
   setPlanNotice({title:template.title,group,date,id:response.id,created:response.created===true})
   onPlanned()
  }catch(e){setError(e instanceof Error?e.message:'Planung fehlgeschlagen')}
  finally{setBusy(false)}
 }

 return <><details className={"wa-root"+(showLibrary?" wa-product-library":"")} open={showLibrary||open}
  onToggle={e=>{if(!showLibrary)setOpen(e.currentTarget.open)}}>
  <summary className="wa-toggle">
   <span className="wa-icon">↗</span>
   <span><strong>Workouts</strong>
    <small>Trainer-Foto importieren · für später archivieren · jederzeit wiederholen</small></span>
   <span className="wa-count">{open?'Auswahl':'Öffnen'}</span>
  </summary>
  {(open||showLibrary)&&<div className="wa-content">
   {!showLibrary&&<button type="button" className="wa-library-select" aria-expanded={libraryOpen} disabled={busy||localBusy} onClick={()=>setLibraryOpen(v=>!v)}>Workout auswählen {libraryOpen?'▴':'▾'}</button>}
   {(showLibrary||libraryOpen)&&<section className="wa-library-picker" aria-label="Workout auswählen">
   <h3>Training auswählen · {date.split('-').reverse().join('.')}</h3>
   <p className="wa-hint">Wähle ein Original oder ein bereits geprüftes Training. Gruppe prüfen und direkt für diesen Kalendertag übernehmen.</p>
   {savedLibraryDraft&&<div className="wa-import-actions">
    <button type="button" disabled={busy||localBusy||reviewOpen} onClick={()=>resumeDraft('library')}>Bibliotheksentwurf fortsetzen</button>
    <button type="button" disabled={busy||localBusy||reviewOpen} onClick={()=>parkDraft('library')}>Bibliotheksentwurf beiseitelegen</button>
   </div>}
   <OrcPrivateLibrary key={originalRevision} date={date} coachSnapshot={coachSnapshot} coachPaceAllowed={coachPaceAllowed} today={today} disabled={busy||localBusy||reviewOpen} onReview={reviewLibrarySource}
    entries={entries} loading={loading} hasMore={hasMore} onLoadMore={()=>void loadMore()}
    onSelectRecord={record=>viewRecord(record,record.workout.groups.some(g=>g.name==='Wolf')?'Wolf':record.workout.groups[0]?.name||'')}/> 
   </section>}
   <details className="p10-library-import" open={!showLibrary||undefined}>
    <summary>＋ Training hinzufügen</summary>
   <div className="wa-header">
    <div>
     <h3>Training hinzufügen</h3>
     <p>Foto oder manuelle Vorlage hinzufügen.</p>
    </div>
   </div>
   <div className="wa-import-actions">

    {savedDraft&&<>
     <button type="button" disabled={busy||localBusy||reviewOpen} onClick={()=>resumeDraft()}>Letzten Entwurf fortsetzen</button>
     <button type="button" disabled={busy||localBusy||reviewOpen} onClick={()=>parkDraft('import')}>Importentwurf beiseitelegen</button>
    </>}
    <label className="wa-import-label wa-import-free">
     {localBusy?'Lese Bild auf deinem Gerät …':'Foto kostenlos lokal lesen'}
     <input type="file" accept="image/jpeg,image/png,image/webp"
      disabled={busy||localBusy}
      onChange={e=>{const file=e.currentTarget.files?.[0]||null;
       e.currentTarget.value='';void localImageSelected(file)}}/>
    </label>
    <button type="button" disabled={busy||localBusy}
     onClick={()=>{if(canStartNew())begin(blankTrainerWorkout(),'manual')}}>Manuell erfassen</button>

   </div>
   {localBusy&&<p className="wa-ocr-progress" role="status">{ocrProgress}</p>}
   <p className="wa-hint">Kostenlose Texterkennung auf deinem Gerät – ohne API-Guthaben.
    Nur nach deiner ausdrücklichen Freigabe wird das vollständige Originalbild mit den geprüften Trainingsdaten bei beiden Nutzern im privaten Workout-Bereich gespeichert. Die benötigte OCR-Software wird beim ersten Import geladen.</p>
   {configured&&<details className="wa-paid-alternative">
    <summary>Optional: externe KI-Bildanalyse (kostenpflichtige API)</summary>
    <p>Diese Option sendet das Bild an OpenAI und benötigt verfügbares API-Guthaben.</p>
    <label className="wa-import-label">
     {busy?'Analysiere …':'Mit OpenAI analysieren'}
     <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||localBusy}
      onChange={e=>{const file=e.currentTarget.files?.[0]||null;
       e.currentTarget.value='';void imageSelected(file)}}/>
    </label>
   </details>}

   </details>
   {success&&<p className="wa-success" role="status">{success}</p>}
   {error&&<><p className="wa-error" role="alert">{error}</p><button type="button" className="wa-load-more" disabled={busy||loading} onClick={()=>{setOriginalRevision(n=>n+1);void refresh()}}>Bibliothek aktualisieren</button></>}
   <p className="wa-hint">Einplanen erstellt nur einen privaten Entwurf. Garmin-Workout-Erstellung
    erfolgt erst nach deiner Freigabe im Kalender.</p>
  </div>}
 </details>
 <WorkoutReviewDialog
  open={reviewOpen} busy={busy} localBusy={localBusy} ocrProgress={ocrProgress} savePhase={savePhase} saveLocked={saveLocked} originalConfirmed={originalConfirmed.current}
  editing={editing} preview={previewRecord} groupIndex={editGroup}
  onGroup={setEditGroup} onClose={closeReview}
  onChange={change} onChangeGroup={changeGroup} onChangeStep={changeStep}
  onSave={()=>void save()}
  sharedPhotoImport={!!editing&&sourceKind==='trainer_photo'&&!libraryPlan} onAttachOriginal={file=>void attachOriginal(file)}
  libraryPlan={libraryPlan} onSaveAndPlan={()=>void save(true)} canPlan={date>=todayBerlin()&&!!appointment}
  appointmentFields={(libraryPlan||previewRecord)?<TrackAppointmentFields fixed={fixedAppointment} time={appointmentTime} location={appointmentLocation} onTime={setAppointmentTime} onLocation={setAppointmentLocation} disabled={busy||localBusy}/>:null}
  onAdapt={()=>{
   if(!previewRecord||!canStartNew('library'))return
   const selected=previewRecord.workout.groups[editGroup];if(!selected)return
   const record=previewRecord
   begin({...structuredClone(record.workout),groups:[structuredClone(selected)]},record.source_kind,record.source_image_sha256,'library')
   setLibraryPlan(true);setLibraryUse({kind:'archive',id:record.id,hash:record.source_image_sha256,baseGroup:selected.name});setEditGroup(0)
   setOcrWarnings(['Persönliche Anpassung nur für diesen Termin. Die gespeicherte Vorlage bleibt unverändert.'])
  }}
  onCopy={()=>{
   if(!previewRecord||!canStartNew('library'))return
   const parent=previewRecord
   begin(structuredClone(previewRecord.workout),'manual',null,'library')
   setVersionBase({id:parent.id,workout:structuredClone(parent.workout)})
  }}
  onPlan={()=>{
   if(!previewRecord)return
   const selected=previewRecord.workout.groups[editGroup]
   if(selected)void plan(previewRecord,selected.name)
  }}
  date={date} error={error} success={success}
  ocrRaw={ocrRaw} ocrWarnings={ocrWarnings}
  ocrIdentifiedGroups={ocrIdentifiedGroups} ocrWasTemplate={ocrWasTemplate}
  referenceConfirmed={referenceConfirmed} onReferenceConfirm={setReferenceConfirmed}
  onUseReference={loadReviewedOrcGroups} onManual={completeOcrManually}
  orcSourceContext={(previewRecord?.source_kind??sourceKind)==='orc_reference'} photoUrl={localPhotoUrl} previewPhotoState={previewPhotoState} onLoadPreviewPhoto={previewRecord?()=>void loadPreviewPhoto(previewRecord):undefined}/>
 <dialog className="wa-plan-notice" ref={planNoticeRef} aria-labelledby="wa-plan-notice-title" aria-describedby="wa-plan-notice-description" onCancel={e=>e.preventDefault()}>
  {planNotice&&<>
   <span className="wa-notice-check" aria-hidden="true">✓</span>
   <h3 id="wa-plan-notice-title">{planNotice.created?'Training im Kalender gespeichert':'Training bereits im Kalender'}</h3>
   <p className="wa-notice-workout">{planNotice.title} · {planNotice.group}<small>{planNotice.date.split('-').reverse().join('.')}</small></p>
   <p id="wa-plan-notice-description">{planNotice.created?'Das Training ist als Entwurf gespeichert und noch nicht an Intervals.icu gesendet.':'Prüfe jetzt den aktuellen Freigabe- und Sendestatus im Kalender.'}</p>
   <ol><li>Im Kalender <strong>Training freigeben</strong>.</li><li>Danach <strong>An Intervals.icu senden</strong>.</li></ol>
   <button type="button" autoFocus onClick={acknowledgePlan}>OK</button>
  </>}
 </dialog>
 </>
}
