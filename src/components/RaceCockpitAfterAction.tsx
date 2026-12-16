import {useEffect,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {validCockpitRemote} from '../lib/raceCockpitSync.mjs'
import type {CockpitRemote} from '../lib/raceCockpitSync.mjs'
import {formatRaceElapsed} from '../lib/raceDayCockpit.mjs'
export function RaceCockpitAfterAction({session,goalId,raceDate,raceName}:{session:Session;goalId:string;raceDate:string;raceName:string}){
 const [value,setValue]=useState<CockpitRemote|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true)
 useEffect(()=>{
  let current=true
  const controller=new AbortController()
  setValue(null);setError('');setLoading(true)
  const timer=window.setTimeout(()=>controller.abort(),25000)
  void fetch(garminSupabaseUrl+'/functions/v1/garmin-race-goals',{
   method:'POST',cache:'no-store',signal:controller.signal,headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},
   body:JSON.stringify({action:'cockpit_read',targetGoalId:goalId,raceDate,raceName})
  }).then(async r=>{
   const d=await r.json().catch(()=>({}))
   const result={revision:d.revision,snapshot:d.snapshot}
   if(!r.ok||d.raceDate!==raceDate||d.raceName!==raceName||!validCockpitRemote(result,{raceDate,raceName}))throw Error('Cloud-Rennprotokoll nicht verfügbar.')
   if(current)setValue(result)
  }).catch(()=>{if(current)setError('Cloud-Rennprotokoll derzeit nicht verfügbar.')}).finally(()=>{clearTimeout(timer);if(current)setLoading(false)})
  return ()=>{current=false;clearTimeout(timer);controller.abort()}
 },[session.access_token,goalId,raceDate,raceName])
 const s=value?.snapshot
 if(loading)return <p className="raa-note" role="status">Manuell erfasstes Rennprotokoll wird geprüft …</p>
 if(error)return <p className="raa-note" role="status">{error}</p>
 if(!s||(!Object.keys(s.marks).length&&!Object.keys(s.fuelMarks).length&&!s.runnerCompleted))return <p className="raa-note">Kein bestätigtes manuelles Cloud-Rennprotokoll vorhanden.</p>
 const fuel=Object.values(s.fuelMarks)
 const finish=s.marks[String(s.total)]?.arrivalMinutes
 return <section className="raa-link" aria-label="Manuell bestätigtes Rennprotokoll">
  <strong>Dein manuelles Rennprotokoll</strong>
  <p>{Math.max(s.runnerCompleted,Object.keys(s.marks).length)} von {s.total} Abschnitten bestätigt · {Object.keys(s.marks).length} Zeitmarken{finish!==undefined?' · Ziel nach '+formatRaceElapsed(finish)+' ab Start':''}.</p>
  {fuel.length>0&&<p>Verpflegung manuell markiert: {fuel.filter(v=>v==='planned').length} wie geplant, {fuel.filter(v=>v==='different').length} anders, {fuel.filter(v=>v==='skipped').length} ausgelassen. Mengen bleiben unbekannt, bis du die tatsächliche Aufnahme separat einträgst.</p>}
  <small>Bestätigter Cloud-Stand, keine Garmin-Livedaten, keine automatische Übernahme von Planmengen. Noch nicht synchronisierte lokale Einträge sind hier nicht enthalten.</small>
 </section>
}
