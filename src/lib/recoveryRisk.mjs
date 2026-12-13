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
 const unique=new Map()
 for(const row of Array.isArray(history)?history:[]){
  if(!dateOK(row?.metric_date)||row.metric_date>today)continue
  unique.set(row.metric_date,unique.has(row.metric_date)?null:row)
 }
 const rows=[...unique.values()].filter(Boolean).sort((a,b)=>a.metric_date.localeCompare(b.metric_date))
 const latest=rows.filter(r=>bounds.some(([key,min,max])=>valid(r[key],min,max))).at(-1)
 const report=latest?measure(rows,latest.metric_date):[]
 const [sleep,hrv,pulse]=report
 const comparable=report.filter(r=>finite(r.difference)).length,fresh=latest?.metric_date===today
 // Historical measurements may inform trends, not a purported current-day flag.
 const historicalFlags=flags(report)
 const [lowSleep,lowHrv,highPulse]=fresh?historicalFlags:[false,false,false]
 const shortSleep=fresh&&finite(sleep?.latest)&&sleep.latest<21600
 const missingMorning=bounds.filter(([key,min,max])=>!rows.some(r=>r.metric_date===today&&valid(r[key],min,max))).map(([key])=>key)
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
 const format=(value,unit)=>Math.round(value)+unit
 const measured=(key,label,row,unit,scale=1)=>({key,label,date:latest.metric_date,current:format(row.latest/scale,unit),reference:format(row.median/scale,unit),text:label+' am '+latest.metric_date+': '+format(row.latest/scale,unit)+' statt '+format(row.median/scale,unit)+' im persönlichen 14-Tage-Vergleich.'})
 const evidence=[]
 if(lowSleep)evidence.push(measured('sleep','Schlaf',sleep,' Min.',60))
 if(shortSleep&&!lowSleep)evidence.push({key:'short-sleep',date:today,text:'Heute '+format(sleep.latest/60,' Min.')+' Schlaf; weniger als sechs Stunden.'})
 if(lowHrv)evidence.push(measured('hrv','HRV',hrv,' ms'))
 if(highPulse)evidence.push(measured('pulse','Ruhepuls',pulse,' bpm'))
 if(sleepQuality.disrupted)evidence.push({key:'sleep-quality',date:today,text:sleepQuality.text||'Heutige Schlafqualität weicht vom persönlichen Vergleich ab.'})
 if(persistent)evidence.push({key:'persistent',date:today,text:'Mindestens ein Erholungssignal war an zwei der letzten drei Tage auffällig.'})
 if(weekHrv)evidence.push({key:'week-hrv',date:latest.metric_date,text:'HRV im Sieben-Tage-Vergleich: '+format(trend.hrv.current,' ms')+' statt '+format(trend.hrv.previous,' ms')+'.'})
 if(weekPulse)evidence.push({key:'week-pulse',date:latest.metric_date,text:'Ruhepuls im Sieben-Tage-Vergleich: '+format(trend.rhr.current,' bpm')+' statt '+format(trend.rhr.previous,' bpm')+'.'})
 if(weekSleep)evidence.push({key:'week-sleep',date:latest.metric_date,text:'Schlaf im Sieben-Tage-Vergleich: '+format(trend.sleep.current/60,' Min.')+' statt '+format(trend.sleep.previous/60,' Min.')+'.'})
 if(elevatedStress)evidence.push({key:'stress',date:stress.date,text:'Tagesstress am '+stress.date+': '+format(stress.value,'/100')+' statt '+format(stress.base,'/100')+'.'})
 if(lowBattery)evidence.push({key:'battery',date:battery.date,text:'Body-Battery-Maximum am '+battery.date+': '+format(battery.value,'/100')+' statt '+format(battery.base,'/100')+'.'})
 if(rising)evidence.push({key:'run-volume',date:today,text:'Laufumfang letzte sieben Tage: '+format(training.runKm7,' km')+' statt '+format(training.previousRunKm7,' km')+'.'})
 if(risingMinutes)evidence.push({key:'training-time',date:today,text:'Trainingszeit letzte sieben Tage: '+format(training.minutes7,' Min.')+' statt '+format(training.previousMinutes7,' Min.')+'.'})
 if(longTerm.persistentLow||longTerm.severeLow)evidence.push({key:'long-hrv',date:today,text:longTerm.summary})
 const model=training?.intervalsModel
 // Model corroborates an existing recovery concern, never creates one or grants clearance.
 if(restrict&&model?.source==='Intervals.icu'&&model.asOf===shift(today,-1)&&model.elevated===true&&valid(model.atl,0,1500)&&valid(model.baseline,0,1500)&&model.baseline>0&&model.atl>=model.baseline*1.25&&model.atl-model.baseline>=5&&Number.isInteger(model.sampleCount)&&model.sampleCount>=7)
  evidence.push({key:'intervals-load',date:model.asOf,text:'Intervals.icu modellierte Ermüdung (ATL) liegt zusätzlich über deinem persönlichen Vergleich. Kein direkter Erholungsmesswert.'})
 return {rows,latest,sleep,hrv,pulse,comparable,fresh,missingMorning,evidence,historicalFlags,lowSleep,lowHrv,highPulse,shortSleep,stress,battery,sleepQuality,elevatedStress,lowBattery,persistent,weekHrv,weekPulse,weekSleep,rising,risingMinutes,longTerm,mainCount,restrict,limited:!fresh||comparable<2||missingMorning.length>0}
}
