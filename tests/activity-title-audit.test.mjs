import test from 'node:test';
import assert from 'node:assert/strict';
import {prospectiveTitleWindow,inspectProspectiveTitles} from '../supabase/functions/_shared/activity-title-audit.mjs';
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
