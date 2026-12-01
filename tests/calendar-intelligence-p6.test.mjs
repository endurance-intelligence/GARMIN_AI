import test from 'node:test'
import assert from 'node:assert/strict'
import {calendarMonthDays,calendarWeekOffset,shiftCalendarMonth} from '../src/lib/calendarMonth.mjs'
import {reconcileActualRows,collectActual,makePlanSnapshot} from '../src/lib/trainingHistory.mjs'
import {buildDailyTrainingAlternatives,trainingAlternativeForDate} from '../src/lib/goalTrainingFocus.mjs'
import {plannedSupplementDays} from '../src/lib/trainingIntent.mjs'
import {quickCoachAction} from '../src/lib/calendarQuickAccept.mjs'
const today='2026-12-01'
const activity={activity_id:'a',sport_type:'rowing',start_time_local:'2026-12-01T10:00:00',duration_s:1800}
const manual={id:'m',session_date:today,kind:'rowing',duration_minutes:30}
const row={date:today,kind:'rowing',sport:'other',title:'Lockeres Rudern',minutes:30,approvable:true,intensityIntent:'low'}
test('P6 month grid Monday through Sunday, year boundaries and no invented actuals',()=>{
 const cells=calendarMonthDays('2026-12',{today,activities:[activity],plans:[{id:'p',training_date:today,state:'draft',sport:'cycling',title:'Radfahren'}],coachDays:[row],actualAvailable:true})
 assert.equal(cells[0].date,'2026-11-30');assert.equal(cells.at(-1).date,'2027-01-03');assert.equal(cells.length,35)
 const cell=cells.find(c=>c.date===today)
 assert.equal(cell.actual.length,1);assert.equal(cell.saved.length,1);assert.equal(cell.suggestion,null)
 assert.equal(calendarMonthDays('2026-12',{today})[1].actual,null)
 assert.equal(calendarWeekOffset('2026-12-07',today),1);assert.equal(shiftCalendarMonth('2026-12',1),'2027-01')
 assert.equal(calendarWeekOffset('2026-02-31',today),null)
})
test('P6 deduplicate genuine repeated activity and only unambiguous manual match',()=>{
 let data=reconcileActualRows([activity,activity],[manual,manual],today)
 assert.equal(data.activities.length,1);assert.equal(data.manual.length,0)
 data=reconcileActualRows([activity,{...activity,activity_id:'b'}],[manual],today)
 assert.equal(data.activities.length,2);assert.equal(data.manual.length,1)
 data=reconcileActualRows([activity],[{...manual,duration_minutes:50}],today)
 assert.equal(data.manual.length,1)
 assert.equal(collectActual([activity,activity],[manual],today).length,1)
})
test('P6 selected rowing OR cycling with explicit equipment, not both',()=>{
 const boards=[{start:'2026-11-23',activities:[],manual:[]},{start:'2026-11-30',activities:[],manual:[]}]
 const input={today,profile:{kind:'unknown',daysUntil:null},days:[row],boards,equipment:{available:['rowing','bike'],treadmillMaxInclinePct:null},athleteProfile:{sports:['rowing','cycling']}}
 const alternatives=buildDailyTrainingAlternatives(input)
 assert.equal(alternatives.length,1);assert.equal(alternatives[0].kind,'cycling')
 assert.equal(trainingAlternativeForDate({days:[row],alternatives},today),alternatives[0])
 assert.equal(quickCoachAction({days:[row],alternatives},today,today),'choose')
 assert.deepEqual(buildDailyTrainingAlternatives({...input,protectedPhase:true}),[])
 assert.deepEqual(buildDailyTrainingAlternatives({...input,athleteProfile:{sports:['rowing']}}),[])
})
test('P6 weekly archive uses chosen sport only and no extra coach slot',()=>{
 const plan={id:'p',training_date:today,state:'draft',sport:'cycling',title:'Radfahren',notes:'Coach-Alternative · 30 Min.'}
 const budget={start:'2026-11-30',phaseLabel:'Basis',target:null,proposedParts:[]}
 const snapshot=makePlanSnapshot({budget,days:[row],plans:[plan],today})
 assert.equal(snapshot.entries.length,1);assert.equal(snapshot.entries[0].kind,'cycling')
 const targets=plannedSupplementDays({today,start:'2026-11-30',end:'2026-12-06',days:[row],plans:[plan]})
 assert.equal(targets.cyclingTarget,1);assert.equal(targets.rowingTarget,null)
})
