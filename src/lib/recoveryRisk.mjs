import {recoveryWeekTrend} from './recoveryWeekTrend.mjs'
import {analyzeLongTermRecovery} from './longTermRecovery.mjs'
import {completedDaySignal,sleepDetailEvidence} from './recoverySleep.mjs'
const finite=x=>typeof x==='number'&&Number.isFinite(x)
const valid=(v,min,max)=>finite(v)&&v>=min&&v<=max
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const median=a=>{const s=[...a].sort((a,b)=>a-b);return s.length?(s[(s.length-1)>>1]+s[s.length>>1])/2:null}
const bounds=[['sleep_seconds',10800,57600],['hrv_ms',10,250],['resting_heart_rate',25,110]]
function measure(rows,day){
 const current=rows.find(r=>r.metric_date===day)
 if(!current)return []
 return bounds.map(([metric,min,max])=>{
  const before=rows.filter(r=>r.metric_date>=shift(day,-14)&&r.metric_date<day).map(r=>r[metric]).filter(v=>valid(v,min,max))
  const latest=valid(current[metric],min,max)?current[metric]:null
  const base=before.length>=7?median(before):null
  return {metric,latest,median:base,difference:latest!==null&&base!==null?latest-base:null,sampleCount:before.length}
 })
}
function flags(report){
 const [sleep,hrv,pulse]=report
 return [!!sleep&&finite(sleep.difference)&&sleep.difference<=-3600,!!hrv&&finite(hrv.difference)&&hrv.median>0&&hrv.difference/hrv.median<=-.15,!!pulse&&finite(pulse.difference)&&pulse.difference>=5]
}
/** Objective signals shared by server planner, calendar and recovery presentation.
 * No diagnosis/readiness score; missing data restricts quality, never mandates mileage. */
export function recoveryRisk({today,history=[],training=null}={}){
 if(!dateOK(today))throw Error('Invalid recovery date')
 const rows=[...new Map((Array.isArray(history)?history:[]).filter(r=>dateOK(r?.metric_date)&&r.metric_date<=today).map(r=>[r.metric_date,r])).values()].sort((a,b)=>a.metric_date.localeCompare(b.metric_date))
 const latest=rows.filter(r=>bounds.some(([key,min,max])=>valid(r[key],min,max))).at(-1)
 const report=latest?measure(rows,latest.metric_date):[]
 const [sleep,hrv,pulse]=report
 const comparable=report.filter(r=>finite(r.difference)).length,fresh=latest?.metric_date===today
 const [lowSleep,lowHrv,highPulse]=flags(report)
 const shortSleep=finite(sleep?.latest)&&sleep.latest<21600
 const stress=completedDaySignal(rows,today,'stress_avg'),battery=completedDaySignal(rows,today,'body_battery_max')
 const sleepQuality=sleepDetailEvidence(rows,today)
 const elevatedStress=finite(stress?.delta)&&stress.delta>=10,lowBattery=finite(battery?.delta)&&battery.delta<=-15
 const three=[0,-1,-2].map(n=>flags(measure(rows,shift(today,n))))
 const persistent=[0,1,2].some(i=>three.filter(r=>r[i]).length>=2)
 const trend=latest?recoveryWeekTrend(rows,latest.metric_date):null
 const weekHrv=!!trend?.hrv&&trend.hrv.previous>0&&trend.hrv.current<=trend.hrv.previous*.85
 const weekPulse=!!trend?.rhr&&trend.rhr.current>=trend.rhr.previous+5
 const weekSleep=!!trend?.sleep&&trend.sleep.current<=trend.sleep.previous-3600
 const fullTraining=training?.historyStatus==='complete'&&!training.truncated
 const rising=!!(fullTraining&&finite(training.previousRunKm7)&&training.previousRunKm7>=10&&finite(training.runKm7)&&training.runKm7>training.previousRunKm7*1.4)
 const risingMinutes=!!(fullTraining&&finite(training.previousMinutes7)&&training.previousMinutes7>=60&&finite(training.minutes7)&&training.minutes7>training.previousMinutes7*1.4)
 const longTerm=analyzeLongTermRecovery(rows,today)
 const mainCount=Number(lowSleep||shortSleep||sleepQuality.disrupted)+Number(lowHrv)+Number(highPulse)
 const restrict=!!(mainCount||persistent||weekHrv||weekPulse||weekSleep||elevatedStress||lowBattery||rising||risingMinutes||longTerm.persistentLow||longTerm.severeLow)
 return {rows,latest,sleep,hrv,pulse,comparable,fresh,lowSleep,lowHrv,highPulse,shortSleep,stress,battery,sleepQuality,elevatedStress,lowBattery,persistent,weekHrv,weekPulse,weekSleep,rising,risingMinutes,longTerm,mainCount,restrict,limited:!fresh||comparable<2}
}
