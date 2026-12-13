import test from 'node:test'
import assert from 'node:assert/strict'
import {orderedFitLaps,compareOrderedSteps} from '../src/lib/orderedFitSteps.mjs'
import {compareIntervalTargets,intervalTargetVerdict} from '../src/lib/intervalTargetComparison.mjs'
import {recentStructuredFeedback,recentPurposeFeedback} from '../src/lib/recentPurposeFeedback.mjs'
import {buildActivityCoach} from '../supabase/functions/garmin-coach-review/coachReview.mjs'
import {buildSevenDayCoach} from '../src/lib/coachSevenDay.mjs'
import {buildIntervalsWorkout} from '../supabase/functions/_shared/intervals-workout.mjs'
const date='2026-11-28',today='2026-11-29'
const run=(distanceMeters,paceSecondsPerKm,notes='')=>({kind:'run',endMode:'distance',distanceMeters,durationSeconds:null,paceSecondsPerKm,notes})
const pause=(distanceMeters,notes,extra={})=>({kind:'recovery',endMode:'lap',distanceMeters,durationSeconds:null,paceSecondsPerKm:null,notes,...extra})
const snapshot={sourceKind:'orc_reference',startTime:'09:00',warmup:{endMode:'time',durationSeconds:600},cooldown:{endMode:'time',durationSeconds:480},group:{name:'Fixture',notes:'',steps:[
 run(400,300),pause(400,'T1: 2:09 · Float-Bereich 5:20–5:25 min/km; gewählt 5:23 min/km (+ 23 s/km). Exportbereich.',{paceSecondsPerKm:323}),
 run(200,null,'L2: Tempo offen · Bergauf, Zielzeit 60 s · Richtwert; bergauf nach Belastung, keine flache Pace erzwingen.'),
 pause(200,'Locker bergab zum Start'),pause(null,'Trinkpause',{durationSeconds:60}),pause(200,'Satzpause: sehr langsam traben oder gehen'),
 run(1000,300,'Schwelle')
]}}
const plan={id:'fixture-plan',title:'Fixture ORC',training_date:date,sport:'running',state:'confirmed',revision:4,intervals_published_revision:4,intervals_sync_status:'confirmed',intervals_event_id:17,archive_snapshot:snapshot}
function fixture({workPace=300,floatPace=325,drinkTimer=40}={}){
 let time=Date.parse(date+'T08:06:00Z')
 const parts=[
 ['warmup',1500,600,600,140],['active',400,workPace*.4,workPace*.4,165],
 ['recovery',400,floatPace*.4,floatPace*.4,150],['active',200,72,72,172,18,0],
 ['recovery',200,90,90,135,0,18],['rest',0,drinkTimer,drinkTimer+50,130],
 ['recovery',200,120,120,126],['active',1000,workPace,workPace,169],
 ['cooldown',1000,480,480,130]]
 const fit_laps=parts.map(([intensity,distanceM,movingS,elapsedS,avgHr,totalAscentM,totalDescentM],i)=>{
  const startTime=new Date(time).toISOString()
  time+=elapsedS*1000
  return {index:i+1,intensity,distanceM,movingS,elapsedS,avgHr,avgSpeed:distanceM/movingS,startTime,timestamp:new Date(time).toISOString(),totalAscentM,totalDescentM}
 })
 const activity={id:'fixture-run',date:date+' 09:06:00',sport:'track_running',durationS:parts.reduce((s,p)=>s+p[2],0),distanceM:parts.reduce((s,p)=>s+p[1],0),avgHr:150}
 const raw={fit_status:'complete',fit_quality:{source:'original-fit'},fit_laps}
 const orderedLaps=orderedFitLaps(raw)
 const evidence={source:'fit-published-steps',activityId:activity.id,planId:plan.id,revision:plan.revision,orderedLaps}
 const boards=[{start:'2026-11-23',manual:[],activities:[{activity_id:activity.id,activity_name:'Fixture Track',start_time_local:activity.date,sport_type:activity.sport,duration_s:activity.durationS,distance_m:activity.distanceM,average_heart_rate:150,rpe_raw:40}]}]
 const compare=(patch={})=>compareIntervalTargets({activity,activities:[activity],plans:[plan],review:{activityId:activity.id,orderedLaps},...patch})
 return {activity,raw,orderedLaps,evidence,boards,compare}
}
test('all steps, float range, separate elapsed/timer pause and hill context use measured FIT evidence',()=>{
 const f=fixture(),c=f.compare()
 assert.equal(c.status,'plausible',compareOrderedSteps(snapshot,f.orderedLaps,f.activity).reason)
 assert.equal(c.ordered.status,'plausible')
 assert.equal(c.ordered.workCount,3)
 assert.equal(c.ordered.pauseCount,4)
 assert.deepEqual(c.ordered.rows.map(r=>r.role),['warmup','effort','float','hill','jog','drink','set','effort','cooldown'])
 const float=c.ordered.rows[2]
 assert.deepEqual([float.targetLow,float.targetHigh,float.actualPace,float.status],[320,325,325,'near'])
 const exported=buildIntervalsWorkout(snapshot,'Fixture')
 assert.deepEqual(exported.steps[2].paceBounds,{fast:320,slow:325,explicit:true})
 const hill=c.ordered.rows[3]
 assert.equal(hill.status,'reference-only')
 assert.equal(hill.targetLow,null)
 assert.equal(hill.hillReferenceS,60)
 assert.deepEqual(hill.terrain,{ascentM:18,descentM:0})
 const drink=c.ordered.rows[5]
 assert.equal(drink.movingS,40);assert.equal(drink.elapsedS,90);assert.equal(drink.timeStatus,'shorter')
 assert.match(intervalTargetVerdict(c).text,/4 Pausenschritte separat/)
 assert.equal(intervalTargetVerdict(c).mode,'review')
 const review=buildActivityCoach({activity_id:f.activity.id,activity_name:'Fixture Track',sport_type:f.activity.sport,start_time_local:f.activity.date,distance_m:f.activity.distanceM,duration_s:f.activity.durationS},f.raw)
 assert.deepEqual(review.orderedLaps,f.orderedLaps)
})
test('actual float pace is compared against the exact published band, not selected midpoint or +/-10',()=>{
 for(const [floatPace,status] of [[319,'fast'],[320,'near'],[325,'near'],[326,'slow']]){
  assert.equal(fixture({floatPace}).compare().ordered.rows[2].status,status)
 }
 const f=fixture()
 const legacy=structuredClone(snapshot);legacy.group.steps[1].notes=legacy.group.steps[1].notes.replace(' Exportbereich.','')
 assert.equal(compareOrderedSteps(legacy,f.orderedLaps,f.activity).rows[2].status,'reference-only')
 const wrong=structuredClone(snapshot);wrong.group.steps[0].paceSecondsPerKm=301
 assert.equal(compareOrderedSteps(wrong,f.orderedLaps,f.activity).status,'unavailable')
})
test('missing, extra, unordered, ambiguous, stale or wrong workout data never become a coach warning',()=>{
 const f=fixture({workPace:270}),input={today,boards:f.boards,plans:[plan],evidence:[f.evidence]}
 assert.equal(recentStructuredFeedback(input).length,1)
 assert.equal(recentPurposeFeedback(input).active,true)
 for(const evidence of [[],[{...f.evidence,orderedLaps:f.orderedLaps.slice(1)}],[{...f.evidence,revision:3}],[{...f.evidence,activityId:'wrong'}],[f.evidence,f.evidence]]){
  assert.equal(recentPurposeFeedback({...input,evidence}).active,false)
 }
 assert.equal(recentPurposeFeedback({...input,plans:[{...plan,revision:5}]}).active,false)
 assert.equal(recentPurposeFeedback({...input,boards:[{...f.boards[0],activities:[...f.boards[0].activities,{...f.boards[0].activities[0],activity_id:'second-run'}]}]}).active,false)
 assert.equal(recentPurposeFeedback({...input,today:'2026-12-01'}).active,false)
 const missing=structuredClone(f.raw);missing.fit_laps[5].movingS=null
 assert.equal(orderedFitLaps(missing),null)
 const gap=structuredClone(f.raw);gap.fit_laps[5].startTime=new Date(Date.parse(gap.fit_laps[5].startTime)+60000).toISOString()
 assert.equal(orderedFitLaps(gap),null)
 assert.equal(orderedFitLaps({...f.raw,fit_status:'partial'}),null)
 const wrongRole=structuredClone(f.orderedLaps);wrongRole[5].intensity='active'
 assert.equal(compareOrderedSteps(snapshot,wrongRole,f.activity).status,'unavailable')
})
test('slow but complete sessions give technique context; overfast gives existing bounded recovery recommendation',()=>{
 const slow=fixture({workPace:340})
 const slowFeedback=recentPurposeFeedback({today,boards:slow.boards,plans:[plan],evidence:[slow.evidence]})
 assert.equal(slowFeedback.active,false)
 assert.equal(slowFeedback.structured.length,1)
 assert.match(slowFeedback.structured[0].tip,/Erholung prüfen/)
 const f=fixture({workPace:270})
 const metrics=Array.from({length:18},(_,i)=>({metric_date:new Date(Date.parse(today+'T12:00:00Z')-(17-i)*86400000).toISOString().slice(0,10),hrv_ms:50,resting_heart_rate:45,sleep_seconds:28800}))
 const input={today,health:{metrics,training:{runKm7:40,previousRunKm7:40,historyStatus:'complete',truncated:false}},boards:f.boards,options:{options:[],choices:[]},plans:{entries:[plan]},life:{context:{illness_state:'well',blocked_periods:[],run_reviews:[]},runs:[],purposeEvidence:[f.evidence]}}
 const p=buildSevenDayCoach(input)
 assert.equal(p.purposeFeedback.latest.kind,'intervals')
 assert.equal(p.days[0].kind,'recovery')
 assert.match(p.days[0].reason,/schneller als der veröffentlichte Zielbereich/)
 assert.equal(p.trainingMethod.qualityDay,null)
 const saved={...plan,id:'future',training_date:today,title:'Bereits freigegeben'}
 const kept=buildSevenDayCoach({...input,plans:{entries:[plan,saved]}})
 assert.equal(kept.days[0].kind,'existing')
 assert.equal(kept.days[0].title,'Bereits freigegeben')
})

test('explicit planned role survives exact alignment without converting rest to recovery or proving drinking',()=>{
 const f=fixture(),explicit=structuredClone(snapshot)
 explicit.group.steps[4].pauseRole='standing';explicit.group.steps[5].pauseRole='set-active'
 const c=compareOrderedSteps(explicit,f.orderedLaps,f.activity)
 assert.equal(c.status,'plausible');assert.equal(c.rows[5].plannedRole,'standing');assert.equal(c.rows[5].fitIntensity,'rest');assert.equal(c.rows[5].timerStoppedS,50)
 assert.equal(c.rows[6].plannedRole,'set-active');assert.equal(c.pauseCount,4)
 explicit.group.steps[4].pauseRole='jog';assert.equal(compareOrderedSteps(explicit,f.orderedLaps,f.activity).status,'unavailable')
})
