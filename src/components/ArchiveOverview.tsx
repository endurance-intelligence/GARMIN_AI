import {useEffect,useMemo,useState} from 'react'
import type {HistoryFocus} from '../lib/workspaceRoute.mjs'
import {archiveMonths,archiveComparison,archiveModel,archiveDelta} from '../lib/trainingArchive.mjs'
import type {ArchiveRange,ArchiveModel} from '../lib/trainingArchive.mjs'
import type {HistoryEntry,SportGroup} from '../lib/trainingHistory.mjs'
import {readTrainingMonth} from '../lib/trainingHistoryApi'
import {coachAddDays} from '../lib/coachSevenDay.mjs'
import {Icon} from './Icon'
import '../styles/training-archive-overview.css'
const fmt=(n:number|null|undefined)=>n==null?'–':n.toLocaleString('de-DE',{maximumFractionDigits:1})
const duration=(n:number|null|undefined)=>n==null?'–':Math.floor(Math.round(n)/60)+' h '+Math.round(n)%60+' min'
const date=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)+'.'+d.slice(0,4)
const monthName=(d:string)=>new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(d+'-01T12:00:00Z'))
const names:Record<SportGroup,string>={running:'Laufen',cycling:'Radfahren',rowing:'Rudern',strength:'Stabi & Mobility',football:'Fußball',hiking:'Hiking & Gehen',other:'Sonstiges Training'}
type Props={initial?:HistoryFocus;onLocation:(focus:HistoryFocus)=>void;today:string;mode:'year'|'block';onMonth:(month:string)=>void;onWeek:(date:string)=>void;onSession:(id:string)=>void;onCalendar:(date:string)=>void}
export function ArchiveOverview({today,mode,onMonth,onWeek,onSession,onCalendar,initial,onLocation}:Props){
 const currentYear=Number(today.slice(0,4))
 const [year,setYear]=useState(initial?.year&&initial.year>=2000&&initial.year<=currentYear?initial.year:currentYear)
 const initialRange=initial?.start&&initial.end&&archiveMonths(initial.start,initial.end,today).length?{start:initial.start,end:initial.end}:{start:coachAddDays(today,-89),end:today}
 const [draftStart,setDraftStart]=useState(initialRange.start)
 const [draftEnd,setDraftEnd]=useState(initialRange.end)
 const [block,setBlock]=useState<ArchiveRange>(initialRange)
 const [compare,setCompare]=useState(initial?.compare===true)
 useEffect(()=>{onLocation(mode==='year'?{mode,year,compare}:{mode,start:block.start,end:block.end,compare})},[mode,year,block.start,block.end,compare])
 const [result,setResult]=useState<{key:string;model:ArchiveModel|null;previous:ArchiveModel|null}|null>(null)
 const [loading,setLoading]=useState(false)
 const [refresh,setRefresh]=useState(0)
 const range=mode==='year'?{start:String(year)+'-01-01',end:year===currentYear?today:String(year)+'-12-31'}:block
 const valid=archiveMonths(draftStart,draftEnd,today).length>0
 const previous=compare?archiveComparison(range.start,range.end,today,mode):null
 const key=range.start+'|'+range.end+'|'+(previous?previous.start+'|'+previous.end:'')
 useEffect(()=>{
  const controller=new AbortController()
  const months=[...new Set([...archiveMonths(range.start,range.end,today),...(previous?archiveMonths(previous.start,previous.end,today):[])])]
  setLoading(true)
  void (async()=>{
   const responses:Array<Awaited<ReturnType<typeof readTrainingMonth>>>=[]
   // Bounded parallel reads of the existing private month endpoint, one per month.
   for(let i=0;i<months.length&&!controller.signal.aborted;i+=3){
    const batch=await Promise.allSettled(months.slice(i,i+3).map(m=>readTrainingMonth(m,controller.signal)))
    for(const r of batch)if(r.status==='fulfilled')responses.push(r.value)
   }
   if(controller.signal.aborted)return
   setResult({key,model:archiveModel({...range,today,responses}),previous:previous?archiveModel({...previous,today,responses}):null})
   setLoading(false)
  })()
  return ()=>controller.abort()
 },[key,today,refresh])
 const model=result?.key===key?result.model:null
 const comparison=result?.key===key?result.previous:null
 const delta=archiveDelta(model,comparison)
 const chartMax=useMemo(()=>Math.max(1,...(model?.weeks||[]).map(w=>w.actual?.runKm??0)),[model])
 const jump=(entry:HistoryEntry)=>entry.kind==='running'&&entry.activityId?onSession(entry.activityId):onCalendar(entry.date)
 return <section className="ta-overview" aria-label="Trainingsarchiv Zeitraum">
  <div className="ta-controls">
   {mode==='year'?<label>Jahr<select value={year} onChange={e=>setYear(Number(e.target.value))}>
    {Array.from({length:currentYear-1999},(_,i)=>currentYear-i).map(y=><option key={y} value={y}>{y}</option>)}
   </select></label>:<>
    <label>Von<input type="date" min="2000-01-01" max={today} value={draftStart} onChange={e=>setDraftStart(e.target.value)}/></label>
    <label>Bis<input type="date" min={draftStart||'2000-01-01'} max={today} value={draftEnd} onChange={e=>setDraftEnd(e.target.value)}/></label>
    <button type="button" className="th-secondary" disabled={!valid} onClick={()=>setBlock({start:draftStart,end:draftEnd})}>Zeitraum anzeigen</button>
    {!valid&&<p role="alert">Bitte einen vergangenen oder aktuellen Zeitraum von maximal 366 Tagen auswählen.</p>}
   </>}
   <label className="ta-compare"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/> {mode==='year'?'Mit Vorjahr vergleichen':'Mit gleich langem Vorblock vergleichen'}</label>
  </div>
  <p className="th-note">{date(range.start)} – {date(range.end)} · ausschließlich erfasste Einheiten</p>
  {loading&&<p role="status">Archiv wird aus den gespeicherten Monatsdaten zusammengestellt …</p>}
  {model&&!loading&&<>
   <div className="th-metrics"><div><small>ERFASSTE LAUFKILOMETER</small><strong>{fmt(model.actual?.runKm)} <em>km</em></strong></div><div><small>TRAININGSZEIT</small><strong>{duration(model.actual?.minutes)}</strong></div><div><small>ERFASSTE EINHEITEN</small><strong>{fmt(model.actual?.total)}</strong></div></div>
   <p className="th-note">{model.receivedMonths}/{model.requestedMonths} Monatsabfragen verfügbar · {model.observedMonths} mit erfassten Einheiten im Zeitraum. Leere/fehlende Daten sind keine bestätigten Ruhetage. Nicht synchronisierte Aktivitäten können fehlen.</p>
   {model.receivedMonths!==model.requestedMonths&&<button type="button" className="th-secondary" onClick={()=>setRefresh(n=>n+1)}>Fehlende Monatsdaten erneut laden</button>}
   {compare&&<div className="ta-compare-card"><strong>Vergleichszeitraum {previous?date(previous.start)+' – '+date(previous.end):'nicht verfügbar'}</strong>
    <div className="th-metrics"><div><small>ERFASSTE LAUFKILOMETER</small><strong>{fmt(comparison?.actual?.runKm)} km</strong></div><div><small>DIFFERENZ ERFASSTE KM</small><strong>{delta===null?'–':(delta>0?'+':'')+fmt(delta)+' km'}</strong></div></div>
    {delta===null&&<p className="th-note">Kein belastbarer Vergleich wegen leerer, fehlender oder unvollständiger Monatswerte.</p>}
   </div>}
   <div className="ta-highlights">
    <article><small>PEAK-WOCHE · VOLLE ISO-WOCHE IM ZEITRAUM</small>{model.peak?<><strong>{fmt(model.peak.actual?.runKm)} km</strong><button type="button" className="th-secondary" onClick={()=>onWeek(model.peak!.start)}>{date(model.peak.start)} – {date(model.peak.end)}</button></>:<strong>–</strong>}</article>
    <article><small>LÄNGSTE ERFASSTE EINHEIT · ZEIT</small>{model.longest?<><strong>{duration(model.longest.minutes)}</strong><button type="button" className="th-secondary" onClick={()=>jump(model.longest!)}>{model.longest.title} · {date(model.longest.date)}</button></>:<strong>–</strong>}</article>
    <article><small>LÄNGSTER ERFASSTER LAUF</small>{model.longestRun?<><strong>{fmt(model.longestRun.km)} km</strong><button type="button" className="th-secondary" onClick={()=>jump(model.longestRun!)}>{model.longestRun.title} · {date(model.longestRun.date)}</button></>:<strong>–</strong>}</article>
   </div>
   <div className="ta-chart"><strong>Laufumfang · volle ISO-Wochen</strong><p className="th-note">Randwochen können über den ausgewählten Zeitraum hinausreichen. Fehlende Werte bleiben leer; Peak zählt nur vollständig enthaltene Wochen.</p>
    <div className="ta-bars">{model.weeks.map(w=><button type="button" key={w.start} className={!w.fullyInRange?'is-edge':''} aria-label={'Woche '+date(w.start)+', '+(w.actual?.runKm==null?'keine bestätigten Kilometer':fmt(w.actual.runKm)+' km')} onClick={()=>onWeek(w.start)}>
     <strong>{fmt(w.actual?.runKm)}</strong><span className="ta-bar"><i style={{height:(w.actual?.runKm??0)/chartMax*100+'%'}}/></span><small>{w.start.slice(8,10)}.{w.start.slice(5,7)}.</small></button>)}</div>
   </div>
   <div className="ta-sport-list"><strong>Sportarten · erfasst / datierter Soll-Stand</strong>
    {model.actual?.rows.filter(x=>x.count>0).map(x=><div key={x.kind}><span>{names[x.kind]}</span><strong>{x.count} × · {x.kind==='running'?fmt(x.km)+' km':duration(x.minutes)}</strong></div>)}
    <p className="th-note">{model.savedWeeks} überlappende ISO-Wochen mit gespeicherten Planständen. {model.planned?fmt(model.planned.runKm)+' km in datierten Laufplänen; ':'Keine archivierten Soll-Stände; '}fehlende Planstände sind unbekannt.</p>
   </div>
   <div className="ta-months" aria-label="Monatskarten">{model.cards.map(m=><button type="button" key={m.month} className="ta-month" onClick={()=>onMonth(m.month)} aria-label={monthName(m.month)+' öffnen'}>
    <span><strong>{monthName(m.month)}</strong><Icon name="arrow-up-right"/></span>
    <span className="ta-month-km">{fmt(m.actual?.runKm)} <small>km</small></span>
    <small>{m.actual?m.actual.total+' erfasste Einheiten · '+duration(m.actual.minutes):m.received?'Keine erfassten Einheiten bestätigt':'Monatsdaten nicht verfügbar'}{m.actual&&!m.received?' · nur angrenzende Wochenwerte':''}</small>
    <small>{m.savedWeeks}/{m.overlapWeeks} Wochen mit Soll-Stand{m.partial?' · Teilmonat':''}</small>
   </button>)}</div>
  </>}
 </section>
}
