import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {Icon} from './Icon'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {RacePassageEditor,RacePassageSummary} from './RacePassageEditor'
import {parseRacePassageDrafts,racePassageDrafts} from '../lib/racePassageDetails.mjs'
import type {RacePassageDraft} from '../lib/racePassageDetails.mjs'
import {recommendRacePlan} from '../lib/raceAutoPlan.mjs'
import type {Forecast} from '../lib/weatherIntelligence'
import {RaceExecutionCard} from './RaceExecutionCard'
import {buildRaceExecution} from '../lib/raceExecution.mjs'
import type {AidPlanEvent} from '../lib/raceAidPlan.mjs'
import {RaceDayCockpit} from './RaceDayCockpit'
import type {GelPlanEvent} from '../lib/gelTiming.mjs'
import {GelInventoryPlanner} from './GelInventoryPlanner'
import {RaceAfterActionCard} from './RaceAfterActionCard'
import type {EventRacePlan} from '../lib/raceEventPlan.mjs'
import type {CoachGoal} from '../lib/coachGoal'
import {berlinDateToday} from '../lib/coachGoal'
import '../styles/race-strategy.css'

type Mode='laps'|'point_to_point'|'other'
type Draft={
 courseMode:Mode;loopKm:string;movingMinutes:string;regularPause:string;
 longStopEvery:string;longStopMinutes:string;pace:string;
 carbs:string;fluid:string;sodium:string;fuelNotes:string;stopsNotes:string;gearNotes:string;passages:RacePassageDraft[];startOffset:string
}
const blank:Draft={courseMode:'laps',loopKm:'',movingMinutes:'',regularPause:'',
 longStopEvery:'',longStopMinutes:'',pace:'',carbs:'',fluid:'',sodium:'',
 fuelNotes:'',stopsNotes:'',gearNotes:'',passages:[],startOffset:''}
const str=(v:unknown)=>v===null||v===undefined?'':String(v)
const asDraft=(row:Record<string,unknown>,distanceKm:number):Draft=>({
 courseMode:['laps','point_to_point','other'].includes(String(row.course_mode))?
  row.course_mode as Mode:'laps',
 loopKm:str(row.loop_km),movingMinutes:str(row.moving_minutes_per_loop),
 regularPause:str(row.pause_minutes_per_loop),longStopEvery:str(row.long_stop_every),
 longStopMinutes:str(row.long_stop_minutes),
 pace:typeof row.target_pace_seconds==='number'?Math.floor(row.target_pace_seconds/60)+':'+
  String(row.target_pace_seconds%60).padStart(2,'0'):'',
 carbs:str(row.carbs_g_per_hour),fluid:str(row.fluid_ml_per_hour),
 sodium:str(row.sodium_mg_per_hour),fuelNotes:str(row.fuel_notes),
 stopsNotes:str(row.stops_notes),gearNotes:str(row.gear_notes),passages:racePassageDrafts(row.route_passages,distanceKm),startOffset:str(row.route_start_offset)
})
const asNumber=(text:string,min:number,max:number,integer=true)=>{
 const raw=text.trim()
 if(raw==='')return null
 const value=Number(raw.replace(',','.'))
 if(!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value)))
  throw Error('Bitte die Zahlen und Einheiten prüfen.')
 return value
}
const asPace=(v:string)=>{
 if(!v.trim())return null
 const match=/^(\d{1,2}):([0-5]\d)$/.exec(v.trim())
 if(!match)throw Error('Tempo bitte als Minuten:Sekunden eingeben, z. B. 06:50.')
 const seconds=Number(match[1])*60+Number(match[2])
 if(seconds<180||seconds>1200)throw Error('Bitte ein Tempo zwischen 03:00 und 20:00 min/km eintragen.')
 return seconds
}
function NumberField({label,value,onChange,min,max,step='1',placeholder}:{
 label:string;value:string;onChange:(value:string)=>void;min:number;max:number;
 step?:string;placeholder?:string
}){
 return <label>{label}<input type="number" value={value} inputMode="decimal"
  min={min} max={max} step={step} placeholder={placeholder||'Optional'}
  onChange={e=>onChange(e.target.value)}/></label>
}
export function RaceStrategyCard({active,onCoach,forecast,selectedGoal,section,eventPlan,targetGoalId='primary',cockpitActive=true}:{active:boolean;onCoach:()=>void;forecast?:Forecast|null;selectedGoal?:CoachGoal;section?:'fuel'|'strategy';eventPlan?:EventRacePlan;targetGoalId?:string;cockpitActive?:boolean}){
 const [goal,setGoal]=useState<CoachGoal|null>(null)
 const [viewerId,setViewerId]=useState('')
 const [offlineMode,setOfflineMode]=useState(false)
 const [fuelSchedule,setFuelSchedule]=useState<GelPlanEvent[]|null>(null)
 const [aidSchedule,setAidSchedule]=useState<AidPlanEvent[]|null>(null)
 const [weightKg,setWeightKg]=useState<number|null>(null)
 const [draft,setDraft]=useState<Draft>(blank)
 const [saved,setSaved]=useState(false)
 const [busy,setBusy]=useState(false)
 const [loading,setLoading]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [reloadVersion,setReloadVersion]=useState(0)
 const [cockpitOpen,setCockpitOpen]=useState(false)
 const loadedKey=useRef<string|null>(null)
 const loadedRevision=useRef<string|null>(null)
 const loadedOwner=useRef<string|null>(null)
 const passagesChanged=useRef(false)
 const strategyEdited=useRef(false)
 const editRevision=useRef(0)
 const passageSchema=useRef(false)
 const cacheKey=(id:string)=>'garmin-ai:race-prep:v1:'+encodeURIComponent(id)+(selectedGoal?':'+encodeURIComponent(garminSupabaseUrl+'|'+selectedGoal.race_date+'|'+selectedGoal.race_name):'')
 const onGelSchedule=useCallback((events:GelPlanEvent[]|null)=>{
  if(offlineMode)return
  setFuelSchedule(events)
  if(!viewerId||!goal||!Array.isArray(events))return
  try{
   const key=cacheKey(viewerId),raw=localStorage.getItem(key)
   const cache=raw?JSON.parse(raw):null
   if(cache?.version===1&&cache.goal?.race_date===goal.race_date&&
    cache.goal?.race_name===goal.race_name)
    localStorage.setItem(key,JSON.stringify({...cache,fuelSchedule:events}))
  }catch{/* The verified inventory still works without browser cache. */}
 },[viewerId,goal,offlineMode])
 const onAidSchedule=useCallback((events:AidPlanEvent[]|null)=>{
  if(offlineMode)return
  setAidSchedule(events)
  if(!viewerId||!goal||!Array.isArray(events))return
  try{
   const key=cacheKey(viewerId),raw=localStorage.getItem(key)
   const cache=raw?JSON.parse(raw):null
   if(cache?.version===1&&cache.goal?.race_date===goal.race_date&&
    cache.goal?.race_name===goal.race_name)
    localStorage.setItem(key,JSON.stringify({...cache,aidSchedule:events}))
  }catch{/* Browser cache is optional. */}
 },[viewerId,goal,offlineMode])
 const update=<K extends keyof Draft,>(name:K,value:Draft[K])=>{
  strategyEdited.current=true;editRevision.current++
  if(name==='passages'||name==='startOffset')passagesChanged.current=true
  setDraft(old=>({...old,[name]:value}));setSaved(false);setNotice('Änderung noch nicht gespeichert.')
 }
 useEffect(()=>{
  if(!active||!garminSupabase)return
  let live=true
  let sessionUserId=''
  const controller=new AbortController()
  setLoading(true);setError('')
  void (async()=>{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   sessionUserId=session.user.id
   if(live)setViewerId(session.user.id)
   let nextGoal:CoachGoal|null=selectedGoal??null
   if(!selectedGoal){
   const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-coach-goal',{
    method:'GET',cache:'no-store',signal:controller.signal,
    headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}
   })
   const result=await response.json().catch(()=>({})) as {goal:CoachGoal|null;error?:string}
   if(!response.ok)throw Error(result.error||'Aktuelles Ziel nicht erreichbar.')
   nextGoal=result.goal
   }
   if(!live)return
   setGoal(nextGoal)
   void garminSupabase.from('garmin_weight_outbox').select('weight_kg')
    .order('weigh_date',{ascending:false}).limit(1).maybeSingle()
    .then(({data})=>{const kg=Number(data?.weight_kg);if(live&&data&&kg>=30&&kg<=250)setWeightKg(kg)})
   if(!nextGoal){setSaved(false);loadedKey.current=null;return}
   const key=nextGoal.race_date+'|'+nextGoal.race_name
   // Preserve unsaved changes when switching tabs; a different event gets its own draft.
   if(key===loadedKey.current&&sessionUserId===loadedOwner.current)return
   loadedKey.current=null;loadedOwner.current=null;loadedRevision.current=null;passageSchema.current=false;passagesChanged.current=false;strategyEdited.current=false;editRevision.current++
   const {data,error:dbError}=await garminSupabase.from('garmin_race_strategy')
    .select('*').eq('user_id',session.user.id).eq('race_date',nextGoal.race_date)
    .eq('race_name',nextGoal.race_name).maybeSingle()
   if(dbError)throw Error('Rennstrategie derzeit nicht verfügbar: '+dbError.message)
   if(!live)return
   const suggested=selectedGoal?null:recommendRacePlan(nextGoal)
   const resolved=data?asDraft(data as Record<string,unknown>,Number(nextGoal.distance_km)):suggested?{...suggested,passages:[],startOffset:''}:blank
   loadedRevision.current=typeof data?.updated_at==='string'?data.updated_at:null
   loadedOwner.current=sessionUserId;passageSchema.current=Boolean(data&&Object.prototype.hasOwnProperty.call(data,'route_passages'))
   setDraft(resolved)
   setSaved(Boolean(data));setOfflineMode(false)
   try{
    const key=cacheKey(sessionUserId)
    const previousRaw=localStorage.getItem(key)
    const previous=previousRaw?JSON.parse(previousRaw):null
    const matching=previous?.goal?.race_date===nextGoal.race_date&&
     previous?.goal?.race_name===nextGoal.race_name
    const cachedGels=matching&&Array.isArray(previous.fuelSchedule)?previous.fuelSchedule:null
    const cachedAid=matching&&Array.isArray(previous.aidSchedule)?previous.aidSchedule:null
    setFuelSchedule(cachedGels);setAidSchedule(cachedAid)
    localStorage.setItem(key,JSON.stringify({version:1,
     goal:nextGoal,draft:resolved,saved:Boolean(data),
     fuelSchedule:cachedGels,aidSchedule:cachedAid}))
   }catch{/* Browser caching is optional; online source stays authoritative. */}
   setNotice(data?'':suggested?'Aus deinem gespeicherten Ziel automatisch vorbereitet. Du kannst den Vorschlag anpassen.':'')
   loadedKey.current=key
  })().catch(e=>{
   if(!live||e?.name==='AbortError')return
   try{
    if(!sessionUserId)throw Error('Missing authenticated session')
    const raw=localStorage.getItem(cacheKey(sessionUserId))
    const cache=raw?JSON.parse(raw):null
    const cachedGoal=cache?.goal as CoachGoal|undefined
    const cachedDraft=cache?.draft as Draft|undefined
    if(cache?.version!==1||!cachedGoal||!cachedDraft||
     !/^\d{4}-\d{2}-\d{2}$/.test(cachedGoal.race_date)||
     typeof cachedGoal.race_name!=='string'||
     (selectedGoal&&(cachedGoal.race_date!==selectedGoal.race_date||cachedGoal.race_name!==selectedGoal.race_name))||
     !['laps','point_to_point','other'].includes(cachedDraft.courseMode))
     throw Error('No valid verified cache')
    setGoal(cachedGoal);setDraft({...cachedDraft,passages:cachedDraft.passages??[],startOffset:cachedDraft.startOffset??''});setSaved(Boolean(cache.saved))
    setFuelSchedule(Array.isArray(cache.fuelSchedule)?cache.fuelSchedule:null)
    setAidSchedule(Array.isArray(cache.aidSchedule)?cache.aidSchedule:null)
    setOfflineMode(true);setError('')
    setNotice('Netzverbindung fehlt: zuletzt lokal gesicherter Rennplan. Zwischenzeiten bleiben lokal nutzbar, solange die App geöffnet ist.')
    loadedKey.current=cachedGoal.race_date+'|'+cachedGoal.race_name
   }catch{
    setError(e instanceof Error?e.message:'Rennstrategie konnte nicht geladen werden.')
   }
  })
   .finally(()=>{if(live)setLoading(false)})
  return ()=>{live=false;controller.abort()}
 },[active,selectedGoal?.race_date,selectedGoal?.race_name,selectedGoal?.updated_at,reloadVersion])
 const get=(v:string)=>v.trim()===''?null:Number(v.replace(',','.'))
 const loop=get(draft.loopKm),moving=get(draft.movingMinutes),regular=get(draft.regularPause)
 const every=get(draft.longStopEvery),long=get(draft.longStopMinutes)
 let pace:number|null=null
 try{pace=asPace(draft.pace)}catch{/* Only show estimate for valid inputs. */}
 const startHour=goal?.race_start_time?Number(goal.race_start_time.slice(0,2)):null
 const firstWeather=forecast&&goal&&startHour!==null?
  forecast.hours.findIndex(h=>h.date===goal.race_date&&h.hour===startHour):-1
 const raceHours=forecast&&goal&&firstWeather>=0&&goal.target_hours?
  forecast.hours.slice(firstWeather,firstWeather+Math.ceil(goal.target_hours)):[]
 const feels=raceHours.length&&raceHours.every((h,i)=>h.epoch===raceHours[0].epoch+i*3600)?
  [Math.round(Math.min(...raceHours.map(h=>h.feelsLike))),
   Math.round(Math.max(...raceHours.map(h=>h.feelsLike)))]:null
 const parsedPassages=useMemo(()=>parseRacePassageDrafts(draft.passages,Number(goal?.distance_km)),[draft.passages,goal?.distance_km])
 const offsetValid=draft.startOffset===''||/^(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(draft.startOffset)
 const raceStart=goal?.race_start_time&&offsetValid&&draft.startOffset?goal.race_date+'T'+goal.race_start_time.slice(0,5)+draft.startOffset:null
 const executionInput=goal?{
  distanceKm:Number(goal.distance_km),courseMode:draft.courseMode,loopKm:loop,
  movingMinutes:moving,regularPauseMinutes:regular,longStopEvery:every,
  longStopMinutes:long,paceSeconds:pace,targetHours:goal.target_hours,
  carbsGPerHour:get(draft.carbs),fluidMlPerHour:get(draft.fluid),
  sodiumMgPerHour:get(draft.sodium),passages:parsedPassages.passages
 }:null
 const execution=useMemo(()=>executionInput&&parsedPassages.ok?buildRaceExecution(executionInput):null,
   [goal?.distance_km,goal?.target_hours,draft.courseMode,draft.loopKm,
    draft.movingMinutes,draft.regularPause,draft.longStopEvery,draft.longStopMinutes,
    draft.pace,draft.carbs,draft.fluid,draft.sodium,parsedPassages])
 const calculation=execution?.estimate??null
 const planCheckpoints=execution?.checkpoints??[]
 const useEventPlan=!saved&&!strategyEdited.current&&!draft.passages.length&&!passagesChanged.current&&Boolean(eventPlan?.checkpoints.length)
 const strategyReady=!loading&&Boolean(goal)&&loadedOwner.current===viewerId&&loadedKey.current===goal?.race_date+'|'+goal?.race_name&&parsedPassages.ok&&!strategyEdited.current&&(saved||useEventPlan)
 async function save(){
  if(busy||loading||!goal||!garminSupabase||offlineMode||loadedKey.current!==goal.race_date+'|'+goal.race_name)return
  const writeKey=goal.race_date+'|'+goal.race_name,writeRevision=editRevision.current
  setBusy(true);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session||session.user.id!==loadedOwner.current)throw Error('Bitte Rennplan nach erneutem Anmelden neu laden.')
   if(!parsedPassages.ok)throw Error('reason' in parsedPassages?parsedPassages.reason:'Versorgungspunkte ungültig.')
   if(!offsetValid)throw Error('Bitte UTC-Offset als +01:00, +02:00 usw. eingeben oder leer lassen.')
   const payload={
    user_id:session.user.id,race_date:goal.race_date,race_name:goal.race_name,
    course_mode:draft.courseMode,
    loop_km:asNumber(draft.loopKm,0.01,100,false),
    moving_minutes_per_loop:asNumber(draft.movingMinutes,10,360),
    pause_minutes_per_loop:asNumber(draft.regularPause,0,120),
    long_stop_every:asNumber(draft.longStopEvery,2,50),
    long_stop_minutes:asNumber(draft.longStopMinutes,0,120),
    target_pace_seconds:asPace(draft.pace),
    carbs_g_per_hour:asNumber(draft.carbs,0,150),
    fluid_ml_per_hour:asNumber(draft.fluid,0,1500),
    sodium_mg_per_hour:asNumber(draft.sodium,0,3000),
    fuel_notes:draft.fuelNotes.trim(),stops_notes:draft.stopsNotes.trim(),
    gear_notes:draft.gearNotes.trim(),updated_at:new Date().toISOString()
   }
   if([payload.fuel_notes,payload.stops_notes,payload.gear_notes].some(v=>v.length>500))
    throw Error('Bitte höchstens 500 Zeichen pro Notiz verwenden.')
   if(passagesChanged.current||passageSchema.current){
    const row={...payload,route_passages:parsedPassages.passages,route_start_offset:draft.startOffset}
    const table=garminSupabase.from('garmin_race_strategy')
    const write=loadedRevision.current?table.update(row).eq('user_id',session.user.id)
     .eq('race_date',goal.race_date).eq('race_name',goal.race_name).eq('updated_at',loadedRevision.current):table.insert(row)
    const {data,error:dbError}=await write.select('race_date,race_name,route_passages,route_start_offset,updated_at').maybeSingle()
    if(dbError||!data)throw Error(dbError?.message||'Rennplan wurde inzwischen geändert. Bitte neu laden.')
    const {data:verified,error:readError}=await garminSupabase.from('garmin_race_strategy').select('race_date,race_name,route_passages,route_start_offset,updated_at')
     .eq('user_id',session.user.id).eq('race_date',goal.race_date).eq('race_name',goal.race_name).maybeSingle()
    const normalized=verified?parseRacePassageDrafts(racePassageDrafts(verified.route_passages,Number(goal.distance_km)),Number(goal.distance_km)):null
    if(readError||!verified||verified.updated_at!==data.updated_at||verified.route_start_offset!==draft.startOffset||!normalized?.ok||JSON.stringify(normalized.passages)!==JSON.stringify(parsedPassages.passages))
     throw Error('Speicherung nicht eindeutig bestätigt. Bitte vor einem neuen Versuch den Rennplan neu laden.')
    if(loadedKey.current!==writeKey||loadedOwner.current!==session.user.id)return
    loadedRevision.current=verified.updated_at;passageSchema.current=true
    if(editRevision.current===writeRevision){
     passagesChanged.current=false
     setDraft(old=>({...old,passages:racePassageDrafts(verified.route_passages,Number(goal.distance_km))}))
    }
   }else{
    const {data,error:dbError}=await garminSupabase.from('garmin_race_strategy')
     .upsert(payload,{onConflict:'user_id,race_date,race_name'}).select('race_date,updated_at').single()
    if(dbError||!data)throw Error(dbError?.message||'Speicherung nicht bestätigt.')
    if(loadedKey.current!==writeKey||loadedOwner.current!==session.user.id)return
    loadedRevision.current=typeof data.updated_at==='string'?data.updated_at:payload.updated_at
   }
   if(editRevision.current!==writeRevision){
    setNotice('Vorheriger Stand gespeichert. Neuere Änderungen sind noch offen.');return
   }
   strategyEdited.current=false
   setSaved(true);setOfflineMode(false)
   try{
    const key=cacheKey(session.user.id)
    localStorage.setItem(key,JSON.stringify({version:1,goal,draft,saved:true,
     fuelSchedule,aidSchedule}))
   }catch{/* Successful online save is still canonical. */}
   setNotice('Dein Rennplan ist gespeichert. Keine automatischen Trainings- oder Garmin-Änderungen.')
  }catch(e){setError(e instanceof Error?e.message:'Rennplan nicht gespeichert.')}
  finally{setBusy(false)}
 }
 const isPastRace=Boolean(goal&&goal.race_date<berlinDateToday())
 if(!active)return null
 return <details className="rsp-root" open aria-label={isPastRace?
  'Dein abgeschlossener Wettkampf und Garmin-Rennrückblick':
  'Deine Rennstrategie und Verpflegung'}>
  <summary className="rsp-heading">
   <span className="rsp-heading-icon"><Icon name="flag"/></span>
   <span className="rsp-heading-copy">
    <small>{isPastRace?'WETTKAMPF BEENDET / RÜCKBLICK':'DEIN NÄCHSTES EVENT / RENNPLAN'}</small>
    <strong>{isPastRace?'Rennrückblick · Garmin zuordnen':section?(section==='fuel'?'Verpflegung und Trinkplan':'Rennplan und Organisation'):'Runner Mode · nächste Runde'}</strong>
    <span>{goal?goal.race_name+' · '+goal.race_date.split('-').reverse().join('.'):
     'Bitte zuerst dein Hauptziel unter Goals festlegen.'}</span>
   </span>
   <span className="rsp-state">{isPastRace?'Rennen beendet':saved?'Gespeichert':loading?'Lädt …':goal&&!selectedGoal&&recommendRacePlan(goal)?'Auto-Plan':'Entwurf'}</span>
   <Icon name="chevron-down"/>
  </summary>
  <div className="rsp-body">
   {error&&<div className="rsp-section"><p className="rsp-error" role="alert">{error}</p>{goal&&<button className="rsp-reload" type="button" disabled={busy||loading} onClick={()=>{loadedKey.current=null;loadedRevision.current=null;loadedOwner.current=null;setReloadVersion(v=>v+1)}}>Ungespeicherten Entwurf verwerfen und aktuellen Rennplan laden</button>}</div>}
   {notice&&<p className="rsp-success" role="status">{notice}</p>}
   {goal&&<>
    {isPastRace&&<RaceAfterActionCard goal={goal} key={(viewerId??'')+':'+goal.race_date+':'+goal.race_name}
     plannedMinutes={calculation?.totalMinutes??null} targetGoalId={targetGoalId} plannedCarbsG={strategyReady&&saved&&calculation&&get(draft.carbs)!==null?Math.round(calculation.totalMinutes*(get(draft.carbs)??0)/60*10)/10:null} onCoach={onCoach}/>}
    {offlineMode&&<p className="rsp-weather">Lokale Sicherung geladen. Gel-Vorrat und Wetter können veraltet sein.
     Für einen vollständigen Neustart ohne Internet ist keine App-Offline-Installation eingerichtet.</p>}
    {!isPastRace&&section!=='fuel'&&executionInput&&parsedPassages.ok&&viewerId&&<details className="rsp-cockpit" open={cockpitOpen} onToggle={e=>setCockpitOpen(e.currentTarget.open)}>
     <summary>Renncockpit und Renntag-Check</summary>
     {cockpitOpen&&cockpitActive&&<RaceDayCockpit active={active} goal={goal} goalId={targetGoalId}
      key={viewerId+':'+goal.race_date+':'+goal.race_name} input={executionInput} saved={saved} viewerId={viewerId}
      fuelSchedule={fuelSchedule} aidSchedule={aidSchedule}
      feelsLike={feels?[feels[0],feels[1]]:null}/>}
    </details>}
    <details className="rsp-details" open={section==='fuel'?true:undefined}>
     <summary>Rennplan, Gel Buddy und weitere Einstellungen öffnen</summary>
     <div>
      {feels&&<p className="rsp-weather">🌡️ Rennwetter: gefühlt <strong>{feels[0]}–{feels[1]} °C</strong>.
       Kleidung und Trinkmenge an Wetter, Durst und Verträglichkeit anpassen.</p>}
    {section!=='fuel'&&calculation&&executionInput&&<RaceExecutionCard saved={saved} weightKg={weightKg} input={executionInput}/>}
    {(section!=='strategy'||(cockpitOpen&&cockpitActive))&&(!offlineMode?<GelInventoryPlanner active={active} goal={goal}
      durationMinutes={useEventPlan?eventPlan?.durationMinutes??null:calculation?.totalMinutes??null} carbsGPerHour={get(draft.carbs)??eventPlan?.suggestedCarbsPerHour??null}
      checkpoints={useEventPlan?eventPlan?.checkpoints:planCheckpoints}
      courseMode={useEventPlan?'laps':draft.courseMode} strategySaved={strategyReady}
      passages={parsedPassages.passages} passagePlan={execution?.passagePlan??null} raceStart={raceStart}
      onScheduleChange={!passagesChanged.current&&(!draft.passages.length||saved)?onGelSchedule:undefined} onAidScheduleChange={!passagesChanged.current&&(!draft.passages.length||saved)?onAidSchedule:undefined}/>:
     <p className="rsp-context">Gel Buddy nutzt offline den zuletzt gesicherten
      Einnahmeplan. Vorrat wird ohne Netz nicht verändert.</p>)}
    {parsedPassages.ok&&<RacePassageSummary passages={parsedPassages.passages} execution={execution} raceStart={raceStart} saved={saved}/>}
    <div className="rsp-ready-notes" aria-label="Vorbereitete Versorgung und Ausrüstung">
     {section!=='strategy'&&draft.fuelNotes&&<article><strong>🥤 Verpflegung und KH</strong><p>{draft.fuelNotes}</p></article>}
     {section!=='fuel'&&draft.stopsNotes&&<article><strong>⏱️ Stopps und Wechsel</strong><p>{draft.stopsNotes}</p></article>}
     {section!=='fuel'&&draft.gearNotes&&<article><strong>🎒 Packliste</strong><p>{draft.gearNotes}</p></article>}
    </div>
    <details className="rsp-edit">
     <summary><Icon name="settings"/> Planwerte, Produkte und Stopps bei Bedarf bearbeiten</summary>
    {section!=='fuel'&&<div className="rsp-section">
     <h3><Icon name="clock"/> Renn- und Pausenstrategie</h3>
     <div className="rsp-grid">
      <label>Streckenart<select aria-label="Streckenart" value={draft.courseMode} disabled={busy}
       onChange={e=>update('courseMode',e.target.value as Mode)}>
       <option value="laps">Rundenrennen</option>
       <option value="point_to_point">Punkt-zu-Punkt-Rennen</option>
       <option value="other">Andere Strecke</option>
      </select></label>
      {draft.courseMode==='laps'?<>
       <NumberField label="Rundenlänge (km)" value={draft.loopKm}
        onChange={v=>update('loopKm',v)} min={0.01} max={100} step="0.01" placeholder="z. B. 6"/>
       <NumberField label="Laufzeit je voller Runde (Min.)" value={draft.movingMinutes}
        onChange={v=>update('movingMinutes',v)} min={10} max={360} placeholder="z. B. 42"/>
       <NumberField label="Normale Pause je Runde (Min.)" value={draft.regularPause}
        onChange={v=>update('regularPause',v)} min={0} max={120} placeholder="z. B. 3"/>
       <NumberField label="Lange Pause alle ... Runden" value={draft.longStopEvery}
        onChange={v=>update('longStopEvery',v)} min={2} max={50} placeholder="z. B. 3"/>
       <NumberField label="Zusätzliche lange Pause (Min.)" value={draft.longStopMinutes}
        onChange={v=>update('longStopMinutes',v)} min={0} max={120} placeholder="z. B. 10"/>
      </>:<label>Geplantes Lauftempo (min/km)<input value={draft.pace}
       disabled={busy} inputMode="text" placeholder="z. B. 06:50"
       onChange={e=>update('pace',e.target.value)}/></label>}
     </div>
     {calculation&&<div className="rsp-estimate" role="status">
      <strong>Deine grobe Zeitrechnung: {calculation.formattedTotal}</strong>
      <span>{calculation.rounds!==null?calculation.rounds+' Runden (letzte ggf. kürzer) · ':''}
       {calculation.movingMinutes} Min. Bewegung
       {calculation.breakMinutes>0?' · '+calculation.breakMinutes+' Min. Pausen':''}
       {calculation.extraStops>0?' · '+calculation.extraStops+' Zusatzstopps':''}</span>
      <small>Nur eine Rechnung aus deinen Eingaben. Wetter, Versorgung und unerwartete Stopps
       können die tatsächliche Zeit verändern.</small>
     </div>}
     <label className="rsp-wide">Stopps, Kleidung, Schuhe oder Wechsel planen
      <textarea rows={2} maxLength={500} value={draft.stopsNotes} disabled={busy}
       placeholder="Wo und wann längere Stopps, Schuhwechsel oder Wechselkleidung?"
       onChange={e=>update('stopsNotes',e.target.value)}/></label>
    </div>}
    {section!=='fuel'&&<RacePassageEditor drafts={draft.passages} distanceKm={Number(goal.distance_km)} execution={execution} disabled={busy||loading||offlineMode||loadedOwner.current!==viewerId||loadedKey.current!==goal.race_date+'|'+goal.race_name} onChange={rows=>update('passages',rows)} raceStart={raceStart} offset={draft.startOffset} onOffsetChange={v=>update('startOffset',v)}/>}
    {!offsetValid&&<p className="rsp-error" role="alert">UTC-Offset ungültig. Bitte z. B. +01:00 eingeben oder Feld leeren.</p>}
    {section!=='strategy'&&<div className="rsp-section">
     <h3><Icon name="droplets"/> Verpflegung &amp; Trinken</h3>
     <div className="rsp-grid">
      <NumberField label="Kohlenhydrate (g/Stunde)" value={draft.carbs}
       onChange={v=>update('carbs',v)} min={0} max={150}/>
      <NumberField label="Trinken (ml/Stunde)" value={draft.fluid}
       onChange={v=>update('fluid',v)} min={0} max={1500}/>
      <NumberField label="Natrium (mg/Stunde, optional)" value={draft.sodium}
       onChange={v=>update('sodium',v)} min={0} max={3000}/>
     </div>
     <label className="rsp-wide">Produkte und Verpflegungspunkte
      <textarea rows={2} maxLength={500} disabled={busy} value={draft.fuelNotes}
       placeholder="Welche Gels, Getränke, Lebensmittel und an welchem Versorgungspunkt?"
       onChange={e=>update('fuelNotes',e.target.value)}/></label>
    </div>}
    {section!=='fuel'&&<div className="rsp-section">
     <h3><Icon name="check-circle"/> Ausrüstung &amp; Organisation</h3>
     <label className="rsp-wide">Packliste, Kleidung, Start und Anfahrt
      <textarea rows={2} maxLength={500} disabled={busy} value={draft.gearNotes}
       placeholder="Wechselkleidung, Ersatzschuhe, Stirnlampe, Anreise usw."
       onChange={e=>update('gearNotes',e.target.value)}/></label>
    </div>}
    </details>
    <div className="rsp-actions">
     <p>Deine Rennstrategie bleibt privat in GARMIN_AI. Keine automatische Trainingsfreigabe.</p>
     <button type="button" disabled={busy||loading||offlineMode||!parsedPassages.ok||!offsetValid||loadedOwner.current!==viewerId||loadedKey.current!==goal.race_date+'|'+goal.race_name} onClick={()=>void save()}>
      <Icon name="check"/> {busy?'Speichere …':'Rennplan speichern'}
     </button>
     </div>
     </div>
    </details>
   </>}
   {!goal&&!loading&&<p>Lege zuerst dein Hauptziel unter <strong>Goals</strong> fest.</p>}
  </div>
 </details>
}
