/** A link is a presentation/decision identity, not a second plan, attendance
 * write, medical clearance or proof of completed training. Owner-local inputs. */
const list=x=>Array.isArray(x)?x:[]
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const live=p=>['draft','pending','confirmed'].includes(p?.state)
const track=o=>o?.enabled===true&&o.sport==='running'&&typeof o.code==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(o.code)&&(/^orc-track(?:-|$)/i.test(o.code)||/^orc\s+track$/i.test(String(o.title||'').trim()))
const timeOK=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)
const labelOK=s=>typeof s==='string'&&s.trim().length>=2&&s.trim().length<=100&&!/[\x00-\x1f\x7f]/.test(s)
const geoOK=(lat,lon)=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180
export const photoTrackSource=k=>['orc_reference','trainer_photo'].includes(k)
export function fixedTrackAppointment({date,options,choices,plans,ignorePlanId}={}){
 if(!dateOK(date)||list(plans).some(p=>live(p)&&p.training_date===date&&p.sport==='running'&&p.id!==ignorePlanId))return null
 const weekday=new Date(date+'T12:00:00Z').getUTCDay()||7
 const slots=list(options).filter(o=>track(o)&&o.weekday===weekday)
 if(slots.length!==1)return null
 const o=slots[0]
 if(list(choices).some(c=>c.training_date===date&&c.option_code===o.code&&c.choice==='skipped'))return null
 if(typeof o.start_time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(o.start_time)||!labelOK(o.location_label)||!geoOK(o.location_lat,o.location_lon))return null
 return {mode:'fixed',code:o.code,startTime:o.start_time.slice(0,5),location:o.location_label.trim(),latitude:o.location_lat,longitude:o.location_lon}
}
export function normalizeTrackAppointment(request,fixed=null){
 if(!request||typeof request!=='object'||Array.isArray(request))return null
 if(request.mode==='fixed')return fixed&&request.code===fixed.code&&request.startTime===fixed.startTime&&request.location===fixed.location?fixed:null
 if(request.mode==='custom'&&timeOK(request.startTime)&&labelOK(request.location))return {mode:'custom',startTime:request.startTime,location:request.location.trim()}
 return null
}
export function storedTrackAppointment(snapshot){
 const a=snapshot?.trainingAppointment
 if(a?.mode==='fixed'&&typeof a.code==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(a.code)&&timeOK(a.startTime)&&labelOK(a.location)&&geoOK(a.latitude,a.longitude))return {mode:'fixed',code:a.code,startTime:a.startTime,location:a.location.trim(),latitude:a.latitude,longitude:a.longitude}
 return a?.mode==='custom'?normalizeTrackAppointment(a):null
}
export function trackAppointmentRequest(fixed,time,location){
 return fixed?{mode:'fixed',code:fixed.code,startTime:fixed.startTime,location:fixed.location}:normalizeTrackAppointment({mode:'custom',startTime:time,location})
}
export function isArchiveTrainingPlan(plan){
 const origin=plan?.archive_snapshot?.libraryOrigin
 const source=origin?.kind==='source'&&typeof origin.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(origin.id)&&/^[a-f0-9]{64}$/.test(origin.hash||'')&&origin.sourceKind==='orc_reference'
 return !!plan?.archive_snapshot&&!!(plan.archive_workout_id||source)&&plan.archive_snapshot.sourceKind!=='coach'
}
export function resolveTrackPlanLink({date,plans,options,choices,archive}={}){
 if(!dateOK(date))return null
 const runs=list(plans).filter(p=>live(p)&&p.training_date===date&&p.sport==='running')
 if(runs.length!==1)return null
 const plan=runs[0],s=plan.archive_snapshot
 if(typeof plan.id!=='string'||!Number.isSafeInteger(plan.revision)||plan.revision<1||s?.sourceKind==='coach'||!s?.group?.name||!Array.isArray(s.group.steps)||!s.group.steps.length||!isArchiveTrainingPlan(plan))return null
 const original=list(archive).find(a=>a.id===plan.archive_workout_id)
 const stored=storedTrackAppointment(s)
 if(stored?.mode==='custom'||(!stored&&!photoTrackSource(original?.source_kind)))return null
 if(!stored&&(s.startTime||s.location||s.trainingLocation||s.trainingAppointment))return null
 const fixed=fixedTrackAppointment({date,options,choices,plans,ignorePlanId:plan.id})
 if(!fixed||stored&&JSON.stringify(stored)!==JSON.stringify(fixed))return null
 const slot=list(options).find(o=>o.code===fixed.code)
 return {date,planId:plan.id,revision:plan.revision,code:fixed.code,title:slot.title,group:s.group.name,startTime:fixed.startTime,location:fixed.location,latitude:fixed.latitude,longitude:fixed.longitude}
}
export function trackLinksForSnapshot(snapshot,plans){
 if(!snapshot)return []
 const source=list(snapshot.plans?.entries),options=snapshot.options?.options,choices=snapshot.options?.choices,archive=snapshot.life?.workoutArchive
 const links=[...new Set(source.map(p=>p.training_date))].flatMap(date=>{const link=resolveTrackPlanLink({date,plans:source,options,choices,archive});return link?[link]:[]})
 // A separately fetched calendar revision must match the verified snapshot.
 return links.filter(l=>list(plans).some(p=>p.id===l.planId&&p.training_date===l.date&&p.revision===l.revision&&live(p))&&list(plans).filter(p=>live(p)&&p.training_date===l.date&&p.sport==='running').length===1)
}
