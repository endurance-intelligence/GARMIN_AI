import {useEffect,useRef,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {findPlaces,getWeather,localToday,raceSegments,weatherLabel} from '../lib/weatherIntelligence'
import type {Forecast,WeatherHour} from '../lib/weatherIntelligence'
import {explainRaceGust} from '../lib/raceWindExplain.mjs'
import {checkpointsFromTrack,stageWeatherAt} from '../lib/raceCourseWeather.mjs'
import {raceForecastStatus,formatRaceWeatherShare} from '../lib/raceForecastShare.mjs'
import type {Point} from '../lib/gpxRaceRoute.mjs'
import {Icon} from './Icon'
import '../styles/race-forecast-compact.css'
type Race={race_name:string;race_date:string;race_start_time:string|null;race_location:string;target_hours:number|null}
async function raceGoal(){
 if(!garminSupabase)throw Error('Bitte anmelden')
 const {data:{session}}=await garminSupabase.auth.getSession()
 if(!session)throw Error('Bitte anmelden')
 const r=await fetch(garminSupabaseUrl+'/functions/v1/garmin-coach-goal',{
  headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey},cache:'no-store'})
 if(!r.ok)throw Error('Wettkampfziel nicht erreichbar')
 const data=await r.json() as {goal:Race|null}
 return data.goal
}
const minmax=(values:number[])=>values.length?
 [Math.round(Math.min(...values)),Math.round(Math.max(...values))]:null
const summary=(hours:WeatherHour[])=>{
 const temp=minmax(hours.map(x=>x.temperature))
 const feels=minmax(hours.map(x=>x.feelsLike))
 const rain=Math.max(...hours.map(x=>x.rainProbability))
 const gust=Math.max(...hours.map(x=>x.gust))
 const changes=[]
 if(rain>=45||hours.some(x=>x.precipitation>=0.4))changes.push('Regen möglich')
 if(gust>=35)changes.push('Windböen beachten')
 if(temp&&temp[0]<=3)changes.push('Kältephasen')
 if(temp&&temp[1]>=25)changes.push('Wärmebelastung möglich')
 if(hours.some(x=>!x.isDay))changes.push('Dunkelheit')
 return {temp,feels,rain,gust,changes}
}
type CourseInfo={courseType:string|null;finishCity:string|null;startLatitude?:number|null;startLongitude?:number|null;startName?:string|null}
type RaceStage={label:string;fraction:number;km?:number;where:string;weather:WeatherHour}
export function RaceForecastCompact({active,refreshKey=0,onForecast,eventCity,course,routePoints,selectedGoal,eventEndTime}:{
 active:boolean;refreshKey?:number;onForecast?:(report:Forecast|null)=>void;eventCity?:string|null;
 course?:CourseInfo|null;routePoints?:Point[]|null;selectedGoal?:Race;eventEndTime?:string|null
}){
 const [race,setRace]=useState<Race|null>(null)
 const [report,setReport]=useState<Forecast|null>(null)
 const [placeName,setPlaceName]=useState('')
 const [loading,setLoading]=useState(false)
 const [error,setError]=useState('')
 const [stages,setStages]=useState<RaceStage[]>([])
 const [stageLoading,setStageLoading]=useState(false)
 const [stageError,setStageError]=useState('')
 const loadedWeatherKey=useRef<string|null>(null)
 const loadedStage=useRef<{refreshKey:number;report:Forecast;race:Race;
  finishCity:string|null;routePoints:Point[]|null}|null>(null)
 useEffect(()=>{
  const precise=typeof course?.startLatitude==='number'&&typeof course?.startLongitude==='number'&&Number.isFinite(course.startLatitude)&&Number.isFinite(course.startLongitude)&&Math.abs(course.startLatitude)<=90&&Math.abs(course.startLongitude)<=180
  const key=refreshKey+'|'+(eventCity||'')+'|'+(precise?course!.startLatitude+':'+course!.startLongitude+':'+(course!.startName||''):'city')
  // A navigation change must not clear the previously fetched weather report.
  if(!active||loadedWeatherKey.current===key)return
  let cancelled=false
  setLoading(true);setReport(null);setError('');setStages([]);setStageError('');onForecast?.(null)
  void (async()=>{
   try{
    const goal=selectedGoal??await raceGoal()
    if(cancelled)return
    setRace(goal)
    const location=(eventCity||goal?.race_location||'').trim()
    if(!location&&!precise)return
    const choices=precise?[]:await findPlaces(location)
    const exact=precise?{name:course!.startName||location||'Startpunkt',latitude:course!.startLatitude!,longitude:course!.startLongitude!}:choices.find(x=>x.name.toLocaleLowerCase('de-DE')===location.toLocaleLowerCase('de-DE'))||choices[0]
    if(!exact)throw Error('Wetterort nicht gefunden.')
    const data=await getWeather(exact)
    if(cancelled)return
    setReport(data);setPlaceName(exact.name);loadedWeatherKey.current=key;onForecast?.(data)
   }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Wetterdaten nicht verfügbar')}
   finally{if(!cancelled)setLoading(false)}
  })()
  return ()=>{cancelled=true}
 },[active,refreshKey,eventCity,course?.startLatitude,course?.startLongitude,course?.startName,selectedGoal?.race_name,selectedGoal?.race_date,selectedGoal?.race_start_time,selectedGoal?.target_hours])
 useEffect(()=>{
  if(!active||course?.courseType!=='point_to_point'||!report||!race)return
  const existing=loadedStage.current
  if(existing&&existing.refreshKey===refreshKey&&existing.report===report&&
   existing.race===race&&existing.finishCity===course.finishCity&&
   existing.routePoints===routePoints)return
  let cancelled=false
  setStageLoading(true);setStages([]);setStageError('')
  void (async()=>{
   try{
    if(!race.race_start_time||!race.target_hours)throw Error('Startzeit und Zielzeit fehlen.')
    const startHour=Number(race.race_start_time.slice(0,2))
    const startRow=report.hours.find(x=>x.date===race.race_date&&x.hour===startHour)
    if(!startRow)throw Error('Noch keine Stundenprognose für den Renntag.')
    const samples=routePoints&&routePoints.length>=3?checkpointsFromTrack(routePoints):[]
    let results:RaceStage[]=[]
    if(samples.length===5){
     const fetched=await Promise.allSettled(samples.map(async p=>{
      const place={name:p.label,latitude:p.latitude,longitude:p.longitude}
      const forecast=await getWeather(place)
      const hour=stageWeatherAt(forecast,startRow.epoch,p.fraction,race.target_hours!)
      return hour?{label:p.label,fraction:p.fraction,km:p.km,where:'GPX-Streckenpunkt',weather:hour}:null
     }))
     const ready=fetched.flatMap(x=>x.status==='fulfilled'&&x.value?[x.value]:[])
     if(ready.length!==5)throw Error('Für mindestens einen GPX-Streckenpunkt fehlen Wetterstunden.')
     results=ready
    }else{
     const finishCity=course.finishCity?.trim()
     if(!finishCity)throw Error('Bitte die Zielstadt in den Veranstaltungsdaten ergänzen.')
     const choices=await findPlaces(finishCity)
     const end=choices.find(x=>x.name.toLocaleLowerCase('de-DE')===finishCity.toLocaleLowerCase('de-DE'))||choices[0]
     if(!end)throw Error('Zielstadt für die Wetterprognose nicht gefunden.')
     const finishForecast=await getWeather(end)
     const finishHour=stageWeatherAt(finishForecast,startRow.epoch,1,race.target_hours)
     if(!finishHour)throw Error('Noch keine Wetterprognose zum erwarteten Zieleinlauf.')
     results=[
      {label:'Start',fraction:0,where:report.place.name,weather:startRow},
      {label:'Ziel',fraction:1,where:end.name,weather:finishHour}
     ]
    }
    if(!cancelled){
     setStages(results)
     loadedStage.current={refreshKey,report,race,finishCity:course.finishCity,routePoints:routePoints||null}
    }
   }catch(e){
    if(!cancelled)setStageError(e instanceof Error?e.message:'Streckenwetter nicht verfügbar.')
   }finally{if(!cancelled)setStageLoading(false)}
  })()
  return ()=>{cancelled=true}
 },[active,refreshKey,report,race,course?.courseType,course?.finishCity,routePoints])
 if(!active)return null
 const start=race?.race_start_time?Number(race.race_start_time.slice(0,2)):null
 const minute=(v:string|null|undefined)=>v&&/^\d{2}:\d{2}/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3,5)):null
 const startMinute=minute(race?.race_start_time),endMinute=minute(eventEndTime)
 const eventWindow=!race?.target_hours&&startMinute!==null&&endMinute!==null&&endMinute>startMinute?(endMinute-startMinute)/60:null
 const startOnly=!race?.target_hours&&!eventWindow&&start!==null
 const duration=race?.target_hours?Math.max(1,Math.ceil(race.target_hours+(startMinute!==null?startMinute%60:0)/60)):eventWindow?Math.max(1,Math.ceil(eventWindow+(startMinute!%60)/60)):startOnly?1:null
 const full=report&&race&&start!==null&&duration!==null?
  raceSegments(report,race.race_date,start,duration):null
 // raceSegments returns every three hours, so compute overall min/max from the full
 // continuous time window rather than from the sparse rendered timeline.
 const startIdx=report?.hours.findIndex(x=>x.date===race?.race_date&&x.hour===start)??-1
 const hours=report&&startIdx>=0&&duration?report.hours.slice(startIdx,startIdx+duration):[]
 const complete=hours.length===duration&&
  hours.every((x,i)=>x.epoch===hours[0].epoch+i*3600)
 const pointToPoint=course?.courseType==='point_to_point'
 const stageComplete=pointToPoint&&stages.length>=2&&!stageLoading
 const info=stageComplete?summary(stages.map(s=>s.weather)):
  !pointToPoint&&complete?summary(hours):null
 const windAssessment=info?explainRaceGust(info.gust,info.temp?.[0]??null):null
 const status=raceForecastStatus(race?.race_date||'',localToday(report?.timezone||'Europe/Berlin'),!!info)
 function shareWeather(){
  if(!race||!info||!report)return
  const message=formatRaceWeatherShare({
   race,info,status,place:placeName||race.race_location,
   finish:pointToPoint?course?.finishCity:null,pointToPoint,
   stages:stageComplete?stages:[],windTip:windAssessment?.guidance||null,
   fetchedAt:report.fetchedAt
  })
  if(typeof navigator.share==='function'){
   void navigator.share({title:race.race_name+' · Rennwetter',text:message}).catch((err:unknown)=>{
    if((err as {name?:string}|null)?.name!=='AbortError'){
     window.location.href='https://wa.me/?text='+encodeURIComponent(message)
    }
   })
  }else{
   window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer')
  }
 }
 return <section id="race-detailed-forecast" tabIndex={-1} className="rfc-root"
  aria-label="Detaillierte Wetterprognose für dein aktuelles Event">
  <div className="rfc-head"><div><small>RACE INTELLIGENCE / RENNWETTER</small>
   <h2>Wetter am Renntag.</h2>
   <p>{race?race.race_date.split('-').reverse().join('.')+' · '+race.race_name:'Dein nächstes Event'} · {placeName||race?.race_location||'Ort offen'}</p>
  </div><div className="rfc-head-side">
   <span className={'rfc-status '+status.tone} title={status.description} role="status">{status.label}</span>
   {info&&race&&<button type="button" className="rfc-share" onClick={shareWeather}
    aria-label="Rennwetter teilen, zum Beispiel per WhatsApp">
    <Icon name="share-2"/> Wetter teilen</button>}
  </div></div>
  {race&&<p className="rfc-confidence">{status.description}</p>}
  {loading&&<p className="rfc-info">Prüfe die verfügbare Stundenprognose …</p>}
  {pointToPoint&&stageLoading&&<p className="rfc-info">Prüfe getrennte Wetterstandorte zur erwarteten Durchgangszeit …</p>}
  {pointToPoint&&stageError&&<p className="rfc-info">{stageError} Keine Stadtprognose als Gesamtstreckenwetter ausgegeben.</p>}
  {!loading&&!race&&<p className="rfc-info">Speichere zuerst ein Event.</p>}
  {!loading&&race&&!race.race_start_time&&<p className="rfc-info">Startzeit im Event ergänzen, damit wir das Wetter entlang deines Rennzeitraums prüfen.</p>}
  {!loading&&race&&eventWindow&&<p className="rfc-info">Wetter für das gespeicherte Veranstaltungszeitfenster, nicht für eine persönliche Zielzeit.</p>}
  {!loading&&race&&startOnly&&<p className="rfc-info">Nur Startstunde: Zielzeit und Veranstaltungsende fehlen. Kein vollständiger Rennverlauf.</p>}
  {!loading&&!pointToPoint&&race&&start!==null&&duration!==null&&!complete&&
   <p className="rfc-info">Für den kompletten Zeitraum liegt noch keine belastbare Stundenprognose vor.
    Wir zeigen bewusst keine erfundenen Werte. Der Forecast wird näher am Renntag automatisch verfügbar.</p>}
  {info&&<div className="rfc-summary">
    <div className="rfc-metric"><Icon name="thermometer"/>
     <div><strong>{info.temp?.[0]}–{info.temp?.[1]}°C</strong>
      <small>{stageComplete?'Temperatur · Streckenpunkte':'Temperaturverlauf'}</small></div></div>
    <div className="rfc-metric rfc-feels"><Icon name="thermometer"/>
     <div><strong>{info.feels?.[0]}–{info.feels?.[1]}°C</strong>
      <small>Gefühlte Temperatur</small></div></div>
    <div className="rfc-metric"><Icon name="droplets"/>
     <div><strong>{info.rain} %</strong><small>{stageComplete?'Regen · Streckenpunkte':'Max. Regenwahrscheinlichkeit'}</small></div></div>
    <div className="rfc-metric"><Icon name="wind"/>
     <div><strong>{Math.round(info.gust)} km/h</strong><small>Max. Böen</small>
     {windAssessment&&<span className={'rfc-wind-label '+windAssessment.tone}>{windAssessment.label}</span>}</div></div>
   </div>}
  {windAssessment&&<p className="rfc-wind-explanation"><strong>Wind beim Laufen:</strong> {windAssessment.guidance}</p>}
  {info&&<p className="rfc-hints">{info.changes.length?info.changes.join(' · '):'Keine markanten Wetteränderungen in der aktuellen Prognose.'}</p>}
  {pointToPoint&&stageComplete&&<div className="rfc-course">
    <div className="rfc-course-title"><strong>{stages.length===5?'Wetter entlang deiner GPX-Strecke':'Start- und Zielwetter'}</strong>
     <small>{stages.length===5?'5 reale Streckenpunkte · Durchgangszeiten geschätzt':
      'Zwei Ortsprognosen · Zwischenstrecke ohne GPX nicht bewertet'}</small></div>
    <div className="rfc-course-points">{stages.map(stage=>
     <div key={stage.fraction} className="rfc-course-point">
      <span>{stage.label} · {stage.where}</span>
      <strong>{Math.round(stage.weather.temperature)}°C · gefühlt {Math.round(stage.weather.feelsLike)}°C</strong>
      <small>{weatherLabel(stage.weather.code)} · {String(stage.weather.hour).padStart(2,'0')}:00 Uhr · Regen {Math.round(stage.weather.rainProbability)} % · Böen {Math.round(stage.weather.gust)} km/h</small>
     </div>)}
    </div>
   </div>}
  {info&&full&&!pointToPoint&&<details className="rfc-details">
    <summary>Wetterverlauf über {duration} Stunden ansehen</summary>
    <div className="rfc-timeline">
     {full.segments.map(h=><div key={h.epoch}><b>{String(h.hour).padStart(2,'0')}:00</b>
      <strong>{Math.round(h.temperature)}°C · gefühlt {Math.round(h.feelsLike)}°C</strong>
      <span>{weatherLabel(h.code)} · Regen {Math.round(h.rainProbability)} % · Böen {Math.round(h.gust)} km/h</span>
     </div>)}
    </div>
   </details>}
  {error&&<p className="rfc-error" role="alert">{error}</p>}
  <p className="rfc-foot">{stageComplete?
   (stages.length===5?'Stichproben aus GPX-Koordinaten':'Ortsprognosen für Start und Ziel'):
   'Stadtprognose '+(placeName||'am Veranstaltungsort')} · Quelle Open-Meteo
   {report?' · Abruf '+new Date(report.fetchedAt).toLocaleString('de-DE',{hour:'2-digit',minute:'2-digit'}):''}.
   Geschätzter Rennfortschritt nach gleichmäßiger Geschwindigkeit. Keine Aussage über lokalen Windschutz oder Schatten.</p>
 </section>
}
