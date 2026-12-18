import test from 'node:test'
import assert from 'node:assert/strict'
import {deriveCoachCapacity,stableCycleSlot,confirmedLoop,isolatedDailyCaution} from '../src/lib/coachPeriodization.mjs'
import {buildLongTermCoachPlan} from '../src/lib/coachLongTermPlan.mjs'
import {buildSevenDayCoach,coachAddDays,coachMonday} from '../src/lib/coachSevenDay.mjs'
import {applyAdaptiveVolume} from '../src/lib/coachAdaptiveVolume.mjs'
const today='2026-10-12',monday=coachMonday(today)
const date=n=>coachAddDays(today,n)
const run=(d,id,km,min)=>({activity_id:id,sport_type:'running',start_time_local:d+'T09:00:00',distance_m:km*1000,duration_s:min*60,rpe_raw:40,feeling_raw:75})
const fixture=()=>({
 today,goal:{goal:{race_date:'2026-12-05',race_name:'Test-Ultra',distance_km:100,preparation_mode:'classic'}},
 health:{training:{runKm7:44,previousRunKm7:44,historyStatus:'complete',truncated:false},metrics:Array.from({length:30},(_,i)=>({metric_date:date(i-29),hrv_ms:60,resting_heart_rate:48,sleep_seconds:28800}))},
 boards:[{start:monday,activities:[],manual:[]},...Array.from({length:8},(_,i)=>{const start=date(-7*(i+1));return {start,manual:[],activities:[[1,8,50],[3,8,50],[5,8,50],[6,20,120]].map(([d,k,m])=>run(coachAddDays(start,d),'w'+i+'d'+d,k,m))}})],
 options:{options:[],choices:[]},plans:{entries:[],historyFrom:date(-45)},
 life:{context:{illness_state:'well',blocked_periods:[]},goalStrategy:{race_date:'2026-12-05',race_name:'Test-Ultra',course_mode:'laps',loop_km:6.7}}
})
test('completed normal weeks produce measured reference and supported long duration; race and aftermath excluded',()=>{
 const f=fixture(),c=deriveCoachCapacity({today,boards:f.boards,raceDates:[date(-21)],majorRaceDates:[date(-21)]})
 assert.equal(c.baselineKm,44);assert.equal(c.longMinutes,null);assert.equal(c.measuredWeeks,6)
 const normal=deriveCoachCapacity({today,boards:f.boards})
 assert.equal(normal.longMinutes,120);assert.equal(normal.measuredWeeks,8);assert.deepEqual(normal.runDays,[2,4,6,7])
 const reduced=fixture();reduced.boards[1].activities=reduced.boards[1].activities.slice(0,1)
 const r=deriveCoachCapacity({today,boards:reduced.boards})
 assert.equal(r.baselineKm,44);assert.equal(r.stable,false);assert.equal(r.currentCapKm,9)
})
test('strategy remains calendar-anchored and longer runs are based on evidence, not race distance',()=>{
 const f=fixture(),p=buildLongTermCoachPlan({...f,options:[]})
 assert.equal(p.baselineKm,44);assert.equal(p.capacity.longMinutes,120)
 assert.ok(p.weeks.some(w=>w.longRunMinutes>=100&&w.keyStimulus?.includes('6.7 km')))
 assert.equal(stableCycleSlot(p.weeks[1].start,p.raceDate),stableCycleSlot(coachAddDays(p.weeks[0].start,7),p.raceDate))
 assert.equal(confirmedLoop(f.goal.goal,{...f.life.goalStrategy,race_name:'anderes Rennen'}),null)
})
test('isolated signal preserves strategic phase and routine but never offers more intensity',()=>{
 const f=fixture(),baseline=buildLongTermCoachPlan({...f,options:[]})
 f.health.metrics.at(-1).hrv_ms=45
 const p=buildLongTermCoachPlan({...f,options:[]})
 assert.deepEqual(p.weeks.map(w=>[w.phase,w.deload]),baseline.weeks.map(w=>[w.phase,w.deload]))
 const daily=buildSevenDayCoach(f)
 assert.ok(daily.days.every(d=>!['long','intervals','tempo'].includes(d.kind)))
 assert.ok(daily.days.some(d=>d.kind==='easy'))
 assert.ok(daily.weeklyBudgets.every(w=>w.target===null))
})
test('illness and persistent warning continue to protect the athlete; approved entries unchanged',()=>{
 const f=fixture();f.life.context.illness_state='sick'
 f.plans.entries=[{id:'confirmed',training_date:date(0),state:'confirmed',title:'Bestehender Termin',sport:'running'}]
 let p=buildSevenDayCoach(f)
 assert.equal(p.days[0].kind,'illness');assert.equal(f.plans.entries[0].state,'confirmed');assert.ok(p.days.slice(1).every(d=>!['long','intervals','tempo'].includes(d.kind)))
 const r=fixture();for(const m of r.health.metrics.slice(-14))m.hrv_ms=25
 p=buildLongTermCoachPlan({...r,options:[]});assert.ok(p.weeks.slice(0,1).every(w=>w.targetKm===null&&w.qualityOptions===0))
})
test('progress never shortens a longer supported run',()=>{
 const days=[{date:today,kind:'long',sport:'running',minutes:120,approvable:true}]
 assert.equal(applyAdaptiveVolume(days,{status:'progress',reason:'test'},{today}).days[0].minutes,120)
})
test('normal established routine actually offers a longer controlled time-on-feet session',()=>{
 const f=fixture(),p=buildSevenDayCoach(f)
 const long=p.days.find(d=>d.kind==='long')
 assert.ok(long,JSON.stringify(p.days.map(d=>[d.date,d.kind,d.minutes])))
 assert.ok(long.minutes>=90&&long.minutes<=120)
})
