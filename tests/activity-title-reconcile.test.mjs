import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileActivityTitles as reconcile, checkTitleProposal, activityTitleOutcome, titleRetryDecision} from '../supabase/functions/_shared/activity-title-reconcile.mjs';
const original = (id,name) => ({activity_id:id,activity_name:name,raw_activity:{activityId:id,activityName:name}});
const garmin = [original('101','Bahn – 2 × 200 m 🏃')];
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
  const changed=[original('101','New Garmin name')];
  const snapshot=[{...row,name:old}];
  const before=JSON.stringify(snapshot);
  const plan=run({garmin:changed,intervals:snapshot});
  assert.equal(plan.changes[0].desiredName,'New Garmin name');
  assert.equal(plan.changes[0].expectedName,old);
  assert.equal(JSON.stringify(snapshot),before);
});
test('large numeric IDs must be losslessly represented; numeric strings stay exact',()=>{
  const big='9007199254740993';
  assert.equal(run({garmin:[original(big,'A')],intervals:[{...row,external_id:big}]}).changes.length,1);
  assert.equal(run({garmin:[original(Number(big),'A')],intervals:[{...row,external_id:big}]}).changes.length,0);
});

const snapshot = (overrides = {}) => ({garmin,intervals:[row],enabled:true,complete:true,...overrides});
test('fresh proposal fails closed if a newer Garmin name, remote name, link or source is present',()=>{
  const proposal=run().changes[0];
  assert.equal(checkTitleProposal(proposal,snapshot()).state,'current');
  assert.equal(checkTitleProposal(proposal,snapshot({complete:false})).state,'incomplete');
  assert.equal(checkTitleProposal(proposal,snapshot({enabled:false})).state,'disabled');
  assert.equal(checkTitleProposal(proposal,snapshot({garmin:[original('101','New title')]})).state,'stale');
  for(const changed of [{name:'Manually edited'},{strava_id:'902'},{source:'STRAVA'},{external_id:'102'}]){
    assert.equal(checkTitleProposal(proposal,snapshot({intervals:[{...row,...changed}]})).state,'stale');
  }
});
test('a matching Intervals readback is not proof of Strava success',()=>{
  const proposal=run().changes[0];
  const confirmedRow={...row,name:proposal.desiredName};
  const confirmed=snapshot({intervals:[confirmedRow]});
  assert.deepEqual(activityTitleOutcome({proposal,snapshot:confirmed}),{state:'intervals-confirmed',stravaConfirmed:false});
  assert.equal(activityTitleOutcome({proposal,snapshot:confirmed,stravaEvidence:{id:'901',name:proposal.desiredName}}).stravaConfirmed,false);
  assert.equal(activityTitleOutcome({proposal,snapshot:confirmed,stravaEvidence:{authorized:true,id:'902',name:proposal.desiredName}}).stravaConfirmed,false);
  assert.equal(activityTitleOutcome({proposal,snapshot:confirmed,stravaEvidence:{authorized:true,id:'901',name:'Old'}}).stravaConfirmed,false);
  assert.equal(activityTitleOutcome({proposal,snapshot:confirmed,stravaEvidence:{authorized:true,id:'901',name:proposal.desiredName}}).state,'confirmed');
  assert.equal(checkTitleProposal(proposal,snapshot({intervals:[confirmedRow,{...confirmedRow,id:'i702'}]})).state,'stale');
});
test('authorization failures halt; transient errors require fresh readback and bounded retry',()=>{
  const nowMs=100000;
  assert.equal(titleRetryDecision({status:403,nowMs}).state,'authorization-required');
  assert.equal(titleRetryDecision({status:401,nowMs}).state,'authorization-required');
  assert.equal(titleRetryDecision({status:404,nowMs}).state,'refresh-required');
  assert.deepEqual(titleRetryDecision({status:429,retryAfterSeconds:300,nowMs}),{state:'readback-before-retry',retryAtMs:400000});
  assert.deepEqual(titleRetryDecision({status:0,attempt:2,nowMs}),{state:'readback-before-retry',retryAtMs:340000});
  assert.equal(titleRetryDecision({status:503,attempt:5,nowMs}).state,'halt');
  assert.equal(titleRetryDecision({status:400,nowMs}).state,'halt');
  assert.equal(titleRetryDecision({status:503,attempt:-1,nowMs}).state,'halt');
});

test('requires a raw Garmin original title and matching source identity, including on readback',()=>{
  const proposal=run().changes[0];
  for(const entry of [
    {activity_id:'101',activity_name:'Aktivitaet',raw_activity:{activityId:'101'}},
    {activity_id:'101',activity_name:'Edited locally',raw_activity:{activityId:'101',activityName:'Original'}},
    {activity_id:'101',activity_name:'Original',raw_activity:{activityId:'102',activityName:'Original'}},
    {activity_id:'101',activity_name:'Original'}
  ]){
    assert.equal(run({garmin:[entry]}).changes.length,0);
    assert.equal(run({garmin:[entry]}).deferred,1);
  }
  assert.equal(checkTitleProposal(proposal,snapshot({
    garmin:[{activity_id:'101',activity_name:proposal.desiredName}],
    intervals:[{...row,name:proposal.desiredName}]
  })).state,'stale');
});
