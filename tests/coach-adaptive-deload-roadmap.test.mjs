import test from 'node:test'
import assert from 'node:assert/strict'
import {buildLongTermCoachPlan} from '../src/lib/coachLongTermPlan.mjs'
import {coachAddDays,coachMonday} from '../src/lib/coachSevenDay.mjs'
const today='2026-11-29',day=n=>coachAddDays(today,n),monday=coachMonday(today)
const fixture=()=>({today,
 goal:{goal:{race_date:'2027-04-25',race_name:'Testziel',distance_km:31}},
 health:{training:{runKm7:40,previousRunKm7:40,historyStatus:'complete',truncated:false},metrics:Array.from({length:30},(_,i)=>({metric_date:day(i-29),hrv_ms:i<16?60:30,resting_heart_rate:45,sleep_seconds:27000}))},
 life:{context:{illness_state:'well',blocked_periods:[]}},
 history:{weeks:Array.from({length:4},(_,i)=>({start:coachAddDays(monday,-7*(i+1)),end:coachAddDays(monday,-7*(i+1)+6),available:true,distanceKm:40})),lowIntensityCautionKinds:[]}
})
test('sustained HRV suppression protects the next seven days across ISO week boundary without invented mileage',()=>{
 const p=buildLongTermCoachPlan(fixture())
 assert.equal(p.baselineKm,40)
 for(const w of p.weeks.slice(0,2)){
  assert.equal(w.deload,true);assert.equal(w.targetKm,null);assert.equal(w.longRunMinutes,null)
  assert.equal(w.qualityOptions,0);assert.equal(w.status,'caution');assert.match(w.key,/Entlastung vorziehen/)
 }
 assert.equal(p.weeks[2].deload,false);assert.ok(p.weeks[2].targetKm)
 assert.match(p.notes.join(' '),/HRV/)
})
test('repeated high effort on easy runs reduces current provisional range rather than prescribing new long runs',()=>{
 const f=fixture();f.health.metrics=[];f.history.lowIntensityCautionKinds=['easy']
 const p=buildLongTermCoachPlan(f)
 for(const w of p.weeks.slice(0,2)){
  assert.equal(w.deload,true);assert.equal(w.targetKm.high,34);assert.equal(w.longRunMinutes,null);assert.equal(w.qualityOptions,0)
 }
 assert.match(p.weeks[0].focus,/Wiederholt hohe Anstrengung/)
})
test('stale HRV is not evidence of current need; routine fourth-week deload remains',()=>{
 const f=fixture();f.health.metrics=f.health.metrics.filter(m=>m.metric_date<day(-2))
 const p=buildLongTermCoachPlan(f)
 assert.equal(p.weeks[0].deload,false)
 assert.equal(p.weeks[3].deload,true)
 assert.match(p.weeks[3].key,/Entlastungswoche/)
})
test('race, recovery and illness keep their original protected phases',()=>{
 const f=fixture();f.goal.goal.race_date=day(0)
 const p=buildLongTermCoachPlan(f)
 assert.equal(p.weeks[0].phase,'race');assert.equal(p.weeks[0].targetKm,null);assert.equal(p.weeks[0].deload,false)
 const g=fixture();g.life.context.illness_state='sick'
 assert.ok(buildLongTermCoachPlan(g).weeks.every(w=>w.phase==='paused'&&w.targetKm===null&&w.qualityOptions===0))
})
