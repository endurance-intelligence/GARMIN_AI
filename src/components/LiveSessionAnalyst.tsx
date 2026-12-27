import {WorkspaceSections} from './WorkspaceSections'
import type {SessionSection} from '../lib/workspaceRoute.mjs'
import { useEffect, useMemo, useState, useRef } from 'react'
import type { Session } from '@supabase/supabase-js'
import type {ReactNode} from 'react'
import { garminPublishableKey, garminSupabase, garminSupabaseReady, garminSupabaseUrl } from '../lib/garminSupabase'
import { analyzeSession } from '../lib/sessionAnalysis'
import {normalizeGarminRpe} from '../lib/garminPerception.mjs'
import {summarizeRunMetrics} from '../lib/runMetrics.mjs'
import {SessionIntensityDetails} from './SessionIntensityDetails'
import {CoachEvidenceSummary} from './CoachEvidenceSummary'
import {AssessmentMark} from './AssessmentMark'
import {sessionAssessmentTone} from '../lib/workspaceAssessment.mjs'
import {Icon} from './Icon'
import type {SessionZoneSummary} from './SessionVisualInsights'
import {completedWeeklyOption} from '../lib/weeklyOptionCompletion'
import {buildSessionContext} from '../lib/sessionContext.mjs'
import type {TerrainWindow} from '../lib/sessionContext.mjs'
import {roleLabel} from '../lib/workoutStructure.mjs'
import {FuelActualReview} from './FuelActualReview'
import {FitPauseReview} from './FitPauseReview'
import {compareIntervalTargets,intervalNextAction} from '../lib/intervalTargetComparison.mjs'
import type {IntervalTargetComparison} from '../lib/intervalTargetComparison.mjs'
import type {PurposeReview} from '../lib/trainingPurposeAssessment.mjs'
import type {PlanActualMatch} from '../lib/planActual.mjs'
import { SessionGearEditor } from './SessionGearEditor'
import {PlanActualReview} from './PlanActualReview'
import {SessionAssignmentPicker} from './SessionAssignmentPicker'
import {LogicalTrainingPanel} from './LogicalTrainingPanel'
import {PrivateSessionMap} from './PrivateSessionMap'
import {assignmentForActivity,manualPlanMatch,unclaimedPlans} from '../lib/sessionAssignment.mjs'
import type {SessionAssignment} from '../lib/sessionAssignment.mjs'
import {assessPlanActual} from '../lib/planActual.mjs'
import type {PlanActualPlan} from '../lib/planActual.mjs'
import type { SessionSample } from '../lib/sessionAnalysis'
import '../styles/session-live.css'
import '../styles/session-analysis-p113.css'

type Activity = {
  id: string; name: string; date: string; sport: string
  distanceM: number | null; durationS: number | null; avgHr: number | null
  rpeRaw: number | null; detailStatus: string; hrSamples: number; laps: number
}
type ActivityListResponse = { source: string; activities: Activity[] }
type SessionResponse = {
  activity: Omit<Activity, 'detailStatus' | 'hrSamples' | 'laps'>
  details: { status: string; hrSampleCount: number; lapCount: number; samples: SessionSample[]; terrainWindows?:TerrainWindow[]; fetchedAt: string | null }
}
const runTypes: Record<string,string> = { running: 'Lauf', track_running: 'Bahn', treadmill_running: 'Laufband', ultra_run: 'Ultra' }

type HistoricalWeather={felt:number;temperature:number;location:string;hour:string}
type RoutePreview={paths:number[][][]}
type MatchedContext={activityDate:string|null;elevationGainM:number|null;weatherTemperatureC:number|null;weatherWindMps:number|null}
type WeatherSlot={code:string;weekday:number;start_time:string;sport?:string;enabled?:boolean;location_label:string;location_lat:number;location_lon:number}
async function historicalGroupWeather(activity:SessionResponse['activity'],list:Activity[],session:Session,signal:AbortSignal):Promise<HistoricalWeather|null>{
 if(!activity.name||!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(activity.date)||/treadmill/i.test(activity.sport))return null
 const day=activity.date.slice(0,10),hour=activity.date.slice(11,13)+':00'
 const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-weekly-options',{signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}})
 if(!response.ok)return null
 const data=await response.json() as {options?:WeatherSlot[];choices?:{training_date:string;option_code:string;choice:string}[]}
 const candidates=(data.options||[]).filter(o=>{
  const loc=String(o.location_label||'').split(',')[0].trim()
  return o.enabled!==false&&loc.length>=3&&activity.name.toLocaleLowerCase('de').includes(loc.toLocaleLowerCase('de'))&&
   Number.isFinite(o.location_lat)&&Math.abs(o.location_lat)<=90&&Number.isFinite(o.location_lon)&&Math.abs(o.location_lon)<=180&&
   data.choices?.some(c=>c.training_date===day&&c.option_code===o.code&&c.choice==='selected')&&
   completedWeeklyOption(o,day,[{start_time_local:activity.date,sport_type:activity.sport,duration_s:activity.durationS}])&&
   list.filter(a=>completedWeeklyOption(o,day,[{start_time_local:a.date,sport_type:a.sport,duration_s:a.durationS}])).length===1
 })
 if(candidates.length!==1)return null
 const o=candidates[0],url=new URL('https://historical-forecast-api.open-meteo.com/v1/forecast')
 url.search=new URLSearchParams({latitude:String(o.location_lat),longitude:String(o.location_lon),start_date:day,end_date:day,timezone:'Europe/Berlin',hourly:'temperature_2m,apparent_temperature'}).toString()
 const weatherResponse=await fetch(url,{signal,cache:'no-store'})
 if(!weatherResponse.ok)return null
 const weather=await weatherResponse.json() as {hourly?:{time?:string[];temperature_2m?:number[];apparent_temperature?:number[]}}
 const index=weather.hourly?.time?.indexOf(day+'T'+hour)??-1
 const felt=weather.hourly?.apparent_temperature?.[index],temperature=weather.hourly?.temperature_2m?.[index]
 if(typeof felt!=='number'||!Number.isFinite(felt)||typeof temperature!=='number'||!Number.isFinite(temperature))return null
 return {felt:Math.round(felt),temperature:Math.round(temperature),location:o.location_label,hour}
}
const intervalPace=(n:number|null)=>n===null?'–':Math.floor(Math.round(n)/60)+':'+String(Math.round(n)%60).padStart(2,'0')
const stepNames={effort:'Belastung',hill:'Bergauf · nach Belastung',jog:'Trabpause',drink:'Trinkpause',set:'Serienpause',float:'Float-Pause',warmup:'Einlaufen',cooldown:'Auslaufen',drill:'Lauf-ABC',standing:'Stehpause','unknown-pause':'Pause · Art offen'} as const
function OrderedStepDetails({comparison:c}:{comparison:NonNullable<Extract<IntervalTargetComparison,{status:'plausible'}>['ordered']>}){
 if(c.status!=='plausible')return <p className="lsa-metric-note">Pausen nicht einzeln zuordenbar: {c.reason}</p>
 return <details className="lsa-ordered-steps"><summary>Alle {c.rows.length} Schritte · {c.pauseCount} Pausen separat</summary>
  <div className="lsa-target-rows">{c.rows.map(row=><div className="lsa-target-row" key={row.step}>
   <div><strong>{row.step}. {row.plannedRole?roleLabel(row.plannedRole):stepNames[row.role]}</strong><small>{row.targetDistance!==null?'Soll '+row.targetDistance+' m · ':''}Ist {Math.round(row.actualDistance)} m{row.targetDuration!==null?' · Soll '+intervalPace(row.targetDuration)+' Min.':''}</small></div>
   <div><small>Timer / verstrichen</small><strong>{intervalPace(row.movingS)} / {intervalPace(row.elapsedS)} Min.</strong>{row.timerStoppedS>2&&<small>Timer aus: {intervalPace(row.timerStoppedS)} Min.</small>}<small>{row.timeStatus==='shorter'?'Kürzer als Zeitvorgabe':row.timeStatus==='longer'?'Länger als Zeitvorgabe':row.timeStatus==='near'?'Zeitvorgabe passend':'Keine bewertete Zeitvorgabe'}</small></div>
   <div><small>{row.targetLow!==null&&row.targetHigh!==null?intervalPace(row.targetLow)+'–'+intervalPace(row.targetHigh)+' min/km':'Pace ohne feste Bewertung'}</small><strong>{row.actualPace===null?'–':intervalPace(row.actualPace)+' /km'}</strong><small>{row.status==='near'?'Im Zielbereich':row.status==='fast'?'Schneller als Zielbereich':row.status==='slow'?'Langsamer als Zielbereich':'Nur Kontext'} · {row.avgHr===null?'HF –':Math.round(row.avgHr)+' bpm'}</small>{row.hillReferenceS!==null&&<small>Trainer-Richtzeit bergauf: {intervalPace(row.hillReferenceS)} Min. · keine Pace-Note</small>}{row.terrain&&<small>Aufstieg {Math.round(row.terrain.ascentM)} m · Abstieg {Math.round(row.terrain.descentM)} m</small>}</div>
  </div>)}</div><small>Timerzeit ist keine nachgewiesene Bewegungszeit. Die Pausenrolle stammt aus dem Plan, nicht aus beobachtetem Trinkverhalten. Bergauf sind HF und gemessene Höhenmeter Kontext, kein automatisch bestimmter Intensitätsbereich.</small>
 </details>
}
function IntervalTargetReview({comparison:c}:{comparison:IntervalTargetComparison}){
 if(c.status!=='plausible')return <div className="lsa-interval-targets"><div className="cr-label">SOLL / IST · INTERVALLE</div><p>{c.reason}</p>{c.expected!==null&&<small>{c.observed} erkannte Belastungen · {c.expected} geplant. Kein Beweis für ausgelassene Wiederholungen.</small>}{c.partial&&<details className="lsa-ordered-steps"><summary>Teilzuordnung · {c.partial.matched} von {c.partial.observedLaps} FIT-Runden</summary><p>{c.partial.reason}</p><p>{c.partial.unassignedSteps} Soll-Schritte offen · {c.partial.unassignedLaps} FIT-Runden offen. Eine fehlende oder zusätzliche Runde ist nicht automatisch eine ausgelassene Belastung.</p>{c.partial.hints?.map((h,i)=><p key={i} className="lsa-note">{h.kind==='split'?'Möglicherweise geteilte FIT-Runde':'Möglicherweise zusammengefasste FIT-Runden'}: Soll {h.steps.join(' + ')} · FIT {h.laps.join(' + ')}. Nur Hinweis, keine bestätigte Zuordnung.</p>)}<div className="lsa-target-rows">{c.partial.rows.map(row=><div className="lsa-target-row" key={row.lap}><div><strong>FIT-Runde {row.lap}</strong><small>{row.step!==null&&row.plannedRole?'Soll '+row.step+' · '+roleLabel(row.plannedRole):'Soll-Zuordnung offen'}</small><small>Gerät: {row.fitIntensity||'unbekannt'}</small></div><div><small>Timer / verstrichen</small><strong>{intervalPace(row.timerS)} / {intervalPace(row.elapsedS)} Min.</strong>{row.timerStoppedS>2&&<small>Timer aus: {intervalPace(row.timerStoppedS)} Min. · mögliche Pause</small>}</div><div><strong>{Math.round(row.distanceM)} m</strong><small>{row.avgHr===null?'HF –':Math.round(row.avgHr)+' bpm'}</small></div></div>)}</div></details>}</div>
 const labels={near:'Nah am Soll',fast:'Schneller',slow:'Langsamer','reference-only':'Richtwert'} as const
 return <section className="lsa-interval-targets" aria-label="Soll-Ist-Vergleich der Belastungsintervalle">
  <div className="cr-label">SOLL / IST · {c.group}</div><h4>{c.observed} / {c.expected} Belastungen</h4>
  <p>{c.planTitle}</p>
  <div className="p113-target-totals" aria-label="Tempovergleich"><span>{c.near} im Zielbereich</span><span>{c.fast} schneller</span><span>{c.slow} langsamer</span>{c.rows.length>c.judged&&<span>{c.rows.length-c.judged} nach Gefühl / Richtwert</span>}</div>
  <div className="p10-target-details" aria-label="Belastungen im Detail"><div className="lsa-target-rows">{c.rows.map(row=><div className="lsa-target-row" key={row.repeat}>
   <div><strong>L{row.repeat} · {row.targetDistance===null?'nach Zeit':row.targetDistance+' m'}</strong><small>Ist {Math.round(row.actualDistance)} m · {intervalPace(row.actualDuration)} min</small></div>
   <div><small>Soll / Ist (min/km)</small><strong>{row.targetLow!=null&&row.targetHigh!=null?intervalPace(row.targetLow)+'–'+intervalPace(row.targetHigh):intervalPace(row.targetPace)} / {intervalPace(row.actualPace)}</strong></div>
   <div><span className={'lsa-target-status '+row.status}>{labels[row.status]}</span><small>{row.avgHr===null?'HF –':Math.round(row.avgHr)+' bpm'}</small></div>
  </div>)}</div>
  <small>{c.reason} {c.ordered?.status==='plausible'?'Veröffentlichte Zielbereiche; Bergabschnitte ohne flache Pace-Note.':'Vergleichsband ±3 %, mindestens 3 s/km. Ein-/Auslaufen sowie Trab-/Trinkpausen nicht in der Intervallnote.'}</small>
  </div>
  {c.ordered?.status==='plausible'&&<p className="p113-pause-glance">{c.ordered.pauseCount} Pausen separat zugeordnet · {c.ordered.rows.filter(r=>['jog','drink','set','float','standing','unknown-pause'].includes(r.role)&&(r.status==='fast'||r.status==='slow'||r.timeStatus==='shorter'||r.timeStatus==='longer')).length} mit erkennbarer Abweichung</p>}
  {c.ordered&&<OrderedStepDetails comparison={c.ordered}/>}
 </section>
}

/** Presentation only: use confirmed, measured effort segments; never substitute total-run pace. */
function SessionHeadlineMetrics({activity,comparison,isIntervals,hidden}:{hidden?:boolean;activity:SessionResponse['activity'];comparison:IntervalTargetComparison;isIntervals:boolean}){
 const all=summarizeRunMetrics(activity)
 const positive=(n:number|null)=>typeof n==='number'&&Number.isFinite(n)&&n>0
 const rows=comparison.status==='plausible'?comparison.rows:[]
 const usable=rows.length>=2&&rows.every(r=>positive(r.actualDistance)&&positive(r.actualDuration)&&positive(r.actualPace))
 const distance=usable?rows.reduce((n,r)=>n+r.actualDistance,0):0
 const duration=usable?rows.reduce((n,r)=>n+r.actualDuration,0):0
 const pace=usable?intervalPace(duration*1000/distance):'–'
 const overall=all.find(m=>m.key==='pace')!
 const heart=all.find(m=>m.key==='hr')!,rpe=all.find(m=>m.key==='rpe')!
 const items=[{key:'pace',label:isIntervals?'Ø Intervallpace':'Ø Laufpace',value:isIntervals?pace:overall.value,unit:isIntervals?(usable?'min/km':''):overall.unit},{key:'hr',label:'Ø HF · Lauf',value:heart.value,unit:heart.unit},{key:'rpe',label:'RPE · Gefühl',value:rpe.value,unit:rpe.unit}]
 return <section hidden={hidden} className="p113-section p113-metrics" aria-label="Kompakte Laufkennzahlen">
  <h3>Kennzahlen</h3><dl className="p113-kpi-grid">{items.map(m=><div key={m.key}><dt>{m.label}</dt><dd>{m.value}{m.unit&&<small> {m.unit}</small>}</dd></div>)}</dl>
  <p className="lsa-metric-note">{isIntervals?(usable?rows.length+' zugeordnete Belastungen · distanzgewichtete Pace, ohne Pausen und Ein-/Auslaufen.':'Intervallpace nicht eindeutig messbar; keine Gesamtpace als Ersatz.')+' Gesamtpace des Laufs: '+overall.value+(overall.unit?' '+overall.unit:'')+'.':'Pace aus Garmin-Dauer und Distanz, keine nachgewiesene Bewegungszeit.'} Ø HF und RPE beziehen sich auf die gesamte Aktivität.</p>
 </section>
}

const sessionViews=[{id:'overview',label:'Fazit & Kennzahlen'},{id:'comparison',label:'Soll-Ist'},{id:'route',label:'Strecke'},{id:'evidence',label:'Messdaten'}] as const
function SessionCoachContext({section,onSection,activity,list,terrain,session,active,zoneSummary,samples,planActual,planEntries,assignments,assignmentPanel,planLoading,planError,renderAdvanced}:{section:SessionSection;onSection:(s:SessionSection)=>void;activity:SessionResponse['activity'];list:Activity[];terrain:TerrainWindow[];session:Session;active:boolean;zoneSummary:SessionZoneSummary|null;samples:SessionSample[];planActual:PlanActualMatch|null;planEntries:PlanActualPlan[];assignments:SessionAssignment[];assignmentPanel:ReactNode;planLoading:boolean;planError:string;renderAdvanced:(omitRouteFields:string[])=>ReactNode}){
 const [purposeReview,setPurposeReview]=useState<PurposeReview|null>(null)
 const [felt,setFelt]=useState('')
 const [weather,setWeather]=useState<HistoricalWeather|null>(null)
 const [weatherPending,setWeatherPending]=useState(true)
 const [matchedContext,setMatchedContext]=useState<MatchedContext|null>(null)
 const [matchedPending,setMatchedPending]=useState(true)
 const [routePreview,setRoutePreview]=useState<RoutePreview|null>(null)
 useEffect(()=>{
  if(!active)return
  const controller=new AbortController();let mounted=true
  setMatchedContext(null);setRoutePreview(null);setMatchedPending(true)
  void fetch(garminSupabaseUrl+'/functions/v1/garmin-intervals-insights?id='+encodeURIComponent(activity.id)+'&route=1',{signal:controller.signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}}).then(async response=>{
   if(!response.ok)return
   const result=await response.json()
   const c=result.activity?.context
   if(mounted&&result.activity?.matched===true&&c?.activityDate===activity.date.slice(0,10)){
    setMatchedContext(c)
    const paths=result.routePreview?.paths
    if(Array.isArray(paths)&&paths.length>0&&paths.length<=64&&paths.reduce((n,p)=>n+(Array.isArray(p)?p.length:1000),0)<=330&&paths.every(p=>Array.isArray(p)&&p.length>=2&&p.every(v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=1000))))setRoutePreview({paths})
   }
  }).catch(()=>{}).finally(()=>{if(mounted)setMatchedPending(false)})
  return ()=>{mounted=false;controller.abort()}
 },[active,activity.id,activity.date,session.access_token])
 useEffect(()=>{let mounted=true;const controller=new AbortController();setWeather(null);setWeatherPending(true)
  const timeout=setTimeout(()=>controller.abort(),12000)
  void historicalGroupWeather(activity,list,session,controller.signal).then(w=>{if(mounted&&!controller.signal.aborted)setWeather(w)}).catch(()=>{}).finally(()=>{clearTimeout(timeout);if(mounted)setWeatherPending(false)})
  return ()=>{mounted=false;clearTimeout(timeout);controller.abort()}
 },[activity,list,session])
 const number= felt.trim()!==''?Number(felt.replace(',','.')):NaN
 const intervalComparison=useMemo(()=>compareIntervalTargets({activity,activities:list,plans:planEntries,review:purposeReview,assignments}),[activity,list,planEntries,purposeReview,assignments])
 const nextAction=intervalNextAction(intervalComparison)
 const context=buildSessionContext(activity,list,terrain,Number.isFinite(number)&&number>=-80&&number<=65?number:weather,{match:planActual,review:purposeReview,samples,zoneReference:zoneSummary?.reference??null,intervalComparison})
 const isIntervals=context.purpose?.kind==='intervals'||intervalComparison.status==='plausible'||!!assignmentForActivity(assignments,activity)&&intervalComparison.expected!==null
 const primaryGuard=context.purpose&&context.verdict!==context.purpose.verdict
 const hasNumber=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
 const routeFields=[...(hasNumber(matchedContext?.elevationGainM)?['elevationGainM']:[]),...(hasNumber(matchedContext?.weatherTemperatureC)?['weatherTemperatureC']:[]),...(hasNumber(matchedContext?.weatherWindMps)?['weatherWindMps']:[])]
 return <><WorkspaceSections label="Einzelanalyse-Bereich" items={sessionViews} value={section} onChange={onSection}/><div className="p113-analysis-flow">
 <article hidden={section!=='overview'} className={"cr-card lsa-coach-review lsa-coach-"+context.mode} aria-label="Persönliches Coach-Fazit">
  <div className="lsa-coach-hero"><div className="lsa-coach-copy"><AssessmentMark tone={sessionAssessmentTone(context,intervalComparison)} label={context.mode==='review'&&sessionAssessmentTone(context,intervalComparison)==='caution'?'Auffälligkeit · Ausführung prüfen':context.modeLabel}/><h3>{context.verdict}</h3>{context.recommendation&&<details className="p10-recommendation-detail" open={context.mode==='caution'||undefined}><summary>Warum diese Bewertung?</summary><p>{context.recommendation}</p></details>}<small>Einordnung der verfügbaren Daten, keine medizinische Trainingsfreigabe.</small></div></div>
  {(!nextAction||primaryGuard)&&<div className="lsa-next-step"><Icon name="arrow-up-right"/><div><h4>{context.mode==='caution'?'Regeneration und Belastung bewusst steuern':'So geht es weiter'}</h4><p>{context.next}</p></div></div>}
  {nextAction&&<section className="p113-feedback" aria-label="Konkretes Coach-Feedback"><h4>Dein nächstes vergleichbares Training</h4><dl className="p11-feedback"><div><dt>Das lief gut</dt><dd>{nextAction.good}</dd></div><div><dt>Abweichungen</dt><dd>{nextAction.deviation}</dd></div><div><dt>Nächste Einheit</dt><dd>{nextAction.next}</dd></div><div><dt>Deine Trainingswoche</dt><dd>{nextAction.week}</dd></div></dl></section>}
 </article>
 <section hidden={section!=='comparison'} className="p113-section p113-comparison" aria-label="Soll-Ist und Trainingszuweisung">
  <h3>Soll-Ist-Vergleich</h3>
  {assignmentPanel}
  <PlanActualReview match={planActual} loading={planLoading} error={planError} compact/>
  {(isIntervals||assignmentForActivity(assignments,activity))&&<IntervalTargetReview comparison={intervalComparison}/>}
  <FuelActualReview key={'fuel:'+session.user.id+':'+activity.id} session={session} activityId={activity.id}/>
  <FitPauseReview key={session.user.id+':'+activity.id} session={session} activityId={activity.id}/>
 </section>
 <SessionHeadlineMetrics hidden={section!=='overview'} activity={activity} comparison={intervalComparison} isIntervals={isIntervals}/>
 <section hidden={section!=='route'} className="p113-section p113-route" aria-label="Strecke und Bedingungen">
  <h3>Strecke &amp; Bedingungen</h3>
  {section==='route'&&<PrivateSessionMap key={session.user.id+':'+activity.id} session={session} activityId={activity.id} date={activity.date}/>}
  {routePreview&&<details><summary>Streckenform ohne Kartenhintergrund (privat)</summary><figure className="p10-route-preview" aria-label="Streckenverlauf aus Intervals.icu">
   <figcaption><strong><Icon name="footprints"/> Gelaufene Strecke</strong><small>Intervals.icu · Streckenform ohne Kartenhintergrund</small></figcaption>
   <svg viewBox="0 0 1000 1000" role="img" aria-label="Relativer Verlauf der aufgezeichneten Strecke">{routePreview.paths.map((points,i)=><polyline key={i} points={points.map(p=>p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round"/>)}<circle cx={routePreview.paths[0][0][0]} cy={routePreview.paths[0][0][1]} r="18" fill="#c7ed89"/>{(()=>{const end=routePreview.paths.at(-1)!.at(-1)!;return <circle cx={end[0]} cy={end[1]} r="18" fill="#fff" stroke="#142434" strokeWidth="7"/>})()}</svg>
   <small>Grün: Start · Weiß: Ziel. Keine absoluten GPS-Koordinaten im Browser.</small>
  </figure></details>}
  <div className="p10-context-strip" aria-label="Strecke und historisches Trainingswetter">
   {typeof matchedContext?.elevationGainM==='number'&&Number.isFinite(matchedContext.elevationGainM)&&<div><small>Höhenmeter</small><strong>{Math.round(matchedContext.elevationGainM)} m</strong><small>Intervals.icu · zugeordnet</small></div>}
   {typeof matchedContext?.weatherTemperatureC==='number'&&Number.isFinite(matchedContext.weatherTemperatureC)&&<div><small>Historische Temperatur</small><strong>{matchedContext.weatherTemperatureC.toLocaleString('de-DE')} °C</strong><small>Intervals.icu · zugeordnet</small></div>}
   {typeof matchedContext?.weatherWindMps==='number'&&Number.isFinite(matchedContext.weatherWindMps)&&<div><small>Historischer Wind</small><strong>{Math.round(matchedContext.weatherWindMps*3.6)} km/h</strong><small>Intervals.icu · zugeordnet</small></div>}
  </div>
  {weather&&<p className="p113-weather-model"><Icon name="thermometer"/> {routeFields.includes('weatherTemperatureC')?'Modell: ':weather.temperature+' °C, '}gefühlt {weather.felt} °C · {weather.location}, {weather.hour} Uhr <small>Open-Meteo · historisches Modell am zugeordneten Gruppentermin</small></p>}
  {weatherPending||matchedPending?<small>Historische Kontextdaten werden geprüft …</small>:!weather&&matchedContext?.weatherTemperatureC==null&&<small>Historisches Wetter nicht verfügbar.</small>}
  {!routePreview&&!matchedPending&&<small className="p10-route-unavailable">Streckenverlauf nicht verfügbar.</small>}
  {!weather&&<details className="p10-data-details"><summary>Gefühlte Temperatur ergänzen (optional)</summary><label className="lsa-picker">Eigene Angabe · nur für diese Ansicht<input type="number" min={-80} max={65} step="1" value={felt} placeholder="z. B. -6" onChange={e=>setFelt(e.target.value)}/></label></details>}
 </section>
 <section hidden={section!=='evidence'} className="p113-section p113-advanced" aria-label="Erweiterte Analyse">
  <h3>Erweiterte Analyse</h3><p className="lsa-metric-note">FIT-Details, Zonen und Messverlauf bei Bedarf öffnen.</p>
  <details className="p10-evidence-details"><summary>Bewertungsgrundlagen &amp; Einordnung</summary><div className="lsa-evidence-grid">{context.cards.filter(f=>f.key!=='weather'||f.value!=='–').filter(f=>f.key!=='terrain'||f.value!=='–').map(f=><div className={'lsa-evidence-card tone-'+f.tone} key={f.key}>
   <div className="lsa-evidence-label"><Icon name={f.icon}/><span>{f.label}</span></div>
   { !['effort','hr','duration','weather'].includes(f.key)&&!f.key.startsWith('purpose-')&&<div className="lsa-evidence-value">{f.value} <small>{f.unit}</small></div>}
   <strong>{f.key==='hr'&&zoneSummary?zoneSummary.lowShare.toLocaleString('de-DE',{maximumFractionDigits:1})+' % in Intervals Z1 + Z2':f.status}</strong>
   <div className="p10-factor-details"><p>{f.key==='hr'&&zoneSummary?'Anteil von '+zoneSummary.valid.toLocaleString('de-DE')+' gültigen HF-Messpunkten nach den aktuell verfügbaren Intervals-Grenzen. Kein Nachweis für LT1 oder vollständige Erholung.':f.detail}</p></div>
  </div>)}</div></details>
  <details className="lsa-coach-evidence"><summary>FIT-Abschnitte und Hauptziel · ergänzende Messdaten</summary><CoachEvidenceSummary active={active} mode="training" activityId={activity.id} embedded onReview={setPurposeReview}/></details>
  {renderAdvanced(routeFields)}
 </section>
 </div></>
}

function heartPath(samples: SessionSample[]): string {
  const valid = samples.filter(p => typeof p.hr === 'number' && p.hr>=35 && p.hr<=220)
  if (valid.length < 2) return ''
  const values = valid.map(p=>p.hr!)
  const min = Math.min(...values)-4
  const max = Math.max(...values)+4
  const span = Math.max(15,max-min)
  return valid.map((p,i) => {
    const x = 12 + i / (valid.length-1) * 616
    const y = 192 - ((p.hr!-min)/span)*160
    return `${i===0?'M':'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}
async function readOwnerPlans(session:Session):Promise<PlanActualPlan[]>{
 const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-training-plan',{
  method:'GET',cache:'no-store',headers:{
   authorization:'Bearer '+session.access_token,apikey:garminPublishableKey
  }
 })
 if(!response.ok)throw Error('Trainingsplan derzeit nicht abrufbar (HTTP '+response.status+').')
 const data=await response.json() as {entries?:PlanActualPlan[]}
 if(!Array.isArray(data.entries))throw Error('Trainingsplanantwort unvollständig.')
 return data.entries
}
async function readPrivate<T>(session: Session, params = ''): Promise<T> {
  const url = `${garminSupabaseUrl}/functions/v1/read-garmin-session${params}`
  const response = await fetch(url, {
    method: 'GET', headers: {
      authorization: `Bearer ${session.access_token}`,
      apikey: garminPublishableKey,
    },
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Private Session API: HTTP ${response.status}`)
  return await response.json() as T
}

export function LiveSessionAnalyst({ active, focus,onSelection,section,onSection }: { active: boolean;section:SessionSection;onSection:(s:SessionSection)=>void;
 focus?:{activityId:string;token:number}|null;onSelection?:(id:string,mode:'push'|'replace')=>void }) {
  const [zoneSummary,setZoneSummary]=useState<SessionZoneSummary|null>(null)
  const sectionRef=useRef<HTMLElement>(null)
  const scrolledFocus=useRef<number|null>(null)
  const consumedFocus=useRef<number|null>(null)
  const requestedActivity=useRef('')
  useEffect(()=>{
   if(!active||!focus?.activityId||scrolledFocus.current===focus.token)return
   scrolledFocus.current=focus.token
   sectionRef.current?.scrollIntoView({block:'start',behavior:'instant'})
  },[active,focus?.token,focus?.activityId])
  const [session,setSession] = useState<Session | null>(null)
  const [authReady,setAuthReady] = useState(false)
  const [list,setList] = useState<Activity[]>([])
  const [selected,setSelected] = useState<string>('')
  const [loadedDetails,setDetails] = useState<SessionResponse | null>(null)
  const [planEntries,setPlanEntries]=useState<PlanActualPlan[]>([])
  const [assignmentState,setAssignmentState]=useState<{id:string;owner:string;rows:SessionAssignment[]}|null>(null)
  const [plansLoaded,setPlansLoaded]=useState(false)
  const [planError,setPlanError]=useState('')
  const [loading,setLoading] = useState(false)
  const [error,setError] = useState('')
  const [refresh,setRefresh] = useState(0)

  useEffect(() => {
    if (!active || !garminSupabase) return
    let mounted = true
    void garminSupabase.auth.getSession().then(({ data }) => {
      if (mounted) { setSession(data.session); setAuthReady(true) }
    }).catch(() => { if (mounted) setAuthReady(true) })
    const { data: { subscription } } = garminSupabase.auth.onAuthStateChange((_event, current) => {
      if (mounted) setSession(current)
    })
    return () => { mounted=false; subscription.unsubscribe() }
  }, [active])

  useEffect(() => {
    if (!active || !session) return
    let mounted = true
    if(focus&&consumedFocus.current!==focus.token){
     consumedFocus.current=focus.token
     const requested=focus?.activityId||''
     requestedActivity.current=requested
     setSelected('');setDetails(null)
    }
    setError('')
    void readPrivate<ActivityListResponse>(session).then(response => {
      if (!mounted) return
      if(!Array.isArray(response.activities))throw Error('Garmin-Aktivitätsliste unvollständig.')
      setList(response.activities)
      // A manual selection supersedes an old deep link, including during refresh.
      const requested=requestedActivity.current
      if(requested){
       const found=response.activities.some(a=>String(a.id)===requested)
       if(found){setSelected(requested);onSelection?.(requested,'replace')}
       else {
        setSelected('');setDetails(null)
        setError('Der ausgewählte Garmin-Lauf ist in der geladenen Analyse-Liste nicht vorhanden. Bitte oben aktualisieren oder später erneut synchronisieren. Es wird kein anderer Lauf stillschweigend geöffnet.')
       }
      }else {
       const next=response.activities.some(a=>a.id===selected)?selected:(response.activities[0]?.id??'')
       setSelected(next)
       if(next)onSelection?.(next,'replace')
      }
    }).catch(err => { if (mounted) setError(err instanceof Error ? err.message : 'Aktivitätsliste nicht verfügbar') })
    return () => { mounted=false }
  }, [active, session?.access_token, refresh, focus?.token])

  useEffect(()=>{
    if(!active||!session)return
    let mounted=true
    setPlansLoaded(false);setPlanEntries([]);setPlanError('')
    void readOwnerPlans(session).then(entries=>{
     if(mounted){setPlanEntries(entries);setPlansLoaded(true)}
    }).catch(e=>{
     if(mounted)setPlanError(e instanceof Error?e.message:'Plan derzeit nicht verfügbar.')
    })
    return ()=>{mounted=false}
  },[active,session?.access_token,refresh])

  useEffect(() => {
    if (!active || !session || !selected) return
    let mounted = true
    setLoading(true); setError(''); setDetails(null); setZoneSummary(null)
    void readPrivate<SessionResponse>(session, `?id=${encodeURIComponent(selected)}`).then(result => {
      if (mounted) setDetails(result)
    }).catch(err => { if (mounted) setError(err instanceof Error ? err.message : 'Detaildaten nicht verfügbar') })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted=false }
  }, [active, session?.access_token, selected, refresh])

  const selectedActivity=useMemo(()=>list.find(a=>a.id===selected)||null,[list,selected])
  const assignments=useMemo(()=>assignmentState?.id===selected&&assignmentState.owner===session?.user.id?assignmentState.rows:[],[assignmentState,selected,session?.user.id])
  const suggested=useMemo(()=>plansLoaded&&selectedActivity?assessPlanActual(selectedActivity,list,unclaimedPlans(planEntries,assignments,selectedActivity)):null,[plansLoaded,selectedActivity,list,planEntries,assignments])
  const planActual=useMemo(()=>selectedActivity?manualPlanMatch(selectedActivity,assignmentForActivity(assignments,selectedActivity))||suggested:null,[selectedActivity,assignments,suggested])
  const details=loadedDetails?.activity.id===selected?loadedDetails:null
  const metricActivity=details?.activity??selectedActivity
  const metrics=summarizeRunMetrics(metricActivity)
  const assignmentPanel=metricActivity&&session?<SessionAssignmentPicker key={session.user.id+':'+metricActivity.id} session={session} activity={metricActivity} suggestion={suggested} refresh={refresh} compact={!!details} onAssignments={rows=>setAssignmentState({id:metricActivity.id,owner:session.user.id,rows})}/>:null
  const analysis = useMemo(() => details ? analyzeSession(details.details.samples) : null, [details])
  const path = useMemo(() => details ? heartPath(details.details.samples) : '', [details])
  if (!active) return null
  return <section ref={sectionRef} className="lsa-wrap" aria-label="Echter Garmin Session Analyst">
    <div className="lsa-head">
      <div><h2>Mein Lauf</h2></div>
      {session && <button className="secondary" type="button" onClick={()=>setRefresh(r=>r+1)} disabled={loading}>Aktualisieren</button>}
    </div>
    {!garminSupabaseReady && <p className="lsa-note">Supabase ist lokal noch nicht konfiguriert.</p>}
    {garminSupabaseReady && !authReady && <p className="lsa-note">Login wird geprüft …</p>}
    {garminSupabaseReady && authReady && !session && <p className="lsa-note">Bitte zuerst unter <strong>Einstellungen</strong> anmelden. Der Analyst nutzt denselben privaten Supabase-Zugang wie Recovery.</p>}
    {session && <>
      <label className="lsa-picker">Garmin-Lauf auswählen
        <select value={selected} onChange={e=>{requestedActivity.current=e.target.value;setDetails(null);setSelected(e.target.value);if(e.target.value)onSelection?.(e.target.value,'push')}}>
          {!list.length && <option value="">Noch keine Läufe geladen</option>}
          {list.map(a=><option key={a.id} value={a.id}>{a.date?.slice(0,10)} · {a.name} · {runTypes[a.sport]??a.sport}{a.hrSamples>0?' · HF verfügbar':' · Details ausstehend'}</option>)}
        </select>
      </label>
      {error && <div className="lsa-error" role="alert">{error}</div>}
      {selectedActivity&&<LogicalTrainingPanel key={session.user.id+':'+selectedActivity.id} session={session} activityId={selectedActivity.id} onChanged={()=>{window.dispatchEvent(new Event('garmin-ai-coach-changed'));window.dispatchEvent(new Event('garmin-ai-training-history-changed'))}}/>}
      {metricActivity&&<div className="lsa-run-summary" aria-label="Garmin-Kerndaten des ausgewählten Laufs">
       <div className="lsa-run-heading"><strong>{metricActivity.name}</strong><small>{metricActivity.date?.slice(0,10).split('-').reverse().join('.')} · Garmin</small></div>
       <div className="p113-run-glance">{metrics.filter(metric=>!details||['distance','duration'].includes(metric.key)).map(metric=><div key={metric.key}><span>{metric.label}</span><strong>{metric.value} {metric.unit&&<small>{metric.unit}</small>}</strong></div>)}</div>
       {!details&&<small className="lsa-metric-note">Ø Pace aus Garmin-Dauer und Distanz; kein Nachweis von Bewegungszeit oder Trainingsintensität.</small>}
      </div>}
      {!details&&!loading&&error&&assignmentPanel}
      {loading && <p className="lsa-note">Lese Garmin-Aktivität …</p>}
      {details && analysis && <>
        <SessionCoachContext key={session.user.id+':'+details.activity.id} section={section} onSection={onSection} activity={details.activity} list={list} terrain={details.details.terrainWindows||[]} session={session} active={active} zoneSummary={zoneSummary?.activityId===details.activity.id?zoneSummary:null} samples={details.details.samples} planActual={planActual} planEntries={plansLoaded?planEntries:[]} assignments={assignments} assignmentPanel={assignmentPanel} planLoading={!plansLoaded&&!planError} planError={planError} renderAdvanced={omitRouteFields=><>
        <SessionIntensityDetails key={details.activity.id} omitRouteFields={omitRouteFields} samples={details.details.samples}
          activityDate={details.activity.date} activityId={details.activity.id} active={active} avgHr={details.activity.avgHr} averagePace={summarizeRunMetrics(details.activity).find(m=>m.key==='pace')?.value} onZoneSummary={setZoneSummary}/>
        <details className="lsa-deep-dive">
          <summary>HF-Verlauf, Messwerte und technische Beobachtungen <span>Optional ansehen</span></summary>
          <div className="lsa-deep-dive-content">
        {import.meta.env.DEV ? <SessionGearEditor key={details.activity.id} activityId={details.activity.id} session={session}/> : <p className="lsa-demo-divider">Laufschuhe werden hier aktuell nur gelesen. Direktes Ändern folgt nach der sicheren Cloud-Schreibanbindung.</p>}
        <div className="lsa-panels">
          <article className="lsa-chart">
            <div className="lsa-section-title"><strong>Herzfrequenz im Verlauf</strong><small>Messpunkte · keine geschätzten Werte</small></div>
            {path ? <svg viewBox="0 0 640 210" role="img" aria-label="Herzfrequenzverlauf der ausgewählten Aktivität" preserveAspectRatio="none">
              <g stroke="#334057" strokeWidth="1"><line x1="12" y1="52" x2="628" y2="52"/><line x1="12" y1="112" x2="628" y2="112"/><line x1="12" y1="172" x2="628" y2="172"/></g>
              <path d={path} stroke="#7CCFFF" fill="none" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
            </svg> : <p className="lsa-note">HF-Verlauf für diese Einheit noch nicht verfügbar.</p>}
            <div className="lsa-chart-axis"><span>Beginn</span><span>Mitte</span><span>Ende</span></div>
            <p className="lsa-quality">Technischer Datenstatus: {details.details.status} ·
              {normalizeGarminRpe(details.activity.rpeRaw)===null?'RPE nicht hinterlegt oder ungültig':`Garmin-RPE ${normalizeGarminRpe(details.activity.rpeRaw)}/10`}. {analysis.validHr} valide HF-Messpunkte von {details.details.samples.length}.
              Die tatsächlichen FIT-Belastungsabschnitte stehen im Coach-Fazit oben.</p>
          </article>
          <article className="lsa-findings"><div className="lsa-section-title"><strong>Was zeigen die Daten?</strong><small>Belegbasiert · v0.6.0</small></div>
            {analysis.signals.filter(signal=>signal.title!=='Trainingsziel noch nicht hinterlegt')
              .map((signal,i)=><div className={`lsa-signal ${signal.level}`}
              key={`${i}-${signal.title}`}><b>{signal.title}</b>
              <p>{signal.explanation}</p></div>)}
            <p className="lsa-note">Dies sind technische Zusatzbeobachtungen. Das eigentliche Lauf-Fazit oben
              nutzt die vom Coach erkannten Belastungsabschnitte und das Hauptziel.</p>
          </article>
        </div>
          </div>
        </details>
        </>}/>
        <p className="lsa-foot">Der Coach erkennt den Trainingstyp aus Garmin-Aktivität und FIT-Belastungen.
          Die Intensitätszonen sind optionale Zusatzinformationen, keine Voraussetzung für ein Fazit.
          Keine automatischen Änderungen am Trainingsplan.</p>
      </>}
    </>}
  </section>
}
