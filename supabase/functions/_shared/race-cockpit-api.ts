import {cockpitFingerprint,validCockpitRequest} from '../../../src/lib/raceCockpitSync.mjs'
const reply=(status:number,body:unknown,headers:Record<string,string>)=>new Response(JSON.stringify(body),{status,headers})
const checked=(result:any)=>{if(result.error)throw Error('private cockpit read failed');return result.data}
export async function raceCockpitApi(db:any,ownerId:string,input:any,headers:Record<string,string>){
 if(!validCockpitRequest(input))return reply(422,{error:'Ungültiger Rennstand oder fehlende Bestätigung.'},headers)
 const {targetGoalId,raceDate,raceName}=input
 const goal=targetGoalId==='primary'?
  checked(await db.from('garmin_coach_goals').select('race_date,race_name').eq('user_id',ownerId).maybeSingle()):
  checked(await db.from('garmin_coach_secondary_goals').select('race_date,race_name').eq('user_id',ownerId).eq('id',targetGoalId).maybeSingle())
 if(!goal||goal.race_date!==raceDate||goal.race_name!==raceName)return reply(404,{error:'Rennziel nicht gefunden oder geändert.'},headers)
 const table=()=>db.from('garmin_race_cockpit')
 const row=()=>table().select('revision,snapshot').eq('user_id',ownerId).eq('race_date',raceDate).eq('race_name',raceName)
 const load=async()=>checked(await row().maybeSingle())
 const result=(stored:any)=>({revision:stored?.revision??null,snapshot:stored?.snapshot??null})
 const current=await load()
 if(input.action==='cockpit_read')return reply(200,{...result(current),raceDate,raceName},headers)
 if(input.expectedRevision!==(current?.revision??null))return reply(409,{error:'Rennstand auf einem anderen Gerät geändert. Bitte vergleichen.'},headers)
 const value={snapshot:input.snapshot,goal_id:targetGoalId,revision:crypto.randomUUID(),updated_at:new Date().toISOString()}
 const write=current?
  await table().update(value).eq('user_id',ownerId).eq('race_date',raceDate).eq('race_name',raceName).eq('revision',current.revision).select('revision'):
  await table().insert({...value,user_id:ownerId,race_date:raceDate,race_name:raceName}).select('revision')
 if(write.error||write.data?.length!==1||write.data[0].revision!==value.revision)return reply(409,{error:'Rennstand nicht eindeutig gespeichert. Bitte vergleichen.'},headers)
 const verified=await load()
 if(verified?.revision!==value.revision||cockpitFingerprint(verified.snapshot)!==cockpitFingerprint(input.snapshot))return reply(409,{error:'Rennstand nach dem Schreiben nicht eindeutig bestätigt. Bitte vergleichen.'},headers)
 return reply(200,{...result(verified),raceDate,raceName,saved:true},headers)
}
