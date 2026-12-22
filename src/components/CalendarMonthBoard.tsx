import {useEffect,useMemo,useState} from 'react'
import {readTrainingMonth} from '../lib/trainingHistoryApi'
import {calendarMonthDays,shiftCalendarMonth,calendarWeekOffset} from '../lib/calendarMonth.mjs'
import type {TrackPlanLink} from '../lib/trackPlanLink.mjs'
import {raceGoalMeta} from '../lib/goalPortfolio.mjs'
import type {PortfolioGoal} from '../lib/goalPortfolio.mjs'
import type {CoachDay} from '../lib/coachSevenDay.mjs'
import {coachDayPresentation} from '../lib/coachDayPresentation.mjs'
import '../styles/calendar-month-board.css'
type MonthData=Awaited<ReturnType<typeof readTrainingMonth>>
type Props={active:boolean;month:string;selected:string;today:string;plans:{id:string;training_date:string;title:string;state:string;sport:string}[];planHistoryFrom?:string|null;trackLinks?:TrackPlanLink[];completionSnapshot?:unknown;coachDays:CoachDay[];raceGoals?:PortfolioGoal[];maxWeek?:number;options?:unknown[];choices?:unknown[];refreshKey:number;onMonth:(month:string)=>void;onSelect:(date:string)=>void}
const label=(date:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',dateStyle:'full'}).format(new Date(date+'T12:00:00Z'))
const title=(month:string)=>new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(month+'-01T12:00:00Z'))
export function CalendarMonthBoard({active,month,selected,today,plans,planHistoryFrom=null,trackLinks=[],completionSnapshot,coachDays,raceGoals=[],maxWeek=6,options,choices,refreshKey,onMonth,onSelect}:Props){
 const [data,setData]=useState<MonthData|null>(null)
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(false)
 useEffect(()=>{
  if(!active)return
  const controller=new AbortController()
  let live=true
  setData(null);setError('');setLoading(true)
  if(month>new Date(Date.parse(today+'T12:00:00Z')+70*86400000).toISOString().slice(0,7)){setLoading(false);setError('Außerhalb des aktuellen Trainingsdatenhorizonts.');return}
  void readTrainingMonth(month,controller.signal).then(result=>{if(live)setData(result)}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Monatsdaten nicht verfügbar.')}).finally(()=>{if(live)setLoading(false)})
  return ()=>{live=false;controller.abort()}
 },[active,month,refreshKey,today])
 const visible=data?.month===month?data:null
 const cells=useMemo(()=>calendarMonthDays(month,{today,activities:visible?.activities,manual:visible?.manual,logicalGroups:visible?.logicalGroups,plans,coachDays,options,choices,actualAvailable:!!visible,planHistoryFrom,trackLinks,completionSnapshot,raceGoals}),[month,today,visible,plans,planHistoryFrom,trackLinks,completionSnapshot,coachDays,options,choices,raceGoals])
 const lower=new Date(Date.parse(today+'T12:00:00Z')-175*86400000).toISOString().slice(0,7)
 const upper=new Date(Date.parse(today+'T12:00:00Z')+Math.max(41,maxWeek*7+6)*86400000).toISOString().slice(0,7)
 const prev=shiftCalendarMonth(month,-1),next=shiftCalendarMonth(month,1)
 return <section className="cmb-root" aria-label="Monatsübersicht Trainingskalender">
  <header className="cmb-header"><h3>{title(month)}</h3><div><button type="button" disabled={!prev||prev<lower} aria-label="Vorheriger Monat" onClick={()=>{if(prev)onMonth(prev)}}>‹</button><button type="button" onClick={()=>{onMonth(today.slice(0,7));onSelect(today)}}>Heute</button><button type="button" disabled={!next||next>upper} aria-label="Nächster Monat" onClick={()=>{if(next)onMonth(next)}}>›</button></div></header>
  {loading&&<p role="status">Garmin-Monatsdaten werden geladen …</p>}{error&&<p role="alert">{error} Gespeicherte Kalendereinträge bleiben sichtbar.</p>}
  <div className="cmb-grid">{['Mo','Di','Mi','Do','Fr','Sa','So'].map(d=><span className="cmb-weekday" key={d}>{d}</span>)}{cells.map(c=>{
   const offset=calendarWeekOffset(c.date,today)
   const selectable=offset!==null&&offset>=-25&&offset<=maxWeek
   const actual=c.actual?.length??0,saved=c.saved.length
   const suggestion=c.suggestion?coachDayPresentation(c.suggestion):null
   const suggestionLabel=suggestion?[suggestion.title,suggestion.conditional?suggestion.amount+' · '+suggestion.detail:suggestion.taperRecovery?suggestion.detail:''].filter(Boolean).join(' · '):''
   const primaryTitle=c.races[0]?.race_name||c.matchedTitle||c.actual?.[0]?.title||c.saved[0]?.title||suggestion?.title||c.groups[0]?.title||(c.rest?'Erholung / Regeneration':'')
   const showConditional=suggestion?.conditional===true&&primaryTitle===suggestion.title&&!c.races.length&&!c.matchedTitle&&!c.actual?.length&&!c.saved.length
   return <button type="button" key={c.date} disabled={!selectable} className={'cmb-day'+(!c.inMonth?' is-outside':'')+(c.date===today?' is-today':'')} aria-pressed={c.date===selected} aria-label={label(c.date)+', '+(c.actual===null?'Aktivitäten unbekannt':actual+' absolviert')+', '+saved+' gespeichert'+(c.races.length?', '+c.races.map(g=>g.race_name).join(', '):'')+(suggestion?', '+suggestionLabel:'')+(c.rest?', Erholung / Regeneration':'')+(c.groups.length?', '+c.groups.map(g=>g.title).join(', '):'')} onClick={()=>onSelect(c.date)}>
    <strong>{Number(c.date.slice(8))}</strong><span className="cmb-counts">{c.actual===null&&c.date<=today?<span className="cmb-unknown" title="Garmin-Daten fehlen">?</span>:actual>0&&<span className="cmb-actual" title="Absolviert">✓ {actual}</span>}{saved>0&&<span className="cmb-plan" title="Gespeichert">○ {saved}</span>}{c.groups.length>0&&!c.suggestion?.selectedGroup&&<span className="cmb-coach" title={c.groups.map(g=>g.title).join(', ')}>◆</span>}{c.races.length>0&&<span className="cmb-race" title={c.races.map(g=>g.race_name).join(', ')}>⚑ {c.races.length}</span>}{c.suggestion&&<span className="cmb-coach" title={suggestionLabel}>{c.suggestion.kind==='race'?'⚑':c.suggestion.selectedGroup?'◆':'✦'}</span>}</span>
    <small className={showConditional?'cmb-conditional-title':undefined}>{primaryTitle}</small>
    {showConditional&&suggestion&&<span className="cmb-conditional-meta"><span>{suggestion.amount}</span><span className="cmb-conditional-detail">{suggestion.detail}</span><span className="cmb-conditional-short" aria-hidden="true">vorl.</span></span>}
   </button>
  })}</div>
  {raceGoals.some(g=>g.race_date.startsWith(month+'-'))&&<div className="cmb-event-list" aria-label="Wettkämpfe in diesem Monat"><strong>Wettkampfziele</strong>{raceGoals.filter(g=>g.race_date.startsWith(month+'-')).map(g=><button type="button" key={g.id} onClick={()=>onSelect(g.race_date)}><span>⚑ {g.race_date.slice(8)}.{g.race_date.slice(5,7)}.</span><span><b>{g.race_name}</b><small>{raceGoalMeta(g)}</small></span></button>)}</div>}
  <p className="cmb-legend">✓ absolviert · ○ gespeichert · ✦ Coach-Vorschlag der geladenen Woche · ⚑ Wettkampf · ◆ bestätigter Gruppentermin · ? Daten fehlen. {cells.some(c=>c.suggestion&&coachDayPresentation(c.suggestion).conditional)&&' vorl. = Nur nach Neubewertung, nicht freigegeben. '}Tag auswählen für Details und Wochenplanung.</p>
 </section>
}
