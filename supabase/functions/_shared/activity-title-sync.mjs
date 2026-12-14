import {prospectiveTitleWindow} from './activity-title-audit.mjs';
import {reconcileActivityTitles} from './activity-title-reconcile.mjs';
import {runTitlePilot} from './activity-title-write.mjs';

// Historical reconciliation uses bounded, complete windows of already
// imported canonical Garmin records. Every selected historical name must
// additionally be verified against a fresh official Garmin detail response.
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
const shift=(x,n)=>new Date(Date.parse(x+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function titleSyncWindow(control,today){
 if(!day(today)||!day(control?.history_start)||!day(control?.history_end)||!day(control?.history_cursor)||control.history_start>control.history_end||control.history_end>today||control.history_cursor<control.history_start||control.history_cursor>shift(control.history_end,1))return null;
 const history=control.history_cursor<=control.history_end;
 return history?{history:true,oldest:control.history_cursor,newest:[shift(control.history_cursor,29),control.history_end].sort()[0]}
  :{history:false,oldest:shift(today,-29),newest:today};
}
const statusOf=e=>e?.status===401||e?.status===403?'authorization-required':'deferred';
const delayOf=e=>Number.isFinite(e?.retryAfterSeconds)&&e.retryAfterSeconds>=0?Math.max(3600,Math.ceil(e.retryAfterSeconds)):3600;
const sha256=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,'0')).join('');
// Digest of the exact approved Primary public project URL. Unlike a URL
// literal, it cannot be rewritten by secondary-instance bundle preparation.
export async function titleSyncPrimary(url){
 return typeof url==='string'&&await sha256(url)==='0e0200d341df0ff13f8c08425902dd004522409f3fbacc6d347e668eadded106';
}
const digest=async p=>sha256(JSON.stringify([p.garminId,p.intervalsId,p.stravaId,p.desiredName]));

/** One safe correction per durable scheduler lease. No parallel writer,
 * no provider data logged, no new activity import, no Strava-native API.
 * A consumed write must be settled or the lease remains blocked. */
export async function runAutomaticTitleSync({enabled=false,scheduled=false,primary=false,window,rows,complete=false,readIntervals,verifyOwner,verifyOriginal,claim,write,finish}={}){
 if(!enabled||!scheduled||!primary)return {state:'disabled'};
 if(!window||!day(window.oldest)||!day(window.newest)||window.oldest>window.newest||shift(window.oldest,29)<window.newest||complete!==true||
    !Array.isArray(rows)||[readIntervals,verifyOwner,verifyOriginal,claim,write,finish].some(f=>typeof f!=='function')){
  if(typeof finish==='function')try{await finish('deferred',3600)}catch{return {state:'reservation-outcome-unconfirmed'}}
  return {state:'incomplete'};
 }
 const w=prospectiveTitleWindow({activationDay:window.oldest,today:window.newest,rows});
 if(!w||w.garmin.length!==rows.length){
  try{await finish('deferred',3600)}catch{return {state:'reservation-outcome-unconfirmed'}}
  return {state:'incomplete'};
 }
 let settlementAttempted=false, retryAfter=900, reason=null;
 async function settle(state){settlementAttempted=true;await finish(state,retryAfter);}
 async function read(args){try{return await readIntervals(args)}catch(e){reason=statusOf(e);retryAfter=Math.max(retryAfter,delayOf(e));throw e}}
 try{
  if(await verifyOwner()!==true){await settle('authorization-required');return {state:'authorization-required'}}
  const initial=await read({oldest:window.oldest,newest:window.newest});
  const plan=reconcileActivityTitles({garmin:rows,intervals:initial?.activities,complete:initial?.complete===true,enabled:true});
  if(plan.state!=='ready'){await settle('deferred');return {state:'deferred'}}
  if(!plan.changes.length){
   // A historic window is not certified complete when source identities,
   // Strava links or source rows are missing. Ongoing checks only cover
   // the actual fresh Garmin list and do not claim a complete archive.
   const matched=new Set(initial.activities.filter(r=>r?.source==='GARMIN_CONNECT').map(r=>String(r.external_id)));
   const partial=window.history&&(plan.deferred>0||plan.ambiguous>0||plan.unmatched>0||rows.some(r=>!matched.has(String(r.activity_id))));
   const state=partial?'window-partial':'window-clear';
   await settle(state);return {state};
  }
  const proposal=rows.map(g=>plan.changes.find(p=>p.garminId===String(g.activity_id))).find(Boolean);
  if(!proposal||proposal.desiredName.length>255){await settle('review-required');return {state:'review-required'}}
  const fingerprint=await digest(proposal);
  let first=true,sourceChanged=false,refused=false;
  const result=await runTitlePilot({enabled:true,scheduled,primary,activationDay:window.oldest,today:window.newest,rows,requestedId:proposal.intervalsId,verifyOwner,
   readIntervals:args=>{if(first){first=false;return initial}return read(args)},
   claim:async p=>{
    try{if(await verifyOriginal(p)!==true){sourceChanged=true;return false}}catch(e){reason=statusOf(e);retryAfter=Math.max(retryAfter,delayOf(e));throw e}
    const reserved=await claim(p,fingerprint);
    if(reserved!==true)refused=true;
    return reserved;
   },
   write:async p=>{const response=await write(p);if(response?.status===429||response?.status>=500||response?.status===0)retryAfter=Math.max(retryAfter,delayOf(response));return response},
   settle:async state=>settle(state==='confirmed'?'intervals-confirmed':state==='owner-unverified'?'authorization-required':state)
  });
  if(settlementAttempted)return result;
  const state=sourceChanged?'review-required':refused?'review-required':reason??(result.state==='owner-unverified'?'authorization-required':result.state==='stale'?'stale':'deferred');
  await settle(state);return {state};
 }catch(e){
  if(settlementAttempted)return {state:'reservation-outcome-unconfirmed'};
  try{const state=reason??statusOf(e);retryAfter=Math.max(retryAfter,delayOf(e));await settle(state);return {state}}catch{return {state:'reservation-outcome-unconfirmed'}}
 }
}
