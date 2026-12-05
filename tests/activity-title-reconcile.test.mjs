import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileActivityTitles as reconcile} from '../supabase/functions/_shared/activity-title-reconcile.mjs';
const garmin = [{activity_id:'101',activity_name:'Bahn – 2 × 200 m 🏃'}];
const row = {id:'i701',source:'GARMIN_CONNECT',external_id:'101',strava_id:'901',name:'Morning Run'};
const run = (overrides = {}) => reconcile({garmin,intervals:[row],enabled:true,complete:true,...overrides});
test('disabled by default; incomplete snapshots fail closed',()=>{
  assert.equal(reconcile({garmin,intervals:[row],complete:true}).state,'disabled');
  assert.equal(run({enabled:false}).changes.length,0);
  assert.equal(run({complete:false}).state,'incomplete');
  assert.equal(run({intervals:null}).state,'incomplete');
});
test('exact source identity; preserve title byte-for-byte; only proposed title fields',()=>{
  const desiredName=garmin[0].activity_name;
  assert.deepEqual(run().changes,[{intervalsId:'i701',garminId:'101',stravaId:'901',expectedName:'Morning Run',desiredName}]);
  assert.equal(run({intervals:[{...row,name:desiredName}]}).unchanged,1);
  assert.equal(run({intervals:[{...row,name:desiredName}]}).changes.length,0);
});
test('ignore Strava-native and other source rows; no title or timestamp matching',()=>{
  assert.equal(run({intervals:[{...row,source:'STRAVA'}]}).changes.length,0);
  assert.equal(run({intervals:[{...row,external_id:'102'}]}).unmatched,1);
  assert.equal(run({intervals:[{...row,id:'invalid'}]}).changes.length,0);
});
test('duplicate Garmin, Intervals, external and Strava identifiers block mutation proposals',()=>{
  assert.equal(run({garmin:[...garmin,...garmin]}).changes.length,0);
  assert.equal(run({intervals:[row,{...row,id:'i702',strava_id:'902'}]}).ambiguous,2);
  assert.equal(run({intervals:[row,{...row,source:'STRAVA',external_id:'999'}]}).changes.length,0);
  assert.equal(run({intervals:[row,{...row,id:'i702',source:'STRAVA'}]}).changes.length,0);
});
test('defer missing Strava link and missing names; later link allows proposal',()=>{
  assert.equal(run({intervals:[{...row,strava_id:null}]}).deferred,1);
  assert.equal(run({garmin:[{...garmin[0],activity_name:'  '}]}).changes.length,0);
  assert.equal(run({intervals:[{...row,name:null}]}).changes.length,0);
  assert.equal(run().changes.length,1);
});
test('after source name changes, a new exact proposal is produced without modifying input',()=>{
  const old=garmin[0].activity_name;
  const changed=[{...garmin[0],activity_name:'New Garmin name'}];
  const snapshot=[{...row,name:old}];
  const before=JSON.stringify(snapshot);
  const plan=run({garmin:changed,intervals:snapshot});
  assert.equal(plan.changes[0].desiredName,'New Garmin name');
  assert.equal(plan.changes[0].expectedName,old);
  assert.equal(JSON.stringify(snapshot),before);
});
test('large numeric IDs must be losslessly represented; numeric strings stay exact',()=>{
  const big='9007199254740993';
  assert.equal(run({garmin:[{activity_id:big,activity_name:'A'}],intervals:[{...row,external_id:big}]}).changes.length,1);
  assert.equal(run({garmin:[{activity_id:Number(big),activity_name:'A'}],intervals:[{...row,external_id:big}]}).changes.length,0);
});
