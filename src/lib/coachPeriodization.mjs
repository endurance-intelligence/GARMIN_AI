/** Stable training reference, independent of today's readiness.
 * Only completed, measured ISO weeks; no auto-progression or race mileage.
 * Strategy and execution deliberately use the same pure shared module. */
import {weekStart} from './weeklyTraining.mjs'
import {normalizeGarminRpe,normalizeGarminFeeling} from './garminPerception.mjs'
const RUN=new Set(['running','track_running','treadmill_running','ultra_run','trail_running','virtual_running'])
const finite=x=>typeof x==='number'&&Number.isFinite(x)
const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const day=a=>String(a?.start_time_local||'').slice(0,10)
const weekday=d=>((new Date(d+'T12:00:00Z').getUTCDay()+6)%7)+1
const med=xs=>{const s=[...xs].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length?(s.length%2?s[i]:(s[i-1]+s[i])/2):null}
const down5=n=>Math.floor(n/5)*5
export function deriveCoachCapacity({today,boards=[],raceDates=[],majorRaceDates=[]}){
 const monday=weekStart(today),weeks=[]
 for(let i=1;i<=8;i++){
  const start=add(monday,-7*i),end=add(start,6)
  if(raceDates.some(d=>d>=start&&d<=end)||majorRaceDates.some(d=>d<start&&d>=add(start,-7)))continue
  const candidates=boards.filter(b=>b?.start===start&&Array.isArray(b.activities)&&Array.isArray(b.manual))
  if(candidates.length!==1)continue
  const b=candidates[0],rows=new Map()
  if(b.logicalConflicts?.length)continue
  let valid=true
  for(const a of b.activities.filter(a=>RUN.has(a?.sport_type)&&day(a)>=start&&day(a)<=end)){
   if(a.activity_id==null||!String(a.activity_id)||!finite(a.distance_m)||a.distance_m<0||!finite(a.duration_s)||a.duration_s<=0){valid=false;break}
   const previous=rows.get(String(a.activity_id))
   if(previous&&(previous.distance_m!==a.distance_m||previous.duration_s!==a.duration_s||day(previous)!==day(a))){valid=false;break}
   rows.set(String(a.activity_id),a)
  }
  if(!valid)continue
  const actual=[...rows.values()],km=actual.reduce((n,a)=>n+a.distance_m,0)/1000
  // Segment recordings aren't proof of a continuous, tolerated long run.
  const rated=b.logicalGroups?.length?[]:actual.filter(a=>{
   const r=normalizeGarminRpe(a.rpe_raw),f=normalizeGarminFeeling(a.feeling_raw)
   return r!==null&&r<=6&&(f===null||f>25)&&a.duration_s>=1200&&a.distance_m>=1500
  })
  weeks.push({start,i,km,actual,rated})
 }
 const recent=weeks.filter(w=>w.i<=4)
 const ready=weeks.length>=3&&recent.length>=2&&weeks.filter(w=>w.km>0).length>=3
 const baselineKm=ready?Math.round(med(weeks.map(w=>w.km))):null
 const latest=weeks[0],previous=weeks[1]
 const stable=ready&&baselineKm>0&&latest?.i===1&&previous?.i===2&&[latest,previous].every(w=>w.km>=baselineKm*.75&&w.km<=baselineKm*1.25)
 const currentCapKm=ready?Math.round(Math.min(baselineKm,latest.km*1.1)):null
 const longWeeks=recent.map(w=>w.rated.filter(a=>a.duration_s>=4500).sort((a,b)=>b.duration_s-a.duration_s)[0]).filter(Boolean)
 const longMinutes=stable&&longWeeks.length>=2?Math.min(150,down5(Math.min(...longWeeks.slice(0,2).map(a=>a.duration_s/60)))):null
 const easy=recent.flatMap(w=>w.rated.filter(a=>normalizeGarminRpe(a.rpe_raw)<=4&&a.duration_s<=3600))
 const easyMinutes=stable&&easy.length>=3?Math.max(20,Math.min(60,down5(med(easy.map(a=>a.duration_s/60))))):null
 const frequency=Array.from({length:7},(_,i)=>({day:i+1,count:recent.filter(w=>w.actual.some(a=>weekday(day(a))===i+1)).length}))
 const typicalDays=Math.min(6,Math.round(med(recent.map(w=>new Set(w.actual.map(a=>day(a))).size))||0))
 const runDays=stable&&typicalDays>=3?frequency.filter(x=>x.count>=2).sort((a,b)=>b.count-a.count||a.day-b.day).slice(0,typicalDays).map(x=>x.day).sort((a,b)=>a-b):[]
 const longDay=longMinutes!==null&&longWeeks.slice(0,2).every(a=>weekday(day(a))===weekday(day(longWeeks[0])))?weekday(day(longWeeks[0])):null
 return {ready,stable,baselineKm,currentCapKm,measuredWeeks:weeks.length,recentWeeks:recent.length,longMinutes,easyMinutes,runDays,longDay}
}
export function isolatedDailyCaution(risk){
 return !!risk?.restrict&&risk.mainCount<=1&&!risk.shortSleep&&!risk.highPulse&&!risk.persistent&&
  !risk.weekHrv&&!risk.weekPulse&&!risk.weekSleep&&!risk.rising&&!risk.risingMinutes&&
  !risk.longTerm?.persistentLow&&!risk.longTerm?.severeLow&&
  risk.evidence?.length>0&&risk.evidence.every(e=>['hrv','sleep','sleep-quality','stress','battery'].includes(e.key))&&
  new Set(risk.evidence.map(e=>e.key.startsWith('sleep')?'sleep':e.key)).size===1
}
/** Calendar anchored, not relative to the date the app was opened. */
export function stableCycleSlot(start,raceDate){
 const offset=Math.round((Date.parse(start+'T12:00:00Z')-Date.parse(weekStart(raceDate||'2024-01-01')+'T12:00:00Z'))/604800000)
 return ((offset%4)+4)%4
}
export function confirmedLoop(goal,strategy){
 return goal&&strategy&&strategy.race_date===goal.race_date&&strategy.race_name===goal.race_name&&strategy.course_mode==='laps'&&finite(strategy.loop_km)&&strategy.loop_km>0&&strategy.loop_km<=100?strategy.loop_km:null
}
export function goalStimulus(goal,strategy,phase,minutes){
 if(!goal||!['base','build','specific','peak'].includes(phase))return null
 const loop=confirmedLoop(goal,strategy)
 if(Number(goal.distance_km)>=42){
  if(loop!==null&&['specific','peak'].includes(phase))return 'Rundenrhythmus ('+loop.toLocaleString('de-DE',{maximumFractionDigits:2})+' km): Lauf-/Gehstrategie, Pausen und Versorgung erproben'+(minutes?' · bis '+minutes+' Min. locker':'')+'. Zeitbasierte Einheit; keine feste Rundenzahl.'
  return 'Zeit auf den Beinen, gleichmäßige lockere Belastung und Versorgung'+(minutes?' · bis '+minutes+' Min.':'')+'.'
 }
 return phase==='specific'?'Kontrollierter zielnaher Reiz innerhalb der belegten Laufbasis.':null
}
