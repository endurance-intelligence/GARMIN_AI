import {useEffect,useState} from 'react'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {healthOverview,shiftDay} from '../lib/healthOverview.mjs'
import {RecoverySleepDetails} from '../components/RecoverySleepDetails'
import {sleepScoreStatus} from '../lib/recoveryStatus.mjs'
import {Icon} from '../components/Icon'
import {HealthHistoryChart} from '../components/HealthHistoryChart'
import {ManualCycleCard} from '../components/ManualCycleCard'
import {HealthFreshness} from '../components/HealthFreshness'
import {HealthProfileCard} from '../components/HealthProfileCard'
import {useCurrentCoachSnapshot} from '../components/CurrentCoachSnapshot'
import {CoachRecoverySummary} from '../components/CoachRecoverySummary'
import {CoachUnitOverride} from '../components/CoachUnitOverride'
import {recoveryAdviceForSnapshot} from '../lib/coachRecoveryAdvice.mjs'
import type {HealthPreferences} from '../lib/healthPreferences.mjs'
import {SyncCenter} from '../components/SyncCenter'
import type {Page} from '../navigation'
import '../styles/health-dashboard.css'
const specs:Record<string,{name:string;icon:string;unit:string;convert:(n:number)=>number}>={hrv_ms:{name:'HRV',icon:'activity',unit:'ms',convert:n=>n},resting_heart_rate:{name:'Ruhepuls',icon:'heart-pulse',unit:'bpm',convert:n=>n},sleep_seconds:{name:'Schlaf',icon:'moon',unit:'h',convert:n=>n/3600},stress_avg:{name:'Tagesstress',icon:'gauge',unit:'/100',convert:n=>n},body_battery_max:{name:'Body Battery Maximum',icon:'battery-charging',unit:'/100',convert:n=>n}}
export function HealthPage({active,onGo}:{active:boolean;onGo:(p:Page)=>void}){
 const {today,snapshot,plan,loading,error,refresh:refreshCoach}=useCurrentCoachSnapshot()
 const guidance=recoveryAdviceForSnapshot(snapshot,plan,today)
 const [preferences,setPreferences]=useState<HealthPreferences|null>(null)
 const [rows,setRows]=useState<unknown[]>([]),[status,setStatus]=useState<'loading'|'ok'|'error'>('loading'),[refresh,setRefresh]=useState(0)
 useEffect(()=>{if(!active||!error)return;const c=new AbortController();setRows([]);setStatus('loading')
  void (async()=>{try{const session=(await garminSupabase?.auth.getSession())?.data.session;if(!session)throw Error('Login');const r=await fetch(garminSupabaseUrl+'/functions/v1/read-garmin-health',{signal:c.signal,cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey}});if(!r.ok)throw Error('HTTP');const d=await r.json();if(!Array.isArray(d.metrics))throw Error('Data');if(!c.signal.aborted){setRows(d.metrics);setStatus('ok')}}catch{if(!c.signal.aborted)setStatus('error')}})()
  return()=>c.abort()
 },[active,refresh,error])
 if(!active)return null
 const metricRows=Array.isArray(snapshot?.health.metrics)?snapshot.health.metrics:rows
 const sleepRows=Array.isArray(snapshot?.health.longRecoveryMetrics)?snapshot.health.longRecoveryMetrics:metricRows
 const metrics=healthOverview(metricRows,today),fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
 return <section className="page active health-dashboard">
  <div className="page-intro"><div><div className="eyebrow">HEALTH INTELLIGENCE</div><h1>Health</h1><p>Deine Erholung, Messwerte und persönliche Entwicklung auf einen Blick.</p></div><button className="secondary" type="button" onClick={()=>{refreshCoach();setRefresh(n=>n+1)}}>Aktualisieren</button></div>
  <section className="health-section health-coach-evidence" aria-label="Health heute"><h2>Heute · Erholung</h2>{guidance&&!loading&&!error?<CoachRecoverySummary guidance={guidance} compact onDetails={()=>onGo('home')}/>:<><p role="status">{loading?'Gemeinsame Coach-Daten werden geladen …':'Gemeinsamer Coach-Plan nicht verfügbar. Keine unabhängige Trainingsempfehlung.'}</p><button type="button" className="secondary" onClick={()=>onGo('home')}>Zum Morgencheck</button></>}</section>
  {!loading&&!error&&<CoachUnitOverride plan={plan} snapshot={snapshot} date={today} compact/>}
  <div className="health-section"><h2>Messwerte & Trends</h2><p>Garmin · Deine persönlichen Messwerte</p>
  {!snapshot&&status==='loading'&&<p role="status">Lade Messwerte …</p>}{!snapshot&&status==='error'&&<p role="alert">Gesundheitsdaten konnten nicht geladen werden.</p>}
  {(snapshot||status==='ok')&&<HealthFreshness rows={metricRows} today={today}/>}

  {(snapshot||status==='ok')&&<div className="health-metric-grid">{metrics.map(m=>{const spec=specs[m.key];const end=['stress_avg','body_battery_max'].includes(m.key)?shiftDay(today,-1):today;return <article key={m.key}><small className="p10-metric-label"><Icon name={spec.icon}/><span>{spec.name}</span></small><h3>{m.latest?fmt(spec.convert(m.latest.value))+' '+spec.unit:'–'}</h3><p>{m.latest?(m.latest.date===end?'Stand ':'Letzter Wert · ')+m.latest.date.slice(8,10)+'.'+m.latest.date.slice(5,7)+'.':'Noch kein Messwert'}{end!==today?' · letzter abgeschlossener Tag':''}</p><p className="p10-median">7-Tage-Median <strong>{m.median!==null?fmt(spec.convert(m.median))+' '+spec.unit:'Noch zu wenig Daten'}</strong> · {m.count}/7</p><HealthHistoryChart points={m.points.map(p=>({...p,value:spec.convert(p.value)}))} end={end} label={spec.name} unit={spec.unit}/></article>})}</div>}
  {(snapshot||status==='ok')&&<div className="health-sleep-summary"><RecoverySleepDetails value={sleepRows.find((row):row is {metric_date:string;sleepDetail?:unknown}=>typeof row==='object'&&row!==null&&'metric_date' in row&&row.metric_date===today)?.sleepDetail} status={sleepScoreStatus(sleepRows,today)}/></div>}
  </div>
  <div className="health-section"><h2>Gewicht & Entwicklung</h2><p>Wiegen ist freiwillig. Schwankungen sind normal. Gewicht allein löst keine Trainingsänderung aus.</p><SyncCenter active={active} mode="weight" expandedHealth healthPreferences={preferences}/> <p>Für den BMI benötigen wir bestätigte Körpergröße und ein Erwachsenenprofil. <button type="button" className="secondary" onClick={()=>onGo('settings')}>Garmin-Profil prüfen</button></p><details className="health-profile-settings"><summary>Persönliche Angaben & Wiege-Erinnerung</summary><HealthProfileCard active={active} onPreferences={setPreferences}/></details></div>
  <ManualCycleCard active={active}/>
  <p>Keine Diagnose oder automatische Trainingsfreigabe. Zyklusdaten werden derzeit nicht automatisch importiert.</p>
 </section>
}
