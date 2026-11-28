import test from 'node:test'
import assert from 'node:assert/strict'
import {coachRecoveryDuration} from '../src/lib/coachRecoveryDuration.mjs'
const today='2026-11-28',d=i=>new Date(Date.parse(today+'T12:00:00Z')-i*86400000).toISOString().slice(0,10)
const mk=()=>{
 const boards=[5,12,19,26,33].map(i=>({start:d(i),activities:[],manual:[]}))
 const metrics=Array.from({length:29},(_,i)=>({metric_date:d(i),hrv_ms:50,resting_heart_rate:45}))
 for(const i of [7,14,21]){
  const b=boards.find(b=>b.start<=d(i)&&d(i)<=new Date(Date.parse(b.start+'T12:00:00Z')+6*86400000).toISOString().slice(0,10))
  b.activities.push({activity_id:String(i),start_time_local:d(i)+' 16:00:00',sport_type:'running',duration_s:2400,rpe_raw:80})
  Object.assign(metrics[i-1],{hrv_ms:40,resting_heart_rate:51})
 }
 Object.assign(metrics[12],{hrv_ms:40,resting_heart_rate:51})
 Object.assign(metrics[19],{hrv_ms:40,resting_heart_rate:51})
 Object.assign(metrics[18],{hrv_ms:40,resting_heart_rate:51})
 return {today,boards,health:{metrics,training:{historyStatus:'complete',truncated:false}}}
}
test('counts observed approach on day two, day three and not by day three separately',()=>{
 assert.deepEqual(coachRecoveryDuration(mk()),{count:3,weeks:3,day2:1,day3:1,notByDay3:1})
})
test('missing or duplicate follow-up, extra activity and unrated runs cannot become recovery failures',()=>{
 const missing=mk();missing.health.metrics=missing.health.metrics.filter(r=>r.metric_date!==d(4))
 assert.equal(coachRecoveryDuration(missing),null)
 const duplicate=mk();duplicate.health.metrics.push({...duplicate.health.metrics.find(r=>r.metric_date===d(4))})
 assert.equal(coachRecoveryDuration(duplicate),null)
 const extra=mk();extra.boards.find(b=>b.start===d(5)).manual.push({session_date:d(5),kind:'rowing'})
 assert.equal(coachRecoveryDuration(extra),null)
 const unrated=mk();unrated.boards.flatMap(b=>b.activities)[0].rpe_raw=null
 assert.equal(coachRecoveryDuration(unrated),null)
 const incomplete=mk();incomplete.health.training.truncated=true
 assert.equal(coachRecoveryDuration(incomplete),null)
})
test('a temporary return on day two does not establish a sustained approach',()=>{
 const x=mk();Object.assign(x.health.metrics[4],{hrv_ms:40,resting_heart_rate:51})
 assert.deepEqual(coachRecoveryDuration(x),{count:3,weeks:3,day2:0,day3:1,notByDay3:2})
})
