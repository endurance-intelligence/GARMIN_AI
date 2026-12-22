import test from 'node:test'
import assert from 'node:assert/strict'
import {athleteCockpit} from '../src/lib/athleteCockpit.mjs'
const today='2030-03-31'
const goal=(date,name,id)=>({race_date:date,race_name:name,distance_km:10,...(id?{id}:{})})
const run=(id,date,overrides={})=>({activity_id:id,activity_name:'Fixture run',start_time_local:date,sport_type:'running',distance_m:6400,duration_s:2400,...overrides})
test('chronological next race, not primary, with exact identity and calendar day countdown',()=>{
 const snapshot={racePortfolio:{primary:goal('2030-05-01','Primary'),others:[goal('2030-03-30','Past','past'),goal('2030-04-01','Next','next')]},boards:[]}
 const result=athleteCockpit(snapshot,today)
 assert.equal(result.nextRace.goal.id,'next')
 assert.equal(result.nextRace.days,1)
 assert.deepEqual(result.nextRace.route,{page:'race',goalId:'next',goalKey:'["2030-04-01","Next"]'})
 snapshot.racePortfolio.others.push(goal(today,'Today','today'))
 assert.equal(athleteCockpit(snapshot,today).nextRace.days,0)
})
test('same-day events sort by start time; invalid and historical events are excluded',()=>{
 const result=athleteCockpit({racePortfolio:{primary:{...goal(today,'Later'),race_start_time:'13:00'},others:[{...goal(today,'Earlier','early'),race_start_time:'08:00'},goal('2030-04-31','Invalid','bad')]},boards:[]},today)
 assert.equal(result.nextRace.goal.id,'early')
})
test('missing portfolio is unknown, confirmed empty portfolio is empty, future/malformed snapshots never invent records',()=>{
 assert.equal(athleteCockpit(null,today),null)
 assert.equal(athleteCockpit({},'2030-02-31'),null)
 assert.equal(athleteCockpit({boards:[]},today).portfolioKnown,false)
 assert.deepEqual(athleteCockpit({racePortfolio:{primary:null,others:[]},boards:[]},today),{portfolioKnown:true,nextRace:null,recent:[],conflictingRecordings:0})
})
test('recent actual run recordings sort by date and time, deduplicate identical IDs and retain all todays recorded runs',()=>{
 const a=run('1',today+' 08:00:00'),b=run('2',today+'T14:00:00'),c=run('3',today+'T09:00:00')
 const result=athleteCockpit({boards:[{activities:[a,b,run('future','2030-04-01T10:00:00'),run('bike',today+'T12:00:00',{sport_type:'cycling'}),run('4','2030-03-30T09:00:00')]},{activities:[a,c]}]},today)
 assert.deepEqual(result.recent.map(x=>x.id),['2','3','1'])
 assert.equal(result.recent[0].distanceM,6400)
 assert.equal(result.recent[0].durationS,2400)
})
test('nullable measurements remain missing, contradictory duplicate IDs never become a synthetic session',()=>{
 const result=athleteCockpit({boards:[{activities:[run('1',today,{distance_m:null,duration_s:null}),run('2',today),run('2',today,{distance_m:10}),run('3','2030-02-31')]}]},today)
 assert.equal(result.conflictingRecordings,1)
 assert.equal(result.recent.length,1)
 assert.equal(result.recent[0].distanceM,null)
 assert.equal(result.recent[0].durationS,null)
})
