import {useEffect,useRef,useState} from 'react'
import {weatherLabel} from '../lib/weatherIntelligence'
import {Icon} from './Icon'
type NowWeather={temperature:number;code:number;time:number;latitude:number;longitude:number}
/** Voluntary browser location, no persistence or Garmin write. Coordinates rounded
 * before weather request; no implicit IP-location lookup or guessed town. */
export function CoachHeaderWeather({active}:{active:boolean}){
 const [weather,setWeather]=useState<NowWeather|null>(null),[status,setStatus]=useState<'idle'|'loading'|'unavailable'>('idle')
 const sequence=useRef(0),last=useRef(0)
 const request=()=>{
  if(!navigator.geolocation){setStatus('unavailable');return}
  const n=++sequence.current
  setStatus('loading')
  navigator.geolocation.getCurrentPosition(position=>{
   if(n!==sequence.current)return
   const latitude=Math.round(position.coords.latitude*100)/100,longitude=Math.round(position.coords.longitude*100)/100
   const url=new URL('https://api.open-meteo.com/v1/forecast')
   url.searchParams.set('latitude',String(latitude));url.searchParams.set('longitude',String(longitude))
   url.searchParams.set('current','temperature_2m,weather_code');url.searchParams.set('timeformat','unixtime')
   void fetch(url,{signal:AbortSignal.timeout(10000),cache:'no-store'}).then(async response=>{
    if(!response.ok)throw Error('Weather unavailable')
    const body=await response.json(),current=body.current
    if(!Number.isFinite(current?.temperature_2m)||!Number.isInteger(current?.weather_code)||!Number.isFinite(current?.time))throw Error('Weather incomplete')
    if(n!==sequence.current)return
    setWeather({temperature:current.temperature_2m,code:current.weather_code,time:current.time,latitude,longitude});last.current=Date.now();setStatus('idle')
   }).catch(()=>{if(n===sequence.current){setWeather(null);setStatus('unavailable')}})
  },()=>{if(n===sequence.current){setWeather(null);setStatus('unavailable')}},{enableHighAccuracy:false,timeout:10000,maximumAge:300000})
 }
 useEffect(()=>{
  if(!active)return
  let live=true
  // No automatic permission dialog; only refresh if the browser already permits it.
  const refresh=()=>{if(!navigator.permissions||Date.now()-last.current<15*60*1000)return
   void navigator.permissions.query({name:'geolocation'}).then(p=>{if(live&&p.state==='granted')request();else if(live&&p.state==='denied'){sequence.current++;setWeather(null);setStatus('unavailable')}}).catch(()=>{})}
  refresh();const timer=window.setInterval(refresh,15*60*1000)
  return ()=>{live=false;sequence.current++;window.clearInterval(timer)}
 },[active])
 return <button type="button" className="co-now-weather" onClick={request} disabled={status==='loading'} title="Aktuelles Wetter am freiwillig freigegebenen Standort aktualisieren">
  <Icon name="wind"/>
  {status==='loading'?'Wetter lädt …':weather?<span><strong>{Math.round(weather.temperature)} °C</strong> · {weatherLabel(weather.code)}<small> Standort · {new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit'}).format(new Date(weather.time*1000))}</small></span>:status==='unavailable'?'Standortwetter nicht verfügbar':'Wetter am Standort'}
 </button>
}
