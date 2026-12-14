import test from 'node:test'
import assert from 'node:assert/strict'
import {sourceCoverage,sportTrends,plannedProjection,activityCoverage,powerSportTypes,powerPeriodComparison,permittedActivityRows,pacePeriodWindows,pacePeriodComparison} from '../supabase/functions/garmin-intervals-insights/intelligence.mjs'
import {activityEvidence} from '../supabase/functions/garmin-intervals-insights/intervalsInsights.mjs'
const today='2026-11-28',start='2026-10-04'
const run=(id,date,load,more={})=>({id,source:'GARMIN_CONNECT',type:'Run',start_date_local:date+'T08:00:00',distance:10000,moving_time:3600,icu_training_load:load,...more})
test('real numeric presence, no Boolean/string or restricted source masquerades as data',()=>{
 const a=run('i1',today,60),b=run('i2',today,90,{source:'STRAVA'})
 const c=sourceCoverage({profile:{},wellness:[{id:today,hrv:50,sleepSecs:false,restingHR:'45',sleepScore:0,ctl:45,atl:55}],activities:[a,b],asOf:today,start})
 assert.equal(c.days,1);assert.equal(c.fields.hrv,1);assert.equal(c.fields.sleepSecs,0);assert.equal(c.fields.restingHR,0);assert.equal(c.fields.sleepScore,1);assert.equal(c.fields.load,1)
 assert.equal(activityEvidence({icu_intensity:82.5},null).intensity,82.5)
 assert.equal(activityEvidence({icu_intensity:false},null).intensity,null)
})
test('two actual sport windows exclude duplicates, future data and truncated imports',()=>{
 const a=run('i1','2026-11-25',50,{icu_threshold_pace:3}),b=run('i2','2026-10-20',40,{icu_threshold_pace:2.9}),c=run('i3','2026-11-26',80,{type:'Ride',icu_ftp:210})
 const rows=sportTrends([a,a,b,c,run('future','2026-12-01',90)],today)
 const r=rows.find(x=>x.sport==='Run');assert.equal(r.recent.count,1);assert.equal(r.previous.load,40);assert.equal(r.recent.thresholdSpeed,3)
 assert.equal(rows.find(x=>x.sport==='Ride').previous.load,null)
 assert.deepEqual(sportTrends(Array(300).fill(a),today),[])
})
test('future model reads provider values; local draft and stale revision remain uncovered',()=>{
 const e={id:1,external_id:'garmin-ai:p1',category:'WORKOUT',start_date_local:'2026-11-29T08:00:00',icu_training_load:65,icu_ctl:43,icu_atl:49}
 const plan={id:'p1',training_date:'2026-11-29',state:'confirmed',revision:2,intervals_event_id:1,intervals_published_revision:2,intervals_sync_status:'confirmed'}
 const p=plannedProjection([e,{...e,id:2,start_date_local:'2026-11-28T08:00:00'}],[plan,{...plan,id:'p2',state:'draft',intervals_event_id:null}],today,'2026-12-12')
 assert.equal(p.uncovered,1);assert.equal(p.points.length,1);assert.equal(p.points[0].form,-6)
 assert.equal(plannedProjection([e],[{...plan,revision:3}],today,'2026-12-12').conflicting,1)
 assert.equal(plannedProjection([e,{...e,id:2,icu_ctl:47}],[],today,'2026-12-12').points[0].ctl,null)
 assert.equal(plannedProjection(null,[],today,'2026-12-12'),null)
})
test('activity coverage cannot invent IDs or count duplicated matches, uncertain data stays separate',()=>{
 const a=run('i1',today,60),g={activity_id:'12345',sport_type:'running',start_time_local:a.start_date_local,distance_m:10000,duration_s:3600}
 const v=activityCoverage([g],[a,{...a,id:'i2'},{...a,id:'i3',start_date_local:'2026-11-28T10:00:00'},{...a,id:'i4',distance:5000},{...a,id:'i5',source:'STRAVA'}],start,today)
 assert.equal(v.matched,1);assert.equal(v.duplicates,1);assert.equal(v.unmatched,1);assert.equal(v.ambiguous,1);assert.equal(v.restricted,1);assert.equal(v.garminOnly,0);assert.equal(v.mode,'read-only')
 assert.equal(activityCoverage(null,[a],start,today),null)
})

test('threshold and decoupling coverage remains field-specific and excludes conflicting revisions',()=>{
 const a=run('i1','2026-11-25',50,{icu_threshold_pace:3.027,icu_lthr:170,decoupling:4.2})
 const b=run('i2','2026-11-26',40,{type:'Ride',icu_ftp:210,icu_lthr:false,decoupling:null})
 const c=run('i3','2026-11-27',80,{icu_threshold_pace:3.5})
 const rows=[a,a,b,c,{...c,icu_training_load:90}]
 const coverage=sourceCoverage({profile:{},wellness:[],activities:rows,asOf:today,start})
 assert.equal(coverage.activities,2);assert.equal(coverage.fields.lthr,1)
 assert.equal(coverage.fields.thresholdSpeed,1);assert.equal(coverage.fields.ftp,1)
 assert.equal(coverage.fields.decoupling,1)
 const trend=sportTrends(rows,today).find(x=>x.sport==='Run')
 assert.equal(trend.recent.count,1);assert.equal(trend.recent.thresholdSpeed,3.027)
 assert.equal(trend.recent.decoupling,4.2)
})

test('provider power-duration points use only exact axes and allowed matching sport identities',()=>{
 const a=run('i1','2026-11-25',50,{icu_average_watts:250}),b=run('i2','2026-10-20',40,{icu_average_watts:230})
 const excluded=run('i3','2026-11-26',80,{source:'STRAVA',icu_average_watts:500})
 const ride=run('i4','2026-11-26',80,{type:'Ride',icu_average_watts:300})
 const rows=[a,b,excluded,ride]
 const curve=(a,watts)=>({id:a.id,start_date_local:a.start_date_local,watts})
 const payload={secs:[5,300],curves:[curve(a,[400,260]),curve(b,[380,240]),curve(excluded,[999,999]),curve(ride,[900,800]),{id:'unknown',start_date_local:a.start_date_local,watts:[999,999]}]}
 assert.deepEqual(powerSportTypes(rows,today),['Run','Ride'])
 const v=powerPeriodComparison(payload,rows,'Run',today)
 assert.equal(v.recentCount,1);assert.equal(v.previousCount,1)
 assert.deepEqual(v.points.find(p=>p.seconds===300),{seconds:300,recent:260,previous:240})
 assert.deepEqual(v.points.find(p=>p.seconds===60),{seconds:60,recent:null,previous:null})
 assert.equal(powerPeriodComparison({...payload,secs:[5,5]},rows,'Run',today),null)
 assert.equal(powerPeriodComparison({...payload,after_kj:500},rows,'Run',today),null)
 const conflict=powerPeriodComparison({...payload,curves:[...payload.curves,curve(a,[900,800])]},rows,'Run',today)
 assert.equal(conflict.points.find(p=>p.seconds===300).recent,null)
 assert.equal(powerPeriodComparison(payload,Array(300).fill(a),'Run',today),null)
})

test('orphaned planned events cannot masquerade as fully matched local plans',()=>{
 const e={id:1,external_id:'garmin-ai:p1',category:'WORKOUT',start_date_local:'2026-11-29T08:00:00',icu_training_load:65,icu_ctl:43,icu_atl:49}
 const plan={id:'p1',training_date:'2026-11-29',state:'cancelled',revision:2,intervals_event_id:1,intervals_published_revision:1,intervals_sync_status:'confirmed'}
 const p=plannedProjection([e],[plan],today,'2026-12-12')
 assert.equal(p.localPlans,0);assert.equal(p.orphaned,1);assert.equal(p.points[0].load,65)
 assert.equal(plannedProjection([{...e,external_id:'other-app'}],[],today,'2026-12-12').orphaned,0)
})

test('activity supplement and comparison inputs exclude restricted and conflicting source identities',()=>{
 const a=run('i1',today,60),b=run('i2',today,70,{source:'STRAVA'})
 const c=run('i3',today,50),d=run('i4',today,40,{source:undefined})
 assert.deepEqual(permittedActivityRows([a,a,b,c,{...c,icu_training_load:90},d]),[a])
 assert.equal(permittedActivityRows(Array(300).fill(a)),null)
 assert.equal(permittedActivityRows(null),null)
 assert.deepEqual(permittedActivityRows([b,d]),[])
})

test('replacement assessment never promotes conflicting IDs, unsupported sports or missing Garmin identities',()=>{
 const a=run('i1',today,60),g={activity_id:'12345',sport_type:'running',start_time_local:a.start_date_local,distance_m:10000,duration_s:3600}
 const v=activityCoverage([g],[a,{...a,start_date_local:'2026-11-27T08:00:00'},run('i2',today,60,{type:'Swim'}),run('i3',today,50,{start_date_local:today+'T14:00:00'})],start,today)
 assert.equal(v.matched,0);assert.equal(v.garminOnly,1)
 assert.equal(v.conflictingIds,1);assert.equal(v.unsupported,1);assert.equal(v.unmatched,1)
 assert.deepEqual(v.replacement,{enabled:false,reason:'canonical-garmin-identity-not-verified'})
 const identical=activityCoverage([g],[a,a],start,today)
 assert.equal(identical.matched,1);assert.equal(identical.duplicates,1);assert.equal(identical.conflictingIds,0)
 const later=activityCoverage([g],[a,run('i4',today,50,{start_date_local:today+'T14:00:00'})],start,today)
 assert.equal(later.matched,1);assert.equal(later.unmatched,1)
 assert.equal(later.replacement.enabled,false)
})

test('pace curve comparisons require exact distance, dated period and permitted winning activity',()=>{
 const windows=pacePeriodWindows(today)
 const a=run('r1',today,50),b=run('r2','2026-10-25',50),excluded=run('x',today,50,{source:'STRAVA'})
 const curve=(w,id,values)=>({type:'PACE',start_date_local:w.start,end_date_local:w.end,distance:[1000,5000,9999,42195],values,activity_id:[id,id,id,id]})
 const payload={list:[curve(windows[1],b.id,[250,1300,2700,12000]),curve(windows[0],a.id,[240,1250,2500,12000])]}
 const v=pacePeriodComparison(payload,[a,b,excluded],today)
 assert.deepEqual(v.points.find(p=>p.meters===5000),{meters:5000,recent:1250,previous:1300})
 assert.deepEqual(v.points.find(p=>p.meters===10000),{meters:10000,recent:null,previous:null})
 assert.equal(v.points.find(p=>p.meters===42195).recent,null)
 assert.equal(pacePeriodComparison(payload,[a,b,{...a,source:'STRAVA'}],today).points.find(p=>p.meters===5000).recent,null)
 assert.equal(pacePeriodComparison({list:[payload.list[0],{...payload.list[1],type:'GAP'}]},[a,b],today).points.find(p=>p.meters===5000).recent,null)
 assert.equal(pacePeriodComparison(payload,Array(300).fill(a),today),null)
 assert.equal(pacePeriodComparison({list:[payload.list[0],payload.list[0]]},[a,b],today),null)
})
