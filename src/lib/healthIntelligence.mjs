import {shiftDay} from './healthOverview.mjs'
import {recoveryRisk} from './recoveryRisk.mjs'
import {recoveryStatus} from './recoveryStatus.mjs'
import {coachRecoveryResponse} from './coachRecoveryResponse.mjs'
import {coachRecoveryDuration} from './coachRecoveryDuration.mjs'
import {crossTrainingEvidence} from './goalTrainingFocus.mjs'

// Read-only descriptive evidence, not a medical assessment or a second Coach.
// The Coach uses longRecoveryMetrics when supplied, even if it is empty.
// Use the exact same source for the compass, never splice observations from
// different snapshot windows, turn missing values into zeros or use duplicates.
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&shiftDay(d,0)===d
const numeric=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
const median=values=>{const a=[...values].sort((x,y)=>x-y);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null}
const round=n=>Math.round(n*10)/10
const defs=[
 {key:'hrv_ms',label:'HRV',unit:'ms',min:10,max:250,scale:1},
 {key:'resting_heart_rate',label:'Ruhepuls',unit:'bpm',min:25,max:110,scale:1},
 {key:'sleep_seconds',label:'Schlaf',unit:'Min.',min:10800,max:57600,scale:60},
 {key:'stress_avg',label:'Tagesstress',unit:'/100',min:0,max:100,scale:1,completed:true},
 {key:'body_battery_max',label:'Body Battery Maximum',unit:'/100',min:0,max:100,scale:1,completed:true}
]
function canonicalRows(health,today){
 const result=new Map()
 const source=Array.isArray(health?.longRecoveryMetrics)?health.longRecoveryMetrics:health?.metrics
 for(const row of Array.isArray(source)?source:[]){
   const day=row?.metric_date
   if(!dateOK(day)||day>today||day<shiftDay(today,-90))continue
   result.set(day,result.has(day)?null:row)
 }
 return [...result.values()].filter(Boolean).sort((a,b)=>a.metric_date.localeCompare(b.metric_date))
}
const value=(row,def)=>numeric(row?.[def.key],def.min,def.max)?row[def.key]:null
function windowValues(rows,def,start,end){
 return rows.filter(r=>r.metric_date>=start&&r.metric_date<=end).map(r=>value(r,def)).filter(n=>n!==null)
}
function compareWindows(rows,end,days,minCount){
 const currentStart=shiftDay(end,1-days),priorEnd=shiftDay(end,-days),priorStart=shiftDay(end,1-2*days)
 const items=defs.map(def=>{
  const current=windowValues(rows,def,currentStart,end),prior=windowValues(rows,def,priorStart,priorEnd)
  const a=current.length>=minCount?median(current):null,b=prior.length>=minCount?median(prior):null
  const display=recoveryStatus(def.key,a,b)
  return {key:def.key,label:def.label,unit:def.unit,current:a===null?null:round(a/def.scale),
   previous:b===null?null:round(b/def.scale),delta:a===null||b===null?null:round((a-b)/def.scale),
   currentCount:current.length,previousCount:prior.length,
   tone:a===null||b===null?'unknown':display.tone,
   status:a===null||b===null?'Zu wenig Messungen':display.label}
 })
 return {start:currentStart,end,priorStart,priorEnd,days,items}
}
function dailyMeasurements(rows,today,risk){
 return defs.map(def=>{
  const day=def.completed?shiftDay(today,-1):today
  const current=value(rows.find(r=>r.metric_date===day),def)
  const sample=windowValues(rows,def,shiftDay(day,-14),shiftDay(day,-1))
  const b=sample.length>=7?median(sample):null
  const mark=recoveryStatus(def.key,current,b,{persistentLow:def.key==='hrv_ms'&&risk.longTerm.persistentLow})
  const tone=current===null||b===null?'unknown':mark.tone
  return {key:def.key,label:def.label,unit:def.unit,day,current:current===null?null:round(current/def.scale),
   previous:b===null?null:round(b/def.scale),delta:current===null||b===null?null:round((current-b)/def.scale),
   count:sample.length,tone,status:current===null?'Kein nutzbarer Vergleichswert':b===null?'Zu wenig Vergleichswerte':mark.label}
 })
}
const signed=n=>n>0?'+'+n:String(n)
function generalTips(risk,limited,positive){
 const tips=[]
 if(limited)tips.push({title:'Messlücken einordnen',text:'Fehlende Werte bleiben unbekannt. Prüfe den Datenabgleich und berücksichtige dein eigenes Befinden.'})
 if(risk.lowSleep||risk.shortSleep||risk.sleepQuality?.disrupted||risk.weekSleep)
  tips.push({title:'Schlaf Raum geben',text:'Plane Zeit für deine gewohnte Abendroutine und ausreichend Gelegenheit zum Schlafen ein.'})
 if(risk.elevatedStress||risk.lowBattery)
  tips.push({title:'Pausen bewusst einplanen',text:'Nimm dir zwischendurch Zeit für ruhige Pausen. Beobachte, wie du dich im Alltag fühlst.'})
 if(risk.lowHrv||risk.highPulse||risk.persistent||risk.longTerm.persistentLow||risk.rising||risk.risingMinutes)
  tips.push({title:'Belastung und Erholung gemeinsam betrachten',text:'Achte auf regelmäßige Mahlzeiten, Trinken und Erholung. Prüfe deine geplante Belastung im Coach; fehlende oder günstige Messwerte sind keine Freigabe.'})
 if(!tips.length)tips.push({title:positive.length?'Bewährte Routinen beibehalten':'Auf die eigene Routine achten',text:'Behalte regelmäßige Mahlzeiten, Trinken und Schlafgewohnheiten im Blick. Einzelne Werte nicht überbewerten.'})
 return tips
}
const weekOf=d=>shiftDay(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const weekend=d=>[0,6].includes(new Date(d+'T12:00:00Z').getUTCDay())
const enough=rows=>rows.length>=3&&new Set(rows.map(r=>weekOf(r.date))).size>=2
const stat=(rows,key)=>enough(rows)?{median:round(median(rows.map(r=>r[key]))),count:rows.length,weeks:new Set(rows.map(r=>weekOf(r.date))).size}:null
const kindLabels={running:'Laufen',football:'Fußball',kettlebell:'Kettlebell',stability:'Stabi',strength:'Krafttraining',mobility:'Mobility',rowing:'Rudern',cycling:'Radfahren',hiking:'Gehen / Wandern'}
function boardDay(boards,day){
 const matches=boards.filter(b=>b?.start===weekOf(day)&&Array.isArray(b.activities)&&Array.isArray(b.manual))
 if(matches.length!==1)return null
 const b=matches[0]
 // An incomplete/ambiguous record cannot establish an isolated session day.
 if(b.activities.some(a=>!dateOK(String(a?.start_time_local||'').slice(0,10)))||b.manual.some(a=>!dateOK(a?.session_date)))return null
 const activities=b.activities.filter(a=>String(a.start_time_local).slice(0,10)===day)
 const manual=b.manual.filter(a=>a.session_date===day)
 if(activities.some(a=>a.activity_id==null||!String(a.activity_id).trim()||!numeric(a.duration_s,1,86400))||
    manual.some(a=>a.id==null||!String(a.id).trim()||!numeric(a.duration_minutes,1,1440))||
    new Set(activities.map(a=>String(a.activity_id))).size!==activities.length||
    new Set(manual.map(a=>String(a.id))).size!==manual.length)return null
 // The same record identity appearing on different dates is ambiguous too.
 const allActivities=boards.flatMap(x=>Array.isArray(x?.activities)?x.activities:[])
 const allManual=boards.flatMap(x=>Array.isArray(x?.manual)?x.manual:[])
 if(activities.some(a=>allActivities.filter(x=>String(x?.activity_id)===String(a.activity_id)).length!==1)||
    manual.some(a=>allManual.filter(x=>String(x?.id)===String(a.id)).length!==1))return null
 return b
}
function associations({rows,today,boards,health}){
 const days=Array.from({length:28},(_,i)=>shiftDay(today,i-28))
 const rowMap=new Map(rows.map(r=>[r.metric_date,r]))
 const daytime=days.flatMap(date=>{
  const v=value(rowMap.get(date),defs[3])
  return v===null?[]:[{date,stress:v}]
 })
 // Weekdays are calendar weekdays, not inferred work days.
 const weekday=stat(daytime.filter(r=>!weekend(r.date)),'stress'),weekendStress=stat(daytime.filter(r=>weekend(r.date)),'stress')
 const stress=weekday&&weekendStress?{weekday,weekend:weekendStress}:null
 const full=health?.training?.historyStatus==='complete'&&health.training.truncated===false&&Array.isArray(boards)
 if(!full)return {stress,lateSleep:null,sports:[],response:null,duration:null,weeklyBlocks:[],historyComplete:false}
 // Reuse canonical reconciliation & sport classification; use only days with
 // exactly one attributable recorded/manual session and a unique week board.
 const actual=crossTrainingEvidence({today:shiftDay(today,-1),boards}).rows
 const observations=[],sleepTimes=[]
 for(const date of days){
  const b=boardDay(boards,date)
  if(!b)continue
  const dayRows=actual.filter(r=>r.date===date)
  if(dayRows.length!==1)continue
  const session=dayRows[0],before=rowMap.get(date),next=rowMap.get(shiftDay(date,1))
  const h1=value(before,defs[0]),h2=value(next,defs[0]),p1=value(before,defs[1]),p2=value(next,defs[1])
  const kind=kindLabels[session.profile]?session.profile:session.kind
  if(kindLabels[kind]&&h1!==null&&h2!==null&&p1!==null&&p2!==null)
   observations.push({date,kind,hrv:round(h2-h1),pulse:round(p2-p1)})
  const source=b.activities.filter(a=>String(a.start_time_local).slice(0,10)===date)
  // A manual log has no start time; do not infer one from creation time.
  const clock=source.length===1&&session.source==='Garmin'?String(source[0].start_time_local).slice(11,16):''
  const sleep=value(next,defs[2])
  if(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)&&sleep!==null)
   sleepTimes.push({date,late:Number(clock.slice(0,2))>=18,sleep:round(sleep/60)})
 }
 const late=stat(sleepTimes.filter(r=>r.late),'sleep'),earlier=stat(sleepTimes.filter(r=>!r.late),'sleep')
 const sports=Object.entries(kindLabels).flatMap(([kind,label])=>{
  const selected=observations.filter(r=>r.kind===kind),hrv=stat(selected,'hrv'),pulse=stat(selected,'pulse')
  return hrv&&pulse?[{kind,label,count:hrv.count,weeks:hrv.weeks,hrv:hrv.median,pulse:pulse.median}]:[]
 })
 // Four disjoint completed blocks. Show the real recorded duration next to
 // measured medians; do not infer a tolerated training dose from four points.
 const weeklyBlocks=Array.from({length:4},(_,i)=>{
  const end=shiftDay(today,-1-i*7),start=shiftDay(end,-6)
  if(!Array.from({length:7},(_,j)=>shiftDay(start,j)).every(day=>boardDay(boards,day)))return null
  const sessions=actual.filter(r=>r.date>=start&&r.date<=end)
  const h=windowValues(rows,defs[0],start,end),p=windowValues(rows,defs[1],start,end)
  return {start,end,minutes:round(sessions.reduce((sum,r)=>sum+r.minutes,0)),count:sessions.length,
   hrv:h.length>=4?round(median(h)):null,pulse:p.length>=4?round(median(p)):null,hrvCount:h.length,pulseCount:p.length}
 }).filter(Boolean).reverse()
 const input={today,boards,health}
 return {stress,lateSleep:late&&earlier?{late,earlier}:null,sports,response:coachRecoveryResponse(input),duration:coachRecoveryDuration(input),weeklyBlocks,historyComplete:days.every(day=>!!boardDay(boards,day))}
}
export function healthIntelligence({today,health,boards}={}){
 if(!dateOK(today)||!health)return null
 const rows=canonicalRows(health,today)
 const risk=recoveryRisk({today,history:rows,training:health.training})
 const daily=dailyMeasurements(rows,today,risk)
 const observed=daily.filter(x=>x.current!==null).length
 const compared=daily.filter(x=>x.current!==null&&x.previous!==null).length
 const limited=risk.limited
 const positive=daily.filter(x=>x.tone==='higher'||x.key==='sleep_seconds'&&x.status==='Länger als sonst')
  .map(x=>({key:x.key,text:x.label+': '+signed(x.delta)+' '+x.unit+' gegenüber dem persönlichen 14-Tage-Median ('+x.count+' Messungen).'}))
 const signals=risk.evidence.map(e=>({key:e.key,text:e.text}))
 const status=signals.length?'observe':limited?'limited':'context'
 const weekly=compareWindows(rows,shiftDay(today,-1),7,4)
 const monthly=compareWindows(rows,shiftDay(today,-1),28,14)
 const training=health.training
 const load=training?.historyStatus==='complete'&&training.truncated===false&&numeric(training.runKm7,0,5000)&&numeric(training.previousRunKm7,0,5000)?
  {km:round(training.runKm7),previousKm:round(training.previousRunKm7),
   minutes:numeric(training.minutes7,0,10080)?round(training.minutes7):null,
   previousMinutes:numeric(training.previousMinutes7,0,10080)?round(training.previousMinutes7):null}:null
 return {status,limited,observed,compared,daily,positive,signals,tips:generalTips(risk,limited,positive),weekly,monthly,
  longTerm:risk.longTerm.summary||null,load,patterns:associations({rows,today,boards,health})}
}
