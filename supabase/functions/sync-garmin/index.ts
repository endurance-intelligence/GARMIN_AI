/** GARMIN_AI v0.3.1 - scheduled Garmin -> Supabase ingestion.
 *  Garmin API key stays in Supabase Edge secrets; 256-bit scheduler token
 *  lives in encrypted Postgres Vault, verified through a service-role-only RPC.
 *  Neither token nor Garmin data is public. Garmin access is read-only.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createGarminPersonalClient, GarminPersonalDeferred } from '../_shared/garmin-personal-client.mjs'
import { inspectProspectiveTitles, readIntervalsTitleSnapshot } from '../_shared/activity-title-audit.mjs'
import { runTitlePilot, writeIntervalsTitle } from '../_shared/activity-title-write.mjs'
import { runAutomaticTitleSync, titleSyncWindow } from '../_shared/activity-title-sync.mjs'

type RecordLike = Record<string, unknown>
const GARMIN = 'https://personal.connectapi.garmin.com'
// Bounded rolling reconciliation: also refresh recent edited activities.
const LIMIT = 40

function asObject(value: unknown): RecordLike {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as RecordLike : {}
}
function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}
function json(data: unknown, status = 200, headers: Record<string,string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  })
}
function adminKey(): string {
  const modern = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (modern) {
    try {
      const map = JSON.parse(modern) as Record<string, string>
      if (map.default) return map.default
    } catch { /* Try legacy key below. */ }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  throw new Error('No server-side Supabase secret key available')
}
async function garminCall(fetcher: typeof fetch, path: string, type: 'ApiKey' | 'Bearer', secret: string, method = 'GET') {
  const response = await fetcher(GARMIN + path, {
    method,
    headers: { Authorization: `${type} ${secret}` },
    signal: AbortSignal.timeout(25000),
  })
  if (response.status === 429) throw new GarminPersonalDeferred(429)
  if (!response.ok) throw new Error(`Garmin ${path.includes("/personalapitoken-service/") ? "token" : path.includes("/activitylist-service/") ? "activities" : "detail"} HTTP ${response.status}`)
  return await response.text()
}
async function readActivities(api: Awaited<ReturnType<typeof createGarminPersonalClient>>) {
  const token = await api.getToken()
  const raw = JSON.parse(await garminCall(api.fetch,
    `/activitylist-service/activities/search/activities?start=0&limit=${LIMIT}`, 'Bearer', token
  )) as unknown
  const object = asObject(raw)
  const list = Array.isArray(raw) ? raw : (object.activities ?? object.activityList ?? object.data)
  if (!Array.isArray(list)) throw new Error('Unexpected Garmin activities response')
  const rows = list.map((value: unknown) => {
    const activity = asObject(value)
    const id = activity.activityId
    if (typeof id !== 'number' && typeof id !== 'string') return null
    if (!/^\d+$/.test(String(id))) return null
    return {
      activity_id: String(id),
      activity_name: asText(activity.activityName) ?? 'Aktivitaet',
      start_time_local: asText(activity.startTimeLocal),
      sport_type: asText(asObject(activity.activityType).typeKey) ?? asText(activity.sportType),
      distance_m: asNumber(activity.distance),
      duration_s: asNumber(activity.duration),
      average_heart_rate: asNumber(activity.averageHR ?? activity.averageHeartRate),
      rpe_raw: null as number | null,
      feeling_raw: null as number | null,
      raw_activity: activity,
      synced_at: new Date().toISOString(),
    }
  }).filter((row): row is NonNullable<typeof row> => row !== null)

  // Only read one activity detail per invocation. More activity details and health metrics
  // will be added as separate bounded synchronization jobs.
  if (rows.length) {
    try {
      const detail = JSON.parse(await garminCall(api.fetch,
        `/activity-service/activity/${rows[0].activity_id}`, 'Bearer', token
      )) as unknown
      const summary = asObject(asObject(detail).summaryDTO)
      rows[0].rpe_raw = asNumber(summary.directWorkoutRpe)
      rows[0].feeling_raw = asNumber(summary.directWorkoutFeel)
      rows[0].raw_activity = { ...rows[0].raw_activity, summaryDTO: summary }
    } catch { /* An unavailable detail must not prevent activity synchronization. */ }
  }
  return rows
}

/** Read-only phase of the title integration. No production writes or changes
 * to the Garmin ingestion, owner checks, workout publication or other instance.
 * The feature remains off without separately reviewed deployment configuration.
 */
function titleSyncPrimary(url:string){
  return url==='https://'+'eurgupsebxypjqvyizci'+'.supabase.co'
}
async function auditRecentActivityTitles(
  admin: ReturnType<typeof createClient>, url: string, scheduled: boolean, rows: RecordLike[]
) {
  if (!scheduled || !titleSyncPrimary(url) ||
      Deno.env.get('GARMIN_ACTIVITY_TITLE_AUDIT_ENABLED') !== 'true')
    return {state:'disabled'}
  const activationDay = Deno.env.get('GARMIN_ACTIVITY_TITLE_ACTIVATION_DAY') ?? ''
  const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
  if(!owner)return {state:'unavailable'}
  const parts=new Intl.DateTimeFormat('en-GB',{
    timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(new Date())
  const part=(type:string)=>parts.find(p=>p.type===type)?.value||''
  const today=part('year')+'-'+part('month')+'-'+part('day')
  return await inspectProspectiveTitles({
    enabled:true,scheduled,activationDay,today,rows,
    readIntervals:async({oldest,newest}:{oldest:string;newest:string})=>{
      const {data:connections,error:connectionError}=await admin.from('garmin_intervals_connection')
        .select('user_id').limit(2)
      if(connectionError||connections?.length!==1)throw Error('Title audit connection unavailable')
      const ownerId=connections[0].user_id
      const {data:{user},error:userError}=await admin.auth.admin.getUserById(ownerId)
      if(userError||!user?.email_confirmed_at||user.email?.trim().toLowerCase()!==owner)
        throw Error('Title audit owner not verified')
      const {data:secret,error:secretError}=await admin.rpc('garmin_intervals_key_get',{p_user_id:ownerId})
      if(secretError||typeof secret!=='string'||!secret)throw Error('Title audit connection unavailable')
      return readIntervalsTitleSnapshot({apiKey:secret,oldest,newest})
    }
  })
}

/** Optional one-shot approved pilot; no external write on ordinary/manual sync,
 * on Secondary, or without an unconsumed private admin request. */
async function pilotRecentActivityTitle(
  admin: ReturnType<typeof createClient>, url: string, scheduled: boolean, rows: RecordLike[]
) {
  // A new release must be separately authorized by a private, expiring,
  // connection-bound admin request. Browser/manual sync and Secondary cannot write.
  if(!scheduled || !titleSyncPrimary(url))return {state:'disabled'}
  const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
  if(!owner)return {state:'unavailable'}
  const {data:connections,error:connectionError}=await admin.from('garmin_intervals_connection').select('user_id,updated_at').limit(2)
  if(connectionError||connections?.length!==1)return {state:'unavailable'}
  const uid=connections[0].user_id,generation=connections[0].updated_at
  const {data:{user},error:userError}=await admin.auth.admin.getUserById(uid)
  if(userError||!user?.email_confirmed_at||user.email?.trim().toLowerCase()!==owner)return {state:'owner-unverified'}
  const {data:request,error:requestError}=await admin.from('garmin_activity_title_pilot')
    .select('enabled,intervals_id,requested_at,attempted_request_at,activation_day,connection_generation,expires_at')
    .eq('user_id',uid).maybeSingle()
  if(requestError)return {state:'unavailable'}
  if(!request||request.enabled!==true)return {state:'disabled'}
  if(request.requested_at===request.attempted_request_at)return {state:'idle'}
  if(request.connection_generation!==generation||!Number.isFinite(Date.parse(request.expires_at))||Date.parse(request.expires_at)<=Date.now()||Date.parse(request.requested_at)>Date.now())return {state:'authorization-required'}
  const {data:secret,error:secretError}=await admin.rpc('garmin_intervals_key_get',{p_user_id:uid})
  if(secretError||typeof secret!=='string'||!secret)return {state:'unavailable'}
  const verifyOwner=async()=>{
    const {data:connections,error}=await admin.from('garmin_intervals_connection').select('user_id,updated_at').limit(2)
    if(error||connections?.length!==1||connections[0].user_id!==uid||connections[0].updated_at!==generation)return false
    const authorization=await admin.from('garmin_activity_title_pilot').select('enabled,intervals_id,requested_at,connection_generation,expires_at').eq('user_id',uid).maybeSingle()
    const active=authorization.data
    if(authorization.error||active?.enabled!==true||active.intervals_id!==request.intervals_id||active.requested_at!==request.requested_at||active.connection_generation!==generation||active.expires_at!==request.expires_at||Date.parse(active.expires_at)<=Date.now())return false
    const {data:{user},error:userError}=await admin.auth.admin.getUserById(uid)
    if(userError||!user?.email_confirmed_at||user.email?.trim().toLowerCase()!==owner)return false
    const current=await admin.rpc('garmin_intervals_key_get',{p_user_id:uid})
    return !current.error&&current.data===secret
  }
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  return await runTitlePilot({enabled:true,scheduled,primary:true,activationDay:request.activation_day,today,rows,
    requestedId:request.intervals_id,autoSelect:request.intervals_id==='auto',verifyOwner,
    readIntervals:({oldest,newest}:{oldest:string;newest:string})=>readIntervalsTitleSnapshot({apiKey:secret,oldest,newest}),
    claim:async(proposal:{intervalsId:string})=>{
      const result=await admin.rpc('garmin_activity_title_pilot_claim',{p_user_id:uid,p_intervals_id:proposal.intervalsId,p_requested_at:request.requested_at})
      return !result.error&&result.data===true
    },
    write:(proposal:RecordLike)=>writeIntervalsTitle({apiKey:secret,proposal}),
    settle:async(state:string)=>{
      const result=await admin.from('garmin_activity_title_pilot').update({outcome:state,checked_at:new Date().toISOString()})
        .eq('user_id',uid).eq('attempted_request_at',request.requested_at).eq('requested_at',request.requested_at)
        .select('outcome').maybeSingle()
      if(result.error||result.data?.outcome!==state)throw Error('Title pilot state not confirmed')
    }
  })
}
/** The existing scheduled Garmin import is the only automatic entry point.
 * A separately recorded independent Strava pilot proof is required by the DB
 * lease and reservation. Historical names are rechecked with the same shared
 * official Garmin client and its existing request gate before a correction. */
async function syncActivityTitles(admin:ReturnType<typeof createClient>,url:string,scheduled:boolean,rows:RecordLike[],api:Awaited<ReturnType<typeof createGarminPersonalClient>>){
 if(!scheduled||!titleSyncPrimary(url))return {state:'disabled'}
 const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
 if(!owner)return {state:'unavailable'}
 const conn=await admin.from('garmin_intervals_connection').select('user_id,updated_at').limit(2)
 if(conn.error||conn.data?.length!==1)return {state:'unavailable'}
 const {user_id:uid,updated_at:generation}=conn.data[0]
 const user=await admin.auth.admin.getUserById(uid)
 if(user.error||!user.data.user?.email_confirmed_at||user.data.user.email?.trim().toLowerCase()!==owner)return {state:'authorization-required'}
 const config=await admin.from('garmin_activity_title_sync').select('enabled,connection_generation').eq('user_id',uid).maybeSingle()
 if(config.error)return {state:'unavailable'}
 if(config.data?.enabled!==true)return {state:'disabled'}
 if(config.data.connection_generation!==generation)return {state:'authorization-required'}
 const key=await admin.rpc('garmin_intervals_key_get',{p_user_id:uid})
 if(key.error||typeof key.data!=='string'||!key.data)return {state:'unavailable'}
 const secret=key.data
 const acquired=await admin.rpc('garmin_activity_title_sync_begin',{p_user_id:uid,p_generation:generation})
 if(acquired.error)return {state:'unavailable'}
 const control=acquired.data
 if(!control||typeof control.lease!=='string'||! /^[0-9a-f-]{36}$/.test(control.lease))return {state:'idle'}
 const lease=control.lease
 const finish=async(state:string,delay:number)=>{
  const response=await admin.rpc('garmin_activity_title_sync_finish',{p_user_id:uid,p_generation:generation,p_lease:lease,p_state:state,p_delay:Number.isSafeInteger(delay)&&delay<=2147483647?delay:2147483647})
  if(response.error||response.data!==true)throw Error('Title sync settlement unconfirmed')
 }
 const verifyOwner=async()=>{
  const [c,u,k,s]=await Promise.all([admin.from('garmin_intervals_connection').select('user_id,updated_at').limit(2),admin.auth.admin.getUserById(uid),admin.rpc('garmin_intervals_key_get',{p_user_id:uid}),admin.from('garmin_activity_title_sync').select('enabled,connection_generation,lease,pilot_requested_at,strava_verified_at').eq('user_id',uid).maybeSingle()])
  if(c.error||c.data?.length!==1||c.data[0].user_id!==uid||c.data[0].updated_at!==generation||u.error||!u.data.user?.email_confirmed_at||u.data.user.email?.trim().toLowerCase()!==owner||k.error||k.data!==secret||s.error||s.data?.enabled!==true||s.data.connection_generation!==generation||s.data.lease!==lease)return false
  const proof=await admin.from('garmin_activity_title_pilot').select('requested_at,attempted_request_at,connection_generation,claimed_intervals_id,outcome,checked_at').eq('user_id',uid).maybeSingle()
  return !proof.error&&proof.data?.requested_at===s.data.pilot_requested_at&&proof.data?.attempted_request_at===proof.data?.requested_at&&proof.data?.connection_generation===generation&&!!proof.data?.claimed_intervals_id&&['intervals-confirmed','confirmed'].includes(proof.data.outcome)&&Date.parse(proof.data.checked_at)<=Date.parse(s.data.strava_verified_at)
 }
 try{
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const window=titleSyncWindow(control,today)
  if(!window||await verifyOwner()!==true){await finish('authorization-required',3600);return {state:'authorization-required'}}
  let sourceRows=rows.filter(row=>typeof row.start_time_local==='string'&&row.start_time_local.slice(0,10)>=window.oldest&&row.start_time_local.slice(0,10)<=window.newest)
  if(window.history){
   const next=new Date(Date.parse(window.newest+'T12:00:00Z')+86400000).toISOString().slice(0,10)
   const result=await admin.from('garmin_activities').select('activity_id,activity_name,start_time_local,raw_activity').gte('start_time_local',window.oldest).lt('start_time_local',next).order('start_time_local',{ascending:false}).limit(1000)
   if(result.error||!Array.isArray(result.data)||result.data.length>=1000){await finish('review-required',3600);return {state:'review-required'}}
   sourceRows=result.data
  }
  return await runAutomaticTitleSync({enabled:true,scheduled,primary:true,window,rows:sourceRows,complete:true,verifyOwner,finish,
   readIntervals:({oldest,newest}:{oldest:string;newest:string})=>readIntervalsTitleSnapshot({apiKey:secret,oldest,newest}),
   verifyOriginal:async(proposal:{garminId:string;desiredName:string})=>{
    if(!window.history)return sourceRows.some(g=>String(g.activity_id)===proposal.garminId&&g.activity_name===proposal.desiredName)
    if(!/^[1-9][0-9]*$/.test(proposal.garminId))return false
    const token=await api.getToken()
    const detail=asObject(JSON.parse(await garminCall(api.fetch,'/activity-service/activity/'+proposal.garminId,'Bearer',token)))
    return String(detail.activityId)===proposal.garminId&&detail.activityName===proposal.desiredName
   },
   claim:async(p:{intervalsId:string},fingerprint:string)=>{
    const response=await admin.rpc('garmin_activity_title_sync_reserve',{p_user_id:uid,p_generation:generation,p_lease:lease,p_id:p.intervalsId,p_digest:fingerprint})
    return !response.error&&response.data===true
   },
   write:(proposal:RecordLike)=>writeIntervalsTitle({apiKey:secret,proposal})
  })
 }catch{
  try{await finish('deferred',3600)}catch{return {state:'reservation-outcome-unconfirmed'}}
  return {state:'deferred'}
 }
}

function manualCors(origin: string | null): Record<string,string> {
  const allowlist=(Deno.env.get('GARMIN_APP_ORIGINS')||'').split(',').map(x=>x.trim()).filter(Boolean)
  if (!origin || !(origin==='https://endurance-intelligence.github.io' ||
    /^http:\/\/(127\.0\.0\.1|localhost):517[3-9]$/.test(origin) || allowlist.includes(origin))) return {}
  return {'Access-Control-Allow-Origin':origin,'Vary':'Origin',
    'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
    'Access-Control-Allow-Methods':'POST,OPTIONS'}
}
Deno.serve(async (req: Request) => {
  const origin=req.headers.get('origin')
  const headers=manualCors(origin)
  const reply=(data:unknown,status=200)=>json(data,status,headers)
  if(origin&&!headers['Access-Control-Allow-Origin'])return reply({error:'Origin not allowed'},403)
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)
  const scheduled = req.headers.has('x-garmin-sync-secret')
  const submittedToken = req.headers.get('x-garmin-sync-secret') ?? ''
  const manualToken = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization')||'')?.[1]
  if(scheduled ? !/^[a-f0-9]{64}$/.test(submittedToken) : !manualToken)
    return reply({error:'Unauthorized'},401)
  const apiKey = Deno.env.get('GARMIN_API_KEY') ?? ''
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  if (!apiKey || !url) return reply({ error: 'Server configuration incomplete' }, 503)

  let admin
  try {
    admin = createClient(url, adminKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  } catch { return reply({ error: 'Supabase admin configuration incomplete' }, 503) }

  // The verifier is service-role-only; the token lives solely in encrypted
  // Supabase Vault, never in Git, browser code or an Edge Function environment.
  if (scheduled) {
    const {data:allowed,error:authorizationError}=await admin.rpc('garmin_verify_cron_token',{p_token:submittedToken})
    if(authorizationError)return reply({error:'Authorization service unavailable'},503)
    if(allowed!==true)return reply({error:'Unauthorized'},401)
  } else {
    const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
    if(!owner)return reply({error:'Manual sync not configured'},503)
    const {data:{user},error}=await admin.auth.getUser(manualToken!)
    if(error||!user)return reply({error:'Invalid session'},401)
    if(!user.email_confirmed_at||user.email?.trim().toLowerCase()!==owner)
      return reply({error:'Not authorized'},403)
  }

  try {
    const api = await createGarminPersonalClient(admin, apiKey, url)
    await api.ready()
    const {data:gate,error:gateError}=await admin.rpc('garmin_claim_activity_sync')
    if(gateError||typeof gate?.allowed!=='boolean'||typeof gate?.retryAt!=='string')
      return reply({error:'Sync protection unavailable'},503)
    if(!gate.allowed)
      return reply({ok:false,skipped:true,retryAt:gate.retryAt,error:'Activity sync cooldown'},scheduled?200:409)
    const rows = await readActivities(api)
    // Capture only names from this actual Garmin fetch, before merging cached raw fields.
    const titleAuditRows = rows.map(row=>({activity_id:row.activity_id,activity_name:row.activity_name,
      start_time_local:row.start_time_local,raw_activity:{activityId:row.raw_activity.activityId,activityName:row.raw_activity.activityName}}))
    if (rows.length > 0) {
      // Preserve RPE/Feeling enriched by the separate detail job; the ten-item
      // list response contains no such fields for most activities.
      const ids = rows.map(row => row.activity_id)
      const { data: current, error: lookupError } = await admin.from('garmin_activities')
        .select('activity_id,rpe_raw,feeling_raw,raw_activity')
        .in('activity_id', ids)
      if (lookupError) throw new Error(`Database lookup: ${lookupError.code}`)
      type Existing = { activity_id: string; rpe_raw: unknown; feeling_raw: unknown; raw_activity: unknown }
      const previous = new Map<string, Existing>((current ?? []).map((item: Existing) => [String(item.activity_id), item]))
      for (const row of rows) {
        const existing = previous.get(row.activity_id)
        if (!existing) continue
        row.rpe_raw ??= asNumber(existing.rpe_raw)
        row.feeling_raw ??= asNumber(existing.feeling_raw)
        const oldRaw = asObject(existing.raw_activity)
        const freshRaw = asObject(row.raw_activity)
        row.raw_activity = { ...oldRaw, ...freshRaw,
          ...(freshRaw.summaryDTO === undefined && oldRaw.summaryDTO !== undefined
            ? { summaryDTO: oldRaw.summaryDTO } : {}),
        }
      }
      const { error } = await admin.from('garmin_activities').upsert(rows, {
        onConflict: 'activity_id',
      })
      if (error) throw new Error(`Database upsert: ${error.message}`)
    }
    // Successful sync log. A failure here should be visible, not silently ignored.
    const { error: logError } = await admin.from('garmin_sync_runs').insert({
      activity_count: rows.length,
      result: 'success',
      finished_at: new Date().toISOString(),
    })
    if (logError) throw new Error(`Sync log: ${logError.message}`)
    // The title audit must never invalidate a successful Garmin import.
    let titleAudit: unknown
    try {
      const result=await auditRecentActivityTitles(admin,url,scheduled,titleAuditRows)
      if(result.state!=='disabled')titleAudit=result
    } catch { titleAudit={state:'unavailable'} }
    let titlePilot: unknown
    try {
      const result=await pilotRecentActivityTitle(admin,url,scheduled,titleAuditRows)
      if(result.state!=='disabled')titlePilot=result
    } catch { titlePilot={state:'unavailable'} }
    let titleSync: unknown
    try {
      // Do not run automatic correction on the same invocation as a pilot.
      if(!titlePilot || (titlePilot as {state?:string}).state==='idle'){
        const result=await syncActivityTitles(admin,url,scheduled,titleAuditRows,api)
        if(result.state!=='disabled')titleSync=result
      }
    } catch { titleSync={state:'unavailable'} }
    return reply({ ok: true, source: 'Garmin Personal API', stored: rows.length, retryAt:gate.retryAt,
      ...(titleAudit ? {titleAudit} : {}), ...(titlePilot ? {titlePilot} : {}), ...(titleSync ? {titleSync} : {}) })
  } catch (error) {
    // Do not disclose keys or raw Garmin data in error messages or logs.
    const message = error instanceof Error ? error.message : 'Unexpected synchronization failure'
    console.error('GARMIN_AI sync failed:', message.replace(/[A-Za-z0-9_+/.=-]{90,}/g, '[redacted]'))
    // Existing job log: record *failure* too. A stale success must not
    // make the mobile app claim that a subsequent failed job was healthy.
    try {
      await admin.from('garmin_sync_runs').insert({
        result: 'error', activity_count: 0,
        message: 'activity-sync-failed', finished_at: new Date().toISOString(),
      })
    } catch { /* failure visibility best effort; never log Garmin credentials */ }
    return reply({ ok: false, error: 'Synchronization deferred or failed; check Edge Function logs' }, error instanceof GarminPersonalDeferred ? (error.status === 429 ? 429 : 503) : 502)
  }
})
