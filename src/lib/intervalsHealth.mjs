/** Direct, date-exact Intervals wellness. No implicit casts, guesses or
 * guessed aliases for device stress, Body Battery or sleep stages. */
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v
const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
export function normalizeIntervalsWellness(rows,start,end){
 if(!day(start)||!day(end)||end<start||!Array.isArray(rows)||rows.length>64)return []
 const count=new Map()
 for(const r of rows)if(day(r?.id))count.set(r.id,(count.get(r.id)||0)+1)
 return rows.flatMap(r=>{
  if(!day(r?.id)||r.id<start||r.id>end||count.get(r.id)!==1)return []
  const out={metric_date:r.id}
  if(number(r.hrv,1,300))out.hrv_ms=r.hrv
  if(number(r.restingHR,20,200))out.resting_heart_rate=r.restingHR
  if(number(r.sleepSecs,1,86400))out.sleep_seconds=Math.round(r.sleepSecs)
  const sleepDetail={}
  if(number(r.sleepScore,0,100))sleepDetail.score=Math.round(r.sleepScore)
  // Documented optional custom-field codes. They are data, not API capabilities.
  // Never confuse the subjective built-in "stress" (0-4) with device stress.
  if(r.id<end){
   if(number(r.GarminStressAvg,0,100))out.stress_avg=r.GarminStressAvg
   if(number(r.BodyBatteryMax,0,100))out.body_battery_max=r.BodyBatteryMax
  }
  const stageMap={GarminSleepDeepMinutes:'deepSeconds',GarminSleepLightMinutes:'lightSeconds',GarminSleepREMMinutes:'remSeconds',GarminSleepAwakeMinutes:'awakeSeconds'}
  const stages={}
  for(const [code,key] of Object.entries(stageMap))if(number(r[code],0,1440))stages[key]=Math.round(r[code]*60)
  const total=Object.values(stages).reduce((a,b)=>a+b,0)
  // Reject implausible/all-zero snapshots, don't infer absent stages.
  if(total>0&&total<=86400)Object.assign(sleepDetail,stages)
  if(number(r.GarminSleepStressAvg,0,100))sleepDetail.sleepStress=Math.round(r.GarminSleepStressAvg)
  if(Object.keys(sleepDetail).length)out.sleepDetail=sleepDetail
  return Object.keys(out).length>1?[out]:[]
 }).sort((a,b)=>a.metric_date.localeCompare(b.metric_date))
}
export function normalizedHealthSources(raw,date){
 const fields=['hrv_ms','resting_heart_rate','sleep_seconds','stress_avg','body_battery_max','sleep_score','sleep_stages','sleep_stress']
 const sources=raw?.health_sources_v1
 const out={}
 if(!sources||typeof sources!=='object'||!day(date))return out
 for(const field of fields){
  const v=sources[field]
  if(v?.measurementDate!==date||!['garmin','intervals'].includes(v.source)||typeof v.importedAt!=='string'||!Number.isFinite(Date.parse(v.importedAt)))continue
  out[field]={source:v.source,measurementDate:date,importedAt:v.importedAt}
 }
 return out
}

export function intervalsRetrySeconds(header,now=Date.now()){
 const raw=String(header??'').trim();const value=/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-now)/1000)
 return Math.min(2147483647,Math.max(3600,Number.isFinite(value)?value:3600))
}

// Return only allowlisted presence flags for the expected calendar days; never
// expose raw wellness, numeric measurements, credentials, or arbitrary keys.
export function intervalsExtendedCoverage(rows,today){
 const previous=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10)
 const night=rows.find(r=>r.metric_date===today)?.sleepDetail||{}
 const daily=rows.find(r=>r.metric_date===previous)||{}
 const keys=['deepSeconds','lightSeconds','remSeconds','awakeSeconds','sleepStress']
 return Object.fromEntries([...keys.map(k=>[k,typeof night[k]==='number']),['stress_avg',typeof daily.stress_avg==='number'],['body_battery_max',typeof daily.body_battery_max==='number']])
}
