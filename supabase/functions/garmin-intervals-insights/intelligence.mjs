/** P14 – bounded, read-only projections of Intervals-calculated values.
 * Do not substitute device FIT, invent zero-load days, or persist a second
 * activity ledger. Unknown or restricted provider fields remain unavailable.
 */
import {completedLoadActivities,shiftDay} from './loadComparison.mjs'
const num=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max?x:null
const day=x=>typeof x==='string'?x.slice(0,10):''
const validDay=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x
const round=x=>Math.round(x*10)/10
const median=(xs,precision=1)=>{const a=[...xs].sort((a,b)=>a-b),scale=10**precision;return a.length?Math.round((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2*scale)/scale:null}
const uniq=(rows,key)=>{const seen=new Map(),bad=new Set();for(const x of rows){const k=key(x);if(!k)continue;if(seen.has(k)&&JSON.stringify(seen.get(k))!==JSON.stringify(x))bad.add(k);seen.set(k,x)}for(const k of bad)seen.delete(k);return [...seen.values()]}
const sourceOK=x=>typeof x?.source==='string'&&['GARMIN_CONNECT','UPLOAD','OAUTH_CLIENT','POLAR','SUUNTO','COROS','WAHOO','FITBIT','MANUAL'].includes(x.source.toUpperCase())
/** Reject capped lists, conflicting IDs and unavailable/restricted sources
 * before legacy load comparisons or activity supplements are allowed. */
export function permittedActivityRows(rows){
 if(!Array.isArray(rows)||rows.length>=300)return null
 return uniq(rows.filter(a=>typeof a?.id==='string'&&a.id),a=>a.id).filter(sourceOK)
}
export function sourceCoverage({profile,wellness,activities,asOf,start}){
 const w=Array.isArray(wellness)?wellness.filter(x=>validDay(day(x?.id))&&x.id>=start&&x.id<=asOf):[]
 const a=Array.isArray(activities)?activities.filter(x=>validDay(day(x?.start_date_local))&&day(x.start_date_local)>=start&&day(x.start_date_local)<=asOf&&sourceOK(x)):[]
 const days=uniq(w,x=>x.id),uniqueActivities=uniq(a,x=>String(x.id||''))
 const count=(rows,field,min,max)=>rows.filter(x=>num(x?.[field],min,max)!==null).length
 return {asOf,start,wellnessAvailable:Array.isArray(wellness),activityAvailable:Array.isArray(activities),profileAvailable:!!profile,
  capped:Array.isArray(activities)&&activities.length>=300,days:days.length,activities:uniqueActivities.length,
  fields:{hrv:count(days,'hrv',1,300),restingHR:count(days,'restingHR',25,150),sleepSecs:count(days,'sleepSecs',1,86400),sleepScore:count(days,'sleepScore',0,100),
   ctl:count(days,'ctl',0,1000),atl:count(days,'atl',0,1500),
   load:count(uniqueActivities,'icu_training_load',0,1500),decoupling:count(uniqueActivities,'decoupling',-80,80),
   lthr:count(uniqueActivities,'icu_lthr',35,220),thresholdSpeed:count(uniqueActivities,'icu_threshold_pace',1.2,8),ftp:count(uniqueActivities,'icu_ftp',20,800)},
  // Counts describe returned API evidence, never actual device completeness.
  source:'Intervals.icu · gelieferte Felder, nicht vollständige Geräteabdeckung'}
}
export function sportTrends(rows,asOf){
 if(!validDay(asOf)||!Array.isArray(rows)||rows.length>=300)return []
 const start=shiftDay(asOf,-55),cut=shiftDay(asOf,-27)
 // Conflicting provider revisions for a single ID must not arbitrarily win.
 const eligible=rows.filter(x=>sourceOK(x)&&typeof x.id==='string'&&x.id&&validDay(day(x.start_date_local))&&day(x.start_date_local)>=start&&day(x.start_date_local)<=asOf)
 const all=completedLoadActivities(uniq(eligible,x=>x.id).filter(x=>num(x.icu_training_load,0,1500)!==null))
 const groups=new Map()
 for(const a of all){const type=typeof a.type==='string'&&/^[A-Za-z]{2,40}$/.test(a.type)?a.type:null;if(!type)continue;if(!groups.has(type))groups.set(type,[]);groups.get(type).push(a)}
 return [...groups].map(([sport,a])=>{
  const summarize=rows=>({count:rows.length,load:rows.length?round(rows.reduce((n,x)=>n+x.icu_training_load,0)):null,
   minutes:rows.length&&rows.every(x=>num(x.moving_time,1,604800)!==null)?round(rows.reduce((n,x)=>n+x.moving_time,0)/60):null,
   lthr:median(rows.map(x=>num(x.icu_lthr,35,220)).filter(x=>x!==null)),
   thresholdSpeed:median(rows.map(x=>num(x.icu_threshold_pace,1.2,8)).filter(x=>x!==null),3),
   ftp:median(rows.map(x=>num(x.icu_ftp,20,800)).filter(x=>x!==null)),
   decoupling:median(rows.map(x=>num(x.decoupling,-80,80)).filter(x=>x!==null))})
  return {sport,recent:summarize(a.filter(x=>day(x.start_date_local)>=cut)),previous:summarize(a.filter(x=>day(x.start_date_local)<cut))}
 }).sort((a,b)=>(b.recent.count+b.previous.count)-(a.recent.count+a.previous.count)).slice(0,12)
}
/** Model output is taken from planned events, not recalculated with assumed
 * 42/7 time constants. Unpublished/changed local plans remain explicitly open.
 * Only future dates and explicit WORKOUT events; no zero load for absent days. */
export function plannedProjection(events,plans,today,end){
 if(!validDay(today)||!validDay(end)||!Array.isArray(events)||!Array.isArray(plans)||events.length>=200||plans.length>=180)return null
 const future=x=>validDay(day(x))&&day(x)>today&&day(x)<=end
 const eventRows=events.filter(x=>future(x?.start_date_local)&&x.category==='WORKOUT')
 const relevant=uniq(eventRows,x=>Number.isSafeInteger(x?.id)&&x.id>0?String(x.id):'')
 const byDay=new Map()
 for(const e of relevant){const d=day(e.start_date_local);if(!byDay.has(d))byDay.set(d,[]);byDay.get(d).push(e)}
 let uncovered=0,conflicting=0
 const local=plans.filter(p=>future(p.training_date)&&['draft','pending','confirmed'].includes(p.state))
 for(const p of local){
  const found=relevant.filter(e=>e.external_id==='garmin-ai:'+p.id||String(e.id)===String(p.intervals_event_id))
  if(found.length!==1||found[0].external_id!=='garmin-ai:'+p.id||String(found[0].id)!==String(p.intervals_event_id)||day(found[0].start_date_local)!==p.training_date||p.intervals_sync_status!=='confirmed'||p.intervals_published_revision!==p.revision){
   uncovered++;if(found.length)conflicting++
  }
 }
 const orphaned=relevant.filter(e=>typeof e.external_id==='string'&&e.external_id.startsWith('garmin-ai:')&&!local.some(p=>e.external_id==='garmin-ai:'+p.id)).length
 const points=[...byDay].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,rows])=>{
  const loads=rows.map(e=>num(e.icu_training_load,0,1500))
  const model=rows.map(e=>({ctl:num(e.icu_ctl,0,1000),atl:num(e.icu_atl,0,1500)}))
  // For multiple workouts on the same day, only use a consistent model state.
  // Never pick the largest load or guess which workout is last.
  const same=model.every(x=>x.ctl!==null&&x.atl!==null&&x.ctl===model[0].ctl&&x.atl===model[0].atl)
  return {date,workouts:rows.length,load:loads.every(x=>x!==null)?round(loads.reduce((n,x)=>n+x,0)):null,
   ctl:same?round(model[0].ctl):null,atl:same?round(model[0].atl):null,form:same?round(model[0].ctl-model[0].atl):null}
 })
 return {start:shiftDay(today,1),end,points,localPlans:local.length,uncovered,conflicting,orphaned,invalidEvents:eventRows.length-relevant.length,
  model:'Intervals.icu · modellierte Zukunft aus dort geplanten Einheiten; keine Messwerte'}
}
/** Detect gaps for later reconciliation; never fabricate a Garmin identity.
 * Restricted, unsupported, ambiguous or incomplete rows cannot be autoimported.
 * This is a read-only diagnostic, not permission to persist an activity. */
export function activityCoverage(garmin,remote,start,end){
 if(!Array.isArray(garmin)||!Array.isArray(remote)||garmin.length>=500||remote.length>=300||!validDay(start)||!validDay(end))return null
 const g=garmin.filter(x=>validDay(day(x.start_time_local))&&day(x.start_time_local)>=start&&day(x.start_time_local)<=end)
 const within=remote.filter(x=>validDay(day(x.start_date_local))&&day(x.start_date_local)>=start&&day(x.start_date_local)<=end)
 // Compare all revisions of an ID before applying source or date filters.
 // Never select the first copy of a conflicting identity. Identical copies
 // count once; divergent copies remain a separate unresolved diagnostic.
 const eligible=within.filter(sourceOK)
 const byId=new Map(),conflicts=new Set()
 for(const a of remote){
  if(typeof a?.id!=='string'||!a.id)continue
  if(byId.has(a.id)&&JSON.stringify(byId.get(a.id))!==JSON.stringify(a))conflicts.add(a.id)
  else if(!byId.has(a.id))byId.set(a.id,a)
 }
 const conflictingIds=new Set(eligible.filter(a=>conflicts.has(a.id)).map(a=>a.id))
 const r=eligible.filter(a=>!conflictingIds.has(a.id))
 const seen=new Set(),matched=new Set();let duplicates=0,unmatched=0,ambiguous=0,restricted=within.length-eligible.length,unsupported=0
 const families={running:'Run',track_running:'Run',trail_running:'TrailRun',treadmill_running:'VirtualRun',cycling:'Ride',road_biking:'Ride',rowing:'Rowing',indoor_rowing:'VirtualRow',soccer:'Soccer',walking:'Walk',hiking:'Hike',strength_training:'WeightTraining'}
 const family=x=>Object.hasOwn(families,x)?families[x]:null
 const supported=new Set(Object.values(families))
 const time=x=>{const s=String(x||'').slice(0,19).replace(' ','T');return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)?Date.parse(s+'Z'):NaN}
 for(const a of r){
  if(typeof a.id!=='string'||!a.id||num(a.distance,0,500000)===null||num(a.moving_time,1,604800)===null||!Number.isFinite(time(a.start_date_local))){restricted++;continue}
  if(seen.has(a.id)){duplicates++;continue}seen.add(a.id)
  if(!supported.has(a.type)){unsupported++;continue}
  const near=g.filter(x=>Math.abs(time(x.start_time_local)-time(a.start_date_local))<=300000)
  const exact=near.filter(x=>family(x.sport_type)===a.type&&num(x.distance_m,0,500000)!==null&&num(x.duration_s,1,604800)!==null&&Math.abs(x.distance_m-a.distance)<=Math.max(150,a.distance*.02)&&Math.abs(x.duration_s-a.moving_time)<=Math.max(30,a.moving_time*.05))
  if(exact.length===1){const id=String(exact[0].activity_id);if(matched.has(id)){duplicates++;continue}matched.add(id)}
  else if(near.length)ambiguous++
  else unmatched++
 }
 return {start,end,matched:matched.size,garminOnly:g.length-matched.size,unmatched,ambiguous,duplicates,restricted,unsupported,conflictingIds:conflictingIds.size,mode:'read-only',
  replacement:{enabled:false,reason:'canonical-garmin-identity-not-verified'}}
}

// Provider contract: GET activity-power-curves.json returns {secs,curves:[{id,start_date_local,watts}]}.
// Bind each curve to one permitted activity from the same bounded list. No
// interpolation, model prediction, personal IDs in response or cross-sport max.
export const powerDurations=[5,30,60,300,1200,3600]
export function powerSportTypes(rows,asOf){
 if(!validDay(asOf)||!Array.isArray(rows)||rows.length>=300)return []
 const start=shiftDay(asOf,-55)
 return ['Run','Ride'].filter(type=>rows.some(a=>sourceOK(a)&&a.type===type&&day(a.start_date_local)>=start&&day(a.start_date_local)<=asOf&&num(a.icu_average_watts??a.average_watts,1,3000)!==null))
}
export function powerPeriodComparison(payload,activities,sport,asOf){
 if(!['Run','Ride'].includes(sport)||!validDay(asOf)||!Array.isArray(activities)||activities.length>=300||!payload||!Array.isArray(payload.secs)||!Array.isArray(payload.curves)||payload.curves.length>=300||payload.secs.length>60||payload.after_kj>0)return null
 const axis=payload.secs
 if(!axis.length||axis.some(s=>!Number.isSafeInteger(s)||s<=0)||new Set(axis).size!==axis.length)return null
 const start=shiftDay(asOf,-55),cut=shiftDay(asOf,-27)
 const eligible=uniq(activities.filter(a=>typeof a?.id==='string'&&a.id),a=>a.id).filter(a=>sourceOK(a)&&a.type===sport&&validDay(day(a.start_date_local))&&day(a.start_date_local)>=start&&day(a.start_date_local)<=asOf)
 const byId=new Map(eligible.map(a=>[a.id,a]))
 const curves=uniq(payload.curves.filter(x=>typeof x?.id==='string'&&x.id),x=>x.id).filter(x=>{const a=byId.get(x.id);return !!a&&x.start_date_local===a.start_date_local&&Array.isArray(x.watts)&&x.watts.length===axis.length})
 const best=(rows,i)=>{const values=rows.map(x=>num(x.watts[i],1,3000)).filter(x=>x!==null);return values.length?Math.max(...values):null}
 const recent=curves.filter(x=>day(x.start_date_local)>=cut),previous=curves.filter(x=>day(x.start_date_local)<cut)
 const points=powerDurations.map(seconds=>{const i=axis.indexOf(seconds);return {seconds,recent:i<0?null:best(recent,i),previous:i<0?null:best(previous,i)}})
 return {sport,start,asOf,recentCount:recent.length,previousCount:previous.length,points}
}

// Intervals athlete pace-curves.json: DataCurveSetPaceCurve.list, exact
// distance (m), values (seconds) and activity_id per winning curve point.
// Do not use GAP, interpolation, estimated CS or unrestricted all-time maxima.
export const paceDistances=[400,1000,1609.344,5000,10000,21097.5,42195]
export function pacePeriodWindows(asOf){
 if(!validDay(asOf))return []
 return [{start:shiftDay(asOf,-27),end:asOf},{start:shiftDay(asOf,-55),end:shiftDay(asOf,-28)}]
}
export function pacePeriodComparison(payload,activities,asOf){
 const windows=pacePeriodWindows(asOf),eligible=permittedActivityRows(activities)
 if(windows.length!==2||!eligible||!Array.isArray(payload?.list)||payload.list.length!==2)return null
 const ids=new Map(eligible.filter(a=>a.type==='Run').map(a=>[a.id,a]))
 const curves=windows.map(w=>{
  const matches=payload.list.filter(x=>day(x?.start_date_local)===w.start&&day(x?.end_date_local)===w.end&&x.type==='PACE')
  if(matches.length!==1)return null
  const p=matches[0],axis=p.distance
  if(!Array.isArray(axis)||!axis.length||axis.length>15000||axis.some(v=>num(v,1,500000)===null)||new Set(axis).size!==axis.length||!Array.isArray(p.values)||p.values.length!==axis.length||!Array.isArray(p.activity_id)||p.activity_id.length!==axis.length)return null
  return {p,w}
 })
 if(curves.every(x=>x===null))return null
 const point=(curve,meters)=>{
  if(!curve)return null
  const {p,w}=curve
  const ix=p.distance.map((d,i)=>Math.abs(d-meters)<=0.01?i:-1).filter(i=>i>=0)
  if(ix.length!==1)return null
  const i=ix[0],id=p.activity_id[i],a=ids.get(id),seconds=p.values[i]
  if(!a||!validDay(day(a.start_date_local))||day(a.start_date_local)<w.start||day(a.start_date_local)>w.end||num(a.distance,meters-0.01,500000)===null||!Number.isSafeInteger(seconds)||num(seconds,meters/12,meters/0.4)===null)return null
  return seconds
 }
 return {start:windows[1].start,asOf,points:paceDistances.map(meters=>({meters,recent:point(curves[0],meters),previous:point(curves[1],meters)}))}
}
