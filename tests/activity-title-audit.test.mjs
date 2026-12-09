import test from 'node:test';
import assert from 'node:assert/strict';
import {prospectiveTitleWindow,inspectProspectiveTitles,readIntervalsTitleSnapshot} from '../supabase/functions/_shared/activity-title-audit.mjs';
const g=(id,name,date)=>({activity_id:id,activity_name:name,start_time_local:date+'T10:00:00',raw_activity:{activityId:id,activityName:name}});
const rows=[g('101','Run','2026-03-01'),g('102','Bahn','2026-03-02'),g('103','Old','2026-01-01')];
const remote=[{id:'i701',source:'GARMIN_CONNECT',external_id:'101',strava_id:'901',name:'Morning run'},
 {id:'i702',source:'GARMIN_CONNECT',external_id:'102',strava_id:'902',name:'Bahn'},
 {id:'i703',source:'GARMIN_CONNECT',external_id:'103',strava_id:'903',name:'Afternoon run'}];
const config={enabled:true,scheduled:true,activationDay:'2026-03-01',today:'2026-03-02',rows};
test('only enabled scheduled audit may read Intervals',async()=>{
 let reads=0;
 const readIntervals=async()=>{reads++;return {complete:true,activities:remote}};
 for(const state of [{enabled:false},{scheduled:false},{activationDay:'2026-02-31'},{activationDay:'2026-03-03'},{rows:[]}]){
  await inspectProspectiveTitles({...config,...state,readIntervals});
 }
 assert.equal(reads,0);
});
test('date range is forward-only and bounded to 30 inclusive days',()=>{
 assert.deepEqual(prospectiveTitleWindow(config),{oldest:'2026-03-01',newest:'2026-03-02',garmin:rows.slice(0,2)});
 const w=prospectiveTitleWindow({...config,today:'2026-04-15'});
 assert.equal(w.oldest,'2026-03-17');assert.equal(w.garmin.length,0);
});
test('audit counts changes without returning identifiers or names',async()=>{
 const result=await inspectProspectiveTitles({...config,readIntervals:async({oldest,newest})=>{
  assert.equal(oldest,'2026-03-01');assert.equal(newest,'2026-03-02');
  return {complete:true,activities:remote.slice(0,2)};
 }});
 assert.deepEqual(result,{state:'audit-only',changed:1,unchanged:1,deferred:0,ambiguous:0,unmatched:0});
 assert.equal(JSON.stringify(result).includes('i701'),false);
});
test('failure or incomplete remote snapshot never reports successful sync',async()=>{
 assert.deepEqual(await inspectProspectiveTitles({...config,readIntervals:async()=>({complete:false,activities:remote})}),{state:'incomplete'});
 assert.deepEqual(await inspectProspectiveTitles({...config,readIntervals:async()=>{throw Error('private detail')}}),{state:'unavailable'});
});


test('read-only Intervals title adapter is bounded, fixed-origin, and rejects redirects',async()=>{
 let calls=0;
 const input={apiKey:'synthetic-fixture-key',oldest:'2026-03-01',newest:'2026-03-02'};
 const fetcher=async(url,options)=>{
  calls++;
  const u=new URL(url);
  assert.equal(u.origin,'https://intervals.icu');
  assert.equal(u.pathname,'/api/v1/athlete/0/activities');
  assert.equal(u.searchParams.get('oldest'),input.oldest);
  assert.equal(u.searchParams.get('newest'),input.newest);
  assert.equal(u.searchParams.get('fields'),'id,name,source,external_id,strava_id');
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  assert.equal(options.body,undefined);assert.equal(options.cache,'no-store');
  assert.equal(options.headers.Authorization,'Basic '+btoa('API_KEY:'+input.apiKey));
  return {ok:true,json:async()=>remote};
 };
 assert.deepEqual(await readIntervalsTitleSnapshot({...input,fetcher}),{complete:true,activities:remote});
 for(const invalid of [{apiKey:''},{oldest:'2026-01-01'},{newest:'2026-02-28'},{oldest:'2026-02-31'}])
  await assert.rejects(()=>readIntervalsTitleSnapshot({...input,...invalid,fetcher}),/unavailable/);
 assert.equal(calls,1);
});
test('malformed, capped or rejected audit reads cannot establish a complete snapshot',async()=>{
 const input={apiKey:'synthetic-fixture-key',oldest:'2026-03-01',newest:'2026-03-02'};
 for(const payload of [null,[null],[{id:'i701'}],Array.from({length:1000},()=>remote[0])]){
  assert.equal((await readIntervalsTitleSnapshot({...input,fetcher:async()=>({ok:true,json:async()=>payload})})).complete,false);
 }
 await assert.rejects(()=>readIntervalsTitleSnapshot({...input,fetcher:async()=>({ok:false,status:403,json:async()=>{throw Error('must not read error payload')}})}),/read failed/);
});
