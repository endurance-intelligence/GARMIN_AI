import {archiveDeadline} from '../lib/archiveSaveLifecycle.mjs'
import {Icon} from './Icon'
import {useEffect,useRef,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {readOrcZip,encodeOrcImage} from '../lib/orcZip.mjs'
import type {OrcSourceEntry} from '../lib/orcZip.mjs'
import type {TrainerWorkout,ArchiveRecord} from '../lib/workoutLibrary'
import {formatPace,parsePace} from '../lib/workoutLibrary'
import {individualOrcGroup,orcAdaptationBlock} from '../lib/orcIndividualPace.mjs'
import {exactOrcFloatOffset,individualOrcFloatGroup,isOrcFloatStep,orcFloatRange,individualOrcFloatRangeGroup} from '../lib/orcFloatPace.mjs'
import {orcRecoveryVariants,orcTerrainReview,individualOrcTerrainGroup} from '../lib/orcRecoveryVariants.mjs'
import {orcRepeatVariants} from '../lib/orcRepeatVariants.mjs'
import {recommendOrcPace} from '../lib/orcCoachPace.mjs'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import type {PurposeReview} from '../lib/trainingPurposeAssessment.mjs'
import {coachMonday,coachAddDays} from '../lib/coachSevenDay.mjs'
import {numberedStepComments,isDrinkBreak} from '../lib/workoutSplitNotes'
import {unifiedLibraryItems,libraryItemMatches,isReviewedPhotoOf} from '../lib/unifiedWorkoutLibrary.mjs'
import {roleLabel,workoutStepRole} from '../lib/workoutStructure.mjs'
import {summarizeWorkoutDisplayStructure} from '../lib/workoutDisplayStructure.mjs'
import {WorkoutOriginalImage} from './WorkoutOriginalImage'
import {WorkoutTemplateHistory} from './WorkoutTemplateHistory'
import {useWorkoutTemplateHistory} from '../lib/useWorkoutTemplateHistory'
type Source={id:string;title:string;source_number:number;review_required:boolean;source_sha256?:string}
type Detail={entry:OrcSourceEntry;image_base64:string;image_content_type:string}
async function request<T>(body:Record<string,unknown>):Promise<T>{
 return archiveDeadline(async signal=>{
 if(!garminSupabase)throw Error('Bitte anmelden.')
 const {data:{session}}=await garminSupabase.auth.getSession()
 if(!session)throw Error('Bitte anmelden.')
 signal.throwIfAborted()
 const r=await fetch(garminSupabaseUrl+'/functions/v1/garmin-workout-archive',{method:'POST',cache:'no-store',signal,headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const result=await r.json().catch(()=>({}))
 if(!r.ok)throw Error(result.error||'Import nicht verfügbar (HTTP '+r.status+').')
 return result
 },25000)
}
export function OrcPrivateLibrary({onReview,disabled,date,entries,loading,hasMore,onLoadMore,onSelectRecord,coachSnapshot,coachPaceAllowed,today}:{coachSnapshot?:CoachSnapshot|null;coachPaceAllowed?:boolean;today?:string;onReview:(workout:TrainerWorkout,hash:string,groupIndex:number,reviewRequired:boolean,sourceNotes:string,photo:string,sourceId:string,baseGroup:string)=>void;disabled:boolean;date:string;entries:ArchiveRecord[];loading:boolean;hasMore:boolean;onLoadMore:()=>void;onSelectRecord:(record:ArchiveRecord)=>void}){
 const [sources,setSources]=useState<Source[]>([])
 const [sourcesReady,setSourcesReady]=useState(false)
 const [detail,setDetail]=useState<Detail|null>(null)
 const history=useWorkoutTemplateHistory('source',detail?.entry.id??null)
 const [group,setGroup]=useState(0)
 const [variantId,setVariantId]=useState('')
 const [terrainOffset,setTerrainOffset]=useState('')
 const [paceMode,setPaceMode]=useState<'group'|'own'|'coach'>('group')
 const [anchorIndex,setAnchorIndex]=useState(-1)
 const [ownPace,setOwnPace]=useState('')
 const [rangeOffset,setRangeOffset]=useState('')
 const [jogPace,setJogPace]=useState('')
 const [fitEvidence,setFitEvidence]=useState<{snapshot:CoachSnapshot;today:string;reviews:PurposeReview[];error:string}|null>(null)
 const [fitLoading,setFitLoading]=useState(false)
 useEffect(()=>{
  if(paceMode!=='coach'||!coachSnapshot||!coachPaceAllowed||!today||!garminSupabase)return
  const snapshot=coachSnapshot,day=today,client=garminSupabase,controller=new AbortController()
  let current=true
  setFitLoading(true);setFitEvidence(null)
  void (async()=>{
   const {data:{session}}=await client.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const monday=coachMonday(day)
   const starts=Array.from({length:5},(_,i)=>coachAddDays(monday,-7*i))
   const result=await Promise.all(starts.map(async start=>{
    const r=await fetch(garminSupabaseUrl+'/functions/v1/garmin-coach-review?start='+encodeURIComponent(start),{cache:'no-store',signal:controller.signal,headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}})
    if(!r.ok)throw Error('FIT-Auswertung derzeit nicht verfügbar.')
    const data=await r.json()
    if(!Array.isArray(data?.reviews)||data.week?.weekStart!==start)throw Error('FIT-Auswertung unvollständig.')
    return data.reviews as PurposeReview[]
   }))
   if(current)setFitEvidence({snapshot,today:day,reviews:result.flat(),error:''})
  })().catch(e=>{if(current)setFitEvidence({snapshot,today:day,reviews:[],error:e instanceof Error?e.message:'FIT-Auswertung nicht verfügbar.'})}).finally(()=>{if(current)setFitLoading(false)})
  return()=>{current=false;controller.abort()}
 },[paceMode,coachSnapshot,coachPaceAllowed,today])
 function resetPace(){setPaceMode('group');setAnchorIndex(-1);setOwnPace('');setJogPace('');setRangeOffset('');setTerrainOffset('')}
 const [busy,setBusy]=useState(false)
 const [status,setStatus]=useState('')
 const [error,setError]=useState('')
 const [filter,setFilter]=useState('')
 const [showPhoto,setShowPhoto]=useState(false)
 const [detailLoading,setDetailLoading]=useState(false)
 const detailRef=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(detail)detailRef.current?.scrollIntoView({block:'nearest'})},[detail])
 const lock=useRef(false)
 const detailSeq=useRef(0)
 async function refresh(){
  try{const data=await request<{sources:Source[]}>({action:'orc_sources'});setSources(data.sources);setSourcesReady(true)}catch(e){setError(e instanceof Error?e.message:'Bibliothek nicht geladen.')}
 }
 useEffect(()=>{void refresh()},[])
 async function importZip(file:File){
  if(lock.current||disabled)return
  lock.current=true;setBusy(true);setError('');setStatus('Prüfe alle Trainings und Originalbilder …')
  try{
   const {manifest,rows}=await readOrcZip(file)
   if(rows.length!==27&& !window.confirm(rows.length+' unabhängige Vorlagen importieren?')){setStatus('Import abgebrochen.');return}
   for(let i=0;i<rows.length;i++){
    const entry=manifest.entries[i],row=rows[i]
    if(entry.id!==row.archiveRow.id)throw Error('Vorlagen-ID stimmt nicht überein.')
    const result=await request<{saved:boolean;id:string}>({action:'orc_import',entry,image:encodeOrcImage(row.image.bytes)})
    if(!result.saved||result.id!==entry.id)throw Error('Import nicht bestätigt.')
    setStatus((i+1)+' / '+rows.length+' Vorlagen einschließlich Originalbild gespeichert')
   }
   setStatus(rows.length+' Vorlagen gespeichert. Keine automatische Trainingsfreigabe.')
  }catch(e){setError((e instanceof Error?e.message:'Import fehlgeschlagen')+' Bereits gespeicherte Vorlagen bleiben erhalten. Dasselbe Paket kann erneut importiert werden.')}
  finally{lock.current=false;setBusy(false);await refresh()}
 }
 async function select(id:string){
  const seq=++detailSeq.current;setError('');setDetail(null);setShowPhoto(false);setGroup(0);setVariantId('');resetPace();setDetailLoading(true)
  try{const result=await request<Detail>({action:'orc_source_detail',id});if(seq===detailSeq.current){setGroup(Math.max(0,result.entry.workout.groups.findIndex(g=>g.name==='Wolf')));setDetail(result)}}catch(e){if(seq===detailSeq.current)setError(e instanceof Error?e.message:'Original nicht geladen.')}finally{if(seq===detailSeq.current)setDetailLoading(false)}
 }
 const items=unifiedLibraryItems(sources,entries)
 const current=detail?items.find(item=>item.source?.id===detail.entry.id):undefined
 const originalGroup=detail?.entry.workout.groups[group]
 const variants=detail&&originalGroup?[...orcRepeatVariants(detail.entry,originalGroup),...orcRecoveryVariants(detail.entry,originalGroup)]:[]
 const variant=variants.find(v=>v.id===variantId)
 const needsVariant=variants.length>0&&!variant
 const chosen=variant?.group??originalGroup
 const adaptationBlock=chosen?orcAdaptationBlock(chosen,detail?.entry.reviewRequired):null
 const floatOffset=detail&&chosen&&!needsVariant?exactOrcFloatOffset(detail.entry,chosen,!!variant):null
 const exactFloat=floatOffset!==null
 const floatRange=detail&&chosen&&!needsVariant?orcFloatRange(detail.entry,chosen):null
 const manualFloat=exactFloat||!!floatRange
 const terrain=detail&&chosen&&!needsVariant?orcTerrainReview(detail.entry,chosen):null
 const manualSpecial=manualFloat||!!terrain
 const anchors=chosen?.steps.map((step,index)=>({step,index})).filter(({step})=>step.kind==='run'&&step.paceSecondsPerKm!==null)||[]
 const effectiveAnchor=anchors.some(a=>a.index===anchorIndex)?anchorIndex:(anchors[0]?.index??-1)
 const jogAvailable=chosen?.steps.some(s=>s.kind==='recovery'&&!isDrinkBreak(s)&&!isOrcFloatStep(s)&&s.distanceMeters!==null&&s.durationSeconds===null)??false
 const evidence=fitEvidence?.snapshot===coachSnapshot&&fitEvidence?.today===today?fitEvidence:null
 const advice=!adaptationBlock&&paceMode==='coach'&&chosen&&coachSnapshot&&today&&coachPaceAllowed&&evidence&&!evidence.error?recommendOrcPace({group:chosen,anchorIndex:effectiveAnchor,today,qualityAllowed:true,boards:coachSnapshot.boards,plans:coachSnapshot.plans.entries,reviews:evidence.reviews,templateEvidence:history.data?.coachEvidence}):null
 const targetPace=paceMode==='coach'?advice?.pace??null:paceMode==='own'?parsePace(ownPace):terrain?chosen?.steps[terrain.thresholdIndex]?.paceSecondsPerKm??null:floatRange?chosen?.steps[0]?.paceSecondsPerKm??null:null
 const personal=paceMode!=='group'&&chosen?(paceMode==='own'&&floatRange&&detail?individualOrcFloatRangeGroup(detail.entry,chosen,targetPace,rangeOffset?Number(rangeOffset):null):paceMode==='own'&&exactFloat&&detail?individualOrcFloatGroup(detail.entry,chosen,targetPace,!!variant):adaptationBlock?{group:null,error:adaptationBlock}:jogPace.trim()&&parsePace(jogPace)===null?{group:null,error:'Bitte gültiges Trabtempo eingeben.'}:individualOrcGroup(chosen,effectiveAnchor,targetPace,parsePace(jogPace))):null
 const terrainCopy=terrain&&chosen&&detail&&paceMode!=='coach'?individualOrcTerrainGroup(detail.entry,chosen,targetPace,terrain.adjustment===0?0:terrainOffset===''?null:Number(terrainOffset)):null
 const groupRangeCopy=paceMode==='group'&&floatRange&&detail&&chosen?individualOrcFloatRangeGroup(detail.entry,chosen,targetPace,rangeOffset===''?null:Number(rangeOffset)):null
 const displayed=terrain?terrainCopy?.group:groupRangeCopy?groupRangeCopy.group:paceMode!=='group'?personal?.group:chosen
 const comments=numberedStepComments(displayed?.steps||[])
 const structure=displayed?summarizeWorkoutDisplayStructure(displayed,detail?.entry.workout.title,true):null
 function reviewSelected(){
  if(!detail||!displayed||disabled||busy||needsVariant)return
  const workout=structuredClone(detail.entry.workout)
  let sourceNotes=detail.entry.sourceNotes
  if(variant){
   workout.groups[group]=structuredClone(variant.group)
   sourceNotes+='\nAusgewählte Trainingsvariante: '+variant.label+'. Originalhinweise und Pausen vor Freigabe prüfen.'
  }
  if(groupRangeCopy){
   workout.groups[group]=structuredClone(displayed)
   sourceNotes+='\nFloat-Zielbereich laut Original; gewählter Zwischenwert für Split-Anzeige. Vollständigen Bereich exportieren.'
  }
  if(terrain){
   workout.groups[group]=structuredClone(displayed)
   sourceNotes+='\nBergauf nach Belastung; originale Zielzeiten nur Richtwerte. Schwellenabschnitt '+formatPace(displayed.steps[terrain.thresholdIndex].paceSecondsPerKm)+' min/km. Geländeaufschlag '+(terrain.adjustment===0?0:Number(terrainOffset))+' s/km ausdrücklich gewählt. Original und örtlichen Rückweg prüfen.'
  }
  if(paceMode!=='group'&&!terrain){
   const label=paceMode==='coach'?'Coach-Pace':'Eigene Pace'
   workout.groups[group]={...structuredClone(displayed),name:label+' · '+formatPace(targetPace)}
   if(paceMode==='own'&&floatRange)sourceNotes+='\nFloat-Bereich +20–25 s/km; ausdrücklich gewählt +'+rangeOffset+' s/km. Manuell gegen Original prüfen.'
   if(paceMode==='own'&&exactFloat)sourceNotes+='\nFloat-Pace = Belastungs-Pace + '+floatOffset+' s/km. Manuell gegen Original prüfen.'
   sourceNotes+='\n'+label+' auf Basis der Gruppe '+chosen?.name+'. Trainerhinweise und Zeiten vor Freigabe prüfen.'+(paceMode==='coach'?' Vergleichbare FIT-Einheiten: '+(advice?.dates||[]).join(', ')+'.':' Keine automatische Empfehlung.')
  }
  if(!originalGroup)return
  onReview(workout,detail.entry.sourceImageSha256,group,detail.entry.reviewRequired||!!variant||!!terrain||!!groupRangeCopy||(paceMode==='own'&&manualFloat),sourceNotes,'data:'+detail.image_content_type+';base64,'+detail.image_base64,detail.entry.id,originalGroup.name)
 }
 return <section className="wa-orc-library" aria-label="Private ORC-Originalbibliothek">
  <div className="wa-list-header"><strong>Alle Trainings</strong><span>{sourcesReady&&!loading?items.length+' Vorlagen':'Lade …'}</span></div>

  {status&&<p role="status" className="wa-success">{status}</p>}
  {error&&<p role="alert" className="wa-error">{error}</p>}
  {!detail&&<label className="wa-search">Bibliothek durchsuchen<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Name, Gruppe, Trainer …"/></label>}
  {detailLoading&&<p role="status">Training wird geladen …</p>}
  {!detail&&<div className="wa-orc-list">{items.filter(item=>libraryItemMatches(item,filter)).map(item=>item.source?
   <button type="button" key={item.key} disabled={busy||disabled||detailLoading} onClick={()=>void select(item.source!.id)}><span className="p10-library-symbol" aria-hidden="true"><Icon name="activity"/></span><span className="p10-library-card-title">{item.source.title}</span><small>{item.versions.some(r=>isReviewedPhotoOf(item.source,r))?'Geprüft · '+item.versions.find(r=>isReviewedPhotoOf(item.source,r))!.workout.groups.length+' Gruppen':item.source.review_required?'Prüfung offen':'Auswählen'} <Icon name="arrow-up-right"/></small></button>:
   <button type="button" key={item.key} disabled={busy||disabled||detailLoading} onClick={()=>onSelectRecord(item.versions[0])}><span className="p10-library-symbol" aria-hidden="true"><Icon name="clipboard-list"/></span><span className="p10-library-card-title">{item.versions[0].title}</span><small>Geprüft · {item.versions[0].workout.groups.length} Gruppen <Icon name="arrow-up-right"/></small></button>
  )}</div>}
  {!detail&&!loading&&sourcesReady&&items.filter(item=>libraryItemMatches(item,filter)).length===0&&<p className="wa-hint">Keine passende Vorlage in der Bibliothek.</p>}
  {!detail&&hasMore&&<button type="button" className="wa-load-more" disabled={loading||busy} onClick={onLoadMore}>{loading?'Lade …':'Weitere 100 Vorlagen laden'}</button>}
  <details className="wa-zip-management"><summary>ZIP-Import verwalten</summary>
  <p className="wa-hint">Originale bleiben unverändert. Ein erneuter Import erzeugt keine Duplikate.</p>
  <label className="wa-import-label wa-import-free">{busy?'Import läuft …':'ORC-ZIP importieren'}<input type="file" accept=".zip,application/zip" disabled={busy||disabled} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void importZip(f)}}/></label>
  </details>
  {detail&&chosen&&<div className="wa-orc-detail" ref={detailRef}>
   <button type="button" onClick={()=>{detailSeq.current++;setDetail(null)}}>‹ Zurück zur Trainingsauswahl</button>
   <h4>{detail.entry.workout.title}</h4>
   <p>{current?.versions.some(r=>isReviewedPhotoOf(current.source,r))?'Original und geprüfte Vorlage gehören zusammen. Wähle die geprüfte Fassung unten oder prüfe eine individuelle Variante.':detail.entry.reviewRequired?'Prüfung erforderlich – noch nicht für automatische Planung freigegeben.':'Originalvorlage – Gruppe auswählen und für den Kalendertag übernehmen.'}</p>
   <p>{detail.entry.sourceNotes}</p>
   <WorkoutTemplateHistory {...history} identity={detail.entry.id}/>
   <button type="button" aria-expanded={showPhoto} onClick={()=>setShowPhoto(v=>!v)}>{showPhoto?'Originalbild ausblenden':'Originalbild anzeigen'}</button>
   {showPhoto&&(detail.image_base64&&['image/jpeg','image/png','image/webp'].includes(detail.image_content_type)?<WorkoutOriginalImage key={detail.entry.id} src={'data:'+detail.image_content_type+';base64,'+detail.image_base64}/>:<p role="status">Kein Originalbild verfügbar.</p>)}
   <label>Gruppe<select aria-label="Trainingsgruppe" value={group} onChange={e=>{setGroup(Number(e.target.value));setVariantId('');resetPace()}}>{detail.entry.workout.groups.map((g,i)=><option key={i} value={i}>{g.name}</option>)}</select></label>
   {!!variants.length&&<label>Trainingsvariante<select aria-label="Trainingsvariante" value={variantId} onChange={e=>{setVariantId(e.target.value);resetPace()}}>
    <option value="">Bitte Trainingsvariante auswählen</option>
    {variants.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
   </select></label>}
   {needsVariant&&<p className="wa-hint" role="status">Die Vorschau zeigt zunächst die gespeicherte Originalstruktur. Bitte die Wiederholungs- oder Pausenvariante ausdrücklich auswählen.</p>}
   {variant&&<p className="wa-hint">Ausgewählt: {variant.label}. Die Originalvorlage und der Prüfstatus bleiben unverändert.</p>}
   <label>Tempo auswählen<select aria-label="Tempo auswählen" value={paceMode} onChange={e=>{setPaceMode(e.target.value==='coach'?'coach':e.target.value==='own'?'own':'group');setAnchorIndex(-1);setOwnPace('');setJogPace('');setRangeOffset('');setTerrainOffset('')}}>
    <option value="group">Originale Gruppen-Pace</option><option value="own" disabled={needsVariant||!!adaptationBlock&&!manualSpecial}>Eigene Pace</option><option value="coach" disabled={!!adaptationBlock}>Coach-Pace (persönlich)</option>
   </select></label>
   {adaptationBlock&&<p className="wa-hint" role="status">{terrain?'Bergauf nach Belastung statt flacher Pace. Schwellenabschnitt separat; Originalprüfung erforderlich.':manualFloat?'Eigene Float-Pace nach Originalvorgabe möglich. Coach-Automatik bleibt gesperrt; Originalprüfung erforderlich.':adaptationBlock}</p>}
   {terrain&&<div className="wa-hint"><strong>Bergintervalle · {terrain.hillCount} Wiederholungen</strong><p>Die Berg-Zielzeit bleibt ein Richtwert. Bergauf nach Belastung laufen; bergab locker zurück. Nur der Schwellenabschnitt erhält ein Pace-Ziel.</p>
    {paceMode==='own'&&<label>Eigene Schwellenpace (min/km)<input value={ownPace} placeholder="z. B. 5:30" onChange={e=>setOwnPace(e.target.value)}/></label>}
    {terrain.adjustment>0&&<label>Gelände / Vorermüdung<select aria-label="Gelände-Anpassung" value={terrainOffset} onChange={e=>setTerrainOffset(e.target.value)}><option value="">Bitte ausdrücklich wählen</option><option value="0">Kein Aufschlag</option><option value="5">+5 s/km laut Trainerhinweis</option></select></label>}
    {terrainCopy?.error&&<p role="status">{terrainCopy.error}</p>}
   </div>}
   {paceMode==='group'&&floatRange&&<label>Float-Abstand zur Belastungs-Pace<select aria-label="Float-Abstand" value={rangeOffset} onChange={e=>setRangeOffset(e.target.value)}><option value="">Bitte ausdrücklich wählen</option>{Array.from({length:floatRange.max-floatRange.min+1},(_,i)=>floatRange.min+i).map(v=><option key={v} value={v}>+{v} s/km</option>)}</select><small>Zwischenwert für Split-Anzeige; der gesamte Trainer-Tempobereich wird exportiert.</small></label>}
   {!terrain&&paceMode!=='group'&&(!adaptationBlock||(paceMode==='own'&&manualFloat))&&<>
    <label>Referenzintervall<select aria-label="Referenzintervall" value={effectiveAnchor} onChange={e=>setAnchorIndex(Number(e.target.value))}>
     {anchors.length===0&&<option value={-1}>Keine eindeutige Pace vorhanden</option>}
     {anchors.map(({step,index})=><option key={index} value={index}>{'L'+chosen.steps.slice(0,index+1).filter(s=>s.kind==='run').length+' · '+formatPace(step.paceSecondsPerKm)+' min/km'}</option>)}
    </select></label>
    {paceMode==='own'?<label>Eigene Belastungs-Pace (min/km)<input value={ownPace} placeholder="z. B. 5:30" onChange={e=>setOwnPace(e.target.value)}/></label>:<div role="status" className="wa-hint">
     <strong>{advice?.pace!==null&&advice?.pace!==undefined?formatPace(advice.pace)+' min/km · Coach-Pace':'Noch keine Coach-Pace'}</strong>
     <p>{!coachPaceAllowed?'Der Coach sieht für diesen Tag keinen ausreichend abgesicherten Qualitätsreiz.':fitLoading||!evidence?'Vergleichbare FIT-Intervalle werden geprüft …':evidence.error||advice?.reason||'Keine ausreichenden Daten.'}</p>
     {!!advice?.dates.length&&<small>Vergleichbare Einheiten: {advice.dates.map(d=>d.split('-').reverse().join('.')).join(', ')}</small>}
    </div>}
    {floatRange&&<label>Float-Abstand zur Belastungs-Pace<select aria-label="Float-Abstand" value={rangeOffset} onChange={e=>setRangeOffset(e.target.value)}><option value="">Bitte ausdrücklich wählen</option>{Array.from({length:floatRange.max-floatRange.min+1},(_,i)=>floatRange.min+i).map(v=><option key={v} value={v}>+{v} s/km</option>)}</select><small>Vorgabe: +{floatRange.min} bis +{floatRange.max} s/km. Zwischenwert für Split-Anzeige; der gesamte Trainer-Tempobereich wird exportiert.</small></label>}
    {exactFloat&&<p className="wa-hint">Float-Tempo: Belastungs-Pace + {floatOffset} s/km. Keine separate Trab-Pace.</p>}
    {jogAvailable&&!manualFloat&&<label>Eigene Trab-Pace (optional)<input value={jogPace} placeholder="Original beibehalten" onChange={e=>setJogPace(e.target.value)}/></label>}
    <p className="wa-hint">Tempoabstände der Belastungen bleiben erhalten. Feste Zeiten, Distanzen und Trinkpausen werden nicht verändert. Trainerhinweise vor Freigabe prüfen.</p>
    {personal?.error&&(paceMode==='own'||targetPace!==null)&&<p className="wa-hint" role="status">{personal.error}</p>}
   </>}
   <button type="button" className="wa-library-select" disabled={disabled||busy||!displayed||needsVariant} onClick={reviewSelected}> {paceMode==='coach'?'Coach-Pace':paceMode==='own'?'Eigene Pace':chosen.name} prüfen &amp; für {date.split('-').reverse().join('.')} übernehmen ›</button>
   <p>Einlaufen: {detail.entry.workout.warmup.distanceMeters??'–'} m{detail.entry.workout.warmup.durationSeconds!==null?' · '+detail.entry.workout.warmup.durationSeconds+' s':''} · {detail.entry.workout.warmup.notes}</p>
   <p>{chosen.notes}</p>
   {structure&&<div className="wa-hint"><strong>{structure.structure}</strong><p>{structure.counts.jog??0} Trabpausen · {structure.counts.drink??0} Trinkpausen · {structure.counts.float??0} Float-Pausen · {(structure.counts['set-active']??0)+(structure.counts['set-passive']??0)+(structure.counts['set-unknown']??0)} Serienpausen</p>{structure.warning&&<p role="status">{structure.warning}</p>}</div>}
   <details className="wr-step-details" open><summary>Alle Soll-Schritte ({displayed?.steps.length??0})</summary><ol>{(displayed?.steps||[]).map((s,i)=><li key={i}>{s.kind==='run'&&/^Bergauf/.test(s.notes)?'Bergauf · nach Belastung':roleLabel(structure?.roles[i]??workoutStepRole(s))} · {s.distanceMeters===null?'':s.distanceMeters+' m'} {s.durationSeconds===null?'':s.durationSeconds+' s'} {s.paceSecondsPerKm===null?'':formatPace(s.paceSecondsPerKm)+'/km'}<small>{comments[i]}{s.notes?' · '+s.notes:''}</small></li>)}</ol></details>
   <p>Auslaufen: {detail.entry.workout.cooldown.distanceMeters??'–'} m{detail.entry.workout.cooldown.durationSeconds!==null?' · '+detail.entry.workout.cooldown.durationSeconds+' s':''} · {detail.entry.workout.cooldown.notes}</p>
   <p>Deine Auswahl gilt nur für den gewählten Kalendertag. Das Original bleibt unverändert; es wird keine weitere Vorlage angelegt.</p>
   {!!current?.versions.length&&<details className="wa-zip-management"><summary>Bereits gespeicherte Versionen ({current.versions.length})</summary>
    <p className="wa-hint">Geprüfte Fassungen und historische Ableitungen bleiben hier einzeln nutzbar. Eine Zuordnung älterer Ableitungen setzt einen eindeutigen Bild-Hash und passenden Titel voraus. Originalbild, Referenzen und Sollvorgaben bleiben unverändert.</p>
    {current.versions.map(record=><button type="button" key={record.id} disabled={disabled||busy} onClick={()=>onSelectRecord(record)}><span>{record.workout.groups.map(g=>g.name).join(', ')}</span><small>{record.created_at.slice(0,10)} ›</small></button>)}
   </details>}
  </div>}
 </section>
}
