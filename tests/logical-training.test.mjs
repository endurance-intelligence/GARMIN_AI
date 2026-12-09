import test from 'node:test'
import assert from 'node:assert/strict'
import {logicalTraining,suggestLogicalTrainings,resolveLogicalTrainings,recordingEvidence,logicalRecordingFromFit} from '../src/lib/logicalTraining.mjs'
const make=(id,start,end,extra={})=>({id,date:'2025-02-01 10:00:00',sport:'track_running',fitStatus:'complete',fitSource:'original-fit',fitStart:'2025-02-01T'+start+'Z',fitEnd:'2025-02-01T'+end+'Z',durationS:(Date.parse('2025-02-01T'+end+'Z')-Date.parse('2025-02-01T'+start+'Z'))/1000,distanceM:1000,avgHr:130,...extra})
const a=make('10001','10:00:00','10:15:00',{workoutKey:'fixture',fragmentRole:'warmup-drills'})
const b=make('10002','10:17:00','10:47:00',{distanceM:4000,durationS:1740,avgHr:160,workoutKey:'fixture',fragmentRole:'main'})
test('chronological aggregate preserves original records, measured totals and distinct unrecorded gap',()=>{
 const rows=structuredClone([b,a]),before=structuredClone(rows)
 const r=logicalTraining(rows,[b.id,a.id])
 assert.equal(r.status,'ready');assert.deepEqual(r.memberIds,[a.id,b.id]);assert.equal(r.distanceM,5000);assert.equal(r.timerS,2640);assert.equal(r.recordedElapsedS,2700);assert.equal(r.elapsedS,2820);assert.equal(r.unrecordedS,120);assert.equal(r.gaps[0].role,'unrecorded');assert.equal(r.weightedAvgHr,150)
 assert.deepEqual(rows,before)
})
test('overlap, missing FIT, duplicate IDs, different day and treadmill mixing fail closed',()=>{
 for(const bad of [{...b,fitStart:'2025-02-01T10:14:00Z'},{...b,fitStatus:'partial'},{...b,sport:'treadmill_running'},{...b,date:'2025-02-02'},{...b,fitEnd:'2025-02-01T10:17:00Z'},{...b,fitStart:'2025-02-01T10:17:00'},{...b,distanceM:null}]){
  assert.equal(logicalTraining([a,bad],[a.id,b.id]).status,'unavailable')
 }
 assert.equal(logicalTraining([a,b],[a.id,a.id]).status,'unavailable')
 assert.equal(logicalTraining([a,b,b],[a.id,b.id]).status,'unavailable')
 assert.equal(logicalTraining([a,make('10002','11:00:00','11:30:00')],[a.id,b.id]).status,'unavailable')
})
test('unmeasured HR is not treated as zero or estimated',()=>assert.equal(logicalTraining([a,{...b,avgHr:null}],[a.id,b.id]).weightedAvgHr,null))
test('warmup and restart require common explicit workout evidence; suggestions never confirm',()=>{
 assert.deepEqual(suggestLogicalTrainings([b,a]),[{memberIds:[a.id,b.id],reason:'warmup-main'}])
 assert.deepEqual(suggestLogicalTrainings([{...b,workoutKey:'other'},a]),[])
 assert.deepEqual(suggestLogicalTrainings([b,a],[b.id]),[])
 assert.deepEqual(suggestLogicalTrainings([{...b,fragmentRole:'restart'},{...a,fragmentRole:'interrupted'}]),[{memberIds:[a.id,b.id],reason:'restart'}])
})
test('confirmed membership is idempotent and can be undone; conflict does not suppress original rows',()=>{
 const rows=[a,b],link={id:'fixture-group',memberIds:[a.id,b.id]}
 const r=resolveLogicalTrainings(rows,[link]);assert.equal(r.groups.length,1);assert.equal(r.unclaimed.length,0);assert.deepEqual(resolveLogicalTrainings(rows,[link]),r)
 assert.deepEqual(resolveLogicalTrainings(rows,[]).unclaimed,rows)
 const bad=resolveLogicalTrainings(rows,[link,{id:'other',memberIds:[a.id,'99999']}]);assert.equal(bad.groups.length,0);assert.equal(bad.conflicts.length,2);assert.deepEqual(bad.unclaimed,rows)
})
test('recording start/end need absolute verified original FIT bounds',()=>{
 assert.equal(recordingEvidence({...a,fitSource:'summary'}),null)
 assert.equal(recordingEvidence({...a,durationS:10000}),null)
})

test('use original FIT session elapsed, not timer duration; reject contradictory summaries and multi-session evidence',()=>{
 const activity={activity_id:'12345',start_time_local:'2025-03-01 10:00:00',sport_type:'running',duration_s:600,distance_m:1000}
 const fit={fit_status:'complete',fit_quality:{source:'original-fit'},fit_sessions:[{startTime:'2025-03-01T09:00:00Z',totalTimerS:600,totalElapsedS:630,totalDistanceM:1000,avgHr:140}]}
 const r=logicalRecordingFromFit(activity,fit)
 assert.equal(r.fitEnd,'2025-03-01T09:10:30.000Z');assert.equal(r.durationS,600);assert.equal(r.avgHr,140)
 assert.equal(logicalRecordingFromFit({...activity,duration_s:800},fit),null)
 assert.equal(logicalRecordingFromFit({...activity,distance_m:2000},fit),null)
 assert.equal(logicalRecordingFromFit(activity,{...fit,fit_sessions:[...fit.fit_sessions,...fit.fit_sessions]}),null)
 assert.equal(logicalRecordingFromFit(activity,{...fit,fit_quality:{source:'summary'}}),null)
})

import {logicalFitSections} from '../src/lib/logicalTraining.mjs'
test('combined FIT sections preserve source boundaries and never synthesize gap laps',()=>{
 const group=logicalTraining([a,b],[a.id,b.id])
 const detail=(p)=>({activity_id:p.id,fit_status:'complete',fit_quality:{source:'original-fit'},fit_laps:[{index:1,startTime:new Date(p.start).toISOString(),timestamp:new Date(p.end).toISOString(),elapsedS:p.elapsedS,movingS:p.timerS,distanceM:p.distanceM,intensity:'active',avgHr:p.avgHr}]})
 const details=group.parts.map(detail)
 const result=logicalFitSections(group,details)
 assert.equal(result.status,'ready')
 assert.deepEqual(result.sections.map(s=>s.activityId),[a.id,b.id])
 assert.equal(result.sections.reduce((n,s)=>n+s.timerS,0),group.timerS)
 assert.equal(result.sections.reduce((n,s)=>n+s.elapsedS,0),group.recordedElapsedS)
 assert.equal(group.unrecordedS,120)
 assert.equal(logicalFitSections(group,details.slice(1)).status,'unavailable')
 assert.equal(logicalFitSections(group,[...details,details[0]]).status,'unavailable')
 const broken=structuredClone(details);broken[0].fit_laps[0].distanceM=0
 assert.equal(logicalFitSections(group,broken).status,'unavailable')
})