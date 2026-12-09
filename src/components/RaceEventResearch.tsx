import {useCallback,useEffect,useRef,useState} from 'react'
import {komootEmbedFromTour} from '../lib/komootEmbed.mjs'
import {VenueAutocomplete} from './VenueAutocomplete'
import type {VenueSuggestion} from './VenueAutocomplete'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import '../styles/race-event-research.css'

type Field='eventName'|'eventDate'|'startTime'|'endTime'|'venue'|'venueAddress'|'city'|
 'officialLoopKm'|'maximumDistanceKm'|'routeNotes'|'routeUrl'|'gpxUrl'|'logoUrl'|'courseType'|'finishVenue'|'finishCity'|'finishAddress'
type Details=Record<Field,string|number|null>
type Evidence={field:string;url:string;evidence:string}
type ScanResult={
 sourceUrl:string;details:Details;sources:Evidence[];missing:string[];
 discoveredPages:string[];warnings:string[];needsReview:boolean;saved:boolean;
 routeMetadataStatus:string;addressResolution?:string
}
type SavedResearch={id:string;event_url:string;event_title:string;race_date:string;
 details:Details;evidence:Evidence[];reviewed_at:string}
type ArchiveEvent={id:string;canonical_url:string;event_name:string;
 template_details:Details;evidence:Evidence[];last_race_date:string|null;updated_at:string}
type Target={id:string;raceDate:string;raceName:string;raceLocation:string}
type GoalStatus={goal:{raceDate:string;raceName:string;raceLocation:string};saved:SavedResearch[];archive:ArchiveEvent[];targets?:Target[]}
const labels:Record<Field,string>={
 eventName:'Veranstaltung',eventDate:'Veranstaltungsdatum',
 startTime:'Frühester Start',endTime:'Zielschluss',
 venue:'Start-/Zielbereich',venueAddress:'Adresse',
 city:'Veranstaltungsstadt',courseType:'Streckentyp',finishVenue:'Zielbereich',finishCity:'Zielstadt',finishAddress:'Zieladresse',
 officialLoopKm:'Offizielle Rundendistanz (km)',
 maximumDistanceKm:'Offiziell maximal mögliche Distanz (km)',
 routeNotes:'Streckenbeschreibung',routeUrl:'Karten-/Komoot-Link',
 gpxUrl:'Öffentlicher GPX-Link',logoUrl:'Offizielles Logo (Bild-URL)'
}
const fields=Object.keys(labels) as Field[]
type DraftSnapshot={url:string;scan:ScanResult|null;details:Details|null;edited:string[];fromArchive:string|null;selectedSources:Evidence[];addressInput:string;finishAddressInput:string;routeEdit:boolean;personalDistance:string;preparationMode:string}
const draftKey=(ownerId:string)=>'garmin-ai:race-scout:explicit-draft:v2:'+encodeURIComponent(garminSupabaseUrl)+'|'+encodeURIComponent(ownerId)
function readSavedDraft(key:string):DraftSnapshot|null{
 try{
  const raw=sessionStorage.getItem(key);if(!raw||raw.length>110000)return null
  const value=JSON.parse(raw) as DraftSnapshot
  if(typeof value.url!=='string'||!value.url.trim()||!Array.isArray(value.edited)||!Array.isArray(value.selectedSources))return null
  if(value.scan&&(!value.details||!Array.isArray(value.scan.sources)||!Array.isArray(value.scan.warnings)||!Array.isArray(value.scan.discoveredPages)||!Array.isArray(value.scan.missing)))return null
  return value
 }catch{return null}
}
async function request(body?:Record<string,unknown>,onOwner?:(id:string)=>void):Promise<Record<string,unknown>>{
 if(!garminSupabase)throw Error('Bitte erst anmelden.')
 const {data:{session}}=await garminSupabase.auth.getSession()
 if(!session)throw Error('Bitte erst anmelden.')
 const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-race-research?portfolio=1',{
  method:body?'POST':'GET',cache:'no-store',
  headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,
   ...(body?{'content-type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
 })
 const json=await response.json().catch(()=>({})) as Record<string,unknown>
 if(!response.ok)throw Error(String(json.error||'Race-Recherche nicht erreichbar (HTTP '+response.status+')'))
 onOwner?.(session.user.id)
 return json
}
function formatField(field:Field,value:string|number|null){
 if(value===null||value==='')return 'Nicht gefunden'
 if(field==='eventDate')return String(value).split('-').reverse().join('.')
 if(field==='startTime'||field==='endTime')return String(value)+' Uhr'
 if(field==='officialLoopKm'||field==='maximumDistanceKm')
  return Number(value).toLocaleString('de-DE',{maximumFractionDigits:2})+' km'
 return String(value)
}
export function RaceEventResearch({active,refreshKey=0,onLogoChange,onEventSaved,onEventCityChange,onCourseChange}:{
 active:boolean;refreshKey?:number;onLogoChange?:(url:string|null)=>void;onEventSaved?:()=>void;
 onEventCityChange?:(city:string|null)=>void;
 onCourseChange?:(course:{courseType:string|null;finishCity:string|null}|null)=>void
}){
 const [goal,setGoal]=useState<GoalStatus['goal']|null>(null)
 const [targets,setTargets]=useState<Target[]>([])
 const [targetId,setTargetId]=useState('')
 const [personalDistance,setPersonalDistance]=useState('')
 const [preparationMode,setPreparationMode]=useState('participation')
 const [url,setUrl]=useState('')
 const [scan,setScan]=useState<ScanResult|null>(null)
 const [details,setDetails]=useState<Details|null>(null)
 const [edited,setEdited]=useState<string[]>([])
 const [saved,setSaved]=useState<SavedResearch[]>([])
 const [archive,setArchive]=useState<ArchiveEvent[]>([])
 const [fromArchive,setFromArchive]=useState<string|null>(null)
 const [selectedSources,setSelectedSources]=useState<Evidence[]>([])
 const [routeEdit,setRouteEdit]=useState(false)
 const [addressInput,setAddressInput]=useState('')
 const [routeEditing,setRouteEditing]=useState<string|null>(null)
 const [routeDraft,setRouteDraft]=useState('')
 const [busy,setBusy]=useState<'scan'|'save'|null>(null)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [finishAddressInput,setFinishAddressInput]=useState('')
 const loadedRefreshKey=useRef<number|null>(null)
 const draftScope=useRef<string|null>(null)
 const [scope,setScope]=useState<string|null>(null)
 const [pendingDraft,setPendingDraft]=useState<DraftSnapshot|null>(null)
 useEffect(()=>{
  // Switching between app sections must not re-fetch and overwrite the scout.
  if(!active||loadedRefreshKey.current===refreshKey)return
  let mounted=true
  // Archives are explicit templates, never defaults for a new event.
  setError('')
  void request(undefined,ownerId=>{
   if(!mounted)return
   const key=draftKey(ownerId)
   if(draftScope.current!==key){
    draftScope.current=key;setScope(key);setPendingDraft(readSavedDraft(key))
   }
  }).then(value=>{
   if(!mounted)return
   const result=value as unknown as GoalStatus
   result.saved=(result.saved||[]).filter(x=>!x.event_url.includes('/GARMIN_AI/challenge/'))
   loadedRefreshKey.current=refreshKey
   setGoal(result.goal)
   setTargets(result.targets||(result.goal.raceDate?[{id:'primary',...result.goal}]:[]))
   setSaved(result.saved||[])
   setArchive(result.archive||[])
   const matchingSaved=(result.saved||[]).find(x=>x.race_date===result.goal.raceDate&&((x.details as Details&{goalName?:string}).goalName? (x.details as Details&{goalName?:string}).goalName===result.goal.raceName:true))
   onEventCityChange?.(typeof matchingSaved?.details?.city==='string'?matchingSaved.details.city:null)
   onCourseChange?.(matchingSaved?{
    courseType:String(matchingSaved.details.courseType||'')||null,
    finishCity:typeof matchingSaved.details.finishCity==='string'?matchingSaved.details.finishCity:null
   }:null)
   const matchingArchive=(result.archive||[]).find(x=>x.canonical_url===matchingSaved?.event_url)
   onLogoChange?.(String(matchingSaved?.details?.logoUrl||matchingArchive?.template_details?.logoUrl||'')||null)
  }).catch(e=>{if(mounted)setError(e instanceof Error?e.message:'Daten nicht abrufbar')})
  return ()=>{mounted=false}
 },[active,refreshKey])
 // Persist only active, unsaved input. Loading a pending snapshot does not populate any field.
 useEffect(()=>{
  if(!scope||!url.trim())return
  const snapshot:DraftSnapshot={url,scan,details,edited,fromArchive,selectedSources,addressInput,finishAddressInput,routeEdit,personalDistance,preparationMode}
  try{const raw=JSON.stringify(snapshot);if(raw.length<110000)sessionStorage.setItem(scope,raw)}catch{}
 },[scope,url,scan,details,edited,fromArchive,selectedSources,addressInput,finishAddressInput,routeEdit,personalDistance,preparationMode])
 function resumeDraft(){
  if(!pendingDraft||busy)return
  const draft=pendingDraft;setPendingDraft(null)
  setUrl(draft.url);setScan(draft.scan);setDetails(draft.details);setEdited(draft.edited)
  setFromArchive(draft.fromArchive);setSelectedSources(draft.selectedSources)
  setAddressInput(draft.addressInput||'');setFinishAddressInput(draft.finishAddressInput||'');setRouteEdit(draft.routeEdit===true)
  setTargetId('');setPersonalDistance(draft.personalDistance||'');setPreparationMode(draft.preparationMode||'participation')
  setNotice('Ungespeicherten Entwurf übernommen. Zielzuordnung vor dem Speichern erneut auswählen.')
 }
 function resetDraft(keepNotice=false){
  if(scope)try{sessionStorage.removeItem(scope)}catch{}
  setPendingDraft(null)
  setUrl('');setScan(null);setDetails(null);setEdited([]);setFromArchive(null);setSelectedSources([])
  setAddressInput('');setFinishAddressInput('');setRouteDraft('');setRouteEditing(null);setRouteEdit(false)
  setTargetId('');setPersonalDistance('');setPreparationMode('participation');setError('')
  if(!keepNotice)setNotice('')
 }
 async function runScan(){
  if(!goal||busy)return
  setBusy('scan');setError('');setNotice('');setScan(null);setDetails(null);setEdited([]);setFromArchive(null);setSelectedSources([]);setAddressInput('');setFinishAddressInput('');setTargetId('');setPersonalDistance('');setRouteEdit(false)
  try{
   const result=await request({action:'scan',raceDate:goal.raceDate,url,independent:true}) as unknown as ScanResult
   setTargetId('');setPersonalDistance('');setPreparationMode('participation');
   setScan(result);setDetails(result.details);setAddressInput(String(result.details.venueAddress||''))
   setFinishAddressInput(String(result.details.finishAddress||''))
   setFromArchive(null);setSelectedSources([]);setRouteEdit(false)
   setUrl(result.sourceUrl)
  }catch(e){setError(e instanceof Error?e.message:'Website konnte nicht überprüft werden.')}
  finally{setBusy(null)}
 }
 function update(field:Field,value:string){
  if(!details)return
  const parsed=field==='officialLoopKm'||field==='maximumDistanceKm'?
   (value===''?null:Number(value.replace(',','.'))):value===''?null:value
  setDetails({...details,[field]:parsed,
   ...(field==='courseType'&&parsed!=='point_to_point'?{finishVenue:null,finishCity:null,finishAddress:null}:{})})
  setSelectedSources(old=>old.filter(s=>s.field!==field))
  if(field==='eventDate')setTargetId('')
  if(field==='courseType'&&parsed!=='point_to_point')setFinishAddressInput('')
  if(field==='venueAddress')setAddressInput(value)
  if(field==='finishAddress')setFinishAddressInput(value)
  setEdited(prev=>prev.includes(field)?prev:[...prev,field])
 }
 async function save(){
  if(!goal||!scan||!details||busy)return
  setBusy('save');setError('');setNotice('')
  try{
   const sources=[...scan.sources.filter(s=>!edited.includes(s.field)),...selectedSources]
   const selected=targets.find(x=>x.id===targetId)
   const defaultTarget=targets.find(x=>x.id==='primary'&&x.raceDate===details.eventDate&&(!details.eventName||String(details.eventName).toLocaleLowerCase('de-DE')===x.raceName.toLocaleLowerCase('de-DE')))
   const target=selected||(!targetId?defaultTarget:null)
   const creating=targetId==='new'
   if(!creating&&!target)throw Error('Bitte ein passendes Ziel auswählen oder als weiteres Ziel anlegen.')
   if(creating&&(!personalDistance||!Number.isFinite(Number(personalDistance))||Number(personalDistance)<0.1||Number(personalDistance)>500))throw Error('Bitte deine persönliche Laufdistanz eintragen.')
   const result=await request({action:creating?'save_new_goal':'save',confirm:true,raceDate:target?.raceDate||goal.raceDate,
    ...(target?{targetGoalId:target.id}:{}),...(creating?{distanceKm:Number(personalDistance),preparationMode}:{}),sourceUrl:scan.sourceUrl,details,sources})
   if(result.saved!==true)throw Error('Die Speicherung wurde nicht bestätigt.')
   const record=result.record as SavedResearch
   setSaved(old=>[record,...old.filter(x=>x.id!==record.id)])
   if(result.archive){
    const item=result.archive as ArchiveEvent
    setArchive(old=>[item,...old.filter(x=>x.id!==item.id)])
   }
   if(target?.id==='primary'){
   onLogoChange?.(typeof record.details?.logoUrl==='string'?record.details.logoUrl:null)
   onEventCityChange?.(typeof record.details?.city==='string'?record.details.city:null)
   onCourseChange?.({courseType:String(record.details?.courseType||'')||null,
    finishCity:typeof record.details?.finishCity==='string'?record.details.finishCity:null})
   }
   onEventSaved?.()
   setNotice(result.archiveSaved===false?
    'Austragung gespeichert; Archiv konnte nicht aktualisiert werden. Bitte später erneut speichern.':
    result.goalCreated===true?'Weiteres Ziel und Veranstaltung gespeichert. Dein Hauptziel bleibt unverändert.':
    'Veranstaltung und ihre Strecke im Archiv gespeichert. Dein persönliches Trainingsziel bleibt unverändert.')
   resetDraft(true)
  }catch(e){setError(e instanceof Error?e.message:'Recherche konnte nicht gespeichert werden.')}
  finally{setBusy(null)}
 }
 async function saveRouteLink(item:SavedResearch){
  if(!goal||busy)return
  const route=komootEmbedFromTour(routeDraft)
  if(!route){setError('Bitte einen gültigen Komoot-Tour-Link verwenden.');return}
  setBusy('save');setError('');setNotice('')
  try{
   const result=await request({action:'save_route',confirm:true,recordId:item.id,routeUrl:routeDraft.trim()})
   if(result.saved!==true||!result.record)throw Error('Streckenlink wurde nicht bestätigt.')
   const record=result.record as SavedResearch
   setSaved(old=>[record,...old.filter(x=>x.id!==record.id)])
   if(result.archive){
    const archived=result.archive as ArchiveEvent
    setArchive(old=>[archived,...old.filter(x=>x.id!==archived.id)])
   }
   setRouteEditing(null);setRouteDraft('')
   setNotice(result.archiveSaved===false?
    'Komoot-Link für dieses Jahr gespeichert. Archivvorlage konnte nicht aktualisiert werden.':
    'Komoot-Link mit dieser Austragung und der Archivvorlage verknüpft. Frühere Rennen bleiben unverändert.')
   onEventSaved?.()
  }catch(e){setError(e instanceof Error?e.message:'Streckenlink nicht gespeichert.')}
  finally{setBusy(null)}
 }
 const suggest=useCallback(async(query:string,city:string):Promise<VenueSuggestion[]>=>{
  const data=await request({action:'suggest_venues',raceDate:goal?.raceDate,query,city})
  return (Array.isArray(data.suggestions)?data.suggestions:[]) as VenueSuggestion[]
 },[goal?.raceDate])
 function pickVenue(item:VenueSuggestion){
  if(!details)return
  const address=item.address,keepVenue=item.kind==='street'||item.kind==='address'
  setDetails({...details,venue:keepVenue?details.venue:item.name,city:item.city,venueAddress:address})
  setAddressInput(address||item.name)
  const changed:Field[]=keepVenue?['city','venueAddress']:['venue','city','venueAddress']
  setEdited(old=>[...new Set([...old,...changed])])
  const sources:Evidence[]=[
   ...(keepVenue?[]:[{field:'venue',url:item.source,evidence:'Aus Ortsauswahl: '+item.name}]),
   {field:'city',url:item.source,evidence:'Aus Ortsauswahl: '+item.city},
   ...(address?[{field:'venueAddress',url:item.source,evidence:'Ortsauswahl: '+address}]:[])
  ]
  setSelectedSources(old=>[...old.filter(s=>!changed.includes(s.field as Field)),...sources])
  setNotice(item.hasFullAddress?'Adresse aus Ortsauswahl übernommen.':address?'Straße übernommen. Hausnummer bei Bedarf ergänzen.':'Ort gefunden – genaue Straße und Hausnummer fehlen beim Kartendienst.')
 }
 function pickFinish(item:VenueSuggestion){
  if(!details)return
  const keepVenue=item.kind==='street'||item.kind==='address'
  setDetails({...details,finishVenue:keepVenue?details.finishVenue:item.name,finishCity:item.city,finishAddress:item.address})
  setFinishAddressInput(item.address||item.name)
  const changed:Field[]=keepVenue?['finishCity','finishAddress']:['finishVenue','finishCity','finishAddress']
  setEdited(old=>[...new Set([...old,...changed])])
  setSelectedSources(old=>[...old.filter(s=>!changed.includes(s.field as Field)),
   ...(keepVenue?[]:[{field:'finishVenue',url:item.source,evidence:'Aus Ortsauswahl: '+item.name}]),
   {field:'finishCity',url:item.source,evidence:'Aus Ortsauswahl: '+item.city},
   ...(item.address?[{field:'finishAddress',url:item.source,evidence:'Aus Ortsauswahl: '+item.address}]:[])])
 }
 function useArchived(item:ArchiveEvent){
  if(!goal)return
  setPendingDraft(null)
  const reused={...item.template_details,eventDate:null,startTime:null,endTime:null} as Details
  setTargetId('');setPersonalDistance('');setPreparationMode('participation')
  const preserved=item.evidence.filter(x=>!['eventDate','startTime','endTime'].includes(x.field))
  setScan({sourceUrl:item.canonical_url,details:reused,sources:preserved,
   missing:[],discoveredPages:[],warnings:[
    'Archivdaten stammen aus einer früheren Austragung ('+(item.last_race_date||'Datum unbekannt')+
    '). Datum, Startzeit und Strecke für dieses Jahr bitte prüfen.'],
   saved:false,needsReview:true,routeMetadataStatus:'archive_route_not_reverified',
   addressResolution:'not_required'})
  setDetails(reused)
  setAddressInput(String(reused.venueAddress||''))
  setFinishAddressInput(String(reused.finishAddress||''))
  setSelectedSources([])
  setEdited(['eventDate','startTime','endTime'])
  setFromArchive(item.event_name)
  setRouteEdit(false)
  setUrl(item.canonical_url)
  setNotice('Aus Archiv übernommen. Die Strecke kann unverändert bleiben oder für diese Austragung geändert werden.')
  setError('')
 }
 if(!active)return null
 const chosen=scan&&details?details:null
 return <section className="rer-root" aria-label="Event-Webseite recherchieren und speichern">
  <div className="rer-head"><div>
   <span className="rer-kicker">GOALS / EVENT SCOUT</span>
   <h2>Veranstaltung automatisch recherchieren.</h2>
   <p>Nur die offizielle Webseite einfügen: Event Scout prüft diese und bis zu drei relevante Unterseiten.
    Alles Gefundene kannst du vor dem Speichern bearbeiten.</p>
  </div><span className="rer-flag">MIT QUELLEN</span></div>
  <div className="rer-archive">
   <div className="rer-archive-head"><div><span className="rer-kicker">WETTKAMPFARCHIV</span>
    <h3>Schon einmal gelaufen? Einfach übernehmen.</h3>
    <p>Veranstaltung, Strecke und Logo wiederverwenden. Datum und Startzeit für die neue Austragung prüfen.</p></div>
    <span className="rer-archive-count">{archive.length} Event{archive.length===1?'':'s'}</span>
   </div>
   {archive.length>0?<div className="rer-archive-cards">
    {archive.map(item=><article key={item.id}>
     {typeof item.template_details?.logoUrl==='string'&&
      <img src={item.template_details.logoUrl} alt={'Logo '+item.event_name}
       referrerPolicy="no-referrer" loading="lazy"/>}
     <div><strong>{item.event_name}</strong>
      <small>Zuletzt {item.last_race_date?item.last_race_date.split('-').reverse().join('.'): 'ohne Datum'}
       {item.template_details?.officialLoopKm?' · Runde '+item.template_details.officialLoopKm+' km':''}</small>
      <span>{item.template_details?.venue||item.template_details?.city||'Startort nicht hinterlegt'}</span></div>
     <button type="button" disabled={!goal||!!busy} onClick={()=>useArchived(item)}>
      Archivvorlage übernehmen
     </button>
    </article>)}
   </div>:<p className="rer-empty-archive">Noch kein archiviertes Event. Nach dem ersten bestätigten Speichern erscheint es hier – auch für die nächste Austragung.</p>}
  </div>
  <div className="rer-entry">
   <button type="button" className="rer-fresh" disabled={!!busy} onClick={()=>resetDraft()}>Neue Veranstaltung</button>
   {pendingDraft&&!url&&!scan&&<button type="button" className="rer-fresh" disabled={!!busy} onClick={resumeDraft}>Ungespeicherten Entwurf fortsetzen</button>}
   <label htmlFor="rer-url">Veranstalter-Webseite (HTTPS)</label>
   <div className="rer-url-row">
    <input type="url" id="rer-url" placeholder="https://www.mein-wettkampf.de/" value={url}
     onChange={e=>{setPendingDraft(null);setUrl(e.target.value)}} autoComplete="off" spellCheck={false}/>
    <button type="button" disabled={!!busy||!goal||!url.trim()} onClick={()=>void runScan()}>
     {busy==='scan'?'Prüfe Website …':'Website analysieren'}
    </button>
   </div>
   {goal?.raceDate?<p>Aktives Ziel: <b>{goal.raceName}</b> · {goal.raceDate.split('-').reverse().join('.')}</p>:
    <p>Du kannst eine Veranstaltung auch ohne Hauptziel recherchieren und als weiteres Ziel speichern.</p>}
  </div>
  {chosen&&<div className="rer-result">
   <div className="rer-result-title"><div>
    <strong>Gefunden und zur Prüfung vorbereitet</strong>
    <p>{fromArchive?'Aus gespeicherten Veranstaltungsdaten':scan.discoveredPages.length+' geprüfte Seite(n)'} ·
     {scan.missing.length? ' '+scan.missing.length+' wesentliche Angabe(n) fehlen':' Basisangaben vorhanden'}</p>
   </div><span>NOCH NICHT GESPEICHERT</span></div>
   {fromArchive&&<div className="rer-reuse-note">
    <strong>Aus dem Archiv: {fromArchive}</strong>
    <span>Strecke und Veranstaltungsort übernommen. Bitte Datum, Startzeiten und Streckenstand für diese Austragung prüfen.</span>
    <button type="button" onClick={()=>setRouteEdit(x=>!x)}>
     {routeEdit?'Strecke beibehalten':'Strecke für diese Austragung ändern'}</button>
   </div>}
   {typeof chosen.logoUrl==='string'&&<div className="rer-logo-preview">
    <img src={chosen.logoUrl} loading="lazy" referrerPolicy="no-referrer" alt={'Veranstalterlogo '+(chosen.eventName||'')}/>
    <div><strong>Veranstalterlogo gefunden</strong><small>Originaldatei der Veranstalterseite, kein KI-generiertes Logo.
      Du kannst die URL unten korrigieren.</small></div>
   </div>}
   <div className="rer-grid">
    {fields.filter(field=>chosen.courseType==='point_to_point'?
       field!=='officialLoopKm':
       !['finishVenue','finishCity','finishAddress'].includes(field)).map(field=>{
     const value=chosen[field]
     const evidence=selectedSources.find(s=>s.field===field)||(!edited.includes(field)?scan.sources.find(s=>s.field===field):null)
     const isLong=field==='routeNotes'
     const input=field==='eventDate'?'date':
      field==='startTime'||field==='endTime'?'time':
      field==='officialLoopKm'||field==='maximumDistanceKm'?'number':'text'
     return <label className={'rer-field'+(isLong?' rer-wide':'')} key={field}>
      <span>{field==='venue'&&chosen.courseType==='point_to_point'?'Startbereich':
       field==='city'&&chosen.courseType==='point_to_point'?'Startstadt':
       field==='venueAddress'&&chosen.courseType==='point_to_point'?'Startadresse':labels[field]}</span>
      {field==='courseType'?<select value={String(value||'')} onChange={e=>update('courseType',e.target.value)}>
        <option value="">Nicht bekannt – bitte wählen</option>
        <option value="loop">Rundkurs (Start = Ziel)</option>
        <option value="multi_loop">Mehrrundenlauf</option>
        <option value="point_to_point">Punkt zu Punkt (Start ≠ Ziel)</option>
        <option value="out_and_back">Hin- und Rückweg</option>
       </select>:
       field==='finishAddress'?<VenueAutocomplete value={finishAddressInput}
        city={String(chosen.finishCity||'')} disabled={!!busy} request={suggest}
        onPick={pickFinish} onChange={v=>update('finishAddress',v)}/>:
       field==='venueAddress'?<VenueAutocomplete
        value={addressInput} city={String(chosen.city||'')} disabled={!!busy}
        request={suggest} onPick={pickVenue}
        onChange={v=>update('venueAddress',v)}/>:
       isLong?<textarea value={value===null?'':String(value)} rows={2}
        onChange={e=>update(field,e.target.value)}/>:
       <input type={input} min={input==='number'?'0.1':undefined}
        step={input==='number'?'0.1':undefined}
        value={value===null?'':String(value)}
        onChange={e=>update(field,e.target.value)}
        placeholder="Nicht gefunden"/>}
      {fromArchive&&['routeUrl','gpxUrl','officialLoopKm'].includes(field)&&routeEdit&&
        <small className="rer-manual">Streckenstand neu prüfen – gespeicherter Archivwert bleibt erhalten, bis du speicherst.</small>}
      {field==='venueAddress'&&value&&!edited.includes(field)&&
       (scan.addressResolution==='matched'||scan.addressResolution==='cached')&&
       <small className="rer-auto-address">✓ Automatisch anhand von Veranstaltungsort und Stadt gefunden · bitte prüfen</small>}
      {edited.includes(field)&&!selectedSources.some(s=>s.field===field)?<small className="rer-manual">Manuell bearbeitet</small>:
       evidence?<small className="rer-evidence">
        <a href={evidence.url} target="_blank" rel="noreferrer">Quelle öffnen</a>
        <span>{evidence.evidence}</span>
       </small>:<small className="rer-missing">Keine belegte Angabe – offen lassen oder selbst ergänzen.</small>}
     </label>
    })}
   </div>
   {['matched','cached','not_found','unavailable'].includes(scan.addressResolution||'')&&
    <p className="rer-geocode-note">
     {scan.addressResolution==='matched'||scan.addressResolution==='cached'?
      'Adressabgleich aus OpenStreetMap-Daten (Photon). Quelle verlinkt; Angaben vor dem Speichern kontrollieren.':
      'Keine eindeutig passende Straßenadresse gefunden. Du kannst die Adresse selbst ergänzen.'}
     {' '}Kartendaten © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap-Mitwirkende</a> (ODbL).
    </p>}
   {scan.warnings.length>0&&<div className="rer-warnings">
    {scan.warnings.map((w,i)=><p key={i}>{w}</p>)}</div>}
   <p className="rer-disclaimer">
    Ein gefundener Komoot-Link bedeutet noch nicht, dass GPX, Höhenmeter und Untergrund erfolgreich ausgelesen wurden.
    Die persönlichen Wettkampfkilometer werden niemals aus der Rundenlänge überschrieben.
   </p>
   <div className="rer-grid">
    <label className="rer-field rer-wide"><span>Veranstaltung speichern für</span>
     <select value={targetId||targets.find(x=>x.id==='primary'&&x.raceDate===chosen.eventDate&&(!chosen.eventName||String(chosen.eventName).toLocaleLowerCase('de-DE')===x.raceName.toLocaleLowerCase('de-DE')))?.id||''} onChange={e=>setTargetId(e.target.value)}>
      <option value="">Bitte Ziel auswählen</option>
      {targets.filter(x=>!chosen.eventDate||x.raceDate===chosen.eventDate).map(x=><option key={x.id} value={x.id}>{x.raceName} · {x.raceDate.split('-').reverse().join('.')}{x.id==='primary'?' · Hauptziel':''}</option>)}
      <option value="new">Als weiteres Ziel anlegen</option>
     </select>
     <small>Dein Hauptziel wird nicht geändert. Veranstaltungsdistanz und persönliche Laufdistanz sind getrennt.</small>
    </label>
    {targetId==='new'&&<><label className="rer-field"><span>Meine Laufdistanz (km)</span><input type="number" min="0.1" max="500" step="0.1" value={personalDistance} onChange={e=>setPersonalDistance(e.target.value)} placeholder="z. B. 10"/></label>
     <label className="rer-field"><span>Vorbereitung</span><select value={preparationMode} onChange={e=>setPreparationMode(e.target.value)}><option value="classic">Klassische Vorbereitung</option><option value="adapted">Gezielt entlasten</option><option value="participation">Nebenbei mitlaufen</option></select></label></>}
   </div>
   <button type="button" className="rer-save" disabled={!!busy} onClick={()=>void save()}>
    {busy==='save'?'Speichere …':'Diese Angaben und Quellen speichern'}
   </button>
  </div>}
  {saved.some(item=>!item.event_url.includes('/GARMIN_AI/challenge/'))&&<div className="rer-saved">
   <strong>Gespeicherte Veranstaltungsdaten</strong>
   {saved.filter(item=>!item.event_url.includes('/GARMIN_AI/challenge/')).map(item=><article key={item.id}>
    <div><b>{item.event_title}</b>
     <p>{item.race_date.split('-').reverse().join('.')} · {formatField('venue',item.details?.venue||null)}
      {item.details?.officialLoopKm?' · Runde '+formatField('officialLoopKm',item.details.officialLoopKm):''}</p>
     <p className="rer-muted">Geprüft am {new Date(item.reviewed_at).toLocaleDateString('de-DE')} ·
      {item.evidence?.length||0} Quellenbelege</p>
    </div>
    <div className="rer-links">
     <a href={item.event_url} target="_blank" rel="noreferrer">Eventseite</a>
     {item.details?.routeUrl&&<a href={String(item.details.routeUrl)} target="_blank" rel="noreferrer">Strecke ansehen</a>}
     {item.details?.gpxUrl&&<a href={String(item.details.gpxUrl)} target="_blank" rel="noreferrer">GPX</a>}
     <button type="button" disabled={!!busy}
      onClick={()=>{setRouteEditing(routeEditing===item.id?null:item.id);
       setRouteDraft(String(item.details.routeUrl||''));setError('')}}>
      {routeEditing===item.id?'Abbrechen':'Komoot-Link ändern'}</button>
    </div>
    {routeEditing===item.id&&<div className="rer-route-editor">
     <label htmlFor="rer-route-link">Komoot-Tour-Link für diese Austragung</label>
     <div><input id="rer-route-link" type="url" autoComplete="url" spellCheck={false}
       placeholder="https://www.komoot.com/de-de/tour/..."
       value={routeDraft} onChange={e=>setRouteDraft(e.target.value)}/>
      <button type="button" disabled={!!busy||!komootEmbedFromTour(routeDraft)}
       onClick={()=>void saveRouteLink(item)}>Strecke verknüpfen</button>
     </div>
     <small>Die neue Tour ersetzt nur den Streckenlink dieser Austragung und aktualisiert die
      Vorlage im Eventarchiv. Ältere Austragungen behalten ihre Strecke.</small>
    </div>}
   </article>)}
  </div>}
  {notice&&<p className="rer-notice" role="status">{notice}</p>}
  {error&&<p className="rer-error" role="alert">{error}</p>}
 </section>
}
