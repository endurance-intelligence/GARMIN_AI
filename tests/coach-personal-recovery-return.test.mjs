import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSevenDayCoach,coachAddDays} from '../src/lib/coachSevenDay.mjs'
import {analyzeAutoRaceRecovery,assessRaceReturn,raceReturnCandidateDate} from '../src/lib/raceRecoveryIntelligence.mjs'
import {personalRecoveryWindow} from '../src/lib/coachRecoveryDuration.mjs'
import {buildLongTermCoachPlan} from '../src/lib/coachLongTermPlan.mjs'
import {applyRecentCoachImpact} from '../src/lib/coachNextImpact.mjs'
import {coachRecoveryAdvice} from '../src/lib/coachRecoveryAdvice.mjs'
import {buildCoachDailyBrief} from '../src/lib/coachDailyBrief.mjs'
import {buildCoachStructuredSnapshot,coachWorkoutAllowed,coachWorkoutDuration} from '../supabase/functions/_shared/coach-structured-workout.mjs'
import {readFileSync} from 'node:fs'
const shift=coachAddDays
const monday=d=>shift(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const base=today=>{
 const boards=Array.from({length:5},(_,i)=>({start:shift(monday(today),-7*i),activities:[],manual:[]}))
 return {today,boards,health:{metrics:Array.from({length:30},(_,i)=>({metric_date:shift(today,i-29),hrv_ms:50,resting_heart_rate:43,sleep_seconds:27000})),training:{historyStatus:'complete',truncated:false,runKm7:20,previousRunKm7:30}},options:{options:[],choices:[]},plans:{entries:[]},life:{context:{illness_state:'well',blocked_periods:[],run_reviews:[],day_decisions:[],race_recovery_checks:[],post_workout_feedback:[]},runs:[]}}
}
const addRun=(x,d,id,overrides={})=>x.boards.find(b=>b.start===monday(d)).activities.push({activity_id:id,start_time_local:d+'T10:00:00',sport_type:'running',duration_s:1200,distance_m:3000,rpe_raw:30,feeling_raw:75,...overrides})
const raceDate='2026-10-10'
const check=(x,date,extra={})=>x.life.context.race_recovery_checks.push({raceDate,reportedOn:date,fatigue:0,soreness:0,warning:false,...extra})
const raceCase=(today='2026-10-19')=>{
 const x=base(today)
 x.goal={goal:{race_date:raceDate,race_name:'Synthetic event',distance_km:50}}
 addRun(x,raceDate,'race',{duration_s:21600,distance_m:50000,rpe_raw:90,feeling_raw:25})
 check(x,today)
 return x
}
const returnState=x=>assessRaceReturn({...x,race:analyzeAutoRaceRecovery({...x,goal:x.goal.goal})})
test('fresh positive recovery opens one short trial, not a calendar of unobserved follow-up workouts',()=>{
 const x=raceCase(),state=returnState(x)
 assert.equal(state.status,'first')
 const plan=buildSevenDayCoach(x)
 assert.equal(plan.days[0].kind,'return_easy')
 assert.equal(plan.days[0].minutes,20)
 assert.equal(plan.days.filter(d=>d.kind==='return_easy').length,1)
 assert.equal(plan.days.some(d=>d.kind==='long'||d.kind==='intervals'),false)
 assert.equal(plan.weeklyBudgets.find(w=>w.current).target,null)
})
test('each real trial requires its own next-day report and objective response; no duplicate progression',()=>{
 const x=raceCase('2026-10-20')
 addRun(x,'2026-10-17','trial-a')
 check(x,'2026-10-18')
 assert.equal(returnState(x).status,'next')
 assert.equal(returnState(x).minutes,25)
 addRun(x,'2026-10-19','trial-b',{duration_s:1800,distance_m:4500})
 assert.equal(returnState(x).status,'rebuild')
 assert.equal(returnState(x).count,2)
 const missing=structuredClone(x)
 missing.life.context.race_recovery_checks=missing.life.context.race_recovery_checks.filter(c=>c.reportedOn!=='2026-10-18')
 assert.equal(returnState(missing).count,1)
 const adverse=structuredClone(x)
 adverse.life.context.post_workout_feedback=[{activityId:'trial-b',symptoms:'clear',rpe:8}]
 assert.equal(returnState(adverse).minutes,null)
 const bad=structuredClone(x)
 bad.health.metrics.find(m=>m.metric_date==='2026-10-20').hrv_ms=25
 assert.equal(returnState(bad).minutes,null)
})
test('missed next-day feedback permits only a repeat trial; ambiguous activity and stale data cannot count as success',()=>{
 const x=raceCase('2026-10-20')
 addRun(x,'2026-10-17','trial')
 assert.equal(returnState(x).status,'retry')
 assert.equal(returnState(x).minutes,20)
 const ambiguous=structuredClone(x)
 addRun(ambiguous,'2026-10-17','duplicate')
 assert.equal(returnState(ambiguous).minutes,null)
 const incomplete=structuredClone(x);incomplete.health.metrics.at(-1).sleep_seconds=null
 assert.equal(returnState(incomplete).minutes,null)
 const warning=structuredClone(x);warning.life.context.race_recovery_checks[0].warning=true
 assert.equal(buildSevenDayCoach(warning).days[0].kind,'illness')
})
test('confirmed group and saved plans remain facts; a protected return never creates a second workout',()=>{
 const x=raceCase()
 x.options={options:[{enabled:true,weekday:1,code:'football',sport:'football',title:'Fixture Fußball'}],choices:[{training_date:x.today,option_code:'football',choice:'selected'}]}
 const d=buildSevenDayCoach(x).days[0]
 assert.equal(d.selectedGroup.advice,'skip')
 assert.equal(d.approvable,false)
 x.plans.entries=[{training_date:x.today,state:'pending',title:'Fixture Plan',archive_snapshot:{sourceKind:'coach',coachKind:'return_easy'}}]
 const p=buildSevenDayCoach(x)
 assert.equal(p.days[0].kind,'existing')
 assert.equal(p.days[0].title,'Fixture Plan')
 assert.ok(!p.days.some(d=>d.kind==='return_easy'))
})
test('past race and next goal use the same return protection in weekly and long-term plans',()=>{
 const x=raceCase()
 x.racePortfolio={others:[x.goal.goal]}
 x.goal={goal:{race_date:'2027-03-15',race_name:'Next fixture',distance_km:30}}
 const p=buildSevenDayCoach(x)
 const roadmap=buildLongTermCoachPlan(x)
 assert.equal(p.raceReturn.status,'first')
 assert.equal(p.weeklyBudgets.find(w=>w.current).target,null)
 assert.equal(roadmap.weeks[0].targetKm,null)
 assert.equal(roadmap.weeks[0].qualityOptions,0)
})
test('personal evidence adds a bounded recovery day only while a similar actual hard run remains adverse',()=>{
 const x=base('2026-10-31')
 const date=n=>shift(x.today,-n)
 for(const i of [7,14,21]){
  addRun(x,date(i),'past-'+i,{duration_s:2400,rpe_raw:80})
  for(const n of [1,2,3])Object.assign(x.health.metrics.find(m=>m.metric_date===date(i-n)),{hrv_ms:40,resting_heart_rate:49})
 }
 addRun(x,date(2),'recent',{duration_s:2400,rpe_raw:80})
 for(const i of [1,0])Object.assign(x.health.metrics.find(m=>m.metric_date===date(i)),{hrv_ms:40,resting_heart_rate:49})
 const personal=personalRecoveryWindow(x)
 assert.equal(personal.delayed,3)
 assert.equal(personal.until,date(-1))
 const p=buildSevenDayCoach(x)
 assert.equal(p.days[0].kind,'recovery')
 assert.match(p.days[0].reason,/vergleichbaren harten Läufen/)
 const recovered=structuredClone(x)
 Object.assign(recovered.health.metrics.at(-1),{hrv_ms:50,resting_heart_rate:43})
 assert.equal(personalRecoveryWindow(recovered),null)
 const missing=structuredClone(x);missing.health.metrics=missing.health.metrics.filter(m=>m.metric_date!==date(0))
 assert.equal(personalRecoveryWindow(missing),null)
})
test('a prior correction takes precedence over another next-impact adjustment',()=>{
 const days=[{date:'2026-10-19',kind:'easy',minutes:40,approvable:true,title:'Fixture',reason:'Fixture'}]
 const impact={status:'reduce',fresh:true,severe:true,evidence:'Fixture',reason:'Fixture'}
 const result=applyRecentCoachImpact(days,impact,{today:days[0].date,otherAdjustment:true})
 assert.deepEqual(result.days,days)
 assert.equal(result.impact.effect,'protected')
})
test('health coach does not say the athlete chose rest when there is a race warning and confirmed attendance',()=>{
 const x=raceCase();x.life.context.race_recovery_checks[0].warning=true
 const plan=buildSevenDayCoach(x)
 const advice=coachRecoveryAdvice({today:x.today,history:x.health.metrics,plan})
 assert.equal(advice.level,'pause')
})

test('server candidate is exact and race authorization is separate from illness return and browser input',()=>{
 const x=raceCase(),p=buildSevenDayCoach(x)
 const rd=raceReturnCandidateDate(p,x.today,20)
 assert.equal(rd,raceDate)
 assert.equal(raceReturnCandidateDate(p,x.today,25),null)
 assert.equal(raceReturnCandidateDate(p,x.today,20,'2026-10-11'),null)
 assert.equal(raceReturnCandidateDate(p,shift(x.today,1),20),null)
 const context=x.life.context
 assert.equal(coachWorkoutAllowed(context,'return_easy',x.today),false)
 assert.equal(coachWorkoutAllowed(context,'return_easy',x.today,true),true)
 assert.equal(coachWorkoutAllowed({...context,illness_state:'sick'},'return_easy',x.today,true),false)
 assert.equal(coachWorkoutAllowed({...context,illness_state:'returning'},'return_easy',x.today),true)
 assert.equal(coachWorkoutAllowed({...context,illness_state:'returning'},'return_easy',x.today,true),false)
 const input={kind:'return_easy',minutes:20,title:'Fixture',startTime:'18:00',raceReturnDate:'2026-01-01'}
 assert.equal(buildCoachStructuredSnapshot(input).raceReturnDate,undefined)
 const approved=buildCoachStructuredSnapshot(input,rd)
 assert.equal(approved.raceReturnDate,raceDate)
 assert.equal(coachWorkoutDuration(approved),1200)
 const guard=readFileSync(new URL('../supabase/functions/_shared/quality-guard.ts',import.meta.url),'utf8')
 const api=readFileSync(new URL('../supabase/functions/garmin-training-plan/index.ts',import.meta.url),'utf8')
 const publish=readFileSync(new URL('../supabase/functions/garmin-intervals/index.ts',import.meta.url),'utf8')
 assert.match(guard,/raceReturnCandidateDate\(plan,date,minutes,expectedRaceDate\)/)
 assert.equal((api.match(/await currentRaceReturnCandidate\(/g)||[]).length,3)
 assert.match(publish,/await currentRaceReturnCandidate\(db,user.id,plan.training_date/)
 assert.match(publish,/plan.state!=='pending'\|\|!plan.approved_at/)
})

// Regression: already resumed training is not a new trial programme.
test('B1: positive check after three real running days recognizes resumed routine, including a longer run',()=>{
 const x=raceCase('2026-10-22')
 addRun(x,'2026-10-16','routine-a',{duration_s:2700})
 addRun(x,'2026-10-18','routine-b',{duration_s:3000,rpe_raw:50})
 addRun(x,'2026-10-20','routine-c',{duration_s:2400,rpe_raw:null,feeling_raw:null})
 const state=returnState(x)
 assert.equal(state.status,'routine')
 assert.equal(state.active,false)
 assert.equal(state.count,3)
 const p=buildSevenDayCoach(x)
 assert.equal(p.raceReturn.status,'routine')
 assert.ok(!p.days.some(d=>d.kind==='return_easy'||/Wettkampf-Wiedereinstieg/.test(d.title)))
 // Keep the existing early-race quality guard: no new interval authorization.
 assert.ok(!p.days.some(d=>d.kind==='intervals'))
 const shortSleep=structuredClone(x)
 shortSleep.health.metrics.at(-1).sleep_seconds=20160
 assert.equal(returnState(shortSleep).status,'routine')
 const sleepPlan=buildSevenDayCoach(shortSleep)
 const advice=coachRecoveryAdvice({today:x.today,history:shortSleep.health.metrics,plan:sleepPlan,training:shortSleep.health.training,context:shortSleep.life.context})
 assert.notEqual(advice.level,'balanced')
 assert.ok(!sleepPlan.days.some(d=>d.kind==='intervals'))
 for(const mutate of [
  y=>{y.life.context.race_recovery_checks[0].warning=true},
  y=>{y.life.context.race_recovery_checks[0].reportedOn='2026-10-19'},
  y=>{y.health.metrics.at(-1).hrv_ms=25},
  y=>{y.health.metrics.at(-1).resting_heart_rate=55},
  y=>{y.health.metrics.at(-1).sleep_seconds=null},
  y=>{y.health.training.truncated=true},
  y=>{y.life.context.illness_state='sick'},
  y=>{y.life.context.post_workout_feedback=[{activityId:'routine-c',symptoms:'clear',rpe:8}]}
 ]){const y=structuredClone(x);mutate(y);assert.notEqual(returnState(y).status,'routine')}
})

test('12.6: proven routine clears stale portfolio recovery text and group-only restriction, not current warning gates',()=>{
 const x=raceCase('2026-10-22')
 addRun(x,'2026-10-16','routine-a',{duration_s:2700})
 addRun(x,'2026-10-18','routine-b',{duration_s:3000,rpe_raw:50})
 addRun(x,'2026-10-20','routine-c',{duration_s:2400,rpe_raw:null,feeling_raw:null})
 x.racePortfolio={others:[x.goal.goal]}
 x.goal={goal:{race_date:'2027-03-15',race_name:'Next synthetic event',distance_km:30}}
 x.options={options:[{enabled:true,weekday:4,code:'fixture-run',sport:'running',title:'Synthetic group run'}],choices:[{training_date:x.today,option_code:'fixture-run',choice:'selected'}]}
 const p=buildSevenDayCoach(x),d=p.days.find(d=>d.date===x.today)
 assert.equal(p.raceReturn.status,'routine')
 assert.equal(d.selectedGroup.code,'fixture-run')
 assert.notEqual(d.selectedGroup.advice,'skip')
 assert.doesNotMatch(d.selectedGroup.reason,/Tage nach Synthetic event|Wettkampf-Wiedereinstieg/)
 assert.equal(d.approvable,false)
 const roadmap=buildLongTermCoachPlan(x)
 assert.notEqual(roadmap.weeks[0].phase,'recovery')
 assert.equal(roadmap.baselineKm,null,'rolling total still includes the race')
 assert.equal(roadmap.weeks[0].targetKm,null)
 assert.ok(roadmap.notes.some(s=>s.includes('Trainingsroutine wieder aufgenommen')))
 const historical={weeks:[{start:'2026-10-12',end:'2026-10-18',available:true,distanceKm:30},{start:'2026-10-05',end:'2026-10-11',available:true,distanceKm:90},{start:'2026-09-28',end:'2026-10-04',available:true,distanceKm:35},{start:'2026-09-21',end:'2026-09-27',available:true,distanceKm:32}]}
 const backed=buildLongTermCoachPlan({...x,history:historical})
 assert.equal(backed.baselineKm,32,'race week excluded from measured baseline')
 const warning=structuredClone(x);warning.life.context.race_recovery_checks[0].warning=true
 const guarded=buildSevenDayCoach(warning)
 assert.notEqual(guarded.raceReturn.status,'routine')
 assert.equal(guarded.days[0].selectedGroup.advice,'skip')
 assert.equal(buildLongTermCoachPlan(warning).weeks[0].phase,'recovery')
 const taper=structuredClone(x);taper.goal.goal.race_date='2026-10-25'
 const taperPlan=buildSevenDayCoach(taper)
 assert.equal(taperPlan.raceReturn.status,'routine')
 assert.notEqual(taperPlan.days[0].selectedGroup.advice,'review')
})

test('FW2: missed morning observations do not reopen proven late race return; current risk remains independent',()=>{
 const x=raceCase('2026-10-27')
 for(const [d,id] of [['2026-10-21','late-a'],['2026-10-23','late-b'],['2026-10-25','late-c']])addRun(x,d,id,{duration_s:2700})
 x.life.context.race_recovery_checks[0].reportedOn='2026-10-21'
 const last=x.health.metrics.at(-1);last.hrv_ms=null;last.sleep_seconds=null
 assert.equal(returnState(x).status,'routine')
 assert.match(returnState(x).reason,/fehlend bedeutet nicht schlecht/)
 x.racePortfolio={others:[x.goal.goal]}
 x.goal={goal:{race_date:'2026-11-16',race_name:'Next synthetic event',distance_km:50}}
 const p=buildSevenDayCoach(x)
 assert.equal(p.raceReturn.status,'routine')
 assert.ok(p.recoveryEvidence.limited)
 assert.ok(!p.days.some(d=>d.kind==='intervals'||/Wettkampf-Wiedereinstieg/.test(d.title)))
 assert.ok(!p.autoRaceRecovery.signals.some(s=>s==='Garmin-Gefühl nach dem Wettkampf schwach'))
 const brief=buildCoachDailyBrief({plan:p,health:x.health,today:x.today})
 assert.equal(brief.race.routine,true)
 assert.match(brief.dataNote,/kein negatives Erholungssignal/)
 const road=buildLongTermCoachPlan(x)
 assert.notEqual(road.weeks[0].phase,'recovery')
 assert.equal(road.weeks[1].phase,'peak')
 assert.match(road.weeks[1].focus,/ab 06\.11\./)
 assert.equal(road.weeks[1].qualityOptions,0)
 assert.equal(road.weeks[2].phase,'taper')
 const negative=structuredClone(x);negative.goal={goal:negative.racePortfolio.others[0]}
 negative.life.context.race_recovery_checks[0].warning=true
 assert.notEqual(returnState(negative).status,'routine')
 const incomplete=structuredClone(x);incomplete.goal={goal:incomplete.racePortfolio.others[0]};incomplete.health.training.truncated=true
 assert.notEqual(returnState(incomplete).status,'routine')
 const adverse=structuredClone(x);adverse.goal={goal:adverse.racePortfolio.others[0]};adverse.life.context.post_workout_feedback=[{activityId:'late-c',symptoms:'clear',rpe:8}]
 assert.notEqual(returnState(adverse).status,'routine')
 const realRisk=structuredClone(x);realRisk.goal={goal:realRisk.racePortfolio.others[0]};realRisk.health.metrics.at(-1).resting_heart_rate=60
 assert.notEqual(returnState(realRisk).status,'routine')
})
