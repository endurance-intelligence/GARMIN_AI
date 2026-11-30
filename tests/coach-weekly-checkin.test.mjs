import test from 'node:test'
import assert from 'node:assert/strict'
import {coachRecoveryAdvice} from '../src/lib/coachRecoveryAdvice.mjs'
import {analyzeAutoRaceRecovery} from '../src/lib/raceRecoveryIntelligence.mjs'
import {DEFAULT_RHYTHM,normalizeRhythm,applyTrainingRhythm} from '../src/lib/trainingRhythm.mjs'
import {quickCoachAction} from '../src/lib/calendarQuickAccept.mjs'
const today='2026-11-30', shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+86400000*n).toISOString().slice(0,10)
const history=Array.from({length:30},(_,i)=>({metric_date:shift(today,i-29),sleep_seconds:27000,hrv_ms:50,resting_heart_rate:43}))
test('declining a coach suggestion does not erase a confirmed group booking',()=>{
 const day={date:today,kind:'recovery',title:'Regeneration',decision:'declined',selectedGroup:{title:'Fußball',advice:'skip'}}
 const plan={today,days:[day]}
 const r=coachRecoveryAdvice({today,history,plan})
 assert.match(r.title,/Fußball/)
 assert.doesNotMatch(r.advice,/bewusst freigehalten/)
 assert.equal(r.level,'caution')
 assert.match(r.tip,/keine Trainingsfreigabe/)
 assert.equal(coachRecoveryAdvice({today,history,plan,context:{illness_state:'sick'}}).level,'pause')
 const rest=coachRecoveryAdvice({today,history,plan:{today,days:[{...day,selectedGroup:undefined}]}})
 assert.match(rest.advice,/abgelehnt/)
})
test('old race-day effort does not veto a fresh positive check after a week; current warning still wins',()=>{
 const raceDate='2026-11-21',goal={race_date:raceDate,race_name:'Synthetic event',distance_km:50}
 const boards=[{activities:[{activity_id:'synthetic-race',start_time_local:raceDate+'T08:00:00',sport_type:'running',distance_m:50000,duration_s:21600,rpe_raw:90,feeling_raw:25}]}]
 const life=check=>({context:{race_recovery_checks:check?[{raceDate,reportedOn:today,fatigue:0,soreness:0,warning:false,...check}]:[]}})
 const run=(check,metrics=history)=>analyzeAutoRaceRecovery({today,goal,boards,health:{metrics},life:life(check)})
 assert.equal(run(null).recoveryCaution,true)
 const ready=run({})
 assert.equal(ready.garminRpe,9)
 assert.equal(ready.recoveryCaution,false)
 assert.match(ready.next,/lockeren Wiedereinstieg/)
 assert.equal(run({warning:true}).recoveryCaution,true)
 assert.equal(run({reportedOn:shift(today,-3)}).recoveryCaution,true)
 assert.equal(run({},history.slice(0,-1)).recoveryCaution,true)
 assert.equal(run({},history.map(h=>h.metric_date===today?{...h,hrv_ms:30}:h)).recoveryCaution,true)
})
test('explicit gym preference is distinct from home mobility and respects protected days',()=>{
 const gym={...DEFAULT_RHYTHM,rowing:{days:[],minutes:30},strength:{days:[1],minutes:45,mode:'gym'}}
 assert.deepEqual(normalizeRhythm(gym),gym)
 assert.equal(normalizeRhythm({...gym,strength:{...gym.strength,mode:'invalid'}}),null)
 const day={date:today,kind:'easy',sport:'running',title:'Locker',minutes:40,approvable:true}
 const context={today,equipment:{available:[]}}
 const result=applyTrainingRhythm([day],gym,context)[0]
 assert.equal(result.kind,'gym')
 assert.equal(result.sport,'strength')
 assert.match(result.title,/Fitnessstudio/)
 assert.equal(result.minutes,30)
 assert.equal(quickCoachAction({days:[result]},today,today),'draft')
 assert.equal(applyTrainingRhythm([day],gym,{...context,protectedPhase:true})[0].kind,'easy')
 assert.equal(applyTrainingRhythm([{...day,selectedGroup:{code:'group'}}],gym,context)[0].kind,'easy')
})
