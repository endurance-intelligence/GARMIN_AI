import {useEffect,useMemo,useRef,useState} from 'react'
import {garminSupabase} from '../lib/garminSupabase'
import {buildGelPlan} from '../lib/gelTiming.mjs'
import {buildPassageFuelPlan} from '../lib/racePortions.mjs'
import type {OwnedFuelProduct,PortionDraft} from '../lib/racePortions.mjs'
import {PassagePortionEditor} from './PassagePortionEditor'
import {buildAidPlan} from '../lib/raceAidPlan.mjs'
import {buildRaceFuelRoadmap} from '../lib/raceFuelRoadmap.mjs'
import {buildRaceCrewBackup} from '../lib/raceCrewBackup.mjs'
import {eventMenuForRace} from '../lib/raceEventMenu.mjs'
import type {AidPlanEvent} from '../lib/raceAidPlan.mjs'
import type {RaceCheckpoint,RacePassagePlan} from '../lib/raceExecution.mjs'
import type {DetailedRacePassage} from '../lib/racePassageDetails.mjs'
import type {GelStock,GelPlanEvent} from '../lib/gelTiming.mjs'
import type {CoachGoal} from '../lib/coachGoal'
import {Icon} from './Icon'
import '../styles/gel-inventory.css'

type Brand='Maurten'|'SiS'|'226ERS'|'Eigene'
type Product={id:string;brand:string;name:string;flavor:string;carbs_g:number|null;
 caffeine_mg:number|null;sodium_mg:number|null;serving_g:number|null;
 official_url:string;is_bulk:boolean;active:boolean}
type Inventory={id:string;user_id:string;catalog_id:string|null;
 custom_brand:string|null;custom_name:string|null;custom_carbs_g:number|null;
 custom_caffeine_mg:number|null;custom_sodium_mg:number|null;
 flavor_note:string;quantity:number;priority:number;note:string;
 custom_kind?:'gel'|'drink'|'food'|'other';custom_serving_label?:string;custom_fluid_ml?:number|null}
type Settings={drink_carbs_g_per_hour:number;allow_caffeine:boolean;
 aid_confirmed:boolean;aid_every_laps:number;aid_drink_mix:'unknown'|'160'|'320'|'custom';
 aid_drink_ml_per_stop:number;aid_custom_carbs_g_per_500:number;
 aid_food_name:string;aid_food_carbs_g_per_stop:number;
 caffeine_start_minute:number;caffeine_max_mg:number;additional_own_drink_confirmed?:boolean}
const initialSettings:Settings={drink_carbs_g_per_hour:0,allow_caffeine:false,
 aid_confirmed:false,aid_every_laps:1,aid_drink_mix:'unknown',aid_drink_ml_per_stop:0,
 aid_custom_carbs_g_per_500:0,aid_food_name:'',aid_food_carbs_g_per_stop:0,
 caffeine_start_minute:360,caffeine_max_mg:100}
const priorities=['','❤ Favorit','✓ Gut verträglich','⚠ Notfallreserve'] as const
const brands:Brand[]=['Maurten','SiS','226ERS','Eigene']
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
const num=(n:unknown)=>n===null||n===undefined?null:Number(n)
const clampInt=(n:number,min:number,max:number)=>Number.isFinite(n)?Math.max(min,Math.min(max,Math.floor(n))):min
function display(p:Product){return p.name+' · '+p.flavor+' · '+
 (p.carbs_g===null?'KH noch nicht verifiziert':fmt(Number(p.carbs_g))+' g KH')+
 (Number(p.caffeine_mg)>0?' · '+p.caffeine_mg+' mg Koffein':'')}
export function GelInventoryPlanner({active,goal,durationMinutes,carbsGPerHour,
 checkpoints,onScheduleChange,onAidScheduleChange,courseMode='laps',strategySaved=true,
 passages=[],passagePlan=null,raceStart=null}:{
 active:boolean;goal:CoachGoal;durationMinutes:number|null;carbsGPerHour:number|null;
 checkpoints?:RaceCheckpoint[];courseMode?:string;strategySaved?:boolean;
 passages?:DetailedRacePassage[];passagePlan?:RacePassagePlan|null;raceStart?:string|null;
 onScheduleChange?:(events:GelPlanEvent[]|null)=>void;
 onAidScheduleChange?:(events:AidPlanEvent[]|null)=>void
}){
 const [catalog,setCatalog]=useState<Product[]>([])
 const [inventory,setInventory]=useState<Inventory[]>([])
 const [userId,setUserId]=useState('')
 const [brand,setBrand]=useState<Brand>('Maurten')
 const [productId,setProductId]=useState('')
 const [flavorNote,setFlavorNote]=useState('')
 const [quantity,setQuantity]=useState(2)
 const [priority,setPriority]=useState(1)
 const [customBrand,setCustomBrand]=useState('')
 const [customName,setCustomName]=useState('')
 const [customKind,setCustomKind]=useState<OwnedFuelProduct['kind']>('gel')
 const [customUnit,setCustomUnit]=useState('Portion')
 const [customFluid,setCustomFluid]=useState('')
 const [customCarbs,setCustomCarbs]=useState('')
 const [customCaffeine,setCustomCaffeine]=useState('')
 const [customSodium,setCustomSodium]=useState('')
 const [settings,setSettings]=useState<Settings>(()=>({...initialSettings,
  aid_drink_mix:eventMenuForRace({raceName:goal.race_name,raceDate:goal.race_date})?'160':'unknown'}))
 const [settingsDirty,setSettingsDirty]=useState(false)
 const [portions,setPortions]=useState<PortionDraft[]>([])
 const [portionsDirty,setPortionsDirty]=useState(false)
 const prefsRevision=useRef<string|null>(null)
 const prefsSchema=useRef(false)
 const prefsEditRevision=useRef(0)
 const prefsScope=useRef('')
 const changePortions=(rows:PortionDraft[])=>{prefsEditRevision.current++;setPortions(rows);setSettings(s=>({...s,additional_own_drink_confirmed:false}));setPortionsDirty(true);setSettingsDirty(true)}
 const changeSettings=(patch:Partial<Settings>)=>{
  prefsEditRevision.current++;setSettings(s=>({...s,...patch,...(patch.drink_carbs_g_per_hour!==undefined?{additional_own_drink_confirmed:false}:{})}));setSettingsDirty(true)
 }
 const [busy,setBusy]=useState('')
 const [loading,setLoading]=useState(true)
 const [notice,setNotice]=useState('')
 const [error,setError]=useState('')
 const [confirmRemove,setConfirmRemove]=useState('')
 const [loadedKey,setLoadedKey]=useState('')
 const [hasSavedPrefs,setHasSavedPrefs]=useState(false)
 const [crewTextOpen,setCrewTextOpen]=useState(false)
 const key=goal.race_date+'|'+goal.race_name
 useEffect(()=>{
  if(!active||!garminSupabase)return
  let live=true
  setLoading(true);setError('');setUserId('');setLoadedKey('');setPortions([]);setInventory([]);setCatalog([]);setHasSavedPrefs(false)
  prefsScope.current='';prefsEditRevision.current++;prefsSchema.current=false;prefsRevision.current=null
  void (async()=>{
   const {data:{session},error:authError}=await garminSupabase.auth.getSession()
   if(authError||!session)throw Error('Für deine Gel-Liste bitte anmelden.')
   const [products,owned,prefs]=await Promise.all([
    garminSupabase.from('garmin_gel_catalog').select('*').eq('active',true)
     .order('brand').order('name').order('flavor'),
    garminSupabase.from('garmin_gel_inventory').select('*')
     .eq('user_id',session.user.id).order('priority').order('updated_at',{ascending:false}),
    garminSupabase.from('garmin_gel_plan_settings').select('*')
     .eq('user_id',session.user.id).eq('race_date',goal.race_date)
     .eq('race_name',goal.race_name).maybeSingle()
   ])
   if(products.error)throw Error('Gel-Katalog: '+products.error.message)
   if(owned.error)throw Error('Dein Gel-Vorrat: '+owned.error.message)
   if(prefs.error)throw Error('Gel-Einstellungen: '+prefs.error.message)
   if(!live)return
   setUserId(session.user.id)
   setCatalog((products.data||[]) as Product[])
   setInventory((owned.data||[]) as Inventory[])
   const confirmed160=Boolean(eventMenuForRace({raceName:goal.race_name,raceDate:goal.race_date}))
   setSettings({...initialSettings,...prefs.data,
    aid_drink_mix:confirmed160?'160':prefs.data?.aid_drink_mix||'unknown',
    drink_carbs_g_per_hour:Number(prefs.data?.drink_carbs_g_per_hour||0),
    allow_caffeine:Boolean(prefs.data?.allow_caffeine)})
   // Never auto-publish changed carb math from conflicting old settings.
   setSettingsDirty(Boolean(confirmed160&&prefs.data&&prefs.data.aid_drink_mix!=='160'))
   if(prefs.data?.passage_portions!==undefined&&(!Array.isArray(prefs.data.passage_portions)||prefs.data.passage_portions.some((p:PortionDraft)=>!p||typeof p.id!=='string'||typeof p.passageId!=='string'||typeof p.productId!=='string'||typeof p.quantity!=='number'||typeof p.confirmed!=='boolean'||typeof p.reserveConfirmed!=='boolean')))throw Error('Gespeicherte Portionen sind ungültig.')
   setPortions(prefs.data?.passage_portions??[]);setPortionsDirty(false)
   prefsRevision.current=typeof prefs.data?.updated_at==='string'?prefs.data.updated_at:null
   prefsSchema.current=Boolean(prefs.data&&Object.prototype.hasOwnProperty.call(prefs.data,'passage_portions'))
   setHasSavedPrefs(Boolean(prefs.data))
   setCrewTextOpen(false)
   prefsScope.current=session.user.id+'|'+key
   setLoadedKey(key)
  })().catch(e=>{if(live)setError(e instanceof Error?e.message:'Gel-Daten nicht verfügbar')})
   .finally(()=>{if(live)setLoading(false)})
  return ()=>{live=false}
 },[active,goal.race_date,goal.race_name,key])
 const options=catalog.filter(p=>p.brand===brand)
 const byId=useMemo(()=>new Map(catalog.map(p=>[p.id,p])),[catalog])
 const selected=options.find(p=>p.id===productId)
 const stock:GelStock[]=useMemo(()=>inventory.map(item=>{
  const p=item.catalog_id?byId.get(item.catalog_id):null
  return {id:item.id,brand:p?.brand||item.custom_brand||'Eigene',
   name:p?.name||item.custom_name||'Eigenes Gel',
   flavor:[p?.flavor||'',item.flavor_note||''].filter(Boolean).join(' · '),
   carbsG:num(p?.carbs_g??item.custom_carbs_g)??NaN,
   caffeineMg:num(p?.caffeine_mg??item.custom_caffeine_mg),
   quantity:item.quantity,priority:item.priority,isBulk:Boolean(p?.is_bulk)||Boolean(item.custom_kind&&item.custom_kind!=='gel')}
 }),[inventory,byId])
 const fuelProducts:OwnedFuelProduct[]=useMemo(()=>inventory.map(item=>{
  const p=item.catalog_id?byId.get(item.catalog_id):null
  return {id:item.id,name:[p?.brand||item.custom_brand,p?.name||item.custom_name,p?.flavor||item.flavor_note].filter(Boolean).join(' · ').slice(0,200),
   kind:p?(p.is_bulk?'other':'gel'):item.custom_kind??'gel',unit:p?(num(p.serving_g)!==null&&Number(p.serving_g)>0?fmt(Number(p.serving_g))+' g':'Portion'):item.custom_serving_label||'Portion',
   carbsG:num(p?.carbs_g??item.custom_carbs_g),caffeineMg:num(p?.caffeine_mg??item.custom_caffeine_mg),
   sodiumMg:num(p?.sodium_mg??item.custom_sodium_mg),fluidMl:p?null:num(item.custom_fluid_ml),stock:item.quantity,priority:item.priority as 1|2|3}
 }),[inventory,byId])
 const portionPlan=useMemo(()=>buildPassageFuelPlan({products:fuelProducts,portions,passagePlan,allowCaffeine:settings.allow_caffeine,
  caffeineStartMinute:settings.caffeine_start_minute,caffeineMaxMg:settings.caffeine_max_mg}),[fuelProducts,portions,passagePlan,settings.allow_caffeine,settings.caffeine_start_minute,settings.caffeine_max_mg])
 const drinkOverlap=portionPlan.rows.some(p=>p.product.kind==='drink')&&Number(settings.drink_carbs_g_per_hour)>0&&!settings.additional_own_drink_confirmed
 const ownDrinkRate=drinkOverlap?0:Number(settings.drink_carbs_g_per_hour)
 const isLap=courseMode==='laps'
 const eventMenu=isLap?eventMenuForRace({raceName:goal.race_name,raceDate:goal.race_date}):null
 const checkpointKey=JSON.stringify((checkpoints||[]).map(c=>[c.index,c.arrivalMinutes,c.departureMinutes,c.pauseMinutes,c.longBreakMinutes,c.finish,c.passageId]))
 const aidPlan=useMemo(()=>buildAidPlan({checkpoints,settings,startTime:goal.race_start_time}),
  [checkpointKey,settings,goal.race_start_time])
 const racePlan=useMemo(()=>buildGelPlan({
  durationMinutes:drinkOverlap||portions.length&&(portionPlan.status==='invalid'||portionPlan.issues?.some(i=>i.reason!=='unconfirmed'))?0:durationMinutes||0,targetCarbsGPerHour:carbsGPerHour??0,
  drinkCarbsGPerHour:ownDrinkRate,
  allowCaffeine:settings.allow_caffeine,inventory:stock.map(p=>({...p,quantity:portionPlan.stock.find(s=>s.id===p.id)?.remaining??p.quantity})),startTime:goal.race_start_time,
  aidEvents:[...(aidPlan.status==='ready'?aidPlan.events:[]),...portionPlan.aidEvents],
  caffeineStartMinute:settings.caffeine_start_minute,
  caffeineMaxMg:portions.length?portionPlan.caffeineRemaining:settings.caffeine_max_mg
 }),[durationMinutes,carbsGPerHour,settings,stock,goal.race_start_time,aidPlan,portionPlan,portions.length,drinkOverlap,ownDrinkRate])
 const roundRoadmap=useMemo(()=>buildRaceFuelRoadmap({
  checkpoints,
  gelEvents:racePlan.status==='ready'?racePlan.events:null,
  aidEvents:aidPlan.status==='ready'?aidPlan.events:
   aidPlan.status==='unconfirmed'?[]:null,
  eventMenu,
  targetCarbsGPerHour:carbsGPerHour,
  ownDrinkCarbsGPerHour:ownDrinkRate,manualPortions:portionPlan.rows
 }),[checkpointKey,racePlan,aidPlan,eventMenu,carbsGPerHour,portionPlan,
   ownDrinkRate])
 useEffect(()=>{
  if(!onScheduleChange||settingsDirty)return
  if(portionsDirty)return // keep last saved schedule while editing
  onScheduleChange(!loading&&loadedKey===key&&racePlan.status==='ready'?
   racePlan.events:null)
 },[onScheduleChange,loading,loadedKey,key,racePlan,settingsDirty])
 useEffect(()=>{
  if(!onAidScheduleChange||settingsDirty)return
  if(portionsDirty)return // no unsaved aid in Runner Mode
  onAidScheduleChange(!loading&&loadedKey===key&&aidPlan.status==='ready'?
   aidPlan.events:null)
 },[onAidScheduleChange,loading,loadedKey,key,aidPlan,settingsDirty])
 const backupSaved=!loading&&loadedKey===key&&hasSavedPrefs&&!settingsDirty&&!portionsDirty
 const crewBackup=useMemo(()=>buildRaceCrewBackup({
  raceName:goal.race_name,raceDate:goal.race_date,
  startTime:goal.race_start_time||'',
  roadmap:roundRoadmap,eventMenu,
  gelScheduleReady:racePlan.status==='ready',
  aidScheduleReady:aidPlan.status==='ready',
  planSaved:backupSaved,courseMode,strategySaved,passages,passagePlan,raceStart,
  manualPortions:portionPlan.rows,manualIssues:drinkOverlap||portions.length>0&&(portionPlan.status==='invalid'||Boolean(portionPlan.issues?.length))
 }),[goal.race_name,goal.race_date,goal.race_start_time,roundRoadmap,eventMenu,
   racePlan.status,aidPlan.status,backupSaved,courseMode,strategySaved,passages,passagePlan,raceStart,portionPlan,portions.length,drinkOverlap])
 const canExportCrew=backupSaved&&crewBackup.status!=='missing'&&strategySaved&&!drinkOverlap&&(!portions.length||portionPlan.status!=='invalid')
 const crewFilename='race-crew-'+goal.race_date.replace(/[^0-9-]/g,'')+'.txt'
 async function copyCrewBackup(){
  if(!canExportCrew)return
  try{
   if(!navigator.clipboard?.writeText)throw Error('Clipboard not available')
   await navigator.clipboard.writeText(crewBackup.text)
   setNotice('Crew-Spickzettel kopiert. Bitte in Notizen oder an die Crew senden.')
  }catch{
   setCrewTextOpen(true)
   setNotice('Direktes Kopieren auf diesem Gerät nicht verfügbar. Text unten manuell auswählen und sichern.')
  }
 }
 function downloadCrewBackup(){
  if(!canExportCrew)return
  try{
   const blob=new Blob([crewBackup.text],{type:'text/plain;charset=utf-8'})
   const url=URL.createObjectURL(blob)
   const anchor=document.createElement('a')
   anchor.href=url;anchor.download=crewFilename
   document.body.appendChild(anchor);anchor.click();anchor.remove()
   window.setTimeout(()=>URL.revokeObjectURL(url),1500)
   setNotice('Crew-Spickzettel als Textdatei erstellt. Im Downloadordner sichern.')
  }catch{
   setCrewTextOpen(true)
   setNotice('Dateidownload nicht möglich. Spickzettel unten manuell kopieren.')
  }
 }
 const ordered=[...inventory].sort((a,b)=>a.priority-b.priority||
  (byId.get(a.catalog_id||'')?.brand||a.custom_brand||'').localeCompare(
  byId.get(b.catalog_id||'')?.brand||b.custom_brand||''))
 const totalStock=inventory.reduce((n,x)=>n+Number(x.quantity||0),0)
 async function addGel(){
  if(busy||!garminSupabase||!userId)return
  setError('');setNotice('')
  const count=clampInt(quantity,0,500)
  if(count<1){setError('Bitte mindestens ein Gel als vorhandene Menge wählen.');return}
  if(brand!=='Eigene'&&!selected){setError('Bitte ein konkretes Gel auswählen.');return}
  const hasNum=(text:string)=>text.trim()!==''&&Number.isFinite(Number(text))
  const optional=(text:string,max:number,integer=false)=>!text.trim()||(hasNum(text)&&Number(text)>=0&&Number(text)<=max&&(!integer||Number.isInteger(Number(text))))
  if(brand==='Eigene'&&(!customName.trim()||customName.trim().length<2||!customBrand.trim()||!customUnit.trim()||
   !optional(customCarbs,250)||!optional(customCaffeine,500,true)||!optional(customSodium,3000,true)||!optional(customFluid,3000))){
   setError('Eigene Produkte: Bitte Hersteller, Produkt, Portion und bekannte Nährwerte prüfen. Unbekannte Werte leer lassen.');return
  }
  const payload={
   user_id:userId,catalog_id:brand==='Eigene'?null:selected?.id||null,
   custom_brand:brand==='Eigene'?customBrand.trim():null,
   custom_name:brand==='Eigene'?customName.trim():null,
   custom_carbs_g:brand==='Eigene'&&hasNum(customCarbs)?Number(customCarbs):null,
   ...(brand==='Eigene'?{custom_kind:customKind,custom_serving_label:customUnit.trim(),custom_fluid_ml:hasNum(customFluid)?Number(customFluid):null}:{}),
   custom_caffeine_mg:brand==='Eigene'?(hasNum(customCaffeine)?Number(customCaffeine):null):null,
   custom_sodium_mg:brand==='Eigene'?(hasNum(customSodium)?Number(customSodium):null):null,
   flavor_note:flavorNote.trim(),quantity:count,priority,note:'',
   updated_at:new Date().toISOString()
  }
  setBusy('add')
  try{
   const {data,error:dbError}=await garminSupabase.from('garmin_gel_inventory')
    .insert(payload).select('*').single()
   if(dbError||!data)throw Error(dbError?.message||'Gel nicht gespeichert.')
   setInventory(old=>[data as Inventory,...old])
   setNotice('Produkt gespeichert und in deinen Vorrat aufgenommen.')
   setFlavorNote('');setQuantity(2);setProductId('')
   if(brand==='Eigene'){setCustomName('');setCustomCarbs('');setCustomCaffeine('');setCustomSodium('');setCustomFluid('')}
  }catch(e){setError(e instanceof Error?e.message:'Gel konnte nicht hinzugefügt werden.')}
  finally{setBusy('')}
 }
 async function changeStock(item:Inventory,patch:Partial<Pick<Inventory,'quantity'|'priority'>>){
  if(busy||!garminSupabase||!userId)return
  const update={
   ...(patch.quantity!==undefined?{quantity:clampInt(Number(patch.quantity),0,500)}:{}),
   ...(patch.priority!==undefined?{priority:clampInt(Number(patch.priority),1,3)}:{}),
   updated_at:new Date().toISOString()
  }
  setBusy(item.id);setError('')
  try{
   const {data,error:dbError}=await garminSupabase.from('garmin_gel_inventory')
    .update(update).eq('id',item.id).eq('user_id',userId).select('*').single()
   if(dbError||!data)throw Error(dbError?.message||'Keine Aktualisierung bestätigt.')
   setInventory(old=>old.map(x=>x.id===item.id?data as Inventory:x))
  }catch(e){setError(e instanceof Error?e.message:'Gel nicht aktualisiert.')}
  finally{setBusy('')}
 }
 async function removeGel(item:Inventory){
  if(busy||!garminSupabase||!userId)return
  setBusy(item.id);setError('')
  try{
   const {data,error:dbError}=await garminSupabase.from('garmin_gel_inventory')
    .delete().eq('id',item.id).eq('user_id',userId).select('id').single()
   if(dbError||!data)throw Error(dbError?.message||'Löschen nicht bestätigt.')
   setInventory(old=>old.filter(x=>x.id!==item.id))
   setConfirmRemove('');setNotice('Gel aus deinem Vorrat entfernt.')
  }catch(e){setError(e instanceof Error?e.message:'Gel nicht entfernt.')}
  finally{setBusy('')}
 }
 async function saveSettings(){
  if(busy||loading||!garminSupabase||!userId||loadedKey!==key)return
  if(portionsDirty&&!strategySaved){setError('Zuerst die aktuelle Rennstrategie speichern.');return}
  if(drinkOverlap){setError('Bitte zusätzliche eigene Getränke von bereits geplanten Portionen trennen.');return}
  if(portions.length&&portionPlan.status==='invalid'){setError('Bitte die Portionsangaben korrigieren.');return}
  const writeScope=userId+'|'+key,writeRevision=prefsEditRevision.current
  setBusy('settings');setError('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(session?.user.id!==userId)throw Error('Bitte neu anmelden und den Verpflegungsplan erneut laden.')
   const payload={user_id:userId,race_date:goal.race_date,race_name:goal.race_name,
    drink_carbs_g_per_hour:clampInt(Number(settings.drink_carbs_g_per_hour),0,150),
    allow_caffeine:settings.allow_caffeine,
    aid_confirmed:settings.aid_confirmed,
    aid_every_laps:clampInt(settings.aid_every_laps,1,25),
    aid_drink_mix:settings.aid_drink_mix,
    aid_drink_ml_per_stop:clampInt(settings.aid_drink_ml_per_stop,0,1000),
    aid_custom_carbs_g_per_500:clampInt(settings.aid_custom_carbs_g_per_500,0,150),
    aid_food_name:settings.aid_food_name.trim().slice(0,90),
    aid_food_carbs_g_per_stop:clampInt(settings.aid_food_carbs_g_per_stop,0,120),
    caffeine_start_minute:clampInt(settings.caffeine_start_minute,0,1440),
    caffeine_max_mg:clampInt(settings.caffeine_max_mg,0,400),
    updated_at:new Date().toISOString()}
   if(prefsSchema.current||portionsDirty){
    const row={...payload,passage_portions:portions,additional_own_drink_confirmed:Boolean(settings.additional_own_drink_confirmed)}
    const table=garminSupabase.from('garmin_gel_plan_settings')
    const write=prefsRevision.current?table.update(row).eq('user_id',userId).eq('race_date',goal.race_date).eq('race_name',goal.race_name).eq('updated_at',prefsRevision.current):table.insert(row)
    const {data,error:dbError}=await write.select('race_date,updated_at,passage_portions,additional_own_drink_confirmed').maybeSingle()
    if(dbError||!data)throw Error(dbError?.message||'Verpflegungsplan inzwischen geändert. Bitte neu laden.')
    const {data:verified,error:readError}=await garminSupabase.from('garmin_gel_plan_settings').select('race_date,updated_at,passage_portions,additional_own_drink_confirmed')
     .eq('user_id',userId).eq('race_date',goal.race_date).eq('race_name',goal.race_name).maybeSingle()
    const canonical=(values:PortionDraft[])=>values.map(p=>[p.id,p.passageId,p.productId,p.quantity,p.confirmed,p.reserveConfirmed])
    if(readError||!verified||verified.updated_at!==data.updated_at||verified.additional_own_drink_confirmed!==Boolean(settings.additional_own_drink_confirmed)||!Array.isArray(verified.passage_portions)||JSON.stringify(canonical(verified.passage_portions))!==JSON.stringify(canonical(portions)))throw Error('Portionsspeicherung nicht eindeutig bestätigt. Bitte neu laden.')
    if(prefsScope.current!==writeScope)return
    prefsRevision.current=verified.updated_at;prefsSchema.current=true
   }else{
    const {data,error:dbError}=await garminSupabase.from('garmin_gel_plan_settings')
     .upsert(payload,{onConflict:'user_id,race_date,race_name'}).select('race_date').single()
    if(dbError||!data)throw Error(dbError?.message||'Einstellungen nicht gespeichert.')
    if(prefsScope.current!==writeScope)return
    prefsRevision.current=payload.updated_at
   }
   if(prefsEditRevision.current!==writeRevision){setNotice('Vorheriger Stand gespeichert. Neuere Änderungen sind noch offen.');return}
   setPortionsDirty(false)
   setSettingsDirty(false)
   setHasSavedPrefs(true)
   setCrewTextOpen(false)
   setNotice('Verpflegungs- und Koffeinplanung für diesen Wettkampf gespeichert.')
  }catch(e){setError(e instanceof Error?e.message:'Einstellungen konnten nicht gespeichert werden.')}
  finally{setBusy('')}
 }
 if(!active)return null
 return <section className="gip-root" aria-label="Deine Gels, Vorrat, Priorität und Einnahmeplanung">
  <header className="gip-header">
   <div><small>RACE PREP / GEL BUDDY</small><h3>Deine Produkte. Deine Favoriten. Dein Zeitplan.</h3>
    <p>Gels, Getränke und Essen in einem Vorrat. Automatische Gelplanung und bestätigte Portionen werden gemeinsam gerechnet.</p></div>
   <div className="gip-total"><strong>{totalStock}</strong><span>Portionen im Vorrat</span></div>
  </header>
  {error&&<p role="alert" className="gip-error">{error}</p>}
  {notice&&<p role="status" className="gip-success">{notice}</p>}
  {loading?<p className="gip-note">Lade Hersteller und deinen privaten Vorrat …</p>:<>
   <div className="gip-brands" role="group" aria-label="Gel-Marke auswählen">
    {brands.map(b=><button type="button" key={b} className={brand===b?'active':''}
     onClick={()=>{setBrand(b);setProductId('');setError('')}}>{b}</button>)}
   </div>
   <div className="gip-add">
    <div className="gip-add-product">
    {brand!=='Eigene'?<label>Gel aus dem {brand}-Sortiment
     <select value={productId} onChange={e=>setProductId(e.target.value)}>
      <option value="">Produkt und Variante wählen</option>
      {options.map(p=><option value={p.id} key={p.id}>{display(p)}</option>)}
     </select></label>:<div className="gip-custom">
      <label>Hersteller<input maxLength={80} value={customBrand} placeholder="z. B. PowerBar"
       onChange={e=>setCustomBrand(e.target.value)}/></label>
      <label>Produkt<input maxLength={120} value={customName} placeholder="Produktname"
       onChange={e=>setCustomName(e.target.value)}/></label>
      <label>Produktart<select value={customKind} onChange={e=>setCustomKind(e.target.value as OwnedFuelProduct['kind'])}><option value="gel">Gel</option><option value="drink">Getränk</option><option value="food">Essen</option><option value="other">Sonstiges</option></select></label>
      <label>Portion (z. B. 500 ml, ein Riegel)<input maxLength={80} value={customUnit} onChange={e=>setCustomUnit(e.target.value)}/></label>
      <label>KH pro Portion (g, optional)<input type="number" min={0} max={250} step=".1"
       value={customCarbs} onChange={e=>setCustomCarbs(e.target.value)}/></label>
      <label>Koffein pro Portion (mg, optional)<input type="number" min={0} max={500}
       value={customCaffeine} onChange={e=>setCustomCaffeine(e.target.value)}/></label>
      <label>Natrium pro Portion (mg, optional)<input type="number" min={0} max={3000}
       value={customSodium} placeholder="Unbekannt" onChange={e=>setCustomSodium(e.target.value)}/></label>
      <label>Flüssigkeit pro Portion (ml, optional)<input type="number" min={0} max={3000} step=".1" value={customFluid} placeholder="Unbekannt" onChange={e=>setCustomFluid(e.target.value)}/></label>
     </div>}
     {(selected||brand==='Eigene')&&<label>Geschmack/Notiz (optional)
      <input maxLength={100} value={flavorNote} placeholder="z. B. Neutral, Salty Strawberry"
       onChange={e=>setFlavorNote(e.target.value)}/></label>}
     {selected&&<p className="gip-product-detail">
      {selected.carbs_g!==null?fmt(Number(selected.carbs_g))+' g KH / Portion':'KH-Gehalt noch offen'}
      {selected.caffeine_mg!==null?' · '+selected.caffeine_mg+' mg Koffein':''}
      {selected.sodium_mg!==null?' · '+selected.sodium_mg+' mg Natrium':''}
      {selected.is_bulk?' · Mix/Flask: keine automatische Gel-Einnahme':''}
      {' · '}<a href={selected.official_url} target="_blank" rel="noreferrer">Herstellerdaten</a>
     </p>}
    </div>
    <label>Menge (Portionen)<input type="number" min={1} max={500} step={1}
     value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label>
    <label>Deine Priorität<select value={priority} onChange={e=>setPriority(Number(e.target.value))}>
     <option value={1}>❤ Favorit – zuerst</option>
     <option value={2}>✓ Gut – alternativ</option>
     <option value={3}>⚠ Nur im Notfall</option>
    </select></label>
    <button className="gip-add-button" type="button" disabled={!!busy||!userId}
     onClick={()=>void addGel()}><Icon name="plus"/> {busy==='add'?'Speichere …':'Zu meinem Vorrat'}</button>
   </div>
   <div className="gip-inventory">
    <div className="gip-subheading"><strong>Mein Produktvorrat &amp; Reihenfolge</strong>
     <small>Favoriten vor Alternativen · Notfallreserve bleibt außen vor</small></div>
    {!ordered.length?<p className="gip-empty">Noch keine Gels ausgewählt. Wähle oben deine Produkte und wie viele du hast – wir rechnen danach automatisch.</p>:
     <div className="gip-rows">{ordered.map(item=>{
      const x=stock.find(p=>p.id===item.id)
      return <div className={'gip-row gip-priority-'+item.priority} key={item.id}>
       <div className="gip-row-main">
        <strong>{x?.brand} · {x?.name}</strong>
        <span>{x?.flavor} · {Number.isFinite(x?.carbsG)?fmt(x!.carbsG)+' g KH':'KH ungeprüft'}
         {(x?.caffeineMg||0)>0?' · '+x?.caffeineMg+' mg Koffein':''}</span>
       </div>
       <div className="gip-row-controls">
        <div className="gip-stepper"><button type="button" aria-label="Ein Gel weniger" disabled={!!busy||item.quantity===0}
         onClick={()=>void changeStock(item,{quantity:item.quantity-1})}>−</button>
         <span>{item.quantity} ×</span>
         <button type="button" aria-label="Ein Gel mehr" disabled={!!busy||item.quantity>=500}
          onClick={()=>void changeStock(item,{quantity:item.quantity+1})}>+</button></div>
        <select aria-label="Priorität für Gel" disabled={!!busy} value={item.priority}
         onChange={e=>void changeStock(item,{priority:Number(e.target.value)})}>
         {[1,2,3].map(i=><option value={i} key={i}>{priorities[i]}</option>)}
        </select>
        {confirmRemove===item.id?<div className="gip-remove-confirm">
         <button type="button" disabled={!!busy} onClick={()=>void removeGel(item)}>Löschen</button>
         <button type="button" onClick={()=>setConfirmRemove('')}>Abbrechen</button>
        </div>:<button className="gip-remove" type="button" title="Aus Vorrat entfernen"
         onClick={()=>setConfirmRemove(item.id)}><Icon name="trash-2"/></button>}
       </div>
      </div>
     })}</div>}
   </div>
   <div className="gip-planner">
    <div className="gip-subheading"><strong>Verpflegung auf der Strecke · Getränke + Essen + Gels</strong>
     <small>Alle Kohlenhydratquellen in einem Plan – nichts als gegessen markieren</small></div>
    <PassagePortionEditor passages={passages} products={fuelProducts} portions={portions} plan={portionPlan} disabled={!!busy||loading||!strategySaved} onChange={changePortions}/>
    {portionPlan.rows.some(p=>p.product.kind==='drink')&&Number(settings.drink_carbs_g_per_hour)>0&&<div className="gip-portion-row"><label className="gip-portion-check"><input type="checkbox" checked={Boolean(settings.additional_own_drink_confirmed)} disabled={!!busy} onChange={e=>{setPortionsDirty(true);changeSettings({additional_own_drink_confirmed:e.target.checked})}}/> Eigene Getränke pro Stunde sind zusätzliche Getränke, nicht bereits in den individuellen Portionen enthalten.</label>{drinkOverlap&&<p className="gip-note" role="status">Bis zur Bestätigung wird kein überschneidender automatischer Gelplan berechnet.</p>}</div>}
    {eventMenu&&<details className="gip-event-menu">
     <summary>Heartbeat · bestätigtes Verpflegungsangebot ansehen</summary>
     <p><strong>KH-Quellen & Essen:</strong> {eventMenu.carbs.join(' · ')}</p>
     <p><strong>Warm & salzig:</strong> {eventMenu.saltyWarm.join(' · ')}</p>
     <p><strong>Weitere Getränke:</strong> {eventMenu.otherDrinks.join(' · ')}</p>
     <p><strong>Koffeinhaltige Optionen:</strong> {eventMenu.caffeine.join(' · ')}.
      Cola, Kaffee und Tee bleiben in deiner Koffeinpause außerhalb der automatisch
      geplanten Versorgung.</p>
     <p className="gip-guidance">{eventMenu.note}</p>
    </details>}
    <p className="gip-guidance">{eventMenu?
     'MAURTEN Drink Mix 160 ist bestätigt und frei verfügbar. Offen bleiben deine geplante Portion, die tatsächliche Mischung vor Ort und die Verfügbarkeit der anderen Speisen am jeweiligen Stopp.':
     'Welche Getränke und Lebensmittel es gibt, musst du noch prüfen.'}
     {' '}Ohne ausdrücklich bestätigte Mengen werden dafür
     <strong> 0 g KH </strong> angerechnet. Erst dann werden geplante
     Gel-Portionen entsprechend reduziert.</p>
    <fieldset className="gip-aid">
     <legend>Versorgung an der Strecke</legend>
     <div className="gip-aid-fields">
      {eventMenu?<div className="gip-mix-confirmed">
       <strong>MAURTEN Drink Mix 160 · frei am Versorgungsstopp</strong>
       <span>Aus großem Behälter, keine begrenzte Ausgabeportion.
        Bei Standardmischung: 40 g KH je 500 ml.
        Nur die von dir eingeplante Menge zählt in die KH-Bilanz.
        Zubereitung vor Ort prüfen.</span>
      </div>:<label>Welche Maurten Drink-Mix-Variante wird ausgeschenkt?
       <select value={settings.aid_drink_mix}
        onChange={e=>changeSettings({aid_drink_mix:e.target.value as Settings['aid_drink_mix']})}>
        <option value="unknown">Noch ungeklärt – nicht berechnen</option>
        <option value="160">Drink Mix 160 · 40 g KH / 500 ml</option>
        <option value="320">Drink Mix 320 · 80 g KH / 500 ml</option>
        <option value="custom">Andere bestätigte Mischung</option>
       </select></label>}
      {settings.aid_drink_mix==='custom'&&<label>Bestätigte KH je 500 ml
       <input type="number" min={0} max={150} step={1}
        value={settings.aid_custom_carbs_g_per_500}
        onChange={e=>changeSettings({aid_custom_carbs_g_per_500:Number(e.target.value)})}/>
      </label>}
      <label>{eventMenu?'Geplanter Drink Mix 160 je Stopp (ml; 0 = noch offen)':
       'Geplante Getränkemenge je Versorgung (ml)'}
       <input type="number" min={0} max={1000} step={50}
        value={settings.aid_drink_ml_per_stop}
        onChange={e=>changeSettings({aid_drink_ml_per_stop:Number(e.target.value)})}/>
      </label>
      {eventMenu&&<div className="gip-mix-quick">
       <span>Drink Mix 160 · geplante Portion schnell wählen</span>
       <div>{[0,150,250,500].map(ml=><button type="button" key={ml}
        className={settings.aid_drink_ml_per_stop===ml?'is-selected':''}
        aria-pressed={settings.aid_drink_ml_per_stop===ml}
        onClick={()=>changeSettings({aid_drink_ml_per_stop:ml})}>
        {ml===0?'Noch offen':ml+' ml · '+fmt(ml*40/500)+' g KH'}</button>)}</div>
       <small>Nur eine Planmenge für die Vorschau, keine Trinkpflicht und kein Ist-Verbrauch.
        Erst mit aktivierter Bestätigung und gespeichertem Plan anrechnen.</small>
      </div>}
      {checkpoints?.some(c=>c.passageId)&&<p className="gip-guidance">Individuell geplante Rundengrenzen erhalten keine pauschalen Portionswerte. Ihre Mengen bleiben offen, bis sie ausdrücklich bestätigt sind.</p>}
      <label>Verpflegung alle wie viele Runden?
       <input type="number" min={1} max={25} step={1}
        value={settings.aid_every_laps}
        onChange={e=>changeSettings({aid_every_laps:Number(e.target.value)})}/>
      </label>
      <label>Welche Lebensmittel gibt es? (mit Komma trennen)
       <input maxLength={90} value={settings.aid_food_name} placeholder="z. B. Nudeln, Brötchen, Banane"
        onChange={e=>changeSettings({aid_food_name:e.target.value})}/>
      </label>
      <label>KH je Essensportion (g; bei wechselndem Essen lieber 0)
       <input type="number" min={0} max={120} step={1}
        value={settings.aid_food_carbs_g_per_stop}
        onChange={e=>changeSettings({aid_food_carbs_g_per_stop:Number(e.target.value)})}/>
      </label>
     </div>
     <p className="gip-guidance">Die genannten Speisen werden rundenweise abgewechselt.
      Ein Wert für Essen-KH gilt nur, wenn jede gewählte Portion wirklich ungefähr
      diese Menge liefert. Bei unbekannten Portionsgrößen 0 g eintragen:
      Die Essensidee erscheint trotzdem, wird aber nicht als KH gutgeschrieben.</p>
     {eventMenu&&<p className="gip-guidance">Der große Pott ist kein Trinkziel.
      Trinke nach Durst, Wetter und erprobter Verträglichkeit – nicht unbegrenzt.
      250 ml entsprechen bei Standardmischung etwa 20 g KH; bei 0 ml wird
      nichts angerechnet. Die tatsächlich getrunkene Menge ist damit nicht bestätigt.</p>}
     <label className="gip-check"><input type="checkbox" checked={settings.aid_confirmed}
      onChange={e=>changeSettings({aid_confirmed:e.target.checked})}/>
      Die ausgewählten Getränke, Mengen und Lebensmittel sind geprüft – als Plan berücksichtigen</label>
     {aidPlan.status!=='ready'?<p className="gip-note">Noch keine bestätigten KH aus dem Streckenangebot.
      {aidPlan.status==='unknown-concentration'?' Drink-Mix-Variante oder KH-Konzentration ergänzen.':''}
      {aidPlan.status==='unknown-food'?' Für geplantes Essen das Lebensmittel angeben.':''}
     </p>:<p className="gip-aid-total">
      {aidPlan.stops} Versorgungsstopps · {fmt(aidPlan.drinkCarbsG)} g KH Getränk +
      {' '}{fmt(aidPlan.foodCarbsG)} g KH Essen =
      {' '}<strong>{fmt(aidPlan.totalCarbsG)} g KH an der Strecke geplant.</strong>
      {' '}Nur wenn du diese Portionen tatsächlich nimmst – kein Ist-Verbrauch.</p>}
    </fieldset>
    <div className="gip-settings">
     <label>KH aus eigenen Getränken außerhalb der Stationen (g/h)
      <input type="number" min={0} max={150} step={1} value={settings.drink_carbs_g_per_hour}
       onChange={e=>changeSettings({drink_carbs_g_per_hour:Number(e.target.value)})}/>
     </label>
     <label className="gip-check"><input type="checkbox" checked={settings.allow_caffeine}
      onChange={e=>changeSettings({allow_caffeine:e.target.checked})}/>
      Koffein-Gels aus deinem Vorrat ausdrücklich einplanen</label>
     <label>Frühester Koffeinzeitpunkt (Minuten nach Start)
      <input type="number" min={0} max={1440} step={20}
       value={settings.caffeine_start_minute}
       onChange={e=>changeSettings({caffeine_start_minute:Number(e.target.value)})}/>
     </label>
     <label>Maximal geplantes Koffein aus Gels (mg)
      <input type="number" min={0} max={400} step={25}
       value={settings.caffeine_max_mg}
       onChange={e=>changeSettings({caffeine_max_mg:Number(e.target.value)})}/>
     </label>
     <p className="gip-guidance">Koffein ist aus. Du bist derzeit in der Koffeinpause:
      keine Cola/Red Bull im Plan. Bei Freigabe nur Gels mit ausgewiesenem Koffeingehalt
      aus deinem Bestand, nicht vor der gewählten Rennminute und nur innerhalb des Limits.
      Koffeinmenge und Verträglichkeit vor dem Wettkampf prüfen; nicht mehrere Quellen addieren.</p>
     <button type="button" disabled={!!busy||!loadedKey}
      onClick={()=>void saveSettings()}>{settingsDirty?'Verpflegungsplan speichern':'Einstellungen speichern'}</button>
     {settingsDirty&&<p className="gip-note">Änderungen sind nur eine Vorschau.
      Erst nach Speichern werden sie im Runner Mode übernommen.</p>}
    </div>
    {racePlan.status==='ready'?<>
     <div className="gip-stats">
      <div><small>KH-Ziel gesamt</small><strong>{fmt(racePlan.totalTargetCarbsG||0)} g</strong></div>
      <div><small>KH auf der Strecke</small><strong>{fmt(racePlan.aidCarbsG||0)} g</strong></div>
      <div><small>KH eigene Getränke</small><strong>{fmt(racePlan.ownDrinkCarbsG||0)} g</strong></div>
      <div><small>Gel-KH geplant</small><strong>{fmt(racePlan.plannedCarbsG||0)} g</strong></div>
      <div><small>Gel-Portionen</small><strong>{racePlan.events.length}</strong></div>
      <div><small>KH noch offen</small><strong>{fmt(racePlan.uncoveredG||0)} g</strong></div>
     </div>
     {racePlan.caffeineMg>0&&<p className="gip-aid-total">
      Koffein: {racePlan.caffeineMg} mg aus geplanten Gels; frühestens
      {' '}+{settings.caffeine_start_minute} Min. Nur Planung, keine bestätigte Einnahme.</p>
     }
     {roundRoadmap.status==='ready'&&
      roundRoadmap.totals?.targetCarbsG!==null&&
      roundRoadmap.totals?.openCarbsG!==null&&
      <div className="gip-carb-balance" aria-label="Geplante Kohlenhydratbilanz">
       <div><small>KH-Richtwert laut Rennstrategie</small>
        <strong>{fmt(roundRoadmap.totals!.targetCarbsG!)} g</strong></div>
       <div><small>Aus eingeplanten Quellen</small>
        <strong>{fmt(roundRoadmap.totals!.plannedTotalCarbsG)} g</strong></div>
       <div><small>Rechnerisch noch offen</small>
        <strong>{fmt(roundRoadmap.totals!.openCarbsG!)} g</strong></div>
       <p>Die Summe berücksichtigt geplante Gels, bestätigte Speiseportionen,
        Drink Mix 160 und eigene Getränke. Essen ohne verifizierte Portions-KH
        bleibt bewusst außen vor. Das KH-Ziel ist ein Richtwert über das
        gesamte Rennen, keine Aufforderung zum hektischen Nachholen.</p>
      </div>}
     {roundRoadmap.status==='ready'&&
      <details className="gip-crew-backup">
       <summary><Icon name="clipboard-list"/> Crew-Spickzettel für den Renntag sichern</summary>
       <p>{isLap?'Runden':'Streckenablauf'} und individuelle Versorgungspassagen mit Soll-Uhrzeiten, Gels, Essen, Trinkplan,
        Pausen und geplantem Koffein. Nur Sollwerte, kein Live-Tracking.
        Als Textdatei oder in deinen Notizen auch ohne Internet lesbar.</p>
       {!strategySaved&&<p className="gip-note">Zuerst die aktuelle Rennstrategie speichern. Ungespeicherte Versorgungspassagen werden nicht exportiert.</p>}
       {(!hasSavedPrefs||settingsDirty||loading||loadedKey!==key)&&
        <p className="gip-note">Zuerst den Verpflegungsplan für diesen Wettkampf
         speichern. Eine ungespeicherte Vorschau wird nicht als Rennbackup ausgegeben.</p>}
       {canExportCrew&&crewBackup.warnings.length>0&&
        <p className="gip-note">Dieser Spickzettel enthält offene Punkte:
         {' '}{crewBackup.warnings.join(' · ')}.
         Bitte den Plan vor dem Start prüfen.</p>}
       <div className="gip-crew-actions">
        <button type="button" disabled={!canExportCrew} onClick={()=>void copyCrewBackup()}>
         <Icon name="copy"/> Spickzettel kopieren</button>
        <button type="button" disabled={!canExportCrew} onClick={downloadCrewBackup}>
         <Icon name="download"/> Als TXT sichern</button>
        <button type="button" disabled={!canExportCrew}
         onClick={()=>setCrewTextOpen(v=>!v)}>
         <Icon name="file-text"/> {crewTextOpen?'Text schließen':'Text anzeigen'}</button>
       </div>
       {crewTextOpen&&canExportCrew&&<textarea className="gip-crew-text"
        aria-label="Crew-Spickzettel zum manuellen Kopieren"
        readOnly rows={12} value={crewBackup.text}/>}
       <p className="gip-disclaimer">Backup nur vor dem Start erstellen und außerhalb
        von GARMIN_AI sichern. Beim Speichern neuer Verpflegungseinstellungen bitte
        die Datei erneut erzeugen. Ein exportierter Text aktualisiert sich nicht automatisch.</p>
      </details>}
     {roundRoadmap.status==='ready'&&<details className="gip-round-plan">
      <summary>{isLap?roundRoadmap.rounds.length+' Runden':'Gesamte Strecke'} · Essensfahrplan, Pausen und Koffein ansehen
       <small>{roundRoadmap.totals?.longStops||0} längere Stopps · nur Planung</small>
      </summary>
      <p className="gip-guidance">Früh: kleine, verträgliche Snacks. Bei längeren Pausen:
       ruhig etwas Festes essen, sofern angeboten und erprobt. Später:
       gut verdauliche Portionen statt Experimente.
       Koffein erscheint ausschließlich, wenn ein freigegebenes Koffein-Gel
       für den jeweiligen Abschnitt tatsächlich eingeplant wurde.</p>
      {settingsDirty&&<p className="gip-note">Vorschau mit ungespeicherten Einstellungen.
       Im Runner Mode bleibt bis zum Speichern die bisherige Planung aktiv.</p>}
      <div className="gip-round-list">{roundRoadmap.rounds.map(r=>
       <div className={'gip-round-row'+(r.breakType==='long'?' is-long':'')} key={'fuel-round-'+r.round}>
        <div className="gip-round-number"><strong>{isLap?r.round:'Ziel'}</strong>
         <small>{r.phaseName}</small></div>
        <div className="gip-round-body">
         <div className="gip-round-meta"><span>{r.pauseName}{r.finish?'': ' · '+r.pauseMinutes+' Min.'}</span>
          {r.caffeineMg>0&&<span className="gip-round-caf">
           Koffein geplant: {r.caffeineMg} mg</span>}</div>
         <strong>{r.primaryKind==='gel'?
          r.gelCount+' Gel'+(r.gelCount===1?'':'s')+' laut Plan':
          r.finish?'Im Ziel nach Bedarf':r.primary||'Keine Portion bestätigt'}</strong>
         {r.primaryKind==='gel'&&<small>{r.gelNames.join(' · ')}</small>}
         {!r.finish&&<small>{r.primaryKind==='gel'?
          r.foodIsAdditional?
           'Essen zusätzlich berücksichtigt: '+r.alternative:
           (r.menuAvailable?'Aus dem Veranstalterangebot (Stopp/Portion offen): ':
            'Essenidee (kein automatischer Ersatz): ')+r.alternative:
          r.foodConfirmed?'Essensportion für diesen Abschnitt geplant.':
          r.menuAvailable?'Veranstalterangebot · Stopp und Portion noch offen.':
          'Essen nur falls vorhanden und gut verträglich.'}</small>}
         <small>{r.coachHint}</small>
        </div>
        <div className="gip-round-carbs">
         <strong>{r.targetCarbsG!==null?
          fmt(r.plannedTotalCarbsG)+' / '+fmt(r.targetCarbsG)+' g KH':
          fmt(r.plannedTotalCarbsG)+' g KH geplant'}</strong>
         <small>Gels {fmt(r.gelCarbsG)} · Essen {fmt(r.foodCarbsG)} ·
          Drink Mix {fmt(r.drinkCarbsG)} · eigene Drinks {fmt(r.ownDrinkCarbsG)}{r.manualCarbsG>0?' · individuelle Portionen '+fmt(r.manualCarbsG):''}</small>
         {r.openCarbsG!==null&&<small className="gip-round-open">
          {r.openCarbsG>0?
           fmt(r.openCarbsG)+' g rechnerisch offen':
           'Abschnitts-Richtwert rechnerisch abgedeckt'}
         </small>}
         <small>Nur Planung · kein Ist-Verbrauch</small>
        </div>
       </div>)}</div>
      <p className="gip-disclaimer">{roundRoadmap.note}
       Die Bilanz verteilt deine eingetragenen eigenen Getränke anhand der
       geplanten Bewegungs- und Pausenzeit auf die Abschnitte. Schwankungen sind normal; keine Portion gilt als tatsächlich getrunken
       oder gegessen.</p>
     </details>}
     {aidPlan.status==='ready'&&aidPlan.events.length>0&&<details className="gip-all">
      <summary>Verpflegung an {aidPlan.events.length} Stationen anzeigen</summary>
      <div className="gip-timeline">{aidPlan.events.map(e=><div className="gip-time" key={'aid-'+e.round}>
       <span>Runde {e.round} · +{e.minute} Min.{e.clock?' · '+e.clock+' Uhr':''}</span>
       <strong>{e.drinkMl?e.drinkMl+' ml '+e.drinkName:''}
        {e.foodName&&e.drinkMl?' + ':''}{e.foodName}</strong>
       <small>{fmt(e.drinkCarbsG)} g KH Getränk + {fmt(e.foodCarbsG)} g KH Essen
        = {fmt(e.carbsG)} g KH geplant</small>
      </div>)}</div>
     </details>}
     {!inventory.length?<p className="gip-empty">Keine Produkte erfunden: Füge zuerst deine vorhandenen Gels hinzu, dann entsteht der Einnahmeplan.</p>:
      racePlan.events.length?<>
       <div className="gip-timeline">{racePlan.events.slice(0,7).map(e=>
        <div className="gip-time" key={e.minute+'-'+e.id}>
         <span><b>+{e.minute} Min.</b>{e.clock?' · '+e.clock+' Uhr':''}</span>
         <strong>{e.brand} · {e.name}</strong>
         <small>{e.flavor?e.flavor+' · ':''}{fmt(e.carbsG)} g KH {e.caffeineMg>0?' · '+e.caffeineMg+' mg Koffein':''}</small>
        </div>)}</div>
       {racePlan.events.length>7&&<details className="gip-all"><summary>Gesamten Gel-Zeitplan ({racePlan.events.length} Portionen) anzeigen</summary>
        <div className="gip-timeline">{racePlan.events.map(e=>
         <div className="gip-time" key={'all-'+e.minute+'-'+e.id}>
          <span>+{e.minute} Min.{e.clock?' · '+e.clock+' Uhr':''}</span>
          <strong>{e.brand} · {e.name}</strong>
          <small>{e.flavor} · {fmt(e.carbsG)} g KH</small>
         </div>)}</div>
       </details>}
      </>:<p className="gip-empty">Mit den gewählten Prioritäten ist aktuell keine passende automatische Portion verfügbar. Favoriten/Alternativen hinzufügen oder Mengen prüfen.</p>}
     {(racePlan.uncoveredG||0)>5&&<p className="gip-shortfall">
      Ausgewählte Gels decken {fmt(racePlan.uncoveredG||0)} g deines geplanten Gel-KH-Ziels noch nicht.
      Verpflegung an der Strecke ist nur mit ausdrücklich bestätigten Portionen berücksichtigt.
      Notfallgels werden bewusst nicht automatisch verwendet.</p>}
     {racePlan.reserve.length>0&&<p className="gip-reserve">⚠ Plan B – nur im Notfall:
      {' '}{racePlan.reserve.map(x=>x.quantity+'× '+x.brand+' '+x.name).join(' · ')}</p>}
     <p className="gip-disclaimer">Die Liste ist ein Vorschlag, keine Erinnerung oder automatische Einnahme.
      Vorräte werden nicht abgebucht. Koffein bleibt standardmäßig ausgeschlossen;
      bei Freigabe gelten frühester Zeitpunkt, dein selbst gesetztes Limit und höchstens
      ein SiS-Nootropics-Gel. Andere Koffeinquellen sind nicht eingerechnet.
      Herstellerwerte und Verträglichkeit vor dem Rennen prüfen.</p>
    </>:<p className="gip-note">Sobald Strecke, Zielzeit und KH-Ziel vorliegen, wird der Gel-Zeitplan berechnet.</p>}
   </div>
  </>}
 </section>
}
