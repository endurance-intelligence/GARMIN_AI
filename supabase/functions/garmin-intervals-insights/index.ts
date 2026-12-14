/** GARMIN_AI v0.9.64: owner-only, READ-ONLY Intervals.icu training context. */
import {createClient} from 'npm:@supabase/supabase-js@2'
import {runningSportSettings,wellnessTrend,matchOneGarminActivity,activityEvidence,relativeActivityRoute,geographicActivityRoute} from './intervalsInsights.mjs'
import {sourceCoverage,sportTrends,plannedProjection,activityCoverage,powerDurations,powerSportTypes,powerPeriodComparison,permittedActivityRows,pacePeriodWindows,pacePeriodComparison} from './intelligence.mjs'
import {activityLoadComparison,weekLoadComparison,loadCoachFinding} from './loadComparison.mjs'
const project='https://eurgupsebxypjqvyizci.supabase.co'
const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
const isDev=(s:string)=>/^http:\/\/(localhost|127\.0\.0\.1):517[3-9]$/.test(s)
const allowed=(o:string)=>o==='https://endurance-intelligence.github.io'||isDev(o)
const originHeaders=(origin:string|null)=>({
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff', 'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
 'Access-Control-Allow-Methods':'GET,OPTIONS',
 ...(origin&&allowed(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})
})
const json=(status:number,data:unknown,headers:Record<string,string>)=>new Response(JSON.stringify(data),{status,headers})
function key(mode:'public'|'secret'){
 const k=mode==='public'?'SUPABASE_PUBLISHABLE_KEYS':'SUPABASE_SECRET_KEYS'
 try{const obj=JSON.parse(Deno.env.get(k)||'{}');if(typeof obj.default==='string'&&obj.default)return obj.default}catch{}
 return Deno.env.get(mode==='public'?'SUPABASE_ANON_KEY':'SUPABASE_SERVICE_ROLE_KEY')||''
}
const validDay=(s:string)=>/^\d{4}-\d\d-\d\d$/.test(s)&&!Number.isNaN(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s
const dayAdd=(s:string,n:number)=>new Date(Date.parse(s+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const monday=(s:string)=>dayAdd(s,-((new Date(s+'T12:00:00Z').getUTCDay()+6)%7))
const berlinToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
async function remote(path:string,secret:string){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8500)
 try{
  // Paths are constructed internally from fixed allowlisted endpoints and validated ISO dates/IDs.
  const res=await fetch('https://intervals.icu/api/v1'+path,{
   method:'GET',cache:'no-store',redirect:'error',signal:controller.signal,
   headers:{Authorization:'Basic '+btoa('API_KEY:'+secret),Accept:'application/json'}
  })
  if(!res.ok)throw Error('HTTP '+res.status)
  return await res.json()
 }finally{clearTimeout(timeout)}
}
async function readProjection(db:ReturnType<typeof createClient>,secret:string,today:string){
 const end=dayAdd(today,14)
 const [remoteResult,localResult]=await Promise.allSettled([
  remote('/athlete/0/events?'+new URLSearchParams({oldest:dayAdd(today,1),newest:end}),secret),
  db.from('garmin_training_plan').select('id,training_date,state,revision,intervals_event_id,intervals_published_revision,intervals_sync_status').gt('training_date',today).lte('training_date',end).limit(180)
 ])
 return remoteResult.status==='fulfilled'&&localResult.status==='fulfilled'&&!localResult.value.error?
  plannedProjection(remoteResult.value,localResult.value.data,today,end):null
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin'),h=originHeaders(origin)
 if(origin&&!allowed(origin))return json(403,{error:'Origin not allowed'},h)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h})
 if(req.method!=='GET')return json(405,{error:'Read only'},h)
 if(Deno.env.get('SUPABASE_URL')!==project||!owner||!key('public')||!key('secret'))
  return json(503,{error:'Private Intervals context not configured'},h)
 const bearer=/^Bearer\s+(.+)$/i.exec(req.headers.get('authorization')||'')
 if(!bearer)return json(401,{error:'Sign-in required'},h)
 try{
  const auth=createClient(project,key('public'),{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error:userError}=await auth.auth.getUser(bearer[1])
  if(userError||!user)return json(401,{error:'Invalid session'},h)
  if(!user.email_confirmed_at||user.email?.trim().toLowerCase()!==owner)
   return json(403,{error:'Not authorized'},h)
  const db=createClient(project,key('secret'),{auth:{persistSession:false,autoRefreshToken:false}})
  const url=new URL(req.url)
  const id=url.searchParams.get('id'),startParam=url.searchParams.get('start')
  const projectionOnly=url.searchParams.get('projection')==='1'
  const developmentOnly=url.searchParams.get('development')==='1'
  if(projectionOnly&&developmentOnly)return json(422,{error:'One read scope required'},h)
  if((projectionOnly||developmentOnly)&&(id!==null||startParam!==monday(berlinToday())))return json(422,{error:'Current week required for projection'},h)
  if(id!==null&&!/^\d{6,20}$/.test(id))return json(422,{error:'Invalid Garmin activity ID'},h)
  let garmin=null
  if(id!==null){
   const {data,error}=await db.from('garmin_activities').select('activity_id,start_time_local,distance_m,sport_type')
    .eq('activity_id',id).maybeSingle()
   if(error)throw error
   if(!data||!/run|jog|trail|treadmill/i.test(data.sport_type||''))return json(404,{error:'Run not found'},h)
   garmin=data
  }
  const start=garmin?monday(String(garmin.start_time_local).slice(0,10)):startParam||''
  if(!validDay(start))return json(422,{error:'Valid week start required'},h)
  const earliest=dayAdd(start,-56),latest=dayAdd(start,6)
  const {data:connection,error:connError}=await db.from('garmin_intervals_connection')
   .select('connected_at').eq('user_id',user.id).maybeSingle()
  if(connError)throw connError
  if(!connection)return json(200,{connected:false,zones:null,trend:null,activity:null,availability:{profile:false,wellness:false,activity:false}},h)
  const {data:secret,error:secretError}=await db.rpc('garmin_intervals_key_get',{p_user_id:user.id})
  if(secretError||typeof secret!=='string'||!secret)return json(503,{error:'Secure Intervals credential unavailable'},h)
  // Explicit calendar read: no historical wellness, activity or power requests.
  if(projectionOnly){
   const today=berlinToday()
   if(start!==monday(today))return json(422,{error:'Current week required for projection'},h)
   return json(200,{connected:true,asOf:today,projection:await readProjection(db,secret,today)},h)
  }
  // Load comparisons use recorded Intervals activities only; missing imports are
  // UNKNOWN, not a zero-load week. Same list supports unique Garmin matching.
  const query=new URLSearchParams({oldest:earliest,newest:latest})
  const remoteRequests=[
   remote('/athlete/0',secret),
   remote('/athlete/0/wellness?'+query,secret),
   remote('/athlete/0/activities?'+new URLSearchParams({oldest:earliest,newest:latest,limit:'300'}),secret)
  ]
  const settled=await Promise.allSettled(remoteRequests)
  const body=i=>settled[i]?.status==='fulfilled'?settled[i].value:null
  const profile=body(0),wellness=body(1),rawActivities=body(2)
  const remoteActivities=permittedActivityRows(rawActivities)
  const zones=runningSportSettings(profile)
  const asOf=garmin?String(garmin.start_time_local).slice(0,10):
   (latest<berlinToday()?latest:berlinToday())
  const trend=wellnessTrend(wellness,earliest,asOf)
  const candidate=garmin?matchOneGarminActivity(garmin,remoteActivities):null
  // A restricted or conflicting competing source must not manufacture a
  // unique association merely because the source gate removed that row.
  const rawMatch=garmin?matchOneGarminActivity(garmin,rawActivities):null
  const match=candidate&&rawMatch?.id===candidate.id?candidate:null
  let activity=null
  let routePreview=null,geographicRoute=null
  if(match&&typeof match.id==='string'&&/^[a-zA-Z0-9_:-]{1,80}$/.test(match.id)){
   try{const data=await remote('/activity/'+encodeURIComponent(match.id)+'?intervals=true',secret)
    activity=activityEvidence(match,data)
   }catch{activity=activityEvidence(match,null)}
   if(url.searchParams.get('route')==='1'){
    try{const streams=await remote('/activity/'+encodeURIComponent(match.id)+'/streams.json?types=latlng',secret);routePreview=relativeActivityRoute(streams);if(url.searchParams.get('geographic')==='1')geographicRoute=geographicActivityRoute(streams)}catch{/* optional source unavailable */}
   }
  }
  const {data:goal}=await db.from('garmin_coach_goals').select('race_name,race_date')
   .eq('user_id',user.id).maybeSingle()
  const race=goal&&typeof goal.race_date==='string'?goal:null
  const activityComparison=garmin&&activity?.load!==null&&activity?.load!==undefined?
   activityLoadComparison(remoteActivities,activity.load,asOf):null
  const weekComparison=weekLoadComparison(remoteActivities,start,berlinToday())
  const loadContext={
   activity:activityComparison,week:weekComparison,
   activityFinding:loadCoachFinding(activityComparison,'activity',race,asOf),
   weekFinding:loadCoachFinding(weekComparison,'week',race,dayAdd(weekComparison?.weekStart||start,6)),
   // Coverage metadata prevents false assumptions of a complete import.
   historyAvailable:Array.isArray(remoteActivities),
   historyWindowDays:56
  }
  // P14: extend the existing weekly read; never load the calendar or activity
  // coverage for each single-FIT request. Today's wellness and future model
  // points are separate. No write or token outside this verified owner route.
  let intelligence=null
  if(!garmin){
   const current=asOf===berlinToday()&&start===monday(asOf)
   const includeProjection=current&&!developmentOnly
   const extra=await Promise.allSettled([
    db.from('garmin_activities').select('activity_id,start_time_local,distance_m,duration_s,sport_type').gte('start_time_local',earliest).lt('start_time_local',dayAdd(asOf,1)).order('start_time_local').limit(500),
    includeProjection?readProjection(db,secret,asOf):Promise.resolve(null)
   ])
   const local=extra[0].status==='fulfilled'?extra[0].value:null
   const projection=extra[1].status==='fulfilled'?extra[1].value:null
   // At most three optional provider requests; only current week and sports
   // with actual power evidence. Earlier weeks and single FIT reads unchanged.
   const powerSports=current?powerSportTypes(remoteActivities,asOf):[]
   const paceWindows=pacePeriodWindows(asOf)
   const paceRequested=current
   const paceEligible=current&&remoteActivities?.some(a=>a.type==='Run'&&typeof a.distance==='number'&&a.distance>=400&&String(a.start_date_local).slice(0,10)>=paceWindows[1].start&&String(a.start_date_local).slice(0,10)<=asOf)
   const [powerResults,paceResult]=await Promise.all([
    Promise.allSettled(powerSports.map(type=>remote('/athlete/0/activity-power-curves.json?'+new URLSearchParams({oldest:dayAdd(asOf,-55),newest:asOf,type,secs:powerDurations.join(',')}),secret))),
    paceEligible?remote('/athlete/0/pace-curves.json?'+new URLSearchParams({type:'Run',curves:paceWindows.map(w=>'r.'+w.start+'.'+w.end).join(','),gap:'false',now:asOf,includeRanks:'false',subMaxEfforts:'0'}),secret).catch(()=>null):Promise.resolve(null)
   ])
   const pace=pacePeriodComparison(paceResult,remoteActivities,asOf)
   const power=powerSports.map((sport,i)=>({sport,comparison:powerResults[i].status==='fulfilled'?powerPeriodComparison(powerResults[i].value,remoteActivities,sport,asOf):null}))
   intelligence={coverage:sourceCoverage({profile,wellness,activities:rawActivities,asOf,start:earliest}),
    sports:sportTrends(remoteActivities,asOf),reconciliation:local&&!local.error?activityCoverage(local.data,rawActivities,earliest,asOf):null,
    projection,projectionRequested:includeProjection,powerRequested:current,power,paceRequested,pace}
  }
  // Geographic points only for an explicitly requested, owner-authorized matched route. No credentials or raw source IDs.
  return json(200,{connected:true,zones,trend,activity,routePreview,...(url.searchParams.get('route')==='1'&&url.searchParams.get('geographic')==='1'?{geographicRoute}:{}),loadContext,intelligence,
   availability:{profile:!!profile,wellness:Array.isArray(wellness),activity:Array.isArray(remoteActivities)},
   source:'Intervals.icu · berechnete Belastung und Trends; Garmin · Originalaufzeichnung/FIT',
   warnings:settled.map((x,i)=>x.status==='rejected'?['zones','fitness','activity'][i]+' unavailable':null).filter(Boolean)},h)
 }catch(e){console.error('Owner Intervals context failed:',e instanceof Error?e.message:'unknown')
  return json(502,{error:'Intervals context temporarily unavailable'},h)}
})