import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {templateHistory,templateAssignmentIdentity,templatePlanIdentity} from '../src/lib/workoutTemplateHistory.mjs'
import {recommendOrcPace} from '../src/lib/orcCoachPace.mjs'
import {readWorkoutTemplateHistory} from '../supabase/functions/_shared/workout-template-history.ts'
const source='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',planId='33333333-3333-4333-8333-333333333333',groupId='44444444-4444-4444-8444-444444444444',user='55555555-5555-4555-8555-555555555555',hash='a'.repeat(64),today='2026-12-01'
const template={kind:'source',id:source,hash}
const step=(kind,distanceMeters,paceSecondsPerKm)=>({kind,endMode:'distance',distanceMeters,durationSeconds:null,paceSecondsPerKm,notes:''})
const snapshot={warmup:{endMode:'distance',distanceMeters:1000,notes:''},cooldown:{endMode:'distance',distanceMeters:1000,notes:''},group:{name:'Fixture',notes:'',steps:[step('run',400,300),step('recovery',200,400),step('run',400,300)]}}
const origin={kind:'source',id:source,hash,baseGroup:'Fixture',sourceKind:'orc_reference'}
function fixture(id='123456789',date='2026-11-28',parts=[['warmup',1000,360],['active',400,120],['recovery',200,80],['active',400,120],['cooldown',1000,360]],startHour='08:00:00'){
 let time=Date.parse(date+'T'+startHour+'Z'),startTime=new Date(time).toISOString()
 const fit_laps=parts.map(([intensity,distanceM,movingS],i)=>{
  const startTime=new Date(time).toISOString();time+=movingS*1000
  return {index:i+1,intensity,distanceM,movingS,elapsedS:movingS,avgHr:150,avgSpeed:distanceM/movingS,startTime,timestamp:new Date(time).toISOString()}
 })
 const distance_m=parts.reduce((n,x)=>n+x[1],0),duration_s=parts.reduce((n,x)=>n+x[2],0)
 const activity={activity_id:id,start_time_local:date+'T'+startHour,sport_type:'running',distance_m,duration_s,average_heart_rate:150,rpe_raw:50,feeling_raw:75}
 const detail={activity_id:id,fit_status:'complete',fit_quality:{source:'original-fit'},fit_laps,fit_sessions:[{startTime,totalElapsedS:duration_s,totalTimerS:duration_s,totalDistanceM:distance_m,avgHr:150}]}
 const assignment={activity_id:id,training_date:date,source_kind:'library',source_id:source,source_revision:null,target_snapshot:structuredClone(snapshot),title:'Fixture',updated_at:date+'T12:00:00Z'}
 return {activity,detail,assignment}
}
const model=(fixtures,extra={})=>templateHistory({template,today,activities:fixtures.map(f=>f.activity),details:fixtures.map(f=>f.detail),assignments:fixtures.map(f=>f.assignment),...extra})
test('exact source identity and original FIT rows establish repeated actuals and comparison; no source mutation',()=>{
 const a=fixture(),b=fixture('123456790','2026-11-30')
 b.activity.average_heart_rate=145;b.activity.rpe_raw=40
 const before=structuredClone([a,b])
 const h=model([a,b])
 assert.equal(h.recorded,2);assert.equal(h.completed,2);assert.equal(h.lastCompleted,'2026-11-30')
 assert.equal(h.rows[0].pace,300);assert.equal(h.rows[0].rpe,4)
 assert.deepEqual(h.rows[0].previous,{date:'2026-11-28',pace:300,avgHr:150,rpe:5})
 assert.equal(h.coachEvidence.length,2)
 assert.deepEqual([a,b],before)
 const advice=recommendOrcPace({group:snapshot.group,anchorIndex:0,today,qualityAllowed:true,boards:[],plans:[],reviews:[],templateEvidence:h.coachEvidence})
 assert.equal(advice.pace,300);assert.equal(advice.dates.length,2)
 assert.equal(recommendOrcPace({group:snapshot.group,anchorIndex:0,today,qualityAllowed:false,boards:[],plans:[],reviews:[],templateEvidence:h.coachEvidence}).pace,null)
 assert.equal(recommendOrcPace({group:snapshot.group,anchorIndex:0,today,qualityAllowed:true,boards:[],plans:[],reviews:[],templateEvidence:[h.coachEvidence[0],h.coachEvidence[0]]}).pace,null)
})
test('history follows exact assignment revision and immutable library origin, not current plan edits or title',()=>{
 const a=fixture()
 const p={id:planId,sport:'running',training_date:a.assignment.training_date,state:'confirmed',revision:2,library_source_id:source,archive_workout_id:null,archive_group:'Fixture',archive_snapshot:{...snapshot,libraryOrigin:origin}}
 a.assignment={...a.assignment,source_kind:'plan',source_id:planId,source_revision:1,target_snapshot:{...snapshot,libraryOrigin:origin}}
 assert.ok(templateAssignmentIdentity(a.assignment,template,[p]))
 assert.equal(model([a],{plans:[p]}).completed,1)
 assert.equal(model([a],{plans:[p]}).planned.length,0)
 const legacy={...a.assignment,target_snapshot:snapshot}
 assert.equal(templateAssignmentIdentity(legacy,template,[p]),null)
 assert.ok(templateAssignmentIdentity({...legacy,source_revision:2},template,[p]))
 assert.equal(templatePlanIdentity({...p,archive_snapshot:{...snapshot,libraryOrigin:{...origin,hash:'b'.repeat(64)}}},template),false)
 assert.equal(model([a],{assignments:[{...a.assignment,target_snapshot:{...snapshot,libraryOrigin:{...origin,id:other}}}]}).recorded,0)
 const h=model([a],{assignments:[],plans:[p,{...p,id:other,training_date:'2026-12-02',state:'draft'}]})
 assert.equal(h.completed,0);assert.deepEqual(h.planned.map(p=>p.status),['planned','unassigned'])
})
test('missing FIT, distinct variants, count mismatch and conflicting identities are never successful completion',()=>{
 const a=fixture(),b=fixture('123456790','2026-11-30')
 b.assignment.target_snapshot.group.name='Andere Variante'
 assert.equal(model([a,b]).rows[0].previous,null)
 b.detail.fit_status='partial'
 const missing=model([a,b]);assert.equal(missing.completed,1);assert.equal(missing.rows[0].status,'unverified');assert.equal(missing.rows[0].observed,null)
 b.activity.average_heart_rate=null;b.activity.rpe_raw=null
 assert.equal(model([a,b]).rows[0].avgHr,null)
 const shorter=fixture('123456791','2026-11-29',[['warmup',1000,360],['active',400,120],['cooldown',1000,360]])
 const deviating=model([shorter]);assert.equal(deviating.rows[0].status,'deviation');assert.equal(deviating.rows[0].observed,1);assert.equal(deviating.completed,0);assert.equal(deviating.coachEvidence.length,0)
 const wrong={...a.assignment,source_id:other}
 assert.equal(model([a],{assignments:[wrong]}).recorded,0)
 assert.equal(model([a],{assignments:[a.assignment,wrong]}).rows[0].status,'ambiguous')
})
test('confirmed multi-file membership counts once; conflicting target or incomplete FIT stays separate from verified totals',()=>{
 const a=fixture('123456789','2026-11-28',[['warmup',1000,360],['active',400,120]],'08:00:00')
 const b=fixture('123456790','2026-11-28',[['recovery',200,80],['active',400,120],['cooldown',1000,360]],'08:09:00')
 const members=[a,b].map(f=>({group_id:groupId,activity_id:f.activity.activity_id,training_date:'2026-11-28'}))
 const h=model([a,b],{members})
 assert.equal(h.recorded,1);assert.equal(h.rows.length,1);assert.equal(h.rows[0].parts,2);assert.equal(h.completed,0);assert.equal(h.rows[0].observed,2)
 assert.equal(h.rows[0].rpe,null)
 const conflicting=model([a,b],{members,assignments:[a.assignment,{...b.assignment,source_id:other}]})
 assert.equal(conflicting.recorded,0);assert.equal(conflicting.rows[0].status,'ambiguous')
 const broken=model([a,b],{members,details:[a.detail]});assert.equal(broken.recorded,0);assert.equal(broken.rows[0].status,'ambiguous')
})
test('owner-bound paged read, deleted/reassigned history disappears, no writes or unrelated session leakage',async()=>{
 const a=fixture(),b=fixture('123456790','2026-11-30')
 const tables={garmin_orc_source:[{id:source,source_sha256:hash}],garmin_training_plan:[],garmin_session_assignments:[{...a.assignment,user_id:user},{...b.assignment,user_id:other}],garmin_logical_training_members:[],garmin_activities:[a.activity,b.activity],garmin_activity_details:[a.detail,b.detail]}
 const calls=[]
 const db={from(name){
  let rows=tables[name]||[],filters=[]
  const q={select(){return q},eq(k,v){filters.push([k,v]);const val=x=>k==='target_snapshot->libraryOrigin->>id'?x.target_snapshot?.libraryOrigin?.id:x[k];rows=rows.filter(x=>val(x)===v);return q},in(k,vs){rows=rows.filter(x=>vs.includes(String(x[k])));return q},order(){return q},range(a,b){calls.push({name,filters});return Promise.resolve({data:rows.slice(a,b+1),error:null})},maybeSingle(){return Promise.resolve({data:rows[0]??null,error:null})}}
  return q
 }}
 const h=await readWorkoutTemplateHistory(db,user,'source',source,new Date('2026-12-01T12:00:00Z'))
 assert.equal(h.completed,1);assert.equal(h.rows[0].id,a.activity.activity_id)
 assert.ok(calls.filter(c=>['garmin_session_assignments','garmin_logical_training_members'].includes(c.name)).every(c=>c.filters.some(([k,v])=>k==='user_id'&&v===user)))
 tables.garmin_session_assignments=tables.garmin_session_assignments.filter(a=>a.user_id!==user)
 assert.equal((await readWorkoutTemplateHistory(db,user,'source',source,new Date('2026-12-01T12:00:00Z'))).recorded,0)
 assert.equal(await readWorkoutTemplateHistory(db,user,'source',other),null)
 const entry=readFileSync(new URL('../supabase/functions/garmin-workout-archive/index.ts',import.meta.url),'utf8')
 const api=readFileSync(new URL('../supabase/functions/_shared/workout-template-history.ts',import.meta.url),'utf8')
 assert.ok(entry.indexOf('user.email_confirmed_at')<entry.indexOf("body.action==='template_history'"))
 assert.match(entry,/readWorkoutTemplateHistory\(db,user.id,body.kind,body.id\)/)
 assert.doesNotMatch(api,/\.(?:insert|upsert|update|delete|rpc)\(|fetch\(/)
})

 test('P13.6 contiguous complete split counts once, without a fabricated performance grade or baseline',()=>{
 const prior=fixture('123456780','2026-11-27')
 const a=fixture('123456789','2026-11-28',[['warmup',1000,360],['active',400,120]],'08:00:00')
 const b=fixture('123456790','2026-11-28',[['recovery',200,80],['active',400,120],['cooldown',1000,360]],'08:08:00')
 const later=fixture('123456791','2026-11-30')
 const members=[a,b].map(f=>({group_id:groupId,activity_id:f.activity.activity_id,training_date:'2026-11-28'}))
 const h=model([prior,a,b,later],{members})
 assert.equal(h.recorded,3);assert.equal(h.completed,3);assert.equal(h.rows[1].parts,2);assert.equal(h.rows[1].pace,null);assert.equal(h.rows[1].rpe,null);assert.equal(h.rows[1].previous,null);assert.equal(h.rows[0].previous.date,'2026-11-27');assert.equal(h.coachEvidence.length,2)
 const duplicate=model([a,b],{members,details:[a.detail,b.detail,b.detail]});assert.equal(duplicate.completed,0)
 assert.equal(model([prior],{activities:[prior.activity,prior.activity]}).completed,0)
 assert.equal(model([prior],{details:[prior.detail,prior.detail]}).completed,0)
 assert.equal(model([a,b],{members,assignments:[a.assignment,{...b.assignment,training_date:'2026-11-29'}]}).recorded,0)
 const undone=model([a,b],{members:[]});assert.equal(undone.completed,0);assert.equal(undone.recorded,2)
 })
