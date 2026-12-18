import test from 'node:test'
import assert from 'node:assert/strict'
import {shiftDay} from '../src/lib/healthOverview.mjs'
import {healthIntelligence} from '../src/lib/healthIntelligence.mjs'
import {recoveryRisk} from '../src/lib/recoveryRisk.mjs'
import {coachRecoveryResponse} from '../src/lib/coachRecoveryResponse.mjs'

const today='2026-01-19'
const day=n=>shiftDay(today,n)
const monday=d=>shiftDay(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const baseline=()=>Array.from({length:90},(_,i)=>({metric_date:day(i-89),hrv_ms:60,resting_heart_rate:48,sleep_seconds:28800,stress_avg:35,body_battery_max:80}))
const training={runKm7:45,previousRunKm7:42,minutes7:300,previousMinutes7:275,historyStatus:'complete',truncated:false}
const result=(rows,boards=[],extra={})=>healthIntelligence({today,health:{metrics:rows,training,...extra},boards})
const metric=(model,key)=>model.daily.find(m=>m.key===key)
function boardsFixture(){
 const rows=baseline(),byWeek=new Map()
 for(let i=-28;i<=0;i++)byWeek.set(monday(day(i)),{start:monday(day(i)),activities:[],manual:[]})
 const add=(n,sport,h,rpe)=>{
  const date=day(n)
  byWeek.get(monday(date)).activities.push({activity_id:'synthetic-'+n,activity_name:'Fixture',sport_type:sport,start_time_local:date+'T'+h+':00:00',duration_s:1800,distance_m:5000,rpe_raw:rpe})
 }
 for(const n of [-27,-20,-13,-6])add(n,'running','09',30)
 for(const n of [-25,-18,-11,-4])add(n,'running','19',90)
 for(const n of [-24,-17,-10,-3]){
  const date=day(n)
  byWeek.get(monday(date)).manual.push({id:'manual-'+n,session_date:date,kind:'strength',duration_minutes:30,rpe:5,exercise_ids:['goblet-squat']})
 }
 return {rows,boards:[...byWeek.values()]}
}
test('daily evidence matches shared risk, includes positive facts and excludes partial today stress',()=>{
 const rows=baseline()
 Object.assign(rows.at(-1),{hrv_ms:45,resting_heart_rate:56,sleep_seconds:21600,stress_avg:100,body_battery_max:0})
 Object.assign(rows.at(-2),{stress_avg:18,body_battery_max:95})
 const model=result(rows)
 assert.equal(model.status,'observe')
 assert.equal(model.limited,false)
 assert.deepEqual(model.signals.map(s=>s.key),recoveryRisk({today,history:rows,training}).evidence.map(s=>s.key))
 assert.equal(metric(model,'hrv_ms').previous,60)
 assert.equal(metric(model,'hrv_ms').delta,-15)
 assert.equal(metric(model,'stress_avg').day,day(-1))
 assert.equal(metric(model,'stress_avg').current,18)
 assert.equal(metric(model,'body_battery_max').current,95)
 assert.ok(model.positive.some(p=>p.key==='stress_avg'))
 assert.ok(model.tips.some(x=>x.title==='Schlaf Raum geben'))
 assert.equal(model.load.km,45)
})
test('missing, future, duplicates and divergent snapshot history never certify readiness or fabricate values',()=>{
 const rows=baseline(),latest=rows.at(-1)
 const recent=structuredClone(rows)
 const long=[...rows.slice(0,-1),{...latest,hrv_ms:null,sleep_seconds:null},{metric_date:day(1),hrv_ms:10}]
 const model=result(recent,[],{longRecoveryMetrics:long})
 assert.equal(metric(model,'hrv_ms').current,null)
 assert.equal(metric(model,'sleep_seconds').current,null)
 assert.equal(model.limited,true)
 const duplicate=result([...rows,{...latest,hrv_ms:15}])
 assert.equal(metric(duplicate,'hrv_ms').current,null)
 assert.equal(duplicate.limited,true)
 assert.equal(result([],[],{longRecoveryMetrics:[]}).observed,0)
 assert.equal(result([],[],{training:{...training,truncated:true}}).load,null)
 assert.equal(healthIntelligence({today:'2026-02-31',health:{metrics:[]}}),null)
})
test('report uses only disjoint completed calendar windows and explicit sample counts',()=>{
 const rows=baseline()
 for(let n=-7;n<=-1;n++)rows.find(r=>r.metric_date===day(n)).stress_avg=20
 rows.at(-1).stress_avg=100
 const model=result(rows)
 assert.equal(model.weekly.start,day(-7))
 assert.equal(model.weekly.end,day(-1))
 assert.equal(model.weekly.priorEnd,day(-8))
 assert.equal(model.weekly.items.find(m=>m.key==='stress_avg').current,20)
 assert.equal(model.weekly.items.find(m=>m.key==='stress_avg').previous,35)
 assert.equal(model.monthly.items[0].currentCount,28)
 const sparse=result(rows.filter(r=>r.metric_date<day(-7)||r.metric_date>=day(-2)))
 assert.equal(sparse.weekly.items[0].current,null)
 assert.equal(sparse.weekly.items[0].currentCount,2)
 assert.equal(sparse.weekly.items[0].delta,null)
})
test('patterns use actual isolated recorded/manual workouts, paired next-day values and same Coach learning',()=>{
 const {rows,boards}=boardsFixture()
 for(const n of [-25,-18,-11,-4])rows.find(r=>r.metric_date===day(n+1)).sleep_seconds=25200
 const model=result(rows,boards)
 assert.equal(model.patterns.lateSleep.late.count,4)
 assert.equal(model.patterns.lateSleep.late.median,420)
 assert.equal(model.patterns.lateSleep.earlier.median,480)
 assert.ok(model.patterns.stress.weekday.count>=3)
 assert.equal(model.patterns.sports.find(s=>s.kind==='kettlebell').count,4)
 assert.equal(model.patterns.sports.find(s=>s.kind==='running').count,8)
 assert.equal(model.patterns.weeklyBlocks.length,4)
 assert.ok(model.patterns.weeklyBlocks.every(w=>w.count===3&&w.minutes===90))
 assert.deepEqual(model.patterns.response,coachRecoveryResponse({today,boards,health:{metrics:rows,training}}))
})
test('invalid board history, ambiguous same-day sessions, missing samples and no start time cannot form patterns',()=>{
 const {rows,boards}=boardsFixture()
 const incomplete=result(rows,boards,{training:{...training,historyStatus:'partial'}})
 assert.equal(incomplete.patterns.historyComplete,false)
 assert.equal(incomplete.patterns.lateSleep,null)
 assert.equal(incomplete.patterns.sports.length,0)
 assert.deepEqual(incomplete.patterns.weeklyBlocks,[])
 for(const b of boards){
  b.activities=b.activities.flatMap(a=>[a,{...a,activity_id:a.activity_id+'-second'}])
 }
 const ambiguous=result(rows,boards)
 assert.equal(ambiguous.patterns.lateSleep,null)
 assert.equal(ambiguous.patterns.sports.some(s=>s.kind==='running'),false)
 const partial=result(rows.filter(r=>r.metric_date>=day(-2)),boards)
 assert.equal(partial.patterns.lateSleep,null)
 assert.equal(partial.patterns.stress,null)
 assert.equal(partial.patterns.sports.length,0)
})
