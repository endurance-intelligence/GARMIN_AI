import {templateHistory,templateAssignmentIdentity} from '../../../src/lib/workoutTemplateHistory.mjs'
// Only called by the existing project-bound, verified-owner archive route.
// Bounded and paged reads of existing rows; no cross-project calls or writes.
const assignmentFields='activity_id,training_date,source_kind,source_id,source_revision,title,target_snapshot,updated_at'
const planFields='id,training_date,sport,state,revision,archive_workout_id,library_source_id,archive_group,archive_snapshot'
const memberFields='group_id,activity_id,training_date'
const activityFields='activity_id,start_time_local,sport_type,distance_m,duration_s,average_heart_rate,rpe_raw,feeling_raw'
const fitFields='activity_id,fit_status,fit_quality,fit_laps,fit_sessions'
const uuid=(x:unknown)=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)
const ids=(rows:any[],field:string)=>[...new Set<string>(rows.map(x=>String(x[field])))]
async function pages(make:()=>any,order:string,secondary?:string){
 const all:any[]=[]
 for(let offset=0;offset<2000;offset+=100){
  let q=make().order(order);if(secondary)q=q.order(secondary)
  const {data,error}=await q.range(offset,offset+99)
  if(error||!Array.isArray(data))throw Error('history read failed')
  all.push(...data)
  if(data.length<100)return all
 }
 throw Error('history exceeds safe query limit')
}
async function batches(values:string[],make:(batch:string[])=>any,order:string,secondary?:string){
 const all:any[]=[]
 for(let i=0;i<values.length;i+=100)all.push(...await pages(()=>make(values.slice(i,i+100)),order,secondary))
 if(all.length>=2000)throw Error('history exceeds safe query limit')
 return all
}
function unique(rows:any[],field:string){
 const map=new Map<string,any>()
 for(const row of rows){
  const k=String(row[field]),old=map.get(k)
  if(old&&JSON.stringify(old)!==JSON.stringify(row))throw Error('history changed during read')
  map.set(k,row)
 }
 return [...map.values()]
}
export async function readWorkoutTemplateHistory(db:any,userId:string,kind:'source'|'archive',id:string,now=new Date()){
 if(!uuid(id)||!uuid(userId)||!['source','archive'].includes(kind))throw Error('invalid history identity')
 const t=await (kind==='source'?db.from('garmin_orc_source').select('id,source_sha256'):db.from('garmin_workout_archive').select('id,source_image_sha256')).eq('id',id).maybeSingle()
 if(t.error)throw Error('template read failed')
 if(!t.data)return null
 const template={kind,id,hash:kind==='source'?t.data.source_sha256:t.data.source_image_sha256}
 const ownerAssignments=()=>db.from('garmin_session_assignments').select(assignmentFields).eq('user_id',userId)
 const [plans,direct,snapshots]=await Promise.all([
  pages(()=>db.from('garmin_training_plan').select(planFields).eq(kind==='source'?'library_source_id':'archive_workout_id',id),'id'),
  pages(()=>ownerAssignments().eq('source_kind',kind==='source'?'library':'archive').eq('source_id',id),'activity_id'),
  pages(()=>ownerAssignments().eq('source_kind','plan').eq('target_snapshot->libraryOrigin->>id',id),'activity_id')
 ])
 const legacy=await batches(ids(plans,'id'),batch=>ownerAssignments().eq('source_kind','plan').in('source_id',batch),'activity_id')
 const candidates=unique([...direct,...snapshots,...legacy],'activity_id').filter(a=>templateAssignmentIdentity(a,template,plans))
 const initialIds=ids(candidates,'activity_id')
 const ownerMembers=()=>db.from('garmin_logical_training_members').select(memberFields).eq('user_id',userId)
 const linked=await batches(initialIds,batch=>ownerMembers().in('activity_id',batch),'activity_id','group_id')
 const members=await batches(ids(linked,'group_id'),batch=>ownerMembers().in('group_id',batch),'activity_id','group_id')
 const activityIds=[...new Set([...initialIds,...ids(members,'activity_id')])]
 const [assignments,activities,details]=await Promise.all([
  batches(activityIds,batch=>ownerAssignments().in('activity_id',batch),'activity_id'),
  batches(activityIds,batch=>db.from('garmin_activities').select(activityFields).in('activity_id',batch),'activity_id'),
  batches(activityIds,batch=>db.from('garmin_activity_details').select(fitFields).in('activity_id',batch),'activity_id')
 ])
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
 return templateHistory({template,plans,assignments,activities,details,members,today})
}
