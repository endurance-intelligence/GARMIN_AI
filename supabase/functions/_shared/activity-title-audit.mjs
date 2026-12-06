import {reconcileActivityTitles,checkTitleProposal,activityTitleOutcome,titleRetryDecision} from './activity-title-reconcile.mjs';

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

/** Run at most one prospective update per authenticated scheduler tick.
 * A writer requires a durable, exclusive reservation supplied by an authorized
 * caller; audit mode cannot use it. No retry loop or automatic bulk repair.
 * Every uncertain attempt requires a new complete read before another write.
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
