/** A link is a presentation/decision identity, not a second plan, attendance
 * write, medical clearance or proof of completed training. Owner-local inputs. */
const list=x=>Array.isArray(x)?x:[]
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const live=p=>['draft','pending','confirmed'].includes(p?.state)
const track=o=>o?.enabled===true&&o.sport==='running'&&typeof o.code==='string'&&(/^orc-track(?:-|$)/i.test(o.code)||/^orc\s+track$/i.test(String(o.title||'').trim()))
export function resolveTrackPlanLink({date,plans,options,choices,archive}={}){
 if(!dateOK(date))return null
 const runs=list(plans).filter(p=>live(p)&&p.training_date===date&&p.sport==='running')
 if(runs.length!==1)return null
 const plan=runs[0],s=plan.archive_snapshot
 if(typeof plan.id!=='string'||!Number.isSafeInteger(plan.revision)||plan.revision<1||s?.sourceKind==='coach'||!s?.group?.name||!Array.isArray(s.group.steps)||!s.group.steps.length||!plan.archive_workout_id)return null
 const original=list(archive).find(a=>a.id===plan.archive_workout_id)
 if(!original||!['orc_reference','trainer_photo'].includes(original.source_kind))return null
 // Explicit individual time/location take precedence over a recurring default.
 if(s.startTime||s.location||s.trainingLocation)return null
 const weekday=new Date(date+'T12:00:00Z').getUTCDay()||7
 const slots=list(options).filter(o=>track(o)&&o.weekday===weekday)
 if(slots.length!==1)return null
 const slot=slots[0]
 if(list(choices).some(c=>c.training_date===date&&c.option_code===slot.code&&c.choice==='skipped'))return null
 if(typeof slot.start_time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(slot.start_time)||typeof slot.location_label!=='string'||!slot.location_label.trim()||!Number.isFinite(slot.location_lat)||Math.abs(slot.location_lat)>90||!Number.isFinite(slot.location_lon)||Math.abs(slot.location_lon)>180)return null
 return {date,planId:plan.id,revision:plan.revision,code:slot.code,title:slot.title,group:s.group.name,startTime:slot.start_time.slice(0,5),location:slot.location_label,latitude:slot.location_lat,longitude:slot.location_lon}
}
export function trackLinksForSnapshot(snapshot,plans){
 if(!snapshot)return []
 const source=list(snapshot.plans?.entries),options=snapshot.options?.options,choices=snapshot.options?.choices,archive=snapshot.life?.workoutArchive
 const links=[...new Set(source.map(p=>p.training_date))].flatMap(date=>{const link=resolveTrackPlanLink({date,plans:source,options,choices,archive});return link?[link]:[]})
 // A separately fetched calendar revision must match the verified snapshot.
 return links.filter(l=>list(plans).some(p=>p.id===l.planId&&p.training_date===l.date&&p.revision===l.revision&&live(p))&&list(plans).filter(p=>live(p)&&p.training_date===l.date&&p.sport==='running').length===1)
}
