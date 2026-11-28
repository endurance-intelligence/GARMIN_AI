import test from 'node:test'
import assert from 'node:assert/strict'
import {answerCoachQuestion,availableCoachQuestions,resolveCoachQuestion} from '../src/lib/askCoach.mjs'
import {coachRecoveryResponse,recoveryResponsePairs} from '../src/lib/coachRecoveryResponse.mjs'
const today='2026-11-28',d=i=>new Date(Date.parse(today+'T12:00:00Z')-i*86400000).toISOString().slice(0,10)
const mk=()=>{
 const boards=[5,12,19,26,33].map(i=>({start:d(i),activities:[],manual:[]}))
 const metrics=Array.from({length:29},(_,i)=>({metric_date:d(i),hrv_ms:50,resting_heart_rate:45}))
 for(const [i,rpe] of [[4,30],[11,30],[18,30],[6,80],[13,80],[20,80]]){
  const b=boards.find(b=>b.start<=d(i)&&d(i)<=new Date(Date.parse(b.start+'T12:00:00Z')+6*86400000).toISOString().slice(0,10))
  b.activities.push({activity_id:String(i),start_time_local:d(i)+' 16:00:00',sport_type:'running',duration_s:2400,rpe_raw:rpe})
  metrics[i-1].hrv_ms=rpe===80?40:52;metrics[i-1].resting_heart_rate=rpe===80?50:44
 }
 return {today,boards,health:{metrics,training:{historyStatus:'complete',truncated:false}}}
}
test('compare paired next-day values by actual RPE across several weeks',()=>{
 const r=coachRecoveryResponse(mk())
 assert.deepEqual(r.low,{count:3,weeks:3,hrvDelta:2,pulseDelta:-1})
 assert.deepEqual(r.high,{count:3,weeks:3,hrvDelta:-10,pulseDelta:5})
})
test('do not learn from partial syncs, mixed sessions, missing dates or unrecorded RPE',()=>{
 const a=mk();a.health.training.historyStatus='unknown';assert.equal(coachRecoveryResponse(a),null)
 const b=mk();const row=b.boards.flatMap(x=>x.activities).find(x=>x.rpe_raw===80);b.boards.find(x=>x.activities.includes(row)).activities.push({...row,activity_id:'other',sport_type:'cycling'});assert.equal(coachRecoveryResponse(b),null)
 const c=mk();c.health.metrics=c.health.metrics.filter(x=>x.metric_date!==d(4));assert.equal(coachRecoveryResponse(c),null)
 const e=mk();e.boards.flatMap(x=>x.activities).find(x=>x.rpe_raw===80).rpe_raw=null;assert.equal(coachRecoveryResponse(e),null)
})

test('manual activity on another day does not invalidate the whole ISO week',()=>{
 const x=mk();x.boards[0].manual.push({session_date:d(2),kind:'rowing'})
 assert.ok(coachRecoveryResponse(x))
 x.boards[0].manual.push({session_date:d(4),kind:'rowing'})
 assert.equal(coachRecoveryResponse(x),null)
})

test('local Coach answers from the same observed recovery pattern and hides unavailable question',()=>{
 const x=mk()
 const snapshot={health:x.health,boards:x.boards,plans:{entries:[]},goal:{},life:{context:{}}}
 const plan={today,days:[{date:today,kind:'easy',title:'Locker',reason:'Test',minutes:30}],signals:[],attention:true}
 const req={today,snapshot,plan}
 assert.ok(availableCoachQuestions(req).some(q=>q.id==='recoveryResponse'))
 assert.equal(resolveCoachQuestion('Wie erhole ich mich nach lockeren und harten Läufen?'),'recoveryResponse')
 const r=answerCoachQuestion({...req,topic:'recoveryResponse'})
 assert.match(r.body[0],/HRV \+2 ms, Ruhepuls -1 bpm/)
 assert.match(r.body[1],/HRV -10 ms, Ruhepuls \+5 bpm/)
 assert.match(r.body.join(' '),/keine gesicherte Ursache/)
 const insufficient={...req,snapshot:{...snapshot,health:{...x.health,metrics:[]}}}
 assert.ok(!availableCoachQuestions(insufficient).some(q=>q.id==='recoveryResponse'))
 assert.match(answerCoachQuestion({...insufficient,topic:'recoveryResponse'}).title,/fehlen/)
})

test('single-session recovery details need valid pairs but not RPE or a learned population',()=>{
 const x=mk(),run=x.boards.flatMap(b=>b.activities).find(a=>a.activity_id==='4')
 run.rpe_raw=null
 const pair=recoveryResponsePairs(x).find(p=>p.activityId==='4')
 assert.deepEqual([pair.date,pair.nextDate,pair.rpe,pair.hrvBefore,pair.hrvAfter,pair.pulseBefore,pair.pulseAfter],[d(4),d(3),null,50,52,45,44])
 assert.equal(coachRecoveryResponse(x),null)
 const snapshot={health:x.health,boards:x.boards,plans:{entries:[]},goal:{},life:{context:{}}}
 const plan={today,days:[{date:today,kind:'easy',title:'Locker',reason:'Test',minutes:30}]}
 const a=answerCoachQuestion({topic:'lastRun',today,snapshot,plan})
 assert.match(a.body.join(' '),/Am Folgetag.*HRV 50 → 52 ms, Ruhepuls 45 → 44 bpm/)
 x.boards[0].manual.push({session_date:d(4),kind:'rowing'})
 assert.ok(!recoveryResponsePairs(x).some(p=>p.activityId==='4'))
})
test('recovery pair is withheld with duplicate dates or activities, future or missing measurements',()=>{
 const x=mk()
 x.health.metrics.push({...x.health.metrics.find(r=>r.metric_date===d(3))})
 assert.ok(!recoveryResponsePairs(x).some(p=>p.activityId==='4'))
 const y=mk()
 y.boards[0].activities.push({...y.boards[0].activities[0],activity_id:'other'})
 assert.ok(!recoveryResponsePairs(y).some(p=>p.activityId==='4'))
 const z=mk()
 z.health.metrics=z.health.metrics.filter(r=>r.metric_date!==d(3))
 assert.ok(!recoveryResponsePairs(z).some(p=>p.activityId==='4'))
})
