import {useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from './garminSupabase'
import {normalizeRacePortfolio} from './goalPortfolio.mjs'
import type {PortfolioGoal} from './goalPortfolio.mjs'

/** Independently read the existing owner API. No dependence on health or Coach.
 * Refetch on activation and the shared confirmed-change event; abort stale reads. */
export function useRacePortfolio(active:boolean,refreshKey=0,includeLogo=false){
 const [goals,setGoals]=useState<PortfolioGoal[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [revision,setRevision]=useState(0)
 useEffect(()=>{
  const changed=()=>setRevision(n=>n+1)
  window.addEventListener('garmin-ai-coach-changed',changed)
  return ()=>window.removeEventListener('garmin-ai-coach-changed',changed)
 },[])
 useEffect(()=>{
  if(!active){setLoading(true);return}
  let live=true
  const controller=new AbortController()
  setLoading(true);setError('')
  void (async()=>{
   if(!garminSupabase)throw Error('Bitte anmelden.')
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const res=await fetch(garminSupabaseUrl+'/functions/v1/garmin-race-goals'+(includeLogo?'?includeLogo=1':''),{
    cache:'no-store',signal:controller.signal,headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}
   })
   const data=await res.json().catch(()=>({}))
   if(!res.ok||!Array.isArray(data.others)||!Object.prototype.hasOwnProperty.call(data,'primary'))throw Error(data.error||'Zielportfolio unvollständig.')
   if(live)setGoals(normalizeRacePortfolio(data))
  })().catch(e=>{if(live&&e?.name!=='AbortError'){setGoals([]);setError(e instanceof Error?e.message:'Ziele nicht verfügbar.')}}).finally(()=>{if(live)setLoading(false)})
  return ()=>{live=false;controller.abort()}
 },[active,revision,refreshKey,includeLogo])
 return {goals,loading,error,retry:()=>setRevision(n=>n+1)}
}
export function openRaceGoal(id:string,goalKey?:string){
 window.dispatchEvent(new CustomEvent('garmin-ai-race-select',{detail:goalKey?{goalId:id,goalKey}:id}))
}
