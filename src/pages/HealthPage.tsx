import {useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {HealthCompass,HealthDevelopment,HealthPatterns} from '../components/HealthIntelligence'
import {healthIntelligence} from '../lib/healthIntelligence.mjs'
import {healthOverview,shiftDay} from '../lib/healthOverview.mjs'
import {SPECIAL_HEALTH_UNAVAILABLE} from '../lib/specialHealthNotice.mjs'
import {RecoverySleepDetails} from '../components/RecoverySleepDetails'
import {sleepScoreStatus} from '../lib/recoveryStatus.mjs'
import {Icon} from '../components/Icon'
import {HealthHistoryChart} from '../components/HealthHistoryChart'
import {ManualCycleCard} from '../components/ManualCycleCard'
import {HealthFreshness} from '../components/HealthFreshness'
import {IntervalsHealthModel} from '../components/IntervalsHealthModel'
import {useCurrentCoachSnapshot} from '../components/CurrentCoachSnapshot'
import {normalizeHealthPreferences} from '../lib/healthPreferences.mjs'
import type {HealthPreferences} from '../lib/healthPreferences.mjs'
import {healthPreferencesRequest} from '../lib/healthPreferencesApi'
import {SyncCenter} from '../components/SyncCenter'
import {WorkspaceHeader,WorkspaceSections} from '../components/WorkspaceSections'
import type {HealthView} from '../lib/workspaceRoute.mjs'
import type {Page} from '../navigation'
import '../styles/health-dashboard.css'
const views=[{id:'overview',label:'Übersicht'},{id:'measurements',label:'Messwerte'},{id:'trends',label:'Entwicklung'},{id:'patterns',label:'Zusammenhänge'},{id:'weight',label:'Gewicht'}] as const
const specs:Record<string,{name:string;icon:string;unit:string;convert:(n:number)=>number}>={hrv_ms:{name:'HRV',icon:'activity',unit:'ms',convert:n=>n},resting_heart_rate:{name:'Ruhepuls',icon:'heart-pulse',unit:'bpm',convert:n=>n},sleep_seconds:{name:'Schlaf',icon:'moon',unit:'h',convert:n=>n/3600},stress_avg:{name:'Tagesstress',icon:'gauge',unit:'/100',convert:n=>n},body_battery_max:{name:'Body Battery Maximum',icon:'battery-charging',unit:'/100',convert:n=>n}}
export function HealthPage({active,onGo,view,onView}:{active:boolean;onGo:(p:Page)=>void;view:HealthView;onView:(view:HealthView)=>void}){
 const {today,snapshot,error,refresh:refreshCoach}=useCurrentCoachSnapshot()
 const [preferences,setPreferences]=useState<HealthPreferences|null>(null)
 const [preferenceRevision,setPreferenceRevision]=useState(0)
 useEffect(()=>{const changed=()=>setPreferenceRevision(n=>n+1);window.addEventListener('garmin-ai-health-preferences-changed',changed);return()=>window.removeEventListener('garmin-ai-health-preferences-changed',changed)},[])
 useEffect(()=>{if(!active)return;const controller=new AbortController();setPreferences(null)
  void healthPreferencesRequest(undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setPreferences(normalizeHealthPreferences(result.preferences,result.date))}).catch(()=>{/* no invented profile values */})
  return()=>controller.abort()
 },[active,preferenceRevision])
 const [gapReport,setGapReport]=useState<unknown>(null)
 const [rows,setRows]=useState<unknown[]>([]),[status,setStatus]=useState<'loading'|'ok'|'error'>('loading'),[refresh,setRefresh]=useState(0)
 useEffect(()=>{if(!active||!error)return;const c=new AbortController();setRows([]);setGapReport(null);setStatus('loading')
  void (async()=>{try{const session=(await garminSupabase?.auth.getSession())?.data.session;if(!session)throw Error('Login');const r=await fetch(garminSupabaseUrl+'/functions/v1/read-garmin-health',{signal:c.signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}});if(!r.ok)throw Error('HTTP');const d=await r.json();if(!Array.isArray(d.metrics))throw Error('Data');if(!c.signal.aborted){setRows(d.metrics);setGapReport(d.gapReport);setStatus('ok')}}catch{if(!c.signal.aborted)setStatus('error')}})()
  return()=>c.abort()
 },[active,refresh,error])
 if(!active)return null
 const available=!!snapshot||error&&status==='ok'
 const metricRows=Array.isArray(snapshot?.health.metrics)?snapshot.health.metrics:available?rows:[]
 const sleepRows=Array.isArray(snapshot?.health.longRecoveryMetrics)?snapshot.health.longRecoveryMetrics:metricRows
 const intelligence=available?healthIntelligence({today,health:snapshot?.health??{metrics:metricRows,gapReport},boards:snapshot?.boards}):null
 const metrics=healthOverview(metricRows,today),fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
 return <section className="page active health-dashboard">
  <WorkspaceHeader title="Health" actions={<button className="secondary" type="button" onClick={()=>{refreshCoach();setRefresh(n=>n+1)}}>Aktualisieren</button>}/>
  <WorkspaceSections label="Health-Bereich" items={views} value={view} onChange={onView}/>
  {!available&&(!error||status==='loading')&&<p role="status">Lade Messwerte …</p>}{!available&&error&&status==='error'&&<p role="alert">Gesundheitsdaten konnten nicht geladen werden.</p>}
  {view==='overview'&&intelligence&&<HealthCompass model={intelligence} onCoach={()=>onGo('home')}/>}
  {available&&(view==='overview'||view==='measurements')&&<HealthFreshness rows={metricRows} today={today} gapReport={snapshot?snapshot.health.gapReport:gapReport}/>}
  {view==='trends'&&intelligence&&<HealthDevelopment model={intelligence}/>}
  {view==='patterns'&&intelligence&&<HealthPatterns model={intelligence}/>}
  {view==='measurements'&&<div className="workspace-panel"><div className="health-section health-measurements"><h2>Messwerte & Trends</h2><p>Intervals.icu · Garmin ergänzt nur fehlende Spezialwerte</p>
  {available&&<div className="health-metric-grid">{metrics.map(m=>{const spec=specs[m.key];const end=['stress_avg','body_battery_max'].includes(m.key)?shiftDay(today,-1):today;return <article key={m.key}><small className="p10-metric-label"><Icon name={spec.icon}/><span>{spec.name}</span></small><h3>{m.latest?<>{fmt(spec.convert(m.latest.value))}<span className="health-unit"> {spec.unit}</span></>:'–'}</h3><p>{m.latest?(m.latest.date===end?'Stand ':'Letzter Wert · ')+m.latest.date.slice(8,10)+'.'+m.latest.date.slice(5,7)+'.':'Noch kein Messwert'}{end!==today?' · letzter abgeschlossener Tag':''}</p>{end!==today&&m.latest?.date!==end&&<small>{SPECIAL_HEALTH_UNAVAILABLE}</small>}<div className="health-compare"><span>7-Tage-Median</span><strong>{m.median!==null?fmt(spec.convert(m.median))+' '+spec.unit:'Noch zu wenig Daten'}</strong><small>{m.count}/7 Messungen</small></div><HealthHistoryChart points={m.points.map(p=>({...p,value:spec.convert(p.value)}))} end={end} label={spec.name} unit={spec.unit}/></article>})}</div>}
  {available&&<div className="health-sleep-summary"><RecoverySleepDetails value={sleepRows.find((row):row is {metric_date:string;sleepDetail?:unknown;healthSources?:Record<string,{source?:unknown}>}=>typeof row==='object'&&row!==null&&'metric_date' in row&&row.metric_date===today)?.sleepDetail} status={sleepScoreStatus(sleepRows,today)} scoreSource={sleepRows.find((row):row is {metric_date:string;healthSources?:Record<string,{source?:unknown}>}=>typeof row==='object'&&row!==null&&'metric_date' in row&&row.metric_date===today)?.healthSources?.sleep_score?.source} stageSource={sleepRows.find((row):row is {metric_date:string;healthSources?:Record<string,{source?:unknown}>}=>typeof row==='object'&&row!==null&&'metric_date' in row&&row.metric_date===today)?.healthSources?.sleep_stages?.source}/></div>}
  </div>
  {snapshot&&<IntervalsHealthModel training={snapshot.health.training} today={today}/>}</div>}
  {view==='weight'&&<div className="health-section health-weight-section"><h2>Gewicht & Entwicklung</h2><p>Wiegen ist freiwillig. Gewicht allein löst keine Trainingsänderung aus.</p><SyncCenter active={active} mode="weight" expandedHealth healthPreferences={preferences} healthRows={available?metricRows:undefined}/>
   {preferences&&(!preferences.adultConfirmed||preferences.heightCm===null)&&<div className="health-profile-link"><Icon name="info"/><span>Für den BMI fehlen bestätigte Körpergröße oder Erwachsenenbestätigung.</span><button type="button" className="secondary" onClick={()=>onGo('settings')}>Profil in Einstellungen ergänzen</button></div>}
  </div>}
  {view==='overview'&&<ManualCycleCard active={active} promptOnly onHealth={()=>onGo('settings')}/>}
  <p className="health-disclaimer">Messwerte sind keine Diagnose oder automatische Trainingsfreigabe.</p>
 </section>
}
