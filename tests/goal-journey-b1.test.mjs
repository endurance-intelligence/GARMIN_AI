import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeRacePortfolio,chooseRaceGoal,calendarRaceGoals} from '../src/lib/goalPortfolio.mjs'
import {calendarMonthDays} from '../src/lib/calendarMonth.mjs'
const main={race_date:'2027-04-25',race_name:'Main',distance_km:31.1}
const side={id:'side',race_date:'2027-01-16',race_name:'Side',distance_km:10,race_start_time:'18:00',preparation_mode:'participation'}
const early={...side,id:'early',race_name:'Early',race_start_time:'09:00'}
test('next race is chronological, not primary; same-day goals separate',()=>{
 const goals=normalizeRacePortfolio({primary:main,others:[side,early,side,{...side,id:'bad',race_date:'2027-02-31'}]})
 assert.deepEqual(goals.map(g=>g.id),['early','side','primary'])
 assert.equal(chooseRaceGoal(goals,'2027-01-01',null).id,'early')
 assert.equal(chooseRaceGoal(goals,'2027-01-01','primary').id,'primary')
 assert.equal(chooseRaceGoal(goals,'2027-01-17',null).id,'primary')
 assert.equal(calendarRaceGoals(goals,'2027-01-16').length,2)
})
test('calendar tracks goal updates and deletions independently of Coach, no duplicates',()=>{
 const build=(others)=>calendarMonthDays('2027-01',{today:'2027-01-01',actualAvailable:false,raceGoals:normalizeRacePortfolio({primary:main,others}),coachDays:[]})
 let days=build([side,side]);assert.equal(days.find(d=>d.date===side.race_date).races.length,1)
 days=build([{...side,race_date:'2027-01-20'}]);assert.equal(days.find(d=>d.date===side.race_date).races.length,0);assert.equal(days.find(d=>d.date==='2027-01-20').races.length,1)
 assert.equal(build([]).flatMap(d=>d.races).length,0)
 const races=normalizeRacePortfolio({primary:null,others:[side]})
 const day=calendarMonthDays('2027-01',{today:'2027-01-01',raceGoals:races,coachDays:[{date:side.race_date,kind:'race',title:'Coach duplicate'}]}).find(d=>d.date===side.race_date)
 assert.equal(day.races.length,1);assert.equal(day.suggestion,null)
})

test('saved race does not share the day with contradictory unconfirmed rest or training proposals',()=>{
 const raceGoals=normalizeRacePortfolio({others:[side]})
 for(const kind of ['rest','easy','race']){
  const day=calendarMonthDays('2027-01',{today:'2027-01-01',raceGoals,coachDays:[{date:side.race_date,kind,title:'Unconfirmed',approvable:true}],plans:[{id:'p',training_date:side.race_date,title:'Saved training',sport:'running',state:'draft'}]}).find(d=>d.date===side.race_date)
  assert.equal(day.races.length,1);assert.equal(day.suggestion,null);assert.equal(day.saved.length,1)
 }
})
