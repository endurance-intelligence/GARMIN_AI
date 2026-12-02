import {useEffect,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {routeMapModel} from '../lib/privateRouteMap.mjs'
import type {RouteMapModel} from '../lib/privateRouteMap.mjs'
import '../styles/private-session-map.css'
export function PrivateSessionMap({session,activityId,date}:{session:Session;activityId:string;date:string}){
 const [enabled,setEnabled]=useState(false),[model,setModel]=useState<RouteMapModel|null>(null),[state,setState]=useState<'idle'|'loading'|'unavailable'|'ready'>('idle'),[tileError,setTileError]=useState(false)
 useEffect(()=>{
  if(!enabled)return
  const c=new AbortController();setState('loading');setModel(null);setTileError(false)
  void fetch(garminSupabaseUrl+'/functions/v1/garmin-intervals-insights?id='+encodeURIComponent(activityId)+'&route=1&geographic=1',{signal:c.signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}}).then(async r=>{
   if(!r.ok)throw Error('Karte nicht verfügbar')
   const d=await r.json()
   const next=d.activity?.matched===true&&d.activity.context?.activityDate===date.slice(0,10)?routeMapModel(d.geographicRoute?.paths):null
   if(!c.signal.aborted){setModel(next);setState(next?'ready':'unavailable')}
  }).catch(()=>{if(!c.signal.aborted)setState('unavailable')})
  return ()=>c.abort()
 },[enabled,activityId,date,session.access_token])
 return <section className="psm-card" aria-label="Geografische Streckenkarte">
  <header><strong>Streckenkarte · GPS</strong><button type="button" className="secondary" onClick={()=>{setEnabled(v=>!v);setModel(null);setState('idle')}}>{enabled?'Karte schließen':'Karte laden'}</button></header>
  {!enabled&&<p>Beim Laden erhält OpenStreetMap deine IP-Adresse und die angezeigten Kartenausschnitte. Der GPS-Verlauf wird ausschließlich in deiner angemeldeten Sitzung darüber gezeichnet. Ohne deine Auswahl bleibt die externe Karte aus.</p>}
  {enabled&&state==='loading'&&<p role="status">Lade die aufgezeichnete Strecke …</p>}
  {enabled&&state==='unavailable'&&<p>Keine eindeutig zugeordnete GPS-Strecke verfügbar. Es wird keine Ersatzstrecke erfunden.</p>}
  {enabled&&model&&<><svg viewBox={`0 0 ${model.width} ${model.height}`} role="img" aria-label="GPS-Strecke auf geografischer Karte mit Start und Ziel">
   <rect width={model.width} height={model.height} fill="#d9e3e7"/>
   {model.tiles.map((t,i)=><image key={i} href={`https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`} x={t.left} y={t.top} width={256} height={256} onError={()=>setTileError(true)}/>)}
   {model.lines.map((line,i)=><g key={i}><polyline points={line.map(p=>p.join(',')).join(' ')} fill="none" stroke="#fff" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round"/><polyline points={line.map(p=>p.join(',')).join(' ')} fill="none" stroke="#176b46" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round"/></g>)}
   <circle cx={model.start[0]} cy={model.start[1]} r="7" fill="#35b766" stroke="#173a28" strokeWidth="2"/>
   <circle cx={model.finish[0]} cy={model.finish[1]} r="4.5" fill="#fff" stroke="#172c3c" strokeWidth="2"/>
  </svg><div className="psm-footer"><span>Grün: Start · Weiß: Ziel</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>
  {tileError&&<p role="status">Einige Kartenkacheln sind nicht verfügbar. Der GPS-Verlauf bleibt sichtbar.</p>}</>}
 </section>
}
