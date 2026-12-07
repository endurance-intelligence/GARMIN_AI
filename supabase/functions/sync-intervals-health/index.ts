/** Independently scheduled owner-scoped Intervals wellness GET-only.
 * No Garmin token dependency. No private values or credentials in replies/logs.
 */
import {createClient} from 'npm:@supabase/supabase-js@2'
import {berlinHealthWindow} from '../../../src/lib/healthIngestionCoverage.mjs'
import {normalizeIntervalsWellness,intervalsRetrySeconds,intervalsExtendedCoverage} from '../../../src/lib/intervalsHealth.mjs'
const project=Deno.env.get('SUPABASE_URL')||''
const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
function adminKey(){
 try{const x=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');if(typeof x.default==='string'&&x.default)return x.default}catch{/* legacy */}
 return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||''
}
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
Deno.serve(async req=>{
 if(req.headers.has('origin'))return reply(403,{error:'No browser access'})
 if(req.method!=='POST')return reply(405,{error:'Method not allowed'})
 const token=req.headers.get('x-garmin-sync-secret')||''
 if(!/^[a-f0-9]{64}$/.test(token))return reply(401,{error:'Unauthorized'})
 if(!project||!owner||!adminKey())return reply(503,{error:'Wellness worker configuration incomplete'})
 const db=createClient(project,adminKey(),{auth:{autoRefreshToken:false,persistSession:false}})
 const auth=await db.rpc('garmin_verify_cron_token',{p_token:token})
 if(auth.error)return reply(503,{error:'Scheduler authorization unavailable'})
 if(auth.data!==true)return reply(401,{error:'Unauthorized'})
 const claim=await db.rpc('garmin_intervals_health_claim')
 if(claim.error)return reply(503,{error:'Wellness gate unavailable'})
 if(claim.data!==true)return reply(200,{ok:false,deferred:true})
 let category='wellness-unavailable'
 try{
  // Exactly one connected account, and the same confirmed owner as the app.
  const {data:connections,error}=await db.from('garmin_intervals_connection').select('user_id').limit(2)
  if(error||!connections||connections.length!==1){category='owner-connection-unavailable';throw Error(category)}
  const uid=connections[0].user_id
  const user=await db.auth.admin.getUserById(uid)
  if(user.error||!user.data.user?.email_confirmed_at||user.data.user.email?.trim().toLowerCase()!==owner){category='owner-connection-unavailable';throw Error(category)}
  const secret=await db.rpc('garmin_intervals_key_get',{p_user_id:uid})
  if(secret.error||typeof secret.data!=='string'||!secret.data){category='secure-credential-unavailable';throw Error(category)}
  const observed=new Date(),{start,end}=berlinHealthWindow(observed,15)
  const response=await fetch('https://intervals.icu/api/v1/athlete/0/wellness?'+new URLSearchParams({oldest:start,newest:end}),{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{Authorization:'Basic '+btoa('API_KEY:'+secret.data),Accept:'application/json'}})
  if(!response.ok){
   category='Intervals HTTP '+response.status
   if(response.status===429||response.status>=500){const gate=await db.rpc('garmin_intervals_health_backoff',{p_seconds:intervalsRetrySeconds(response.headers.get('retry-after'))});if(gate.error||gate.data!==true)category='wellness-backoff-unconfirmed'}
   throw Error(category)
  }
  const payload=await response.json()
  const incoming=normalizeIntervalsWellness(payload,start,end)
  if(!incoming.length){category='no-usable-wellness';throw Error(category)}
  // Recheck connection after network call, fail closed if disconnected/rotated.
  const connection=await db.from('garmin_intervals_connection').select('user_id').eq('user_id',uid).maybeSingle()
  const current=await db.rpc('garmin_intervals_key_get',{p_user_id:uid})
  if(connection.error||!connection.data||current.error||current.data!==secret.data){category='connection-changed';throw Error(category)}
  const stored=await db.rpc('garmin_merge_health_sources',{p_source:'intervals',p_days:incoming,p_observed_at:observed.toISOString()})
  if(stored.error||stored.data?.saved!==true){category='wellness-save-unconfirmed';throw Error(category)}
  const extended=intervalsExtendedCoverage(incoming,end)
  // Fixed allowlisted presence flags only, no raw provider fields or values.
  const log=await db.from('garmin_sync_runs').insert({source:'intervals-health',result:'success',activity_count:0,message:'wellness-read; extended-v1; '+Object.entries(extended).map(([field,present])=>field+'='+Number(present)).join(','),finished_at:new Date().toISOString()})
  if(log.error)return reply(503,{ok:false,error:'Wellness logging unconfirmed'})
  return reply(200,{ok:true,source:'Intervals.icu',updatedDays:stored.data.updatedDays,morningSaved:stored.data.morningSaved,extendedCoverage:extended})
 }catch{
  await db.from('garmin_sync_runs').insert({source:'intervals-health',result:'error',activity_count:0,message:category,finished_at:new Date().toISOString()})
  return reply(503,{ok:false,error:category})
 }
})
