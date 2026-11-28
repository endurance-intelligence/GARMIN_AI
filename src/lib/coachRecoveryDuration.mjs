import {recoveryResponsePairs} from './coachRecoveryResponse.mjs'
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&shift(d,0)===d
const monday=d=>shift(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const valid=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
const dateOf=(s)=>typeof s==='string'?s.slice(0,10):''
function noRecordedActivity(boards,day){
 const matches=boards.filter(b=>b?.start===monday(day)&&Array.isArray(b.activities)&&Array.isArray(b.manual))
 if(matches.length!==1)return false
 const b=matches[0]
 return !b.activities.some(a=>{const d=dateOf(a?.start_time_local);return !validDay(d)||d===day})&&
 !b.manual.some(a=>{const d=dateOf(a?.session_date??a?.training_date??a?.date??a?.start_time_local);return !validDay(d)||d===day})
}
/** Observed return toward run-day values, NOT full recovery or readiness.
 * Restrict to completed days, both markers initially shifted adversely,
 * and three measured follow-up dates without intervening recorded sessions.
 * Missing observations are excluded, never counted as slow recovery. */
export function coachRecoveryDuration(input={}){
 const {today,boards,health}=input
 if(!validDay(today)||!Array.isArray(boards)||!Array.isArray(health?.metrics))return null
 const rows=new Map()
 for(const r of health.metrics){
  if(!validDay(r?.metric_date)||r.metric_date>=today)continue
  rows.set(r.metric_date,rows.has(r.metric_date)?null:r)
 }
 const observations=[]
 for(const p of recoveryResponsePairs(input)){
  if(p.rpe===null||p.rpe<8||p.hrvAfter>p.hrvBefore*.85||p.pulseAfter<p.pulseBefore+5)continue
  const d2=shift(p.date,2),d3=shift(p.date,3)
  if(d3>=today||![p.nextDate,d2,d3].every(d=>noRecordedActivity(boards,d)))continue
  const follow=[rows.get(d2),rows.get(d3)]
  if(!follow.every(r=>r&&valid(r.hrv_ms,10,250)&&valid(r.resting_heart_rate,25,110)))continue
  const close=r=>r.hrv_ms>=p.hrvBefore*.9&&r.resting_heart_rate<=p.pulseBefore+3
  // Count a day-2 return only if it is still observed on day 3.
  const status=close(follow[0])&&close(follow[1])?'day2':close(follow[1])?'day3':'notByDay3'
  observations.push({week:p.week,status})
 }
 const count=observations.length,weeks=new Set(observations.map(o=>o.week)).size
 if(count<3||weeks<2)return null
 return {count,weeks,day2:observations.filter(o=>o.status==='day2').length,day3:observations.filter(o=>o.status==='day3').length,notByDay3:observations.filter(o=>o.status==='notByDay3').length}
}
