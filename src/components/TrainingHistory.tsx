import {useEffect,useMemo,useState} from 'react'
import type {HistoryFocus} from '../lib/workspaceRoute.mjs'
import {historyModel,SPORTS,collectActual} from '../lib/trainingHistory.mjs'
import type {HistorySummary,SportGroup} from '../lib/trainingHistory.mjs'
import {readTrainingMonth} from '../lib/trainingHistoryApi'
import {berlinDateToday} from '../lib/coachGoal'
import {Icon} from './Icon'
import {ArchiveOverview} from './ArchiveOverview'
import '../styles/training-history.css'
const names:Record<SportGroup,string>={running:'Laufen',rowing:'Rudern',strength:'Stabi & Mobility',cycling:'Radfahren',football:'Fußball',hiking:'Hiking & Gehen',other:'Sonstiges Training'}
const icons:Record<SportGroup,string>={running:'footprints',rowing:'waves',strength:'activity',cycling:'bike',football:'target',hiking:'footprints',other:'activity'}
const f=(x:number|null)=>x===null?'–':x.toLocaleString('de-DE',{maximumFractionDigits:1})
const duration=(x:number|null)=>x===null?'–':Math.floor(x/60)+'h '+String(x%60).padStart(2,'0')+'m'
const short=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)+'.'
const shiftMonth=(m:string,n:number)=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7))-1+n,1,12)).toISOString().slice(0,7)
function SummaryRows({actual,planned,original}:{actual:HistorySummary;planned:HistorySummary|null;original:HistorySummary|null}){
 const showOriginal=!!original&&!!planned&&SPORTS.some((_,i)=>original.rows[i].count!==planned.rows[i].count||original.rows[i].minutes!==planned.rows[i].minutes||original.rows[i].km!==planned.rows[i].km)
 return <div className="th-rows">
  <div className={'th-row th-row-head'+(showOriginal?' has-original':'')}><span>TRAININGSART</span>{showOriginal&&<span>URSPR.</span>}<span>GEPLANT</span><span>GEMACHT</span></div>
  {SPORTS.map((kind,i)=>{
   const a=actual.rows[i],p=planned?.rows[i],o=original?.rows[i]
   if(!a.count&&!p?.count&&!o?.count)return null
   return <div className={'th-row'+(showOriginal?' has-original':'')} key={kind}>
    <span className="th-sport"><Icon name={icons[kind]}/><span><strong>{names[kind]}</strong><small>{kind==='running'?f(a.km)+' km':duration(a.minutes)}</small></span></span>
    {showOriginal&&<span>{o?o.count+'×':'–'}{o&&o.count>0&&<small style={{display:'block'}}>{kind==='running'?f(o.km)+' km':duration(o.minutes)}</small>}</span>}
    <span>{p?p.count+'×':'–'}{p&&p.count>0&&<small style={{display:'block'}}>{kind==='running'?f(p.km)+' km':duration(p.minutes)}</small>}</span><strong className={p&&p.count>0&&a.count>=p.count?'th-positive':''}>{actual.total?a.count+'×':'–'}</strong>
   </div>
  })}
 </div>
}
export function TrainingHistory({active,onCalendar,onOpenSession,location,navigationToken,onLocation}:{active:boolean;onCalendar:(date?:string)=>void;onOpenSession:(id:string)=>void;location?:HistoryFocus;navigationToken:number;onLocation:(focus:HistoryFocus,mode?:'push'|'replace')=>void}){
 const today=berlinDateToday(),current=today.slice(0,7)
 const month=location?.month&&location.month<=shiftMonth(current,1)?location.month:current
 const view=location?.mode||'month'
 const focusedWeek=location?.week||null
 const setMonth=(next:string)=>onLocation({mode:view,month:next},'push')
 const setView=(mode:HistoryFocus['mode'])=>{if(mode!==view)onLocation({mode,...(mode==='month'||mode==='weeks'?{month}:{})},'push')}
 const archiveView=view==='year'||view==='block'
 const [data,setData]=useState<Awaited<ReturnType<typeof readTrainingMonth>>|null>(null)
 const [loading,setLoading]=useState(false)
 const [error,setError]=useState('')
 const [refresh,setRefresh]=useState(0)
 useEffect(()=>{
  const changed=()=>setRefresh(n=>n+1)
  window.addEventListener('garmin-ai-training-history-changed',changed)
  return ()=>window.removeEventListener('garmin-ai-training-history-changed',changed)
 },[])
 useEffect(()=>{
  if(!active||archiveView)return
  const controller=new AbortController()
  setLoading(true);setError('');setData(null)
  void readTrainingMonth(month,controller.signal).then(d=>{if(!controller.signal.aborted)setData(d)}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Historie nicht verfügbar.')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return ()=>controller.abort()
 },[active,month,refresh,archiveView])
 const model=useMemo(()=>data?.month===month?historyModel(data):null,[data,month])
 const actualEntries=useMemo(()=>data?.month===month?collectActual(data.activities,data.manual,data.today,data.logicalGroups,true):[],[data,month])
 const drillMonth=(next:string)=>onLocation({mode:'month',month:next},'push')
 const drillWeek=(start:string)=>onLocation({mode:'weeks',month:start.slice(0,7),week:start},'push')
 const monthLabel=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'))
 if(!active)return null
 return <section id="training-history" className="th-history training-view-panel" aria-label="Meine Trainingshistorie">
  <header className="training-view-heading"><h2>Meine Trainingshistorie</h2><p>Wochen und Monate · dauerhaft gespeicherte Planstände · Soll &amp; Ist</p></header>
  <div className="th-body">
   {!archiveView&&<div className="th-month-nav"><button type="button" aria-label="Vorheriger Monat" disabled={month<='2000-01'} onClick={()=>setMonth(shiftMonth(month,-1))}>‹</button><h3>{monthLabel}</h3><button type="button" aria-label="Nächster Monat" disabled={month>=shiftMonth(current,1)} onClick={()=>setMonth(shiftMonth(month,1))}>›</button></div>}
   <div className="th-tabs" role="group" aria-label="Ansicht"><button type="button" aria-pressed={view==='month'} onClick={()=>setView('month')}>Monat</button><button type="button" aria-pressed={view==='weeks'} onClick={()=>setView('weeks')}>Wochen</button><button type="button" aria-pressed={view==='year'} onClick={()=>setView('year')}>Jahr</button><button type="button" aria-pressed={view==='block'} onClick={()=>setView('block')}>Block</button></div>
   {archiveView&&<ArchiveOverview key={view+':'+navigationToken} initial={location} onLocation={next=>onLocation(next,'replace')} today={today} mode={view==='year'?'year':'block'} onMonth={drillMonth} onWeek={drillWeek} onSession={onOpenSession} onCalendar={onCalendar}/>}
   {!archiveView&&<>
   {loading&&<p role="status">Trainingshistorie wird geladen …</p>}
   {error&&<p role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>Erneut laden</button></p>}
   {model&&<>
    {view==='month'&&<>
     <div className="th-metrics"><div><small>LAUFKILOMETER</small><strong>{f(model.actual.total?model.actual.runKm:null)} <em>km</em></strong></div><div><small>TRAININGSZEIT</small><strong>{duration(model.actual.total?model.actual.minutes:null)}</strong></div><div><small>EINHEITEN</small><strong>{model.actual.total||'–'}</strong></div></div>
     <div className="th-chart"><small>LAUFUMFANG · ISO-WOCHEN (volle Wochen)</small><div className="th-bars">{model.weeks.map(w=>{const max=Math.max(1,...model.weeks.map(x=>Math.max(x.actual.runKm??0,x.last?.snapshot.target?.high??0)));return <div key={w.start}><strong>{f(w.actual.total?w.actual.runKm:null)}</strong><div className="th-bar-area"><i style={{height:(w.actual.runKm??0)/max*100+'%'}}/>{w.last?.snapshot.target&&<b style={{bottom:w.last.snapshot.target.low/max*100+'%'}}/>}</div><small>{short(w.start)}</small></div>})}</div><small>Linie = unterer gespeicherter Wochenrichtwert. Monatskennzahlen zählen nur Tage des ausgewählten Monats.</small></div>
     <SummaryRows actual={model.actual} planned={model.savedWeeks?model.planned:null} original={model.savedWeeks?model.original:null}/>
     <p className="th-note">Geplant: nur datierte Einträge der zuletzt gespeicherten Planstände ({model.savedWeeks}/{model.weeks.length} überlappende Wochen archiviert). Fehlende Planstände sind unbekannt, keine versäumten Einheiten. Monatskilometer sind tatsächliche Garmin-Läufe, kein aus anderen Sportarten errechneter Ersatz.</p>
    </>}
    {view==='weeks'&&<div className="th-weeks">{model.weeks.map(w=><details key={w.start} className="th-week" open={focusedWeek===w.start}><summary onClick={event=>{event.preventDefault();onLocation({mode:'weeks',month,...(focusedWeek===w.start?{}:{week:w.start})},'replace')}}><span><small>{short(w.start)} – {short(w.end)}</small><strong>{w.last?.snapshot.phase||'Trainingswoche'}</strong></span><span><strong>{f(w.actual.total?w.actual.runKm:null)} km</strong><small>{w.actual.total||'–'} Einheiten · {w.versions?w.versions+' Planstand/stände':'kein archivierter Plan'}</small></span><Icon name="chevron-down"/></summary>
     <div className="th-week-body"><div className="th-metrics"><div><small>URSPR. LAUFZIEL</small><strong>{w.first?.snapshot.target?w.first.snapshot.target.low+'–'+w.first.snapshot.target.high:'–'}</strong></div><div><small>AKTUELLER RICHTWERT</small><strong>{w.last?.snapshot.target?w.last.snapshot.target.low+'–'+w.last.snapshot.target.high:'–'}</strong></div><div><small>GELAUFEN</small><strong>{f(w.actual.total?w.actual.runKm:null)} km</strong></div></div><div className="th-metrics"><div><small>TRAININGSZEIT</small><strong>{duration(w.actual.total?w.actual.minutes:null)}</strong></div><div><small>EINHEITEN</small><strong>{w.actual.total||'–'}</strong></div></div>
      <SummaryRows actual={w.actual} planned={w.planned} original={w.original}/>
      <div className="ta-sessions"><strong>Erfasste Einheiten dieser ISO-Woche</strong>{actualEntries.filter(e=>e.date>=w.start&&e.date<=w.end).map((e,i)=><button type="button" className="th-secondary" key={e.activityId||e.manualId||i} onClick={()=>e.kind==='running'&&e.activityId?onOpenSession(e.activityId):onCalendar(e.date)}><span>{short(e.date)} {e.title} · {e.kind==='running'?f(e.km)+' km':duration(e.minutes)}</span><Icon name="chevron-right"/></button>)}{!w.actual.total&&<p className="th-note">Keine Aktivitäten bestätigt.</p>}</div>
      {w.last?<p className="th-note">Erster Planstand: {new Date(w.first!.created_at).toLocaleDateString('de-DE')} · letzter Stand: {new Date(w.last.created_at).toLocaleDateString('de-DE')}. {w.first?.snapshot.partial?'Erst unter der Woche erfasst, kein rekonstruierter Wochenbeginn.':''}</p>:<p className="th-note">Für diese Woche existiert kein gespeicherter Soll-Stand. Die tatsächlich erfassten Aktivitäten bleiben sichtbar.</p>}
     </div></details>)}</div>}
    <p className="th-note">Garmin-Archiv und manuelle Ergänzungseinheiten. Plausible doppelte manuelle Einträge (gleicher Sport, Tag und Dauer ±5 Min.) werden einmal gezählt. Nicht synchronisierte Aktivitäten können fehlen.</p>
   </>}
   </>}
   <button type="button" className="th-secondary" onClick={()=>onCalendar()}>Zum Kalender</button>
  </div>
 </section>
}
