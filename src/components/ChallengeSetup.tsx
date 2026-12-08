import {useCallback,useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {parseGpxTrack,inferCourseType} from '../lib/gpxRaceRoute.mjs'
import {komootEmbedFromTour} from '../lib/komootEmbed.mjs'
import {VenueAutocomplete} from './VenueAutocomplete'
import type {VenueSuggestion} from './VenueAutocomplete'
import {Icon} from './Icon'
import type {GoalRouteSummary} from '../lib/goalRouteSummary'

type Goal={raceDate:string;raceName:string;raceLocation:string;raceStartTime?:string|null}
type Details={gpxUrl?:string|null;officialLoopKm?:number|null;eventKind?:string;routeUrl?:string|null;courseType?:string|null;venue?:string|null;venueAddress?:string|null;city?:string|null;finishVenue?:string|null;finishCity?:string|null;finishAddress?:string|null;startLatitude?:number|null;startLongitude?:number|null;ascentM?:number|null;routeNotes?:string|null}
type ImportedTour={tourId:string;name:string|null;distanceM:number|null;ascentM:number|null;descentM:number|null;start:{latitude:number;longitude:number}|null}
type RecordRow={id:string;reviewed_at:string;event_title:string;race_date:string;details:Details;event_url:string}
type Draft={route:string;course:string;start:string;city:string;venue:string;lat:string;lon:string;finish:string;finishCity:string;ascent:string;notes:string;loop:string}
const blank=(city=''):Draft=>({route:'',course:'',start:'',city,venue:'',lat:'',lon:'',finish:'',finishCity:'',ascent:'',notes:'',loop:''})
const courses=[['','Noch offen'],['out_and_back','Hin und zurück'],['loop','Rundkurs'],['point_to_point','A nach B'],['multi_loop','Mehrere Runden']]
const asDraft=(d:Details,city:string):Draft=>({route:d.routeUrl||(komootEmbedFromTour(d.gpxUrl||null)?d.gpxUrl||'':''),course:d.courseType||'',start:d.venueAddress||d.venue||'',city:d.city||city,venue:d.venue||'',lat:d.startLatitude==null?'':String(d.startLatitude),lon:d.startLongitude==null?'':String(d.startLongitude),finish:d.finishAddress||d.finishVenue||'',finishCity:d.finishCity||'',ascent:d.ascentM==null?'':String(d.ascentM),notes:d.routeNotes||'',loop:d.officialLoopKm==null?'':String(d.officialLoopKm)})
async function request(body?:object,targetGoalId?:string){
 if(!garminSupabase)throw Error('Bitte anmelden.')
 const {data:{session}}=await garminSupabase.auth.getSession()
 if(!session)throw Error('Bitte anmelden.')
 const res=await fetch(garminSupabaseUrl+'/functions/v1/garmin-race-research'+(!body&&targetGoalId?'?targetGoalId='+encodeURIComponent(targetGoalId):''),{method:body?'POST':'GET',cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify({...body,...(targetGoalId?{targetGoalId}:{})})}:{})})
 const result=await res.json()
 if(!res.ok)throw Error(result.error||'Zieldetails nicht verfügbar.')
 return result
}
export function ChallengeSetup({active,revision,onSaved,onEventScout,onRouteSummary,summaryOnly=false,targetGoalId,embedded=false}:{active:boolean;revision:number;onSaved:()=>void;onEventScout?:()=>void;onRouteSummary?:(value:GoalRouteSummary|null)=>void;summaryOnly?:boolean;targetGoalId?:string;embedded?:boolean}){
 const [goal,setGoal]=useState<Goal|null>(null),[saved,setSaved]=useState<Details|null>(null)
 const [record,setRecord]=useState<RecordRow|null>(null)
 const [draft,setDraft]=useState<Draft>(blank()),[editing,setEditing]=useState(false)
 const [imported,setImported]=useState<ImportedTour|null>(null),[importing,setImporting]=useState(false),[importMessage,setImportMessage]=useState(''),[importRetry,setImportRetry]=useState(0)
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('')
 useEffect(()=>{
  if(!active)return
  let alive=true;setLoading(true);setError('')
  void request(undefined,targetGoalId).then(data=>{
   if(!alive)return
   const g=data.goal as Goal
   const row=(data.saved as RecordRow[]||[]).find(x=>x.race_date===g.raceDate&&(targetGoalId||x.event_title===g.raceName))||null
   setRecord(row);setGoal(g);setSaved(row?.details||null);setDraft(row?asDraft(row.details,g.raceLocation):blank(g.raceLocation));setEditing(embedded)
  }).catch(e=>{if(alive){setGoal(null);setError(e instanceof Error?e.message:'Nicht verfügbar')}}).finally(()=>{if(alive)setLoading(false)})
  return ()=>{alive=false}
 },[active,revision,targetGoalId,embedded])
 // Only import while editing, after a complete URL has been pasted.
 // An obsolete response may never update a different tour or goal.
 useEffect(()=>{
  setImported(null);setImportMessage('');setImporting(false)
  if(!active||summaryOnly||!editing||!goal||!komootEmbedFromTour(draft.route))return
  let alive=true
  const link=draft.route
  const timer=window.setTimeout(()=>{
   setImporting(true)
   void request({action:'import_komoot',raceDate:goal.raceDate,raceName:goal.raceName,url:link},targetGoalId).then(result=>{
    if(!alive)return
    if(!result.available||!result.metadata){setImportMessage(result.message||'Komoot liefert keine auslesbaren Tourdaten.');return}
    const m=result.metadata as ImportedTour
    setImported(m)
    setDraft(d=>d.route!==link?d:{...d,
     ascent:d.ascent||(m.ascentM!==null?String(m.ascentM):''),
     ...(!d.lat&&!d.lon&&m.start?{lat:String(m.start.latitude),lon:String(m.start.longitude),start:d.start||'GPS-Startpunkt der Komoot-Tour'}:{})
    })
    setImportMessage('Tourdaten geladen. Leere Felder wurden ergänzt – vor dem Speichern prüfen.')
   }).catch(()=>{if(alive)setImportMessage('Tourdaten nicht abrufbar. Karte oder GPX verwenden.')}).finally(()=>{if(alive)setImporting(false)})
  },650)
  return ()=>{alive=false;window.clearTimeout(timer)}
 },[active,summaryOnly,editing,goal?.raceDate,goal?.raceName,draft.route,importRetry,targetGoalId])
 function applyTour(){
  if(!imported||busy)return
  setDraft(d=>({...d,ascent:imported.ascentM===null?d.ascent:String(imported.ascentM),
   ...(imported.start?{lat:String(imported.start.latitude),lon:String(imported.start.longitude),start:'GPS-Startpunkt der Komoot-Tour',venue:''}:{})}))
  setImportMessage('Höhenmeter und GPS-Startpunkt aus Komoot übernommen. Bitte prüfen und speichern.')
 }
 useEffect(()=>{
  if(!active||loading||!goal||!saved){onRouteSummary?.(null);return}
  onRouteSummary?.({...saved,raceName:goal.raceName,raceDate:goal.raceDate})
 },[active,loading,goal,saved,onRouteSummary])
 const suggest=useCallback(async(query:string,city:string):Promise<VenueSuggestion[]>=>{
  const data=await request({action:'suggest_venues',raceDate:goal?.raceDate,query,city},targetGoalId)
  return Array.isArray(data.suggestions)?data.suggestions:[]
 },[goal?.raceDate,targetGoalId])
 async function inspectGpx(file:File|undefined){
  if(!file||busy)return
  setError('');setNotice('')
  try{
   if(file.size>4*1024*1024)throw Error('Bitte GPX-Datei bis 4 MB auswählen.')
   const track=parseGpxTrack(await file.text()),inferred=inferCourseType(track.points),first=track.points[0]
   const altitudeAvailable=track.points.every(p=>p.length===3)
   setDraft(d=>({...d,course:inferred||d.course,lat:String(first[0]),lon:String(first[1]),ascent:altitudeAvailable?String(Math.round(track.ascentM)):d.ascent}))
   setNotice('GPX ausgewertet: '+(track.distanceM/1000).toLocaleString('de-DE',{maximumFractionDigits:1})+' km. Startkoordinaten und erkannte Angaben bitte prüfen. Die Ziel-Distanz bleibt unverändert. GPS-Strecke bei Bedarf unten im GPX-Bereich speichern.')
  }catch(e){setError(e instanceof Error?e.message:'GPX nicht lesbar.')}
 }
 const update=(key:keyof Draft,value:string)=>setDraft(d=>{
  if(key!=='route'||komootEmbedFromTour(d.route)?.id===komootEmbedFromTour(value)?.id)return {...d,[key]:value}
  // Changing the tour invalidates previously imported GPS coordinates and ascent.
  // A typed start name is retained for review, but not an obsolete GPS pin.
  return {...d,route:value,lat:'',lon:'',ascent:'',
   start:d.start==='GPS-Startpunkt der Komoot-Tour'?'':d.start}
 })
 const pick=(item:VenueSuggestion)=>setDraft(d=>({...d,start:item.address||item.name,venue:item.name,city:item.city,lat:item.latitude==null?'':String(item.latitude),lon:item.longitude==null?'':String(item.longitude)}))
 async function save(){
  if(!goal||busy)return
  setBusy(true);setError('');setNotice('')
  try{
   if(draft.route.trim()&&draft.route.trim()!==saved?.routeUrl&&!komootEmbedFromTour(draft.route.trim()))throw Error('Bitte einen vollständigen Komoot-Tour-Link einfügen.')
   if((draft.lat.trim()==='')!==(draft.lon.trim()===''))throw Error('Bitte beide Startkoordinaten angeben.')
   const result=await request({action:record?'save_course':'save_challenge',confirm:true,raceDate:goal.raceDate,raceName:goal.raceName,...(record?{recordId:record.id,reviewedAt:record.reviewed_at}:{}),details:{
    eventDate:goal.raceDate,eventName:goal.raceName,startTime:goal.raceStartTime?.slice(0,5)||null,endTime:null,
    routeUrl:draft.route.trim()||null,courseType:draft.course||null,venue:draft.venue||draft.start||null,venueAddress:draft.start||null,city:draft.city||null,
    startLatitude:draft.lat.trim()?Number(draft.lat):null,startLongitude:draft.lon.trim()?Number(draft.lon):null,
    finishVenue:draft.finish||null,finishCity:draft.finishCity||null,finishAddress:draft.finish||null,ascentM:draft.ascent.trim()?Number(draft.ascent):null,officialLoopKm:draft.loop.trim()?Number(draft.loop):null,routeNotes:draft.notes||null
   }},targetGoalId)
   if(!result.saved||!result.record)throw Error('Speicherung nicht bestätigt.')
   const readback=await request(undefined,targetGoalId)
   const confirmed=(readback.saved as RecordRow[]||[]).find(x=>x.id===result.record.id)
   if(!confirmed||confirmed.details.routeUrl!==result.record.details.routeUrl||confirmed.details.officialLoopKm!==result.record.details.officialLoopKm)throw Error('Streckenänderung nicht durch erneutes Lesen bestätigt.')
   setRecord(confirmed);setSaved(confirmed.details);setEditing(embedded);setNotice('Streckendaten gespeichert. Race Prep übernimmt deine Streckendaten.');onSaved()
  }catch(e){setError(e instanceof Error?e.message:'Speichern fehlgeschlagen.')}
  finally{setBusy(false)}
 }
 if(!active||summaryOnly)return null
 const isChallenge=saved?.eventKind==='challenge'
 const canEdit=embedded||!saved||isChallenge
 return <section className="challenge-setup challenge-editor" aria-label="Streckenkonfiguration">
  <header><div className="challenge-header-actions">{goal&&!loading&&canEdit&&!embedded&&<button className="challenge-edit-control" type="button" disabled={busy} onClick={()=>{setDraft(saved?asDraft(saved,goal.raceLocation):blank(goal.raceLocation));setEditing(x=>!x)}}><Icon name={editing?'x':'pencil'}/>{editing?'Abbrechen':isChallenge?'Strecke bearbeiten':'Challenge-Strecke einrichten'}</button>}</div></header>
  {loading?<p role="status">Zieldetails werden geladen …</p>:goal&&<>
   {!embedded&&!isChallenge&&!editing&&onEventScout&&<div className="challenge-actions"><button className="challenge-scout-link" type="button" disabled={busy} onClick={onEventScout}>Offizielles Event in Goals verwalten <Icon name="arrow-up-right"/></button></div>}
   {editing&&<div className="challenge-form">
    <div className="challenge-wide challenge-route-input"><label>Komoot-Tour<input type="url" value={draft.route} placeholder="Komoot-Teilungslink einfügen" onChange={e=>update('route',e.target.value)}/></label>
     {komootEmbedFromTour(draft.route)&&<div className="challenge-import-status">
      <span role="status">{importing?'Komoot-Tourdaten werden geprüft …':importMessage||'Komoot-Tour erkannt'}</span>
      {!importing&&!imported&&importMessage&&<button type="button" className="challenge-scout-link" disabled={busy} onClick={()=>setImportRetry(x=>x+1)}>Erneut prüfen</button>}
     </div>}
     {imported&&<div className="challenge-import-preview"><div><strong>{imported.name||'Komoot-Tour'}</strong><small>{[imported.distanceM===null?null:(imported.distanceM/1000).toLocaleString('de-DE',{maximumFractionDigits:1})+' km',imported.ascentM===null?null:'↗ '+imported.ascentM.toLocaleString('de-DE')+' m',imported.descentM===null?null:'↘ '+imported.descentM.toLocaleString('de-DE')+' m',imported.start?'GPS-Startpunkt vorhanden':null].filter(Boolean).join(' · ')}</small></div>
      <button type="button" disabled={busy} onClick={applyTour}>Tourwerte übernehmen</button></div>}
    </div>
    <label>Streckentyp<select value={draft.course} onChange={e=>update('course',e.target.value)}>{courses.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <label>Stadt / Region<input value={draft.city} maxLength={100} onChange={e=>{setDraft(d=>({...d,city:e.target.value,lat:'',lon:''}))}}/></label>
    <div><label>Genauer Startpunkt</label><VenueAutocomplete value={draft.start} city={draft.city} disabled={busy} request={suggest} onPick={pick} onChange={v=>setDraft(d=>({...d,start:v,venue:'',lat:'',lon:''}))}/></div>
    <label>Offizielle Rundenlänge (km, optional)<input type="number" min="0.1" max="200" step="0.01" value={draft.loop} onChange={e=>update('loop',e.target.value)}/></label>
    <label>Höhenmeter (optional)<input type="number" min="0" max="30000" value={draft.ascent} onChange={e=>update('ascent',e.target.value)}/></label>
    {draft.course==='point_to_point'&&<><label>Zielort<input value={draft.finish} onChange={e=>update('finish',e.target.value)}/></label><label>Zielstadt<input value={draft.finishCity} onChange={e=>update('finishCity',e.target.value)}/></label></>}
    <details className="challenge-coords"><summary>Alternative: GPX-Datei analysieren</summary><label>GPX auswählen<input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" disabled={busy} onChange={e=>{void inspectGpx(e.target.files?.[0]);e.target.value=''}}/></label></details>
    <details className="challenge-coords"><summary>{draft.lat&&draft.lon?'✓ GPS-Startpunkt hinterlegt':'GPS-Startpunkt präzisieren'}</summary><div className="challenge-coord-grid">
     <label>Breitengrad<input type="number" step="any" min="-90" max="90" value={draft.lat} onChange={e=>update('lat',e.target.value)}/></label><label>Längengrad<input type="number" step="any" min="-180" max="180" value={draft.lon} onChange={e=>update('lon',e.target.value)}/></label></div>
     <small>Mit Koordinaten wird die Wetterprognose für den Startpunkt statt für die Stadt geladen.</small></details>
    <label className="challenge-wide">Streckenhinweise<textarea rows={2} maxLength={240} value={draft.notes} onChange={e=>update('notes',e.target.value)}/></label>
    <button type="button" className="challenge-save" disabled={busy||importing} onClick={()=>void save()}>{busy?'Speichere …':embedded?'Streckendaten speichern':'Challenge speichern'}</button>
   </div>}

  </>}
  {error&&<p role="alert" className="challenge-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>
}
