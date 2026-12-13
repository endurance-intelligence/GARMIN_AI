import {logicalRecordingFromFit,logicalTraining,resolveLogicalTrainings,suggestLogicalFromFit,logicalFitSections,logicalPlanAlignment} from '../../../src/lib/logicalTraining.mjs'
const running=['running','track_running','trail_running','treadmill_running','ultra_run']
const validId=(x:unknown)=>typeof x==='string'&&/^\d{5,20}$/.test(x)
const uuid=(x:unknown)=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x)
const validMembers=(x:unknown):x is string[]=>Array.isArray(x)&&(x.length===0||x.length>=2&&x.length<=8)&&x.every(validId)&&new Set(x).size===x.length
const checked=(r:any,max?:number)=>{if(r.error||max!==undefined&&(!Array.isArray(r.data)||r.data.length>=max))throw Error('Logical training evidence incomplete');return r.data}
const reply=(status:number,body:unknown,headers:Record<string,string>)=>new Response(JSON.stringify(body),{status,headers})
// Called only after the parent route verified the confirmed owner and exact project.
// No Garmin/Intervals calls. Every membership read/write is owner scoped.
export async function logicalTrainingApi(req:Request,db:any,userId:string,id:string|null,headers:Record<string,string>){
 if(!id)return reply(400,{error:'Aktivität auswählen.'},headers)
 const selected=checked(await db.from('garmin_activities').select('activity_id,start_time_local,sport_type').eq('activity_id',id).maybeSingle())
 if(!selected||!running.includes(selected.sport_type))return reply(404,{error:'Lauf nicht gefunden.'},headers)
 const date=String(selected.start_time_local).slice(0,10)
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return reply(422,{error:'Trainingstag nicht eindeutig.'},headers)
 const nextDay=new Date(Date.parse(date+'T12:00:00Z')+86400000).toISOString().slice(0,10)
 const rows=checked(await db.from('garmin_activities').select('activity_id,activity_name,start_time_local,sport_type,distance_m,duration_s,average_heart_rate').in('sport_type',running).gte('start_time_local',date).lt('start_time_local',nextDay).order('start_time_local').limit(81),81)
 // Text timestamps may use a space rather than T; filter exact local date defensively.
 const activities=rows.filter((a:any)=>String(a.start_time_local).slice(0,10)===date)
 if(!activities.some((a:any)=>String(a.activity_id)===id))return reply(409,{error:'Aktivitätsliste nicht vollständig.'},headers)
 const details=checked(await db.from('garmin_activity_details').select('activity_id,fit_status,fit_quality,fit_sessions,fit_laps').in('activity_id',activities.map((a:any)=>a.activity_id)))
 const byId=new Map(details.map((d:any)=>[String(d.activity_id),d]))
 const recordings=activities.flatMap((a:any)=>{const r=logicalRecordingFromFit(a,byId.get(String(a.activity_id)));return r?[r]:[]})
 const memberships=checked(await db.from('garmin_logical_training_members').select('group_id,activity_id').eq('user_id',userId).eq('training_date',date).order('activity_id').limit(81),81)
 const byGroup=new Map<string,string[]>()
 for(const m of memberships){if(!byGroup.has(m.group_id))byGroup.set(m.group_id,[]);byGroup.get(m.group_id)!.push(String(m.activity_id))}
 const confirmed=[...byGroup].map(([groupId,memberIds])=>({id:groupId,memberIds}))
 const resolve=()=>resolveLogicalTrainings(recordings,confirmed)
 if(req.method==='GET'){
  const resolved=resolve()
  const assignments=checked(await db.from('garmin_session_assignments').select('activity_id,training_date,source_kind,source_id,source_revision,title,target_snapshot').eq('user_id',userId).in('activity_id',activities.map((a:any)=>a.activity_id)).order('activity_id').limit(200),200)
  return reply(200,{day:date,activities:activities.map((a:any)=>({id:String(a.activity_id),name:a.activity_name,date:a.start_time_local,sport:a.sport_type,distanceM:a.distance_m,durationS:a.duration_s,fitVerified:recordings.some((r:any)=>r.id===String(a.activity_id))})),confirmed,groups:resolved.groups.map((g:any)=>{const fitSections=logicalFitSections(g,details);return {...g,fitSections,planAlignment:logicalPlanAlignment(g,fitSections,assignments)}}),conflicts:resolved.conflicts,suggestions:suggestLogicalFromFit(recordings,details,assignments,memberships.map((m:any)=>String(m.activity_id))),readOnly:true},headers)
 }
 const raw=await req.text()
 if(raw.length>4096)return reply(413,{error:'Auswahl zu groß.'},headers)
 let body:any;try{body=JSON.parse(raw)}catch{return reply(400,{error:'Ungültige Anfrage.'},headers)}
 if(body?.action!=='replace'||body.confirm!==true||!uuid(body.groupId)||!validMembers(body.expectedMembers)||!validMembers(body.memberIds)||!body.expectedMembers.includes(id)&&!body.memberIds.includes(id))return reply(422,{error:'Aktivitäten ausdrücklich auswählen und bestätigen.'},headers)
 const current=byGroup.get(body.groupId)||[]
 const equal=(a:string[],b:string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort())
 if(!equal(current,body.expectedMembers)&&!equal(current,body.memberIds))return reply(409,{error:'Zuordnung inzwischen geändert. Bitte neu laden.'},headers)
 if(body.memberIds.length){
  const aggregate=logicalTraining(recordings,body.memberIds)
  if(aggregate.status!=='ready')return reply(422,{error:aggregate.reason},headers)
  if(body.memberIds.some((member:string)=>memberships.some((m:any)=>m.activity_id===member&&m.group_id!==body.groupId)))return reply(409,{error:'Aktivität bereits einem anderen Training zugeordnet.'},headers)
 }
 const result=await db.rpc('garmin_replace_logical_training',{p_user:userId,p_group:body.groupId,p_expected_members:body.expectedMembers,p_members:body.memberIds,p_date:date})
 if(result.error)return reply(503,{error:'Verknüpfung nicht bestätigt. Bitte neu laden.'},headers)
 if(result.data?.saved!==true||result.data.groupId!==body.groupId||!Array.isArray(result.data.memberIds)||!equal(result.data.memberIds,body.memberIds))return reply(409,{error:'Verknüpfung geändert oder nicht bestätigt. Bitte neu laden.'},headers)
 return reply(200,{saved:true,groupId:body.groupId,memberIds:result.data.memberIds,garminChanged:false,intervalsChanged:false},headers)
}
