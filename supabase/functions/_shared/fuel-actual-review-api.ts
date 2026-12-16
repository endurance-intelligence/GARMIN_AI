import {actualFuelFingerprint,validActualFuelRequest} from '../../../src/lib/racePortions.mjs'
const reply=(status:number,body:unknown,headers:Record<string,string>)=>new Response(JSON.stringify(body),{status,headers})
const checked=(result:any)=>{if(result.error)throw Error('private fuel review read failed');return result.data}
const running=['running','track_running','trail_running','treadmill_running','ultra_run']
export async function fuelActualReviewApi(req:Request,db:any,userId:string,id:string|null,headers:Record<string,string>){
 if(!id)return reply(400,{error:'Aktivität auswählen.'},headers)
 const a=checked(await db.from('garmin_activities').select('activity_id,sport_type').eq('activity_id',id).maybeSingle())
 if(!a||!running.includes(a.sport_type))return reply(404,{error:'Lauf nicht gefunden.'},headers)
 const table=()=>db.from('garmin_fuel_actual_review')
 const row=()=>table().select('revision,entries').eq('user_id',userId).eq('activity_id',id)
 const load=async()=>checked(await row().maybeSingle())
 const membership=checked(await db.from('garmin_logical_training_members').select('group_id').eq('user_id',userId).eq('activity_id',id).maybeSingle())
 const members=membership?checked(await db.from('garmin_logical_training_members').select('activity_id').eq('user_id',userId).eq('group_id',membership.group_id).limit(81)):null
 if(members&&(!Array.isArray(members)||members.length>80||!members.some((m:any)=>String(m.activity_id)===id)))return reply(409,{error:'Aufzeichnungsgruppe nicht eindeutig.'},headers)
 // Logs always apply to individual original recordings. We never multiply a
 // group total into the members or implicitly merge two athlete annotations.
 const read=(stored:any)=>({activityId:id,revision:stored?.revision??null,entries:stored?.entries??[],recordingCount:members?.length??1,actualOnly:true})
 const current=await load()
 if(req.method==='GET')return reply(200,read(current),headers)
 const raw=await req.text()
 if(raw.length>260000||new TextEncoder().encode(raw).length>260000)return reply(413,{error:'Verpflegungsangaben zu groß.'},headers)
 let body:any;try{body=JSON.parse(raw)}catch{return reply(400,{error:'Ungültige Anfrage.'},headers)}
 if(!validActualFuelRequest(body))return reply(422,{error:'Tatsächlich konsumierte Portionen ausdrücklich bestätigen und Eingaben prüfen.'},headers)
 if(body.expectedRevision!==(current?.revision??null))return reply(409,{error:'Verpflegungsangabe inzwischen geändert. Bitte neu laden.'},headers)
 if(!current&&!body.entries.length)return reply(200,{...read(null),saved:true},headers)
 const value={entries:body.entries,revision:crypto.randomUUID(),updated_at:new Date().toISOString()}
 const write=current?
  await table().update(value).eq('user_id',userId).eq('activity_id',id).eq('revision',current.revision).select('revision'):
  await table().insert({...value,user_id:userId,activity_id:id}).select('revision')
 if(write.error||write.data?.length!==1||write.data[0].revision!==value.revision)return reply(409,{error:'Speichern nicht bestätigt. Bitte neu laden.'},headers)
 const verified=await load()
 if(verified?.revision!==value.revision||actualFuelFingerprint(verified.entries)!==actualFuelFingerprint(body.entries))return reply(409,{error:'Gespeicherte Angabe wurde nicht eindeutig bestätigt. Bitte neu laden.'},headers)
 return reply(200,{...read(verified),saved:true},headers)
}
