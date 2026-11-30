import {useEffect,useRef,useState} from 'react'
import {WeeklyTrainingOptions,mondayOf} from './WeeklyTrainingOptions'
import {CoachPostRaceBarometer} from './CoachPostRaceBarometer'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import type {SevenDayPlan} from '../lib/coachSevenDay.mjs'
import {Icon} from './Icon'
import {collectActual,summarizeEntries} from '../lib/trainingHistory.mjs'
import {TrainingRhythmSettings} from './TrainingRhythmSettings'

export function CoachWeeklyCheckin({active,today,snapshot,plan,onCalendar}:{active:boolean;today:string;snapshot:CoachSnapshot;plan:SevenDayPlan;onCalendar:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null)
 const promptedWeek=useRef('')
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const start=mondayOf(today),review=plan.completedWeek
 const lastBoard=review?snapshot.boards.find(b=>b.start===review.start):null
 const lastActual=review?.status==='ready'&&lastBoard?summarizeEntries(collectActual(Array.isArray(lastBoard.activities)?lastBoard.activities:[],Array.isArray(lastBoard.manual)?lastBoard.manual:[],today),review.start,review.end):null
 const sportLabels:Record<string,string>={running:'Laufen',rowing:'Rudern',strength:'Kraft / Stabi',cycling:'Rad',football:'Fußball',hiking:'Wandern / Gehen',other:'Sonstiges'}
 const budget=plan.weeklyBudgets?.find(w=>w.start===start)
 const monday=today===start
 const end=budget?.end??new Date(Date.parse(start+'T12:00:00Z')+6*86400000).toISOString().slice(0,10)
 const options=(Array.isArray(snapshot.options.options)?snapshot.options.options:[]) as Array<{code:string;enabled:boolean;weekday:number}>
 const choices=(Array.isArray(snapshot.options.choices)?snapshot.options.choices:[]) as Array<{option_code:string;training_date:string;choice:string}>
 const remaining=options.filter(o=>o.enabled&&Number.isInteger(o.weekday)&&o.weekday>=1&&o.weekday<=7).map(o=>({o,date:new Date(Date.parse(start+'T12:00:00Z')+(o.weekday-1)*86400000).toISOString().slice(0,10)})).filter(x=>x.date>=today)
 const pending=remaining.filter(({o,date})=>!choices.some(c=>c.option_code===o.code&&c.training_date===date&&['selected','skipped'].includes(c.choice))).length
 const race=plan.autoRaceRecovery
 const raceReturn=plan.raceReturn
 const followup=raceReturn?.active&&raceReturn.status==='follow-up'
 const raceActive=!!race&&race.daysSince!==null&&race.daysSince>=0&&race.daysSince<=21
 useEffect(()=>{if(!active){dialog.current?.close();setOpen(false)}},[active])
 function show(){if(dialog.current&&!dialog.current.open){setOpen(true);setError('');setNotice('');dialog.current.showModal()}}
 useEffect(()=>{
  if(!active||!monday||(!pending&&(!raceActive||plan.checkedRecently))||promptedWeek.current===start)return
  const key='garmin-ai-weekly-prompt:'+garminSupabaseUrl+':'+start
  promptedWeek.current=start
  try{if(sessionStorage.getItem(key))return;sessionStorage.setItem(key,'1')}catch{}
  show()
 },[active,monday,pending,raceActive,plan.checkedRecently,start])
 async function saveCheck(action:{action:string;[key:string]:string|number|boolean|null}){
  if(!garminSupabase||busy)return
  setBusy(true);setError('');setNotice('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte anmelden.')
   const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-coach-context',{method:'POST',cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},body:JSON.stringify(action)})
   const data=await response.json().catch(()=>({}))
   if(!response.ok||data.saved!==true)throw Error(data.error||'Rückmeldung konnte nicht gespeichert werden.')
   setNotice('Gespeichert. Der Coach berechnet deine Woche neu.');window.dispatchEvent(new Event('garmin-ai-coach-changed'))
  }catch(e){setError(e instanceof Error?e.message:'Speichern fehlgeschlagen.')}
  finally{setBusy(false)}
 }
 const km=(n:number|null|undefined)=>n==null?'noch offen':n.toLocaleString('de-DE',{maximumFractionDigits:1})+' km'
 return <section className="co-week-check" aria-label="Dein Wochenstart">
  <div className="co-week-check-copy"><small>DEINE WOCHE · {start.slice(8,10)}.{start.slice(5,7)}. – {end.slice(8,10)}.{end.slice(5,7)}.</small>
   <strong>{monday?'Montags-Check-in':'Deine Wochenplanung'}</strong>
   <span>{review?.status==='ready'?'Letzte Woche: '+review.runCount+' Läufe · '+km(review.distanceKm):'Letzte Woche: Rückblick '+(review?'noch unvollständig':'nicht verfügbar')}{budget?' · '+budget.phaseLabel:''}</span>
   <span>{pending?pending+' Fixtermin'+(pending===1?'':'e')+' noch offen.':remaining.length?'Fixtermine entschieden.':'Keine offenen zukünftigen Fixtermine.'}{followup?' · Wiedereinstieg am Folgetag prüfen.':raceActive&&!plan.checkedRecently?' · Wettkampferholung einschätzen.':''}</span>
  </div>
  <button type="button" className="co-weight-action" onClick={show} aria-haspopup="dialog"><Icon name="calendar-days"/> Woche besprechen</button>
  <dialog ref={dialog} className="hc-group-dialog co-week-dialog" aria-labelledby="co-week-title" onClose={()=>setOpen(false)}>
   <header className="co-dialog-head"><strong id="co-week-title">Dein Wochenstart</strong><button type="button" className="co-dialog-close" aria-label="Wochenplanung schließen" onClick={()=>dialog.current?.close()}>×</button></header>
   {open&&<>
    <section className="co-week-section"><small>LETZTE WOCHE</small><h3>Was haben wir gemacht?</h3>
     {review?<><p>{review.summary}</p>{lastActual&&<p>{lastActual.rows.filter(x=>x.count>0).map(x=>x.count+' × '+sportLabels[x.kind]).join(' · ')||'Keine erfassten Einheiten'}{lastActual.minutes!==null?' · '+lastActual.minutes+' Min. gesamt':''}</p>}<p>{review.next}</p></>:<p>Der Wochenrückblick ist noch nicht verfügbar.</p>}
    </section>
    <section className="co-week-section"><small>DIESE WOCHE</small><h3>{budget?.phaseLabel||'Aktueller Plan'}</h3>
     {budget&&<p>{budget.target?'Laufziel: '+km(budget.target.low)+' – '+km(budget.target.high)+'. ':''}{budget.focus}</p>}
     <ul>{plan.days.filter(d=>d.date>=start&&d.date<=end).map(d=><li key={d.date}><strong>{new Intl.DateTimeFormat('de-DE',{weekday:'short',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'))} · {d.selectedGroup?.title||d.title}</strong><small>{d.reason}</small></li>)}</ul>
     <p>Vorschläge, keine automatische Trainingsfreigabe.</p>
    </section>
    {raceActive&&<section className="co-week-section"><h3>Wie fühlst du dich nach dem Wettkampf?</h3><p>Schon wieder fit oder noch Beschwerden? Deine Rückmeldung zählt neben den aktuellen Garmin-Werten. Bei einem Wiedereinstieg prüft der Coach die Erholung erneut.</p>
     {raceReturn?.active&&<p role="status">{raceReturn.reason}</p>}
     <CoachPostRaceBarometer goal={race?.raceDate?{goal:{race_date:race.raceDate,race_name:race.raceName}}:snapshot.goal} life={snapshot.life} busy={busy} onSave={saveCheck}/>
     {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    </section>}
    <WeeklyTrainingOptions active={active&&open} weekStart={start} compact coachDays={plan.days}/>
    <TrainingRhythmSettings active={active&&open} onSaved={()=>{}}/>
    <button type="button" className="co-weight-action" onClick={()=>{dialog.current?.close();onCalendar()}}>Zum Kalender</button>
   </>}
  </dialog>
 </section>
}
