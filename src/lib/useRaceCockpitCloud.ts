import {useEffect,useMemo,useRef,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from './garminSupabase'
import {cockpitFingerprint,cockpitLocalKey,decideCockpitSync,validCockpitEnvelope,validCockpitRemote,validCockpitSnapshot} from './raceCockpitSync.mjs'
import type {CockpitEnvelope,CockpitRemote,CockpitScope,CockpitSnapshot} from './raceCockpitSync.mjs'
import {validateRunnerSnapshot} from './raceRunnerSafety.mjs'

type Status='loading'|'synced'|'pending'|'offline'|'conflict'|'error'
type Props={active:boolean;viewerId:string;goalId:string;raceDate:string;raceName:string;signature:string|null;total:number;defaultStart:string}
export function useRaceCockpitCloud({active,viewerId,goalId,raceDate,raceName,signature,total,defaultStart}:Props){
 const scope=useMemo<CockpitScope>(()=>({project:garminSupabaseUrl,owner:viewerId,raceDate,raceName}),[viewerId,raceDate,raceName])
 const key=cockpitLocalKey(scope)||''
 const empty=():CockpitSnapshot=>({version:1,raceDate,raceName,planSignature:signature||'',total,startTime:defaultStart,marks:{},runnerCompleted:0,runnerTapAt:null,fuelMarks:{}})
 const [envelope,setEnvelope]=useState<CockpitEnvelope|null>(null)
 const [storageReady,setStorageReady]=useState(false),[needsRepair,setNeedsRepair]=useState(false)
 const [status,setStatus]=useState<Status>('loading'),[message,setMessage]=useState('')
 const [remote,setRemote]=useState<CockpitRemote|null>(null),[legacy,setLegacy]=useState<CockpitSnapshot|null>(null)
 const current=useRef<CockpitEnvelope|null>(null),raw=useRef<string|null>(null),life=useRef(0),working=useRef(false),authorized=useRef(false),repair=useRef(false)
 const aborter=useRef<AbortController|null>(null)
 const storageOkay=useRef(false)
 const make=(snapshot:CockpitSnapshot,revision:string|null,pending:boolean):CockpitEnvelope=>({version:2,scope,revision,pending,snapshot})
 const activeLife=(token:number)=>life.current===token&&authorized.current
 function conflict(text:string,latest:CockpitRemote|null=null){
  setRemote(latest);setStatus('conflict');setMessage(text)
 }
 function publish(value:CockpitEnvelope,token=life.current){
  if(!activeLife(token)||!key||!signature||!storageOkay.current||!validCockpitEnvelope(value,scope,signature))return false
  try{
   if(localStorage.getItem(key)!==raw.current){
    conflict('Ein anderer Tab hat den lokalen Rennstand geändert. Ansicht neu öffnen, bevor weiter gespeichert wird.')
    return false
   }
   const text=JSON.stringify(value)
   localStorage.setItem(key,text)
   if(localStorage.getItem(key)!==text)throw Error('Rennspeicher nicht bestätigt')
   raw.current=text;current.current=value
   setEnvelope(value);setNeedsRepair(false);repair.current=false
   return true
  }catch{
   setStatus('error');setMessage('Der lokale Rennstand konnte nicht zuverlässig gespeichert werden. Eintrag NICHT übernommen.')
   setStorageReady(false);storageOkay.current=false
   return false
  }
 }
 async function remoteRequest(token:number,controller:AbortController,body:Record<string,unknown>):Promise<CockpitRemote>{
  if(!garminSupabase||!activeLife(token))throw Error('Bitte erneut anmelden.')
  const {data:{session}}=await garminSupabase.auth.getSession()
  if(!session||session.user.id!==viewerId||!activeLife(token))throw Error('Rennstand gehört nicht zur aktuellen Anmeldung.')
  const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-race-goals',{
   method:'POST',cache:'no-store',signal:controller.signal,headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},
   body:JSON.stringify({targetGoalId:goalId,raceDate,raceName,...body})
  })
  const data=await response.json().catch(()=>({}))
  if(!response.ok){const e=Error(typeof data.error==='string'?data.error:'Rennstand nicht erreichbar.');Object.assign(e,{status:response.status});throw e}
  const result={revision:data.revision,snapshot:data.snapshot}
  if(data.raceDate!==raceDate||data.raceName!==raceName||!validCockpitRemote(result,scope)||(body.action==='cockpit_save'&&data.saved!==true))
   throw Error('Rennstand nicht eindeutig bestätigt.')
  return result
 }
 async function sync(token=life.current){
  if(!activeLife(token)||working.current||!signature||!storageOkay.current||!key)return
  if(!navigator.onLine){setStatus('offline');setMessage(current.current?.pending?'Offline: Änderungen lokal gespeichert, Synchronisierung ausstehend.':'Offline: nur zuletzt bestätigter lokaler Rennstand.');return}
  working.current=true
  const controller=new AbortController();aborter.current=controller
  const timer=window.setTimeout(()=>controller.abort(),30000)
  try{
   let latest=await remoteRequest(token,controller,{action:'cockpit_read'})
   if(!activeLife(token))return
   if(repair.current){conflict('Der lokale Rennstand ist beschädigt oder gehört zu einer geänderten Streckeneinteilung. Er bleibt unverändert.',latest);return}
   // A single coalesced latest snapshot is durable locally. New taps during a
   // request advance its base only after the previous payload is confirmed.
   for(let iteration=0;iteration<10;iteration++){
    const local=current.current
    const decision=decideCockpitSync(local,latest,scope,signature)
    if(decision.action==='invalid')throw Error('Ungültiger Cloud-Rennstand.')
    if(decision.action==='conflict'){conflict('Rennstand oder Streckeneinteilung wurde auf einem anderen Gerät geändert. Bitte bewusst auswählen.',latest);return}
    if(decision.action==='adopt'||decision.action==='empty'||decision.action==='keep'){
     const next=decision.action==='keep'&&local?local:make(latest.snapshot??empty(),latest.revision,false)
     if(!publish(next,token))return
     setRemote(null);setStatus('synced');setMessage('Rennstand lokal und mit dem Server abgeglichen.');return
    }
    if(!local)throw Error('Lokaler Rennstand fehlt.')
    setStatus('pending');setMessage('Lokal gespeichert · Cloud-Abgleich läuft.')
    let verified:CockpitRemote
    try{
     const saved=await remoteRequest(token,controller,{action:'cockpit_save',confirm:true,expectedRevision:local.revision,snapshot:local.snapshot})
     verified=await remoteRequest(token,controller,{action:'cockpit_read'})
     if(saved.revision!==verified.revision||cockpitFingerprint(verified.snapshot)!==cockpitFingerprint(local.snapshot)){
      if(activeLife(token))conflict('Cloud-Readback weicht ab. Bitte vergleichen.',verified)
      return
     }
    }catch(e){
     if((e as {status?:number})?.status===409){
      latest=await remoteRequest(token,controller,{action:'cockpit_read'})
      if(activeLife(token))conflict('Rennstand auf einem anderen Gerät geändert. Kein Überschreiben.',latest)
      return
     }
     throw e
    }
    if(!activeLife(token))return
    const newer=current.current
    if(!newer)return
    const unchanged=cockpitFingerprint(newer.snapshot)===cockpitFingerprint(local.snapshot)
    if(!publish(make(newer.snapshot,verified.revision,!unchanged),token))return
    if(unchanged){setRemote(null);setStatus('synced');setMessage('Rennstand auf diesem Gerät und in der Cloud bestätigt.');return}
    latest=verified
   }
   setStatus('pending');setMessage('Weitere lokale Änderungen warten auf Synchronisierung. Jetzt erneut abgleichen.')
  }catch(e){
   if(activeLife(token)){
    setStatus(current.current?'pending':'error')
    setMessage(current.current?'Lokaler Rennstand erhalten. Cloud-Abgleich nicht bestätigt; bei Netz erneut versuchen.':e instanceof Error?e.message:'Rennstand konnte nicht geladen werden.')
   }
  }finally{clearTimeout(timer);if(life.current===token){working.current=false;aborter.current=null}}
 }
 useEffect(()=>{
  if(!active||!key||!signature||!garminSupabase)return
  const token=++life.current
  authorized.current=false;working.current=false;storageOkay.current=false;repair.current=false
  current.current=null;raw.current=null;setEnvelope(null);setStorageReady(false);setNeedsRepair(false);setStatus('loading');setMessage('Rennstand wird geprüft.');setRemote(null);setLegacy(null)
  const initialize=async()=>{
   try{
    const {data:{session}}=await garminSupabase.auth.getSession()
    if(life.current!==token||!session||session.user.id!==viewerId)return
    authorized.current=true
    const probe=key+':probe'
    localStorage.setItem(probe,'ok');if(localStorage.getItem(probe)!=='ok')throw Error('Speicher nicht verfügbar.')
    localStorage.removeItem(probe)
    raw.current=localStorage.getItem(key)
    storageOkay.current=true;setStorageReady(true)
    if(raw.current!==null){
     let stored:unknown
     try{stored=JSON.parse(raw.current)}catch{/* preserve invalid text */}
     if(!validCockpitEnvelope(stored,scope,signature)){repair.current=true;setNeedsRepair(true);setStatus('conflict');setMessage('Lokaler Rennstand ungültig oder Streckeneinteilung geändert. Bitte nicht überschreiben.')}
     else{current.current=stored;setEnvelope(stored);setStatus(stored.pending?'pending':'offline')}
    }else{
     // v1 lacked a project namespace. Preserve it and require an explicit
     // import by the authenticated athlete; never silently infer ownership.
     const previous=localStorage.getItem('garmin-ai:race-day:v1:'+encodeURIComponent(viewerId)+'|'+encodeURIComponent(raceDate)+'|'+encodeURIComponent(raceName))
     if(previous){try{
      const stored=JSON.parse(previous)
      const checked=validateRunnerSnapshot(stored,{raceDate,raceName,total})
      if(checked.ok){const snapshot:CockpitSnapshot={...empty(),startTime:checked.startTime||defaultStart,marks:checked.marks||{},runnerCompleted:checked.completed??0,runnerTapAt:checked.lastTapAt??null,fuelMarks:checked.fuelMarks||{}}
       if(validCockpitSnapshot(snapshot,scope,signature))setLegacy(snapshot)}
     }catch{/* original remains untouched */}}
    }
    void sync(token)
   }catch{
    if(life.current===token){setStorageReady(false);setNeedsRepair(true);setStatus('error');setMessage('Lokaler Speicher nicht bereit. Keine Eingaben gespeichert.')}
   }
  }
  void initialize()
  const online=()=>void sync(token)
  window.addEventListener('online',online)
  const {data:{subscription}}=garminSupabase.auth.onAuthStateChange((_event,session)=>{
   if(life.current===token&&(!session||session.user.id!==viewerId)){
    authorized.current=false;aborter.current?.abort();current.current=null;setEnvelope(null);setStorageReady(false);setStatus('error');setMessage('Bitte erneut anmelden.')
   }
  })
  return ()=>{++life.current;authorized.current=false;aborter.current?.abort();window.removeEventListener('online',online);subscription.unsubscribe()}
 },[active,key,signature,goalId,viewerId])
 function persist(snapshot:CockpitSnapshot){
  if(!current.current||repair.current||!storageOkay.current)return false
  if(!publish(make(snapshot,current.current.revision,true)))return false
  setStatus(navigator.onLine?'pending':'offline');setMessage('Auf diesem Gerät bestätigt · Cloud-Abgleich ausstehend.')
  void sync();return true
 }
 function acceptRemote(){
  if(!remote?.snapshot||remote.snapshot.planSignature!==signature||!window.confirm('Ausstehenden lokalen Rennstand verwerfen und bestätigten Cloud-Stand übernehmen?'))return
  if(publish(make(remote.snapshot,remote.revision,false))){setRemote(null);setStatus('synced');setMessage('Cloud-Rennstand übernommen.')}
 }
 function keepLocal(){
  if(!remote||!current.current||!window.confirm('Diesen lokalen Rennstand bewusst als neuen Cloud-Stand speichern? Der andere Stand wird ersetzt.'))return
  if(publish(make(current.current.snapshot,remote.revision,true))){setRemote(null);setStatus('pending');void sync()}
 }
 function resetLocal(){
  if(!storageOkay.current||!signature)return false
  if(!publish(make(empty(),remote?.revision??current.current?.revision??null,true)))return false
  setRemote(null);setStatus('pending');setMessage('Rennstand lokal zurückgesetzt; Cloud-Abgleich ausstehend.');void sync();return true
 }
 function importLegacy(){
  if(!legacy||!window.confirm('Alten lokalen Rennstand ausdrücklich in dieses angemeldete Projekt übernehmen? Die bisherige Gerätezuordnung war nicht verifiziert.'))return
  if(publish(make(legacy,current.current?.revision??null,true))){setLegacy(null);setStatus('pending');void sync()}
 }
 return {key,envelope,loaded:!!envelope&&storageReady&&!needsRepair,storageReady,needsRepair,status,message,remote,legacy,
  persist,resetLocal,acceptRemote,keepLocal,importLegacy,syncNow:()=>void sync()}
}
