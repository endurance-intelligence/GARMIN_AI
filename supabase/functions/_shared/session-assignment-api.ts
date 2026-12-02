import {resolveAssignmentSnapshot,validAssignmentSelection} from '../../../src/lib/sessionAssignment.mjs'
import {validateTrainerWorkout} from './workout-archive-schema.mjs'
const fields='activity_id,training_date,source_kind,source_id,source_revision,title,target_snapshot,updated_at'
const running=['running','track_running','trail_running','treadmill_running','ultra_run']
type DB=any
const reply=(status:number,body:unknown,headers:Record<string,string>)=>new Response(JSON.stringify(body),{status,headers})
function checked(r:any){if(r.error)throw Error('assignment database read failed');return r.data}
export async function sessionAssignmentApi(req:Request,db:DB,userId:string,id:string|null,headers:Record<string,string>){
 if(!id)return reply(400,{error:'Aktivität auswählen.'},headers)
 const a=checked(await db.from('garmin_activities').select('activity_id,start_time_local,sport_type,duration_s,distance_m,average_heart_rate,rpe_raw').eq('activity_id',id).maybeSingle())
 if(!a||!running.includes(a.sport_type))return reply(404,{error:'Lauf nicht gefunden.'},headers)
 const activity={id:String(a.activity_id),date:String(a.start_time_local),sport:a.sport_type,durationS:a.duration_s,distanceM:a.distance_m,avgHr:a.average_heart_rate,rpeRaw:a.rpe_raw}
 const date=activity.date.slice(0,10)
 const table=()=>db.from('garmin_session_assignments')
 const read=async()=>checked(await table().select(fields).eq('user_id',userId).eq('training_date',date).order('activity_id').limit(200))
 if(req.method==='GET'){
  const [assignments,plans,archive,library]=await Promise.all([
   read(),
   db.from('garmin_training_plan').select('id,title,revision,training_date,sport,state,archive_snapshot').eq('training_date',date).eq('sport','running').in('state',['draft','pending','confirmed']).limit(100).then(checked),
   db.from('garmin_workout_archive').select('id,title,workout').order('created_at',{ascending:false}).limit(250).then(checked),
   db.from('garmin_orc_source').select('id,title,source_entry,review_required').order('source_number').limit(250).then(checked)
  ])
  const options=[
   ...plans.filter((p:any)=>p.archive_snapshot?.group?.steps?.length&&!assignments.some((x:any)=>x.source_kind==='plan'&&x.source_id===p.id&&x.activity_id!==id)).map((p:any)=>({source:'plan',id:p.id,title:p.title,revision:p.revision,groups:[p.archive_snapshot.group],warmup:p.archive_snapshot.warmup,cooldown:p.archive_snapshot.cooldown})),
   ...archive.flatMap((p:any)=>{const w=validateTrainerWorkout(p.workout);return w?[{source:'archive',id:p.id,title:p.title,groups:w.groups,warmup:w.warmup,cooldown:w.cooldown}]:[]}),
   ...library.flatMap((p:any)=>{const w=validateTrainerWorkout(p.source_entry?.workout);return w?[{source:'library',id:p.id,title:p.title,groups:w.groups,warmup:w.warmup,cooldown:w.cooldown,reviewRequired:p.review_required}]:[]})
  ]
  return reply(200,{assignments,options,activity},headers)
 }
 const raw=await req.text()
 if(raw.length>4096)return reply(413,{error:'Auswahl zu groß.'},headers)
 let body:any;try{body=JSON.parse(raw)}catch{return reply(400,{error:'Ungültige Anfrage.'},headers)}
 if(body.confirm!==true)return reply(422,{error:'Auswahl ausdrücklich bestätigen.'},headers)
 const current=checked(await table().select(fields).eq('user_id',userId).eq('activity_id',id).maybeSingle())
 if(body.expectedUpdatedAt!==(current?.updated_at??null))return reply(409,{error:'Zuordnung inzwischen geändert. Bitte neu laden.'},headers)
 if(body.action==='remove'){
  if(current){const r=await table().delete().eq('user_id',userId).eq('activity_id',id).eq('updated_at',current.updated_at).select('activity_id');if(r.error||r.data?.length!==1)return reply(409,{error:'Aufhebung nicht bestätigt. Bitte neu laden.'},headers)}
 }else if(body.action==='assign'&&validAssignmentSelection(body.selection)){
  const s=body.selection
  const source=checked(await (s.source==='plan'?db.from('garmin_training_plan').select('id,title,training_date,sport,state,revision,archive_snapshot'):s.source==='archive'?db.from('garmin_workout_archive').select('id,title,workout'):db.from('garmin_orc_source').select('id,title,source_entry,review_required')).eq('id',s.sourceId).maybeSingle())
  if(!source)return reply(404,{error:'Sollvorgabe nicht gefunden.'},headers)
  if(s.source==='archive'){source.workout=validateTrainerWorkout(source.workout)}
  if(s.source==='library'){source.source_entry={workout:validateTrainerWorkout(source.source_entry?.workout)}}
  let assignment;try{assignment=resolveAssignmentSnapshot(s,source,activity)}catch(e){return reply(422,{error:e instanceof Error?e.message:'Sollvorgabe ungültig.'},headers)}
  const row={...assignment,user_id:userId,updated_at:new Date().toISOString()}
  const r=current?await table().update(row).eq('user_id',userId).eq('activity_id',id).eq('updated_at',current.updated_at).select('activity_id'):await table().insert(row).select('activity_id')
  if(r.error?.code==='23505')return reply(409,{error:'Plan bereits einem anderen Lauf zugeordnet oder Auswahl inzwischen geändert.'},headers)
  if(r.error||r.data?.length!==1)return reply(409,{error:'Zuordnung nicht bestätigt. Bitte neu laden.'},headers)
 }else return reply(422,{error:'Ungültige Auswahl.'},headers)
 return reply(200,{saved:true,assignments:await read(),workoutsChanged:false},headers)
}
