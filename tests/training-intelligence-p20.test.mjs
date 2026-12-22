import test from 'node:test'
import assert from 'node:assert/strict'
import {trainingIntelligence,volumeJump,intelligenceQuestions} from '../src/lib/trainingIntelligence.mjs'
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const today='2026-03-16'
const make=(weekly=()=>40)=>Array.from({length:16},(_,i)=>{
 const start=shift(today,(i-15)*7),total=weekly(i)
 return {start,manual:[],activities:[0,1,2,3].map((n)=>({activity_id:'r'+i+'-'+n,start_time_local:shift(start,n)+'T08:00:00',activity_name:'Straßenlauf',sport_type:'running',distance_m:total/4*1000,duration_s:total/4*(i<11?360:340),average_heart_rate:144,elevation_gain_m:'20'}))}
})
test('jump uses four-week mean, strict threshold, small bases excluded',()=>{
 assert.equal(volumeJump(52,[40,40,40,40]).flag,false)
 assert.equal(volumeJump(53,[40,40,40,40]).flag,true)
 assert.equal(volumeJump(23,[16,16,16,16]),null)
 assert.equal(volumeJump(40,[40,40,40,10]).flag,false)
 assert.equal(volumeJump(45,[40,null,40,40]),null)
})
test('ISO weeks, current only through today, other sports and missing weeks',()=>{
 const b=make();b[15].activities.push({activity_id:'bike',start_time_local:today,sport_type:'cycling',distance_m:100000})
 const v=trainingIntelligence({today,boards:b})
 assert.equal(v.weeks.length,12);assert.equal(v.weeks.at(-1).partial,true);assert.equal(v.weeks.at(-1).km,10)
 assert.equal(v.weeks.at(-2).km,40);assert.equal(v.consistent,11);assert.equal(v.longest,11)
 assert.equal(v.longRunShare,25);assert.equal(v.ratio,1)
 const missing=trainingIntelligence({today,boards:b.filter(x=>x.start!==shift(today,-14))})
 assert.equal(missing.weeks.at(-3).km,null);assert.equal(missing.trend,null);assert.equal(missing.ratio,null)
})
test('one jump is not a pattern, two are, dominant event is identified',()=>{
 const one=trainingIntelligence({today,boards:make(i=>i===14?55:40)})
 assert.equal(one.weeks.at(-2).jump.flag,true);assert.doesNotMatch(one.finding?.title??'',/Zwei aufeinanderfolgende/)
 const both=trainingIntelligence({today,boards:make(i=>i===13?56:i===14?65:40)})
 assert.match(both.finding.title,/Zwei aufeinanderfolgende/)
})
test('four vs four decline and terrain-filtered comparable HR',()=>{
 const b=make(i=>i>=11?20:40)
 b[12].activities[0].sport_type='trail_running'
 b[12].activities[1].elevation_gain_m='1000'
 b[12].activities[2].elevation_gain_m=null
 const v=trainingIntelligence({today,boards:b})
 assert.equal(v.trend.change,-50);assert.equal(v.fall,true);assert.match(v.finding.title,/zurückgegangen/)
 assert.equal(v.weeks.find(w=>w.start===b[12].start).km,20)
 assert.equal(v.performance.value.early,360);assert.equal(v.performance.value.late,340)
 assert.ok(v.performance.exclusions.some(e=>e.reason.includes('Höhenmeter fehlen')))
 assert.ok(v.performance.exclusions.some(e=>e.reason.includes('15 Hm')))
 assert.ok(intelligenceQuestions(v).length>=3)
})
test('missing distance or conflict leaves a gap; one run is not eligible for long-run average',()=>{
 const b=make();b[13].activities[0].distance_m=null;b[12].activities=b[12].activities.slice(0,1)
 b[14].activities.push({...b[14].activities[0],distance_m:1000})
 const v=trainingIntelligence({today,boards:b})
 assert.equal(v.weeks.at(-2).km,null);assert.equal(v.weeks.at(-3).km,null);assert.equal(v.weeks.at(-4).dominant.share,1)
 assert.equal(v.longRunShare,25)
})
test('no pulse/terrain evidence does not present pace; single week low evidence',()=>{
 const b=make();for(const w of b)for(const a of w.activities)a.elevation_gain_m=null
 const v=trainingIntelligence({today,boards:b})
 assert.equal(v.performance.value,null);assert.ok(v.performance.exclusions.length)
 const short=trainingIntelligence({today,boards:b.slice(-3)})
 assert.equal(short.trend,null);assert.equal(short.finding,null)
})

import {allocateWeeklyRunning} from '../src/lib/weeklyTraining.mjs'
test('forecast adjustment changes only one open easy suggestion, not key or saved',()=>{
 const day=(offset,kind,minutes,decision)=>({date:shift(today,offset),kind,minutes,decision,sport:'running',approvable:true,intensityIntent:'low',reason:'Fixture'})
 const rows=[day(1,'easy',40),day(3,'easy',45),day(5,'long',90),day(6,'easy',30,'accepted')]
 const budgetFor=ds=>({current:true,target:{low:35,high:70},actualKm:20,forecastKm:20+ds.reduce((s,d)=>s+d.minutes/6,0),paceSeconds:360,phase:'build',longRunMinutes:90,unknown:0,proposedParts:ds.filter(d=>!d.decision).map(d=>({date:d.date,km:d.minutes/6}))})
 const adjusted=allocateWeeklyRunning(rows,budgetFor,{today,referenceWeeks:[35,35,35,35]})
 assert.equal(adjusted.changes.length,1);assert.equal(adjusted.days[1].minutes,35);assert.deepEqual(adjusted.days.slice(2),rows.slice(2))
 assert.match(adjusted.changes[0].reason,/vier belegte Vorwochen/)
 assert.deepEqual(allocateWeeklyRunning(rows,budgetFor,{today,referenceWeeks:[35,35,35,35],protectedPhase:true}).days,rows)
 const incomplete=ds=>({...budgetFor(ds),unknown:1})
 assert.equal(allocateWeeklyRunning(rows,incomplete,{today,referenceWeeks:[35,35,35,35]}).changes.length,0)
})
