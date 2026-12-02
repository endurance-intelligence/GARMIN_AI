import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSevenDayCoach,coachAddDays} from '../src/lib/coachSevenDay.mjs'
import {recoveryAdviceForSnapshot} from '../src/lib/coachRecoveryAdvice.mjs'
import {applyTrainingRhythm} from '../src/lib/trainingRhythm.mjs'

const today='2026-10-22', raceDate='2026-10-10'
const monday=d=>coachAddDays(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const fixture=kind=>{
 const boards=Array.from({length:5},(_,i)=>({start:coachAddDays(monday(today),-7*i),activities:[],manual:[]}))
 const add=(date,activity)=>boards.find(b=>b.start===monday(date)).activities.push({start_time_local:date+'T10:00:00',sport_type:'running',...activity})
 add(raceDate,{activity_id:'fixture-race',duration_s:21600,distance_m:50000,rpe_raw:90,feeling_raw:25})
 // A real, longer easy run was already recorded. The strict return-trial
 // sequence cannot certify a new candidate from it, even with a fresh check.
 add('2026-10-19',{activity_id:'fixture-run',duration_s:3000,distance_m:7000,rpe_raw:30,feeling_raw:75})
 return {today,boards,goal:{goal:{race_date:raceDate,race_name:'Fixture event',distance_km:50}},
 health:{metrics:Array.from({length:35},(_,i)=>({metric_date:coachAddDays(today,i-34),hrv_ms:50,resting_heart_rate:43,sleep_seconds:27000,stress_avg:22,body_battery_max:85})),training:{historyStatus:'complete',truncated:false,runKm7:20,previousRunKm7:30}},
 options:{options:[],choices:[]},plans:{entries:[]},life:{context:{illness_state:'well',blocked_periods:[],run_reviews:[],day_decisions:[],race_recovery_checks:[{raceDate,reportedOn:today,fatigue:0,soreness:0,warning:false}],post_workout_feedback:[]},runs:[],trainingRhythm:{rowing:{days:kind==='rowing'?[4]:[],minutes:30},strength:{days:kind==='strength'?[4]:[],minutes:30}},equipmentProfile:{available:['bodyweight','rowing']}}}
}

test('P11.1: fresh readiness can reopen a preferred gentle complementary slot without clearing running progression',()=>{
 for(const kind of ['rowing','strength']){
  const x=fixture(kind),p=buildSevenDayCoach(x),d=p.days.find(x=>x.date===today)
  assert.equal(p.raceReturn.active,true)
  assert.equal(p.raceReturn.minutes,null)
  assert.equal(d.kind,kind==='rowing'?'rowing':'mobility')
  assert.equal(d.recoverySupplement,true)
  assert.equal(d.minutes,15)
  assert.equal(d.rhythm.find(r=>r.kind===kind).status,'suggested')
  assert.equal(p.days.some(d=>['long','intervals'].includes(d.kind)),false)
  assert.equal(p.weeklyBudgets.find(w=>w.current).target,null)
  const advice=recoveryAdviceForSnapshot(x,p,today)
  assert.match(advice.planText,new RegExp(kind==='rowing'?'Rudern':'Stabi'))
  assert.match(advice.advice,/Rückmeldung/)
  assert.notEqual(advice.level,'balanced')
 }
})

test('P11.1: current symptoms, missing evidence, actual warnings and competing commitments do not become clearance',()=>{
 for(const change of [
  x=>{x.life.context.race_recovery_checks[0].warning=true},
  x=>{x.life.context.race_recovery_checks[0].reportedOn=coachAddDays(today,-3)},
  x=>{x.health.metrics.at(-1).hrv_ms=25},
  x=>{x.health.metrics.at(-1).sleep_seconds=null},
  x=>{x.life.context.illness_state='sick'},
  x=>{x.plans.entries.push({id:'fixture-plan',training_date:today,state:'draft',title:'Existing',sport:'running'})},
  x=>{x.options.options.push({enabled:true,weekday:4,code:'track',sport:'running',title:'Fixture Track'});x.options.choices.push({training_date:today,option_code:'track',choice:'selected'})}
 ]){
  const x=fixture('strength');change(x)
  assert.notEqual(buildSevenDayCoach(x).days.find(d=>d.date===today).recoverySupplement,true)
 }
})

test('P11.1: relaxed complementary slot is bounded to today and never adds a second unit or bypasses equipment',()=>{
 const day={date:today,kind:'recovery',title:'Wettkampf-Wiedereinstieg · Erholung prüfen',minutes:null,sport:'running',approvable:false,reason:'Fixture'}
 const tomorrow={...day,date:coachAddDays(today,1)}
 const rhythm={rowing:{days:[4,5],minutes:60},strength:{days:[4,5],minutes:60}}
 const context={today,protectedPhase:true,recoveryMovementDate:today,equipment:{available:['rowing','bodyweight']}}
 const [a,b]=applyTrainingRhythm([day,tomorrow],rhythm,context)
 assert.equal(a.minutes,15)
 assert.equal(a.rhythm.filter(e=>e.status==='suggested').length,1)
 assert.equal(b.kind,'recovery')
 assert.equal(applyTrainingRhythm([day],rhythm,{...context,equipment:{available:[]}})[0].kind,'recovery')
 assert.equal(applyTrainingRhythm([{...day,selectedGroup:{code:'track'}}],rhythm,context)[0].kind,'recovery')
 assert.equal(applyTrainingRhythm([{...day,title:'Anhaltend niedrige HRV · Erholung'}],rhythm,context)[0].kind,'recovery')
})
