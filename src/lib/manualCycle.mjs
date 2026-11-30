// Manual menstrual starts only. No Garmin phase decoding, fertility prediction,
// cycle inference from HRV, or automatic changes to recovery/health thresholds.
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const between=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000)
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2}
const round=n=>Math.round(n*10)/10
export function normalizeCycleStarts(value,today){
 if(!validDay(today)||!Array.isArray(value)||value.length>24||value.some(d=>!validDay(d)||d<'2000-01-01'||d>today)||new Set(value).size!==value.length)return null
 return [...value].sort()
}
const specs=[
 ['hrv_ms','HRV','ms',10,250,'metric_date'],
 ['resting_heart_rate','Ruhepuls','bpm',25,110,'metric_date'],
 ['stress_avg','Tagesstress','/100',0,100,'metric_date'],
 ['weight_kg','Gewicht','kg',30,300,'weigh_date']
]
/** Learn only from actual recorded starts, and complete historical intervals.
 * Compare fixed relative-day windows, not presumed biological phases.
 * Require 3 cycles with per-cycle samples in both windows for each metric.
 * The current cycle is never a completed observation. */
export function manualCycleContext({today,starts,health=[],weights=[]}={}){
 const dates=normalizeCycleStarts(starts,today)
 if(!dates||!dates.length)return {status:'empty',lastStart:null,daysSince:null,intervalCount:0,typical:null,observations:[]}
 const lastStart=dates.at(-1),daysSince=between(lastStart,today)
 const cycles=dates.slice(0,-1).map((start,i)=>({start,end:dates[i+1],length:between(start,dates[i+1])})).filter(c=>c.start>=shift(today,-365))
 const recent=cycles.slice(-6)
 const lengths=recent.map(c=>c.length)
 const enough=lengths.length>=3&&lengths.every(n=>n>=15&&n<=60)
 const typical=enough&&Math.max(...lengths)-Math.min(...lengths)<=7?{low:Math.min(...lengths),high:Math.max(...lengths),median:round(median(lengths))}:null
 // Outdated or skipped starts mean the current cycle position is unknown.
 const current=!!typical&&daysSince<=typical.high+7
 const observations=[]
 if(enough){
  for(const [key,label,unit,min,max,dateKey] of specs){
   const rows=key==='weight_kg'?weights:health,unique=new Map()
   for(const r of Array.isArray(rows)?rows:[]){
    const d=r?.[dateKey],v=r?.[key]
    if(!validDay(d)||d>=today||typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)continue
    unique.set(d,unique.has(d)?null:v)
   }
   const deltas=[]
   for(const c of recent){
    const sample=(lo,hi)=>[...unique].filter(([d,v])=>d>=c.start&&d<c.end&&v!==null&&between(c.start,d)>=lo&&between(c.start,d)<=hi).map(([,v])=>v)
    const early=sample(0,2),later=sample(6,13)
    if(early.length>=2&&later.length>=3)deltas.push(median(early)-median(later))
   }
   if(deltas.length<3)continue
   const positive=deltas.filter(d=>d>0).length,negative=deltas.filter(d=>d<0).length
   const consistent=Math.max(positive,negative)>=Math.ceil(deltas.length*.75)
   const delta=round(median(deltas)),threshold=key==='weight_kg'?.3:key==='stress_avg'?5:key==='hrv_ms'?3:2
   if(consistent&&Math.abs(delta)>=threshold)observations.push({key,label,unit,delta,count:deltas.length})
  }
 }
 return {status:!enough?'learning':!typical?'variable':!current?'stale':'observed',lastStart,daysSince,intervalCount:recent.length,typical,observations}
}
