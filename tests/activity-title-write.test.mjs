import test from 'node:test';
import assert from 'node:assert/strict';
import {runTitlePilot,writeIntervalsTitle} from '../supabase/functions/_shared/activity-title-write.mjs';
const garmin=[{activity_id:'101',activity_name:'Bahn – 2 × 200 m',start_time_local:'2026-03-01T10:00:00',raw_activity:{activityId:'101',activityName:'Bahn – 2 × 200 m'}}];
const remote={id:'i701',source:'GARMIN_CONNECT',external_id:'101',strava_id:'901',name:'Morning run'};
function fixture(){
 let rows=[remote],calls=[],reserved=false;
 const args={enabled:true,scheduled:true,primary:true,activationDay:'2026-03-01',today:'2026-03-02',rows:garmin,requestedId:remote.id,
 readIntervals:async()=>{calls.push('read');return {complete:true,activities:rows}},
 verifyOwner:async()=>{calls.push('owner');return true},
 claim:async()=>{calls.push('claim');if(reserved)return false;reserved=true;return true},
 write:async p=>{calls.push('write');rows=[{...remote,name:p.desiredName}];return {status:200}},
 settle:async state=>{calls.push('settle:'+state)}};
 return {args,calls,setRows:r=>{rows=r}};
}
test('only enabled primary scheduler can write; reservation and fresh snapshots required',async()=>{
 for(const patch of [{enabled:false},{primary:false},{scheduled:false},{requestedId:'901'},{claim:async()=>false},{verifyOwner:async()=>false}]){
  const f=fixture();await runTitlePilot({...f.args,...patch});assert.equal(f.calls.includes('write'),false);
 }
 const f=fixture();const result=await runTitlePilot(f.args);
 assert.deepEqual(result,{state:'intervals-confirmed',stravaConfirmed:false});
 assert.ok(f.calls.indexOf('claim')<f.calls.indexOf('write'));assert.equal(f.calls.filter(x=>x==='read').length,3);
 assert.equal(JSON.stringify(result).includes('i701'),false);
 assert.equal((await runTitlePilot(f.args)).state,'no-safe-change');
});
test('stale or conflicting remote identity cannot be written',async()=>{
 const f=fixture();let reads=0;
 const r=await runTitlePilot({...f.args,readIntervals:async()=>({complete:true,activities:[++reads===1?remote:{...remote,strava_id:'902'}]})});
 assert.equal(r.state,'stale');assert.equal(f.calls.includes('claim'),false);assert.equal(f.calls.includes('write'),false);
});
test('uncertain write is consumed; no automatic replay and no false Strava success',async()=>{
 const f=fixture();const args={...f.args,write:async()=>{f.calls.push('write');return {status:0}}};
 assert.equal((await runTitlePilot(args)).state,'unknown');
 assert.equal((await runTitlePilot(args)).state,'not-reserved');
 assert.equal(f.calls.filter(x=>x==='write').length,1);
 const g=fixture();assert.equal((await runTitlePilot({...g.args,readStrava:async()=>({authorized:true,id:'901',name:garmin[0].activity_name})})).state,'confirmed');
});
test('PUT only name on fixed Garmin-origin activity path; never follow redirects',async()=>{
 let calls=0;
 const proposal={intervalsId:'i701',desiredName:garmin[0].activity_name};
 const fetcher=async(url,o)=>{calls++;assert.equal(url,'https://intervals.icu/api/v1/activity/i701');assert.equal(o.method,'PUT');assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');assert.deepEqual(JSON.parse(o.body),{name:proposal.desiredName});assert.equal(o.headers.Authorization,'Basic '+btoa('API_KEY:fixture'));return {status:200}};
 assert.equal((await writeIntervalsTitle({apiKey:'fixture',proposal,fetcher})).status,200);
 for(const id of ['901','i1/../../events','https://example.com'])assert.equal((await writeIntervalsTitle({apiKey:'fixture',proposal:{...proposal,intervalsId:id},fetcher})).status,400);
 assert.equal(calls,1);
});

import {readFileSync} from 'node:fs';
test('pilot is wired only to authenticated scheduled primary import and private one-shot reservation',()=>{
 const worker=readFileSync(new URL('../supabase/functions/sync-garmin/index.ts',import.meta.url),'utf8');
 const sql=readFileSync(new URL('../supabase/sql/fw3_activity_title_pilot.sql',import.meta.url),'utf8');
 assert.match(worker,/!scheduled \|\| !\(await titleSyncPrimary\(url\)\)/);
 assert.match(worker,/import .*titleSyncPrimary.*activity-title-sync\.mjs/);
 assert.match(worker,/autoSelect:request\.intervals_id==='auto'/);
 assert.match(worker,/request\.enabled!==true/);
 assert.match(worker,/request\.connection_generation!==generation/);
 assert.match(worker,/active\.requested_at!==request\.requested_at/);
 assert.match(worker,/Date\.parse\(active\.expires_at\)<=Date\.now\(\)/);
 assert.match(sql,/enabled boolean not null default false/);
 assert.match(sql,/and enabled is true and requested_at<=clock_timestamp\(\) and expires_at>clock_timestamp\(\)/);
 assert.match(sql,/c\.updated_at=garmin_activity_title_pilot\.connection_generation/);
 assert.ok(worker.indexOf("allowed!==true")<worker.indexOf("await pilotRecentActivityTitle(admin,url,scheduled,titleAuditRows)"));
 assert.match(worker,/getUserById\(uid\)/);assert.match(worker,/current\.data===secret/);
 assert.match(sql,/enable row level security/);
 assert.match(sql,/requested_at is distinct from attempted_request_at/);
 assert.match(sql,/where user_id=p_user_id and p_intervals_id ~ /);
 assert.match(sql,/\(intervals_id=p_intervals_id or intervals_id='auto'\)/);
 assert.match(sql,/claimed_intervals_id=p_intervals_id/);
 assert.match(sql,/security invoker set search_path=''/);
 assert.match(sql,/revoke all on function[\s\S]*from public,anon,authenticated/);
 // Admin-controlled pilot and sync policy grants must not allow new requests,
 // enablement or changing proof. Only the private attempt ledger can insert.
 const grants=sql.split('\n').filter(line=>/^\s*grant\b/i.test(line));
 for(const grant of grants.filter(line=>/\bon (?:table )?public\.garmin_activity_title_(?:pilot|sync)\s+to service_role/i.test(line))){
  assert.doesNotMatch(grant,/grant (?:insert|delete)/i);
  if(/\bgrant update/i.test(grant)){
   const columns=grant.match(/update\(([^)]+)\)/i)?.[1]?.split(',').map(s=>s.trim());
   assert.ok(columns);
   const allowed=grant.includes('public.garmin_activity_title_pilot ')?
    ['attempted_request_at','claimed_intervals_id','outcome','checked_at']:
    ['history_cursor','review_windows','next_allowed_at','lease','pending_id','pending_digest','state','checked_at'];
   assert.ok(columns.every(column=>allowed.includes(column)));
  }
 }
 assert.deepEqual(grants.filter(line=>/\bgrant insert/i.test(line)),[
  'grant insert(user_id,connection_generation,intervals_id,title_digest,outcome),update(outcome,checked_at) on public.garmin_activity_title_attempt to service_role;'
 ]);
 assert.ok(grants.some(line=>line.startsWith('grant update(')&&line.includes('public.garmin_activity_title_pilot ')));
 assert.ok(grants.some(line=>line.startsWith('grant update(')&&line.includes('public.garmin_activity_title_sync ')));
});
test('failed outcome persistence is explicitly unconfirmed and reservation stays consumed',async()=>{
 const f=fixture();
 assert.equal((await runTitlePilot({...f.args,settle:async()=>{throw Error('fixture')}})).state,'reservation-outcome-unconfirmed');
 assert.equal(f.calls.filter(x=>x==='write').length,1);
});

test('auto selection requires explicit private authorization and still reserves only one exact activity',async()=>{
 const denied=fixture();
 assert.equal((await runTitlePilot({...denied.args,requestedId:'auto'})).state,'unavailable');
 assert.equal(denied.calls.includes('write'),false);
 const f=fixture();
 const result=await runTitlePilot({...f.args,requestedId:'auto',autoSelect:true});
 assert.equal(result.state,'intervals-confirmed');
 assert.equal(f.calls.filter(x=>x==='write').length,1);
 const g=fixture();
 const rejected=await runTitlePilot({...g.args,requestedId:'auto',autoSelect:true,claim:async p=>{assert.equal(p.intervalsId,'i701');return false}});
 assert.equal(rejected.state,'not-reserved');
 assert.equal(g.calls.includes('write'),false);
});
