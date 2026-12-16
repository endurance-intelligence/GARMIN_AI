import test from 'node:test'
import assert from 'node:assert/strict'
import {validFlexibleWeek,flexibleMinutes,flexibleWeekFor,applyFlexibleWeeks,flexibleSessionFits,flexibleScheduledStarts} from '../src/lib/flexibleWeek.mjs'
const weekStart='2026-01-05', today='2026-01-07'
const slot=(date,maxMinutes=null,start=null,end=null)=>({date,start,end,maxMinutes})
const week=(days=[],targetKm=null)=>({weekStart,days,targetKm})
const day=(date,kind='easy',minutes=50,patch={})=>({date,kind,minutes,title:'Lauf · '+minutes+' Min.',reason:'Coach',sport:'running',approvable:true,...patch})
const budget=(days,date)=>({start:date,unknown:0,target:{low:35,high:55},paceSeconds:360,forecastKm:20+days.filter(d=>d.date>=today&&d.kind==='easy'&&d.approvable).reduce((n,d)=>n+(d.minutes||0)/6,0)})
const run=(days,preferences,budgetFor=budget)=>applyFlexibleWeeks(days,{today,weeks:[preferences],budgetFor})
test('strict ISO-week preferences: valid dates, day uniqueness, null unknowns, no overnight guessing',()=>{
 assert.equal(validFlexibleWeek(week([slot('2026-01-08',40,'17:00','17:45')],42.1)),true)
 assert.equal(flexibleMinutes(slot('2026-01-08',90,'17:00','17:35')),35)
 assert.equal(flexibleMinutes(slot('2026-01-08',null,'17:00','17:35')),35)
 for(const invalid of [
  {...week(),weekStart:'2026-01-06'}, {...week(),weekStart:'2026-02-30'}, week([slot('2026-01-12',20)]),
  week([slot('2026-01-08',20),slot('2026-01-08',40)]),week([slot('2026-01-08',20,'23:00','01:00')]),
  week([slot('2026-01-08')]),week([slot('2026-01-08',9)]),week([],250.1),week([],3.123),
  {...week(),revision:'unexpected'},week([null])
 ])assert.equal(validFlexibleWeek(invalid),false)
 assert.equal(flexibleWeekFor([week(),week()],'2026-01-08'),null)
 assert.equal(flexibleWeekFor([week()],'2026-01-12'),null)
})
test('midweek only: caps shorten open sessions, preserve past, blocked/completed and existing decisions',()=>{
 const fixed=day('2026-01-09','chosen',75,{selectedGroup:{startTime:'19:00'},decision:'accepted'})
 const original=[day('2026-01-06','easy',60),day(today,'blocked',null,{approvable:false}),day('2026-01-08','easy',55),fixed,day('2026-01-10','completed',null,{approvable:false}),day('2026-01-11','existing',null,{approvable:false}),day('2026-01-12','easy',60)]
 const p=week([slot('2026-01-06',20),slot(today,20),slot('2026-01-08',null,'10:00','10:32'),slot('2026-01-09',40,'08:00','09:00'),slot('2026-01-10',10),slot('2026-01-11',30)])
 const r=run(original,p)
 assert.equal(r.days[0],original[0]);assert.equal(r.days[1].kind,'blocked')
 assert.equal(r.days[2].minutes,30);assert.equal(r.days[2].availabilityMaxMinutes,32)
 assert.equal(r.days[3].minutes,75);assert.equal(r.days[3].decision,'accepted')
 assert.equal(r.days[4].kind,'completed');assert.equal(r.days[5].kind,'existing')
 assert.equal(r.days[6],original[6])
 assert.deepEqual(r.changes.map(x=>x.date),['2026-01-08'])
 assert.deepEqual(r.summaries[0].conflicts.map(x=>x.date),['2026-01-09','2026-01-11'])
 assert.equal(original[2].minutes,55)
})
test('conservative windows and no catch-up; warning/recovery remains authoritative',()=>{
 const original=[day(today,'illness',null,{approvable:false}),day('2026-01-08','recovery',null,{approvable:false}),day('2026-01-09','intervals',60,{qualityIntent:'candidate'}),day('2026-01-10','long',40),day('2026-01-11','intervals',null)]
 const p=week(original.map(d=>slot(d.date,25)),80)
 const r=run(original,p,(days,date)=>({...budget(days,date),target:null,unknown:2}))
 assert.deepEqual(r.days.map(d=>d.kind),['illness','recovery','recovery','recovery','intervals'])
 assert.equal(r.days[4].approvable,false)
 assert.equal(r.days[2].qualityIntent,undefined)
 assert.equal(r.summaries[0].complete,false)
 assert.match(r.summaries[0].note,/unvollständig/)
})
test('lower wish limits flexible easy proposals, higher wish never creates mileage, preference expires',()=>{
 const original=[day(today,'easy',60),day('2026-01-08','easy',60),day('2026-01-09','existing',null,{approvable:false})]
 const reduced=run(original,week([],30))
 assert.ok(reduced.days[0].minutes<=60&&reduced.days[1].minutes<=60)
 assert.ok(reduced.days[0].minutes>=20&&reduced.days[1].minutes>=20)
 assert.equal(reduced.summaries[0].targetKm,30)
 assert.ok(reduced.summaries[0].forecastKm<=30)
 const high=run(original,week([],80))
 assert.deepEqual(high.days,original);assert.match(high.summaries[0].note,/Keine zusätzlichen Kilometer/)
 const expired=applyFlexibleWeeks([day('2026-01-12')],{today:'2026-01-12',weeks:[week([],30)],budgetFor:budget})
 assert.deepEqual(expired.summaries,[]);assert.equal(expired.days[0].minutes,50)
})

test('structured start and duration both fit; quarter-hours respect export boundaries',()=>{
 const window=slot('2026-01-08',35,'09:07','09:50')
 assert.equal(flexibleSessionFits(window,35,'09:15'),true)
 assert.equal(flexibleSessionFits(window,36,'09:15'),false)
 assert.equal(flexibleSessionFits(window,20,'09:00'),false)
 assert.equal(flexibleSessionFits(window,20,'09:45'),false)
 assert.equal(flexibleSessionFits(window,null,null),false)
 assert.equal(flexibleSessionFits(window,30,null),true)
 assert.equal(flexibleSessionFits(null,null,null),true)
 assert.deepEqual(flexibleScheduledStarts({date:'2026-01-08',minutes:30,availabilityStart:'09:07',availabilityEnd:'09:50',availabilityMaxMinutes:35}),['09:15'])
 assert.deepEqual(flexibleScheduledStarts({date:'2026-01-08',minutes:30,availabilityStart:'02:00',availabilityEnd:'03:00',availabilityMaxMinutes:35}),[])
})
