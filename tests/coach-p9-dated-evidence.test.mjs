import test from 'node:test'
import assert from 'node:assert/strict'
import {recoveryRisk} from '../src/lib/recoveryRisk.mjs'
import {buildSevenDayCoach,coachAddDays} from '../src/lib/coachSevenDay.mjs'
import {coachRecoveryAdvice,recoveryAdviceForSnapshot} from '../src/lib/coachRecoveryAdvice.mjs'
import {analyzeAutoRaceRecovery,assessRaceReturn} from '../src/lib/raceRecoveryIntelligence.mjs'
const today='2026-10-20'
const shift=coachAddDays
const monday=d=>shift(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const base=()=>({today,health:{metrics:Array.from({length:30},(_,i)=>({metric_date:shift(today,i-29),hrv_ms:50,resting_heart_rate:43,sleep_seconds:27000,stress_avg:22,body_battery_max:85})),training:{historyStatus:'complete',truncated:false,runKm7:20,previousRunKm7:30}},boards:Array.from({length:5},(_,i)=>({start:shift(monday(today),-7*i),activities:[],manual:[]})),options:{options:[{enabled:true,weekday:2,code:'track',sport:'running',title:'Fixture Track'}],choices:[{training_date:today,option_code:'track',choice:'selected'}]},plans:{entries:[]},life:{context:{illness_state:'well',blocked_periods:[],run_reviews:[],day_decisions:[],race_recovery_checks:[],post_workout_feedback:[]},runs:[]}})
test('missing morning is not a current measured abnormality; history remains dated',()=>{
 const x=base();x.health.metrics.pop();x.health.metrics.at(-1).hrv_ms=25
 const risk=recoveryRisk({today,history:x.health.metrics,training:x.health.training})
 assert.equal(risk.lowHrv,false);assert.equal(risk.fresh,false);assert.equal(risk.limited,true)
 assert.equal(risk.historicalFlags[1],true);assert.equal(risk.latest.metric_date,shift(today,-1))
 assert.deepEqual(risk.missingMorning,['sleep_seconds','hrv_ms','resting_heart_rate'])
 const p=buildSevenDayCoach(x)
 assert.ok(p.attention);assert.notEqual(p.days[0].selectedGroup?.advice,'review')
 assert.deepEqual(p.recoveryEvidence.missingMorning,risk.missingMorning)
 const a=recoveryAdviceForSnapshot(x,p,today)
 assert.match(a.advice,/Für heute fehlen/);assert.notEqual(a.level,'balanced')
})
test('actual current abnormality is explained with date, value and personal reference',()=>{
 const x=base();x.health.metrics.at(-1).hrv_ms=30
 const p=buildSevenDayCoach(x);const a=recoveryAdviceForSnapshot(x,p,today)
 assert.equal(p.recoveryEvidence.date,today)
 const row=p.recoveryEvidence.objective.find(r=>r.key==='hrv')
 assert.ok(row);assert.match(row.text,/30 ms statt 50 ms/);assert.equal(row.date,today)
 assert.match(a.evidence,/30 ms statt 50 ms/);assert.notEqual(p.days[0].selectedGroup?.advice,'review')
})
test('missing a single expected morning measurement is explicitly limited',()=>{
 const x=base();x.health.metrics.at(-1).sleep_seconds=null
 const r=recoveryRisk({today,history:x.health.metrics})
 assert.equal(r.limited,true);assert.deepEqual(r.missingMorning,['sleep_seconds'])
 assert.equal(buildSevenDayCoach(x).recoveryEvidence.limited,true)
})
test('positive recent subjective recovery is acknowledged without ignoring missing morning data or warnings',()=>{
 const x=base(),raceDate=shift(today,-10)
 x.goal={goal:{race_date:raceDate,race_name:'Fixture event',distance_km:50}}
 x.boards.find(b=>b.start===monday(raceDate)).activities.push({activity_id:'race',start_time_local:raceDate+'T08:00:00',sport_type:'running',duration_s:21600,distance_m:50000,rpe_raw:90,feeling_raw:25})
 x.life.context.race_recovery_checks.push({raceDate,reportedOn:today,fatigue:0,soreness:0,warning:false})
 x.health.metrics.pop()
 const race=analyzeAutoRaceRecovery({...x,goal:x.goal.goal})
 const r=assessRaceReturn({...x,race})
 assert.equal(r.status,'observe');assert.equal(r.minutes,null)
 assert.match(r.reason,/Rückmeldung ist positiv/);assert.match(r.reason,/fehlen eindeutige Morgenwerte/)
 const p=buildSevenDayCoach(x),a=recoveryAdviceForSnapshot(x,p,today)
 assert.match(a.evidence,/positiv/);assert.notEqual(a.level,'balanced')
 x.life.context.race_recovery_checks[0].warning=true
 const warned=buildSevenDayCoach(x)
 assert.equal(coachRecoveryAdvice({today,history:x.health.metrics,plan:warned}).level,'pause')
})
test('conflicting duplicate-day readings are not used to authorize quality',()=>{
 const x=base();x.health.metrics.push({...x.health.metrics.at(-1),hrv_ms:80})
 const r=recoveryRisk({today,history:x.health.metrics})
 assert.equal(r.fresh,false);assert.equal(r.limited,true)
})
