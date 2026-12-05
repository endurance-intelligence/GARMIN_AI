import {useEffect,useMemo,useState} from 'react'
import {readTrainingMonth} from '../lib/trainingHistoryApi'
import {calendarMonthDays,shiftCalendarMonth,calendarWeekOffset} from '../lib/calendarMonth.mjs'
import type {TrackPlanLink} from '../lib/trackPlanLink.mjs'
import type {CoachDay} from '../lib/coachSevenDay.mjs'
import '../styles/calendar-month-board.css'
type MonthData=Awaited<ReturnType<typeof readTrainingMonth>>
type Props={active:boolean;month:string;selected:string;today:string;plans:{id:string;training_date:string;title:string;state:string;sport:string}[];planHistoryFrom?:string|null;trackLinks?:TrackPlanLink[];completionSnapshot?:unknown;coachDays:CoachDay[];options?:unknown[];choices?:unknown[];refreshKey:number;onMonth:(month:string)=>void;onSelect:(date:string)=>void}
const label=(date:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',dateStyle:'full'}).format(new Date(date+'T12:00:00Z'))
const title=(month:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(month+'-01T12:00:00Z'))
export function CalendarMonthBoard({active,month,selected,today,plans,planHistoryFrom=null,trackLinks=[],completionSnapshot,coachDays,options,choices,refreshKey,onMonth,onSelect}:Props){
 const [data,setData]=useState<MonthData|null>(null)
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(false)
 useEffect(()=>{
  if(!active)return
  const controller=new AbortController()
  let live=true
  setData(null);setError('');setLoading(true)
  void readTrainingMonth(month,controller.signal).then(result=>{if(live)setData(result)}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Monatsdaten nicht verfügbar.')}).finally(()=>{if(live)setLoading(false)})
  return ()=>{live=false;controller.abort()}
 },[active,month,refreshKey])
 const visible=data?.month===month?data:null
 const cells=useMemo(()=>calendarMonthDays(month,{today,activities:visible?.activities,manual:visible?.manual,plans,coachDays,options,choices,actualAvailable:!!visible,planHistoryFrom,trackLinks,completionSnapshot}),[month,today,visible,plans,planHistoryFrom,trackLinks,completionSnapshot,coachDays,options,choices])
 const lower=new Date(Date.parse(today+'T12:00:00Z')-175*86400000).toISOString().slice(0,7)
 const upper=new Date(Date.parse(today+'T12:00:00Z')+41*86400000).toISOString().slice(0,7)
 const prev=shiftCalendarMonth(month,-1),next=shiftCalendarMonth(month,1)
 return <section className="cmb-root" aria-label="Monatsübersicht Trainingskalender">
  <header className="cmb-header"><h3>{title(month)}</h3><div><button type="button" disabled={!prev||prev<lower} aria-label="Vorheriger Monat" onClick={()=>{if(prev)onMonth(prev)}}>‹</button><button type="button" onClick={()=>{onMonth(today.slice(0,7));onSelect(today)}}>Heute</button><button type="button" disabled={!next||next>upper} aria-label="Nächster Monat" onClick={()=>{if(next)onMonth(next)}}>›</button></div></header>
  {loading&&<p role="status">Garmin-Monatsdaten werden geladen …</p>}{error&&<p role="alert">{error} Gespeicherte Kalendereinträge bleiben sichtbar.</p>}
  <div className="cmb-grid">{['Mo','Di','Mi','Do','Fr','Sa','So'].map(d=><span className="cmb-weekday" key={d}>{d}</span>)}{cells.map(c=>{
   const offset=calendarWeekOffset(c.date,today)
   const selectable=offset!==null&&offset>=-25&&offset<=6
   const actual=c.actual?.length??0,saved=c.saved.length
   return <button type="button" key={c.date} disabled={!selectable} className={'cmb-day'+(!c.inMonth?' is-outside':'')+(c.date===today?' is-today':'')} aria-pressed={c.date===selected} aria-label={label(c.date)+', '+(c.actual===null?'Aktivitäten unbekannt':actual+' absolviert')+', '+saved+' gespeichert'+(c.suggestion?', '+c.suggestion.title:'')+(c.rest?', Erholung / Regeneration':'')+(c.groups.length?', '+c.groups.map(g=>g.title).join(', '):'')} onClick={()=>onSelect(c.date)}>
    <strong>{Number(c.date.slice(8))}</strong><span className="cmb-counts">{c.actual===null&&c.date<=today?<span className="cmb-unknown" title="Garmin-Daten fehlen">?</span>:actual>0&&<span className="cmb-actual" title="Absolviert">✓ {actual}</span>}{saved>0&&<span className="cmb-plan" title="Gespeichert">○ {saved}</span>}{c.groups.length>0&&!c.suggestion?.selectedGroup&&<span className="cmb-coach" title={c.groups.map(g=>g.title).join(', ')}>◆</span>}{c.suggestion&&<span className="cmb-coach" title={c.suggestion.title}>{c.suggestion.kind==='race'?'⚑':c.suggestion.selectedGroup?'◆':'✦'}</span>}</span>
    <small>{c.matchedTitle||c.actual?.[0]?.title||c.saved[0]?.title||c.suggestion?.title||c.groups[0]?.title||(c.rest?'Erholung / Regeneration':'')}</small>
   </button>
  })}</div>
  <p className="cmb-legend">✓ absolviert · ○ gespeichert · ✦ Coach-Vorschlag der geladenen Woche · ⚑ Wettkampf · ◆ bestätigter Gruppentermin · ? Daten fehlen. Tag auswählen für Details und Wochenplanung.</p>
 </section>
}
