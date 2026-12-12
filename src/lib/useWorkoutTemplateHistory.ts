import {useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from './garminSupabase'
import type {TemplateHistory} from './workoutTemplateHistory.mjs'

type HistoryState={key:string;status:'loading'|'ready'|'error';data:TemplateHistory|null}
export function useWorkoutTemplateHistory(kind:'source'|'archive',id:string|null){
 const key=id?kind+':'+id:''
 const [attempt,setAttempt]=useState(0)
 const [state,setState]=useState<HistoryState|null>(null)
 const [lastKey,setLastKey]=useState(key)
 if(lastKey!==key){setLastKey(key);setState(null)}
 useEffect(()=>{
  if(!id)return
  const controller=new AbortController()
  let current=true
  setState({key,status:'loading',data:null})
  const timer=setTimeout(()=>controller.abort(),25000)
  void (async()=>{
   if(!garminSupabase)throw Error('Bitte anmelden.')
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-workout-archive',{
    method:'POST',cache:'no-store',signal:controller.signal,
    headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},
    body:JSON.stringify({action:'template_history',kind,id})
   })
   if(!response.ok)throw Error('Historie nicht verfügbar.')
   const data=await response.json() as TemplateHistory
   if(data.templateId!==id||data.kind!==kind||!Array.isArray(data.rows)||!Array.isArray(data.planned)||!Array.isArray(data.coachEvidence)||!Number.isSafeInteger(data.completed)||!Number.isSafeInteger(data.recorded)||data.completed<0||data.recorded<data.completed)throw Error('Unvollständige Historie.')
   if(current)setState({key,status:'ready',data})
  })().catch(()=>{if(current)setState({key,status:'error',data:null})}).finally(()=>clearTimeout(timer))
  return()=>{current=false;controller.abort();clearTimeout(timer)}
 },[kind,id,key,attempt])
 const visible=state?.key===key?state:null
 return {status:visible?.status??'loading',data:visible?.data??null,retry:()=>{setState(null);setAttempt(v=>v+1)}}
}
