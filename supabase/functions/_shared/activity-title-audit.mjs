import {reconcileActivityTitles} from './activity-title-reconcile.mjs';

/** Forward-only job coordination. No historical repair entry point, HTTP client,
 * credential access or default writer. Adapters are supplied by the existing
 * authorized integration. A missing write reservation always disables writes. */
const day = value => {
  if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const n=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(n) && new Date(n).toISOString().slice(0,10)===value ? value : null;
};
export function prospectiveTitleWindow({activationDay,today,rows}={}) {
  if(!day(activationDay)||!day(today)||activationDay>today||!Array.isArray(rows)) return null;
  const floor=new Date(Date.parse(today+'T00:00:00Z')-29*86400000).toISOString().slice(0,10);
  const oldest=activationDay>floor?activationDay:floor;
  const garmin=rows.filter(row=>{
    const d=day(typeof row?.start_time_local==='string'?row.start_time_local.slice(0,10):null);
    return d!==null && d>=oldest && d<=today;
  });
  return {oldest,newest:today,garmin};
}

/** Inspect a bounded window on an authenticated scheduler tick. This is
 * deliberately read-only: no writer is accepted and no historical replay.
 * No private names/IDs are returned to a scheduler response or log.
 */
export async function inspectProspectiveTitles({
  enabled=false,scheduled=false,activationDay,today,rows,readIntervals
}={}) {
  if(enabled!==true||scheduled!==true)return {state:'disabled'};
  const window=prospectiveTitleWindow({activationDay,today,rows});
  if(!window)return {state:'invalid-window'};
  if(!window.garmin.length)return {state:'empty'};
  if(typeof readIntervals!=='function')return {state:'unavailable'};
  try{
    const read=await readIntervals({oldest:window.oldest,newest:window.newest});
    if(read?.complete!==true||!Array.isArray(read.activities))return {state:'incomplete'};
    const plan=reconcileActivityTitles({garmin:window.garmin,intervals:read.activities,enabled:true,complete:true});
    return {state:'audit-only',changed:plan.changes.length,unchanged:plan.unchanged,
      deferred:plan.deferred,ambiguous:plan.ambiguous,unmatched:plan.unmatched};
  }catch{return {state:'unavailable'};}
}


/** Fixed-origin, GET-only Intervals audit adapter. Kept outside Garmin's
 * ingestion transport so the shared Garmin client remains the only Garmin
 * request path. The caller must verify the owner and opt-in first.
 * No external writes, redirect following, logging or automatic retries.
 */
export async function readIntervalsTitleSnapshot({apiKey,oldest,newest,fetcher=globalThis.fetch}={}) {
  if(typeof apiKey!=='string'||!apiKey||!day(oldest)||!day(newest)||oldest>newest||
    Date.parse(newest+'T00:00:00Z')-Date.parse(oldest+'T00:00:00Z')>29*86400000||typeof fetcher!=='function')
    throw Error('Title audit read unavailable');
  const query=new URLSearchParams({oldest,newest,fields:'id,name,source,external_id,strava_id'});
  const response=await fetcher('https://intervals.icu/api/v1/athlete/0/activities?'+query.toString(),{
    method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000),
    headers:{Authorization:'Basic '+btoa('API_KEY:'+apiKey),Accept:'application/json'}
  });
  if(!response.ok){
    const failure=Error('Title audit read failed');
    failure.status=response.status;
    const raw=response.headers?.get('Retry-After');
    if(raw){const n=/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-Date.now())/1000);if(Number.isFinite(n)&&n>=0)failure.retryAfterSeconds=n;}
    throw failure;
  }
  const activities=await response.json();
  const complete=Array.isArray(activities)&&activities.length<1000&&activities.every(row=>
    row!==null&&typeof row==='object'&&!Array.isArray(row)&&typeof row.id==='string'&&typeof row.source==='string');
  return {complete,activities};
}
