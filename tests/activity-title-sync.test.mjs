import test from 'node:test';
import assert from 'node:assert/strict';
import {titleSyncWindow,runAutomaticTitleSync,titleSyncPrimary} from '../supabase/functions/_shared/activity-title-sync.mjs';
const date='2026-03-02',g={activity_id:'101',activity_name:'Fixture A',start_time_local:date+'T10:00:00',raw_activity:{activityId:'101',activityName:'Fixture A'}};
const row={id:'i701',source:'GARMIN_CONNECT',external_id:'101',strava_id:'901',name:'Old'};
const window={history:true,oldest:'2026-03-01',newest:date};
function fixture(){
 let remote=[row],calls=[],writes=0,settled=0,reserved=new Set();
 const args={enabled:true,scheduled:true,primary:true,window,rows:[g],complete:true,
 readIntervals:async()=>({complete:true,activities:remote}),verifyOwner:async()=>true,verifyOriginal:async()=>true,
 claim:async(p,hash)=>{assert.match(hash,/^[0-9a-f]{64}$/);if(reserved.has(hash))return false;reserved.add(hash);return true},
 write:async p=>{writes++;remote=[{...row,name:p.desiredName}];return {status:200}},
 finish:async(s,delay)=>{settled++;calls.push({s,delay})}};
 return {args,calls,setRemote:r=>remote=r,writes:()=>writes,settled:()=>settled};
}
test('history windows cover the whole explicit date range in inclusive 30-day chunks, then follow recent titles',()=>{
 const control={history_start:'2025-01-01',history_end:'2025-03-01',history_cursor:'2025-01-01'};
 assert.deepEqual(titleSyncWindow(control,date),{history:true,oldest:'2025-01-01',newest:'2025-01-30'});
 assert.deepEqual(titleSyncWindow({...control,history_cursor:'2025-01-31'},date),{history:true,oldest:'2025-01-31',newest:'2025-03-01'});
 assert.deepEqual(titleSyncWindow({...control,history_cursor:'2025-03-02'},date),{history:false,oldest:'2026-02-01',newest:date});
 assert.equal(titleSyncWindow({...control,history_cursor:'2024-12-31'},date),null);
});
test('disabled/manual/secondary and incomplete local inputs never write',async()=>{
 for(const patch of [{enabled:false},{scheduled:false},{primary:false},{complete:false}]){
  const f=fixture();await runAutomaticTitleSync({...f.args,...patch});assert.equal(f.writes(),0);
 }
});
test('one title per lease, exact readback, repeat is no-op; provider drift is not replayed',async()=>{
 const f=fixture();assert.equal((await runAutomaticTitleSync(f.args)).state,'intervals-confirmed');
 assert.equal(f.writes(),1);assert.equal(f.settled(),1);
 assert.equal((await runAutomaticTitleSync(f.args)).state,'window-clear');assert.equal(f.writes(),1);
 f.setRemote([row]);assert.equal((await runAutomaticTitleSync(f.args)).state,'review-required');assert.equal(f.writes(),1);
});
test('missing history identity/link is partial, never certified complete',async()=>{
 for(const remote of [[],[{...row,strava_id:null}],[{...row,source:'STRAVA'}]]){
  const f=fixture();f.setRemote(remote);assert.equal((await runAutomaticTitleSync(f.args)).state,'window-partial');assert.equal(f.writes(),0);
 }
});
test('fresh Garmin name mismatch blocks a historical correction',async()=>{
 const f=fixture();assert.equal((await runAutomaticTitleSync({...f.args,verifyOriginal:async()=>false})).state,'review-required');assert.equal(f.writes(),0);
});
test('provider authorization stops; rate limit backoff is observed without a further read',async()=>{
 const f=fixture();let reads=0;
 const rejected=await runAutomaticTitleSync({...f.args,readIntervals:async()=>{reads++;throw Object.assign(Error('fixture'),{status:403})}});
 assert.equal(rejected.state,'authorization-required');assert.equal(reads,1);assert.equal(f.writes(),0);
 const b=fixture();let n=0;
 const result=await runAutomaticTitleSync({...b.args,readIntervals:async()=>{n++;return {complete:true,activities:[row]}},write:async()=>({status:429,retryAfterSeconds:7200})});
 assert.equal(result.state,'unknown');assert.equal(n,2);assert.equal(b.calls[0].delay,7200);
});
test('uncertain settlement never silently retries',async()=>{
 const f=fixture();const result=await runAutomaticTitleSync({...f.args,finish:async()=>{throw Error('fixture')}});
 assert.equal(result.state,'reservation-outcome-unconfirmed');assert.equal(f.writes(),1);
});

test('only the exact Primary URL passes the independent digest guard',async()=>{
 assert.equal(await titleSyncPrimary('https://eurgupsebxypjqvyizci.supabase.co'),true);
 assert.equal(await titleSyncPrimary('https://yinlaorrgfeodsnwxhah.supabase.co'),false);
 assert.equal(await titleSyncPrimary('https://eurgupsebxypjqvyizci.supabase.co/'),false);
 assert.equal(await titleSyncPrimary(undefined),false);
});
test('incomplete source after acquisition settles the lease without a write',async()=>{
 const f=fixture();assert.equal((await runAutomaticTitleSync({...f.args,complete:false})).state,'incomplete');
 assert.equal(f.writes(),0);assert.deepEqual(f.calls,[{s:'deferred',delay:3600}]);
});
test('historical Garmin backoff stops before mutation and persists cooldown',async()=>{
 const f=fixture();const result=await runAutomaticTitleSync({...f.args,verifyOriginal:async()=>{throw Object.assign(Error('fixture'),{status:429,retryAfterSeconds:7200})}});
 assert.equal(result.state,'deferred');assert.equal(f.writes(),0);assert.deepEqual(f.calls,[{s:'deferred',delay:7200}]);
});
