/** Intervals-computed load, not a sensor measurement or a separate activity ledger. */
const dayOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const valid=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
export function normalizeIntervalsLoadModel(rows,start,today){
 if(!dayOK(start)||!dayOK(today)||!Array.isArray(rows))return []
 const byDay=new Map(),conflicts=new Set()
 for(const x of rows){
  if(!dayOK(x?.id)||x.id<start||x.id>=today||!valid(x.ctl,1000)||!valid(x.atl,1500))continue
  const p={metric_date:x.id,ctl:x.ctl,atl:x.atl},old=byDay.get(x.id)
  if(old&&(old.ctl!==p.ctl||old.atl!==p.atl))conflicts.add(x.id)
  byDay.set(x.id,p)
 }
 return [...byDay.values()].filter(x=>!conflicts.has(x.metric_date)).sort((a,b)=>a.metric_date.localeCompare(b.metric_date))
}
export function intervalsLoadContext(rows,today){
 if(!dayOK(today)||!Array.isArray(rows))return null
 const clean=normalizeIntervalsLoadModel(rows.map(r=>({id:r?.metric_date,ctl:r?.ctl,atl:r?.atl})),shift(today,-28),today)
 const latest=clean.at(-1)
 if(!latest)return null
 const before=clean.filter(r=>r.metric_date<latest.metric_date&&r.metric_date>=shift(latest.metric_date,-14)).map(r=>r.atl).sort((a,b)=>a-b)
 const baseline=before.length>=7?(before[(before.length-1)>>1]+before[before.length>>1])/2:null
 const fresh=latest.metric_date===shift(today,-1)
 return {source:'Intervals.icu',asOf:latest.metric_date,ctl:latest.ctl,atl:latest.atl,form:latest.ctl-latest.atl,fresh,baseline,sampleCount:before.length,
  elevated:fresh&&baseline!==null&&baseline>0&&latest.atl>=baseline*1.25&&latest.atl-baseline>=5}
}

// Read the exact owner-bound model supplied by the existing snapshot, without
// a second load calculation or provider request. Freshness follows Berlin's
// last completed day, not the browser clock or import time.
export function intervalsHealthModel(training,today){
 if(!dayOK(today))return null
 const m=training?.intervalsModel
 if(m?.source!=='Intervals.icu'||!dayOK(m.asOf)||m.asOf<shift(today,-28)||m.asOf>=today||
    !valid(m.ctl,1000)||!valid(m.atl,1500)||typeof m.form!=='number'||!Number.isFinite(m.form)||
    Math.abs(m.form-(m.ctl-m.atl))>1e-8)return null
 return {asOf:m.asOf,ctl:m.ctl,atl:m.atl,form:m.form,fresh:m.asOf===shift(today,-1)}
}
