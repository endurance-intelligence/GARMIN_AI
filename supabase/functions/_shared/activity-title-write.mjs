import {checkTitleProposal,activityTitleOutcome,reconcileActivityTitles,titleRetryDecision} from './activity-title-reconcile.mjs';
import {prospectiveTitleWindow} from './activity-title-audit.mjs';

/** Explicit one-title update of a Garmin-origin Intervals activity.
 * https://intervals.icu/api/v1/docs PUT /api/v1/activity/{id}.
 * No Strava-native write, no credentials in result, no retries in transport.
 * The caller must establish private owner + atomic write reservation first.
 */
export async function writeIntervalsTitle({apiKey,proposal,fetcher=globalThis.fetch}={}){
 if(typeof apiKey!=='string'||!apiKey||typeof fetcher!=='function'||
    !/^i[1-9][0-9]*$/.test(proposal?.intervalsId||'')||
    typeof proposal?.desiredName!=='string'||!proposal.desiredName.trim()||proposal.desiredName.length>255)
  return {status:400};
 try{
  const response=await fetcher('https://intervals.icu/api/v1/activity/'+proposal.intervalsId,{
   method:'PUT',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000),
   headers:{Authorization:'Basic '+btoa('API_KEY:'+apiKey),Accept:'application/json','Content-Type':'application/json'},
   body:JSON.stringify({name:proposal.desiredName})
  });
  const raw=response.headers?.get('Retry-After');
  const delay=raw&&/^\d+$/.test(raw)?Number(raw):raw?Math.ceil((Date.parse(raw)-Date.now())/1000):NaN;
  const retryAfterSeconds=Number.isFinite(delay)&&delay>=0?delay:undefined;
  return {status:response.status,retryAfterSeconds};
 }catch{return {status:0}}
}

/** A single admin-selected candidate, in an already authorized scheduler
 * invocation. Fresh complete lists before and after the write; verify owner
 * again before reserving/writing. The reservation is durable and consumed
 * even if the request times out. Never retry an uncertain write automatically.
 * The outcome is intentionally aggregate-only (no IDs, names or raw payloads).
 * The existing read-only audit is unaffected. No implied Strava readback.
 */
export async function runTitlePilot({enabled=false,scheduled=false,primary=false,
 activationDay,today,rows,requestedId,autoSelect=false,readIntervals,verifyOwner,claim,write,settle,readStrava}={}){
 if(enabled!==true||scheduled!==true||primary!==true)return {state:'disabled'};
 if((!/^i[1-9][0-9]*$/.test(requestedId||'')&&!(autoSelect===true&&requestedId==='auto'))||[readIntervals,verifyOwner,claim,write,settle].some(f=>typeof f!=='function'))return {state:'unavailable'};
 const window=prospectiveTitleWindow({activationDay,today,rows});
 if(!window||!window.garmin.length)return {state:'empty'};
 const snapshot=async()=>{
  const read=await readIntervals({oldest:window.oldest,newest:window.newest});
  return {garmin:window.garmin,intervals:read?.activities,enabled:true,complete:read?.complete===true};
 };
 let claimed=false, state='unavailable';
 try{
  if(await verifyOwner()!==true)return {state:'owner-unverified'};
  const initial=await snapshot(), plan=reconcileActivityTitles(initial);
  if(plan.state!=='ready')return {state:plan.state};
  // The private admin may explicitly authorize one automatically selected safe
  // correction. Choose deterministically from the fresh Garmin response order.
  const proposal=autoSelect===true&&requestedId==='auto'
   ?window.garmin.map(g=>plan.changes.find(p=>p.garminId===String(g.activity_id))).find(Boolean)
   :plan.changes.find(p=>p.intervalsId===requestedId);
  if(!proposal)return {state:'no-safe-change'};
  // Require exact identity + old name in a new complete list, not a stale proposal.
  const fresh=await snapshot();
  if(checkTitleProposal(proposal,fresh).state!=='current')return {state:'stale'};
  if(await verifyOwner()!==true)return {state:'owner-unverified'};
  if(await claim(proposal)!==true)return {state:'not-reserved'};
  claimed=true;
  if(await verifyOwner()!==true){state='owner-unverified';return {state};}
  const result=await write(proposal);
  // Respect the provider's limit and authorization response immediately.
  // Never perform an extra read while the provider has instructed us to stop.
  if(result?.status===429){state='unknown';return {state};}
  if(result?.status===401||result?.status===403){state='authorization-required';return {state};}
  // A timeout or HTTP failure might still have applied. Read before deciding.
  if(await verifyOwner()!==true){state='unknown';return {state};}
  const after=await snapshot();
  const outcome=activityTitleOutcome({proposal,snapshot:after});
  if(outcome.state==='intervals-confirmed'){
   state='intervals-confirmed';
   // A separately authorized Strava adapter may supply evidence, never infer it.
   if(typeof readStrava==='function'){
    try{const evidence=await readStrava(proposal.stravaId);if(activityTitleOutcome({proposal,snapshot:after,stravaEvidence:evidence}).state==='confirmed')state='confirmed'}catch{/* keep Intervals-only */}
   }
   return {state,stravaConfirmed:state==='confirmed'};
  }
  const decision=titleRetryDecision({status:result?.status,attempt:0,retryAfterSeconds:result?.retryAfterSeconds,nowMs:Date.now()});
  state=decision.state==='authorization-required'?'authorization-required':decision.state==='readback-before-retry'?'unknown':'not-confirmed';
  return {state};
 }catch{state=claimed?'unknown':'unavailable';return {state};}
 finally{if(claimed){try{await settle(state)}catch{return {state:'reservation-outcome-unconfirmed'};}}}
}
