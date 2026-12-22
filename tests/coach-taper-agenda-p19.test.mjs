import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSevenDayCoach,coachAddDays,coachMonday} from '../src/lib/coachSevenDay.mjs'
import {analyzeAutoRaceRecovery,assessRaceReturn} from '../src/lib/raceRecoveryIntelligence.mjs'
const today='2026-10-13',day=n=>coachAddDays(today,n),monday=coachMonday(today)
const run=(d,id,km=7,rpe=40,feeling=75)=>({activity_id:id,sport_type:'running',start_time_local:d+'T09:00:00',distance_m:km*1000,duration_s:km*360,rpe_raw:rpe,feeling_raw:feeling})
function fixture(){
 const short={race_date:day(-10),race_name:'Synthetic participation',distance_km:8,preparation_mode:'participation'}
 const goal={race_date:day(6),race_name:'Synthetic autumn ultra',distance_km:55,preparation_mode:'classic'}
 const boards=[{start:monday,activities:[{activity_id:'ball',sport_type:'soccer',start_time_local:day(-1)+'T18:00:00',duration_s:4200,rpe_raw:70}],manual:[]},...Array.from({length:8},(_,i)=>{
 const start=coachAddDays(monday,-7*(i+1))
 return {start,manual:[],activities:[1,3,5,6].map((n,j)=>run(coachAddDays(start,n),'history-'+i+'-'+j,8))}
 })]
 const raceBoard=boards.find(b=>b.start===coachMonday(short.race_date))
 raceBoard.activities=raceBoard.activities.filter(a=>a.start_time_local.slice(0,10)!==short.race_date)
 raceBoard.activities.push(run(short.race_date,'short-race',8,80,75))
 const option=(weekday,title,sport)=>({weekday,title,sport,code:'slot-'+weekday,enabled:true,start_time:'18:00'})
 return {today,goal:{goal},racePortfolio:{primary:goal,others:[short]},boards,options:{options:[option(1,'Football','football'),option(2,'ORC Track','running'),option(3,'ORC Run','running'),option(6,'ORC Track','running')],choices:[]},plans:{entries:[],historyFrom:day(-45)},health:{training:{runKm7:32,previousRunKm7:32,historyStatus:'complete',truncated:false},metrics:Array.from({length:31},(_,i)=>({metric_date:day(i-30),hrv_ms:60,resting_heart_rate:48,sleep_seconds:28800}))},life:{context:{illness_state:'well',blocked_periods:[]}}}
}
test('verified shorter participation can exit historical race phase after resumed measured running, without a new race check',()=>{
 const f=fixture(),race=analyzeAutoRaceRecovery({...f,goal:f.racePortfolio.others[0]})
 assert.equal(race.shortParticipation,true)
 assert.equal(assessRaceReturn({...f,race}).status,'routine')
 const plan=buildSevenDayCoach(f)
 assert.equal(plan.raceReturn.status,'routine')
 assert.equal(plan.days[0].kind,'recovery','actual football on previous day matters')
 assert.match(plan.days[1].title,/ORC Run.*locker/)
 assert.equal(plan.days[5].kind,'recovery','last day before event is rest')
 assert.equal(plan.days[6].kind,'race')
 assert.ok(plan.days.every(d=>!['intervals','long'].includes(d.kind)))
 const budget=plan.weeklyBudgets.find(b=>b.current)
 assert.ok(budget.strategicTarget)
 assert.deepEqual(budget.actualDays[0].kinds,['football'])
})
test('actual adverse feedback keeps the protective decision; future taper structure is conditional, not approvable or forecast mileage',()=>{
 const f=fixture()
 f.boards[1].activities.at(-1).feeling_raw=25
 const plan=buildSevenDayCoach(f)
 assert.equal(plan.raceReturn.active,true)
 assert.equal(plan.days[0].kind,'recovery')
 const conditional=plan.days.filter(d=>d.taperIntent?.conditional)
 assert.ok(conditional.length>=2)
 assert.ok(conditional.every(d=>d.kind==='recovery'&&!d.approvable&&d.minutes===null))
 const b=plan.weeklyBudgets.find(w=>w.current)
 assert.equal(b.target,null);assert.ok(b.strategicTarget);assert.equal(b.suggestedKm,0)
 assert.equal(b.strategicPhaseLabel,'Tapering')
 f.life.context.illness_state='sick'
 assert.ok(buildSevenDayCoach(f).days.every(d=>!d.taperIntent?.conditional&&d.kind==='illness'))
})
test('no relaxation for a long race, explicit warnings, or unconfirmed history',()=>{
 const f=fixture(),goal=f.racePortfolio.others[0],race=analyzeAutoRaceRecovery({...f,goal})
 assert.equal(assessRaceReturn({...f,race:{...race,shortParticipation:false}}).active,true)
 assert.equal(assessRaceReturn({...f,race:{...race,check:{reportedOn:today,fatigue:0,soreness:0,warning:true}}}).active,true)
 f.health.training.truncated=true
 assert.equal(assessRaceReturn({...f,race}).active,true)
})
test('confirmed plans and unavailable dates remain unchanged',()=>{
 const f=fixture()
 f.plans.entries.push({training_date:day(1),title:'Saved workout',sport:'running',state:'confirmed'})
 f.life.context.blocked_periods=[{start:day(3),end:day(3),reason:'vacation'}]
 const plan=buildSevenDayCoach(f)
 assert.equal(plan.days[1].kind,'existing');assert.equal(plan.days[1].title,'Saved workout')
 assert.equal(plan.days[3].kind,'blocked')
})
