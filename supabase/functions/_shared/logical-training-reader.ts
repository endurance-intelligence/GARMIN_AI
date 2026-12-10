import {logicalRecordingFromFit,resolveLogicalTrainings} from '../../../src/lib/logicalTraining.mjs'
// Called exclusively by existing owner-authenticated routes. Read only the
// requested range and linked FIT session summaries. No raw tracks or health
// credentials are returned. Invalid/missing groups never remove originals.
export async function readLogicalTrainingGroups(db:any,userId:string,activities:any[],start:string,end:string){
 const {data:members,error}=await db.from('garmin_logical_training_members').select('group_id,activity_id,training_date').eq('user_id',userId).gte('training_date',start).lt('training_date',end).order('activity_id').limit(1001)
 if(error||!Array.isArray(members)||members.length>=1001)throw Error('Logical training membership unavailable')
 if(!members.length)return {groups:[],conflicts:[]}
 const byGroup=new Map<string,string[]>()
 for(const m of members){if(!byGroup.has(m.group_id))byGroup.set(m.group_id,[]);byGroup.get(m.group_id)!.push(String(m.activity_id))}
 const ids=[...new Set<string>(members.map((m:any)=>String(m.activity_id)))]
 const chunks:string[][]=[]
 for(let i=0;i<ids.length;i+=100)chunks.push(ids.slice(i,i+100))
 const details=(await Promise.all(chunks.map(async batch=>{
  const {data,error}=await db.from('garmin_activity_details').select('activity_id,fit_status,fit_quality,fit_sessions').in('activity_id',batch)
  if(error||!Array.isArray(data))throw Error('Logical training FIT evidence unavailable')
  return data
 }))).flat()
 const byId=new Map(details.map((d:any)=>[String(d.activity_id),d]))
 const linked=new Set(ids)
 const recordings=activities.filter(a=>linked.has(String(a.activity_id))).flatMap(a=>{const r=logicalRecordingFromFit(a,byId.get(String(a.activity_id)));return r?[r]:[]})
 const resolved=resolveLogicalTrainings(recordings,[...byGroup].map(([id,memberIds])=>({id,memberIds})))
 // Use a compact projection contract; only the private history UI needs it.
 return {groups:resolved.groups.map((g:any)=>({status:g.status,groupId:g.groupId,memberIds:g.memberIds,day:g.day,distanceM:g.distanceM,timerS:g.timerS})),conflicts:resolved.conflicts}
}
