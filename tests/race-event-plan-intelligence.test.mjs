import test from 'node:test'
import assert from 'node:assert/strict'
import {buildEventRacePlan} from '../src/lib/raceEventPlan.mjs'
const goal={race_name:'Synthetic event',race_date:'2027-01-16',race_start_time:'18:00',distance_km:10,target_hours:null}
test('event window is not a personal goal time; no mandatory gels for a short run',()=>{
 const p=buildEventRacePlan({goal,details:{officialLoopKm:2.5,endTime:'19:00'}})
 assert.equal(p.laps,4);assert.equal(p.durationMinutes,60);assert.equal(p.durationSource,'window');assert.equal(p.paceSeconds,null);assert.equal(p.suggestedCarbsPerHour,0);assert.equal(p.checkpoints.length,0)
})
test('target time gives lap pace and partial last lap, no automatic pauses',()=>{
 const p=buildEventRacePlan({goal:{...goal,distance_km:12,target_hours:1.25},details:{officialLoopKm:2.5,endTime:'19:00'}})
 assert.equal(p.durationSource,'target');assert.equal(p.laps,5);assert.equal(p.lastLapKm,2);assert.equal(p.cutoffConflict,true);assert.equal(p.checkpoints.at(-1).arrivalMinutes,75);assert.equal(p.checkpoints.at(-1).distanceKm,12)
 assert.deepEqual(p.fuelRange,[30,60]);assert.deepEqual(p.totalCarbs,[38,75])
})
test('directional wind and grade are calculated from actual points, not course name',()=>{
 const points=[[51,8,100],[51.005,8,140],[51.01,8,180],[51.005,8,140],[51,8,100]]
 const h={date:goal.race_date,hour:18,epoch:1e6,windDirection:0,wind:25,feelsLike:2}
 const p=buildEventRacePlan({goal,details:{officialLoopKm:2.22,endTime:'19:00'},points,forecast:{place:{name:'Fixture'},hours:[h]}})
 assert.equal(p.scope,'lap');assert.ok(p.sections.some(s=>s.windComponent>=8&&s.grade>=3&&s.advice.some(a=>a.includes('HF'))));assert.ok(p.sections.some(s=>s.windComponent<=-8&&s.grade<=-3));assert.equal(p.ascentM,80)
})
test('missing GPS elevations, forecast and duration remain unknown',()=>{
 const p=buildEventRacePlan({goal,points:[[51,8],[51.005,8],[51.01,8]]})
 assert.equal(p.durationMinutes,null);assert.equal(p.ascentM,null);assert.equal(p.windKnown,false);assert.equal(p.sections.length,0);assert.equal(p.totalCarbs,null)
})
test('different selected event never inherits prior event forecast',()=>{
 const p=buildEventRacePlan({goal:{...goal,race_date:'2027-02-01'},points:[[51,8],[51.005,8],[51.01,8]],forecast:{hours:[{date:goal.race_date,hour:18,wind:25,windDirection:0,epoch:1e6}]}})
 assert.equal(p.windKnown,false);assert.equal(p.sections.length,0)
})

import {raceRouteEvidence,raceRouteNotice,validRaceTrack} from '../src/lib/raceRouteEvidence.mjs'
test('Komoot embed is not GPS; loading, provider failure, missing and invalid are distinct',()=>{
 const url='https://www.komoot.com/tour/123456789'
 const points=[[51,8,100],[51.005,8,140],[51.01,8,180]]
 assert.equal(raceRouteEvidence(null).status,'loading');assert.equal(raceRouteEvidence(null,'failed').status,'error')
 assert.equal(raceRouteEvidence({route:null,routeUrl:url}).status,'komoot_only')
 assert.match(raceRouteNotice('komoot_only'),/nur für diese zusätzliche Analyse/)
 assert.equal(raceRouteEvidence({route:null,routeUrl:'https://example.com/route'}).status,'link_only')
 assert.equal(raceRouteEvidence({route:null}).status,'missing')
 assert.equal(raceRouteEvidence({route:{coordinates:[[51,8],[51,8],[51,8]]},routeUrl:url}).status,'invalid')
 assert.equal(validRaceTrack([[51,8],[51,8],[51.001,8,10000]]),null)
 assert.equal(validRaceTrack([[51,8],[53,8],[53.001,8]]),null)
 const e=raceRouteEvidence({route:{coordinates:points},routeUrl:url});assert.equal(e.status,'ready');assert.equal(e.points,points)
 const p=buildEventRacePlan({goal,points:e.points});assert.ok(p.routeKm>0);assert.equal(p.ascentM,80)
 const no=buildEventRacePlan({goal,points:[[51,8],[51,8],[51,8]]});assert.equal(no.routeKm,null);assert.equal(no.ascentM,null)
})
