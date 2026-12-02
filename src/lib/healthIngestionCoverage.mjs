/** Date/shape coverage for Garmin health ingestion; no personal values in diagnostics. */
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{}
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
export function healthMeasurementDate(value){
 const row=obj(value)
 const dates=[row.calendarDate,row.date,row.day].filter(validDate)
 return dates.length&&dates.every(d=>d===dates[0])?dates[0]:null
}
export function healthSleepDate(wrapper,inner){
 const outer=healthMeasurementDate(wrapper),nested=healthMeasurementDate(inner)
 return outer&&nested&&outer!==nested?null:nested||outer
}
export function healthSourceRecords(value,keys){
 if(Array.isArray(value))return value
 const row=obj(value)
 for(const key of keys)if(Array.isArray(row[key]))return row[key]
 if(healthMeasurementDate(row)||healthMeasurementDate(row.dailySleepDTO))return [row]
 return []
}
export function berlinHealthWindow(now,daysBack){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
 const end=['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-')
 const start=new Date(Date.parse(end+'T12:00:00Z')-daysBack*86400000).toISOString().slice(0,10)
 return {start,end}
}
const morning=['hrv_ms','resting_heart_rate','sleep_seconds']
const all=[...morning,'stress_avg','body_battery_max']
export function healthIngestionCoverage({today,sourceRecords,normalized,saved}){
 const row=rows=>Array.isArray(rows)?rows.find(x=>x?.metric_date===today):null
 const count=(r,keys)=>keys.filter(k=>typeof r?.[k]==='number'&&Number.isFinite(r[k])).length
 const perSource=Object.entries(sourceRecords||{}).map(([name,value])=>{
  const rows=Array.isArray(value?.records)?value.records:[]
  const todayRows=rows.filter(raw=>name==='sleep'?healthSleepDate(raw,obj(raw).dailySleepDTO)===today:healthMeasurementDate(raw)===today).length
  return name+':'+rows.length+'/'+todayRows+'/'+count(row(value?.normalized),all)
 })
 return {morningIncoming:count(row(normalized),morning),morningSaved:count(row(saved),morning),sourceCoverage:perSource.join(',')}
}

/** Official Personal API single-day fallbacks, only for missing morning metrics.
 * Date must come from the returned record; the request date alone is not evidence. */
const directMorning={
 hrv:{source:'hrv',field:'hrv_ms',path:day=>'/hrv-service/hrv/'+day},
 heart:{source:'daily',field:'resting_heart_rate',path:day=>'/wellness-service/wellness/dailyHeartRate?date='+day},
 sleep:{source:'sleep',field:'sleep_seconds',path:day=>'/sleep-service/sleep/dailySleep?date='+day}
}
const bounds={hrv_ms:[1,500],resting_heart_rate:[20,220],sleep_seconds:[1,86400]}
const usable=(field,value)=>typeof value==='number'&&Number.isFinite(value)&&value>=bounds[field][0]&&value<=bounds[field][1]
export function missingMorningDirectRequests(today,incoming,saved,availableSources){
 if(!validDate(today))return []
 const current=rows=>Array.isArray(rows)?rows.find(r=>r?.metric_date===today):null
 const a=current(incoming),b=current(saved),available=new Set(availableSources)
 return Object.entries(directMorning).filter(([,v])=>available.has(v.source)&&!usable(v.field,a?.[v.field])&&!usable(v.field,b?.[v.field])).map(([name,v])=>({name,field:v.field,path:v.path(today)}))
}
export function directMorningMeasurement(name,payload,today){
 if(!validDate(today)||!Object.hasOwn(directMorning,name))return null
 const outer=obj(payload)
 const nested=name==='hrv'?obj(outer.hrvSummary):name==='sleep'?obj(outer.dailySleepDTO):{}
 const row=Object.keys(nested).length?nested:outer
 const dates=[outer.calendarDate,outer.date,outer.day,row.calendarDate,row.date,row.day].filter(v=>v!==undefined&&v!==null)
 if(!dates.length||!dates.every(d=>validDate(d)&&d===today))return null
 const field=directMorning[name].field
 const value=name==='hrv'?row.lastNightAvg:name==='heart'?row.restingHeartRate:row.sleepTimeSeconds??row.totalSleepSeconds
 if(!usable(field,value))return null
 return {metric_date:today,[field]:name==='sleep'?Math.round(value):value,...(name==='sleep'?{sleepRecord:row}:{})}
}
