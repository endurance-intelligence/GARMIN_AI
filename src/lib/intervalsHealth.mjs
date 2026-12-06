/** Direct, date-exact Intervals wellness. No implicit casts, guesses or
 * aliases for Garmin stress, Body Battery, or sleep stages. */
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
  if(number(r.sleepScore,0,100))out.sleepDetail={score:Math.round(r.sleepScore)}
  return Object.keys(out).length>1?[out]:[]
 }).sort((a,b)=>a.metric_date.localeCompare(b.metric_date))
}
export function normalizedHealthSources(raw,date){
 const fields=['hrv_ms','resting_heart_rate','sleep_seconds','stress_avg','body_battery_max','sleep_score']
 const sources=raw?.health_sources_v1
 const out={}
 if(!sources||typeof sources!=='object'||!day(date))return out
 for(const field of fields){
  const v=sources[field]
  if(v?.measurementDate!==date||!['garmin','intervals'].includes(v.source)||typeof v.importedAt!=='string'||!Number.isFinite(Date.parse(v.importedAt)))continue
  if(v.source==='intervals'&&['stress_avg','body_battery_max'].includes(field))continue
  out[field]={source:v.source,measurementDate:date,importedAt:v.importedAt}
 }
 return out
}

export function intervalsRetrySeconds(header,now=Date.now()){
 const raw=String(header??'').trim();const value=/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-now)/1000)
 return Math.min(2147483647,Math.max(3600,Number.isFinite(value)?value:3600))
}
