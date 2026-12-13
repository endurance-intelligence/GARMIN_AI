import {useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {IntervalsProjection,type Projection} from './IntervalsIntelligenceDetails'
type Result={connected:boolean;asOf?:string;projection?:Projection|null}
function ProjectionRead({today,weekStart}:{today:string;weekStart:string}){
 const [result,setResult]=useState<Result|null>(null),[error,setError]=useState(false)
 useEffect(()=>{
  const controller=new AbortController()
  let live=true
  void (async()=>{
   const session=(await garminSupabase?.auth.getSession())?.data.session
   if(!session)throw Error('Login')
   const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-intervals-insights?'+new URLSearchParams({start:weekStart,projection:'1'}),{method:'GET',cache:'no-store',signal:controller.signal,headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}})
   if(!response.ok)throw Error('HTTP')
   const body=await response.json() as Result
   if(typeof body.connected!=='boolean'||body.connected&&body.asOf!==today)throw Error('Stale')
   if(live)setResult(body)
  })().catch(()=>{if(live)setError(true)})
  return ()=>{live=false;controller.abort()}
 },[today,weekStart])
 if(error)return <p role="status">Prognose derzeit nicht abrufbar. Bitte erneut öffnen oder den Kalender aktualisieren.</p>
 if(!result)return <p role="status">Lade Intervals-Trainingsprognose …</p>
 if(!result.connected)return <p>Intervals.icu ist noch nicht verbunden.</p>
 return <IntervalsProjection value={result.projection??null}/>
}
/** Fetch only on explicit expansion, invalidate on local plan revision/refresh. */
export function IntervalsCalendarProjection({active,today,weekStart,revision,pending}:{active:boolean;today:string;weekStart:string;revision:string;pending:boolean}){
 const [open,setOpen]=useState(false)
 useEffect(()=>{if(!active)setOpen(false)},[active])
 return <details className="ii-details" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Trainingsprognose · Intervals.icu</summary>
  {open&&active&&<div className="ii-body">{pending?<p role="status">Warte auf den bestätigten Planstand …</p>:<ProjectionRead key={today+':'+revision} today={today} weekStart={weekStart}/>}</div>}
 </details>
}
