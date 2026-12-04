import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveTrackPlanLink,trackLinksForSnapshot} from '../src/lib/trackPlanLink.mjs'
import {resolveOverrideTargets} from '../src/lib/coachUnitOverride.mjs'
import {calendarMonthDays} from '../src/lib/calendarMonth.mjs'
const date='2026-12-05',id='00000000-0000-4000-8000-000000000033'
const entry={id,revision:1,training_date:date,sport:'running',state:'draft',title:'Fixture interval · Wolf',archive_workout_id:'photo',archive_snapshot:{group:{name:'Wolf',steps:[{kind:'run'}]}}}
const option={code:'orc-track-sat',title:'ORC Track',enabled:true,sport:'running',weekday:6,start_time:'09:00:00',location_label:'Fixture location',location_lat:52,location_lon:8}
const archive=[{id:'photo',source_kind:'orc_reference'}]
const choice={training_date:date,option_code:option.code,choice:'selected'}
const input={date,plans:[entry],options:[option],choices:[choice],archive}
const snapshot={plans:{entries:[entry]},options:{options:[option],choices:[choice]},life:{workoutArchive:archive,context:{unit_overrides:[]}}}
test('one known photo group plus one owner-local Track slot yields one linked plan',()=>{
 const l=resolveTrackPlanLink(input);assert.equal(l.planId,id);assert.equal(l.startTime,'09:00');assert.equal(l.location,option.location_label);assert.equal(l.group,'Wolf')
 assert.deepEqual(trackLinksForSnapshot(snapshot,[entry]),[l])
 assert.deepEqual(trackLinksForSnapshot(snapshot,[{...entry,revision:2}]),[])
 assert.equal(resolveTrackPlanLink({...input,plans:[entry,{...entry,id:'football',sport:'football'}]}).planId,id)
 assert.equal(resolveTrackPlanLink({...input,archive:[{id:'photo',source_kind:'trainer_photo'}]}).planId,id)
})
test('ambiguity, skipped option, manual or unverified provenance and off-day stay separate',()=>{
 for(const patch of [{plans:[entry,{...entry,id:'other'}]},{options:[option,{...option,code:'orc-track-alt'}]},{choices:[{...choice,choice:'skipped'}]},{archive:[]},{archive:[{id:'photo',source_kind:'manual'}]},{options:[{...option,weekday:2}]},{plans:[{...entry,archive_snapshot:{...entry.archive_snapshot,startTime:'10:00'}}]},{options:[{...option,location_lat:null}]}])assert.equal(resolveTrackPlanLink({...input,...patch}),null)
})
test('linked plan has one stable override target and no second group in month',()=>{
 const plan={today:'2026-12-04',days:[{date,kind:'existing',reason:'Fixture',selectedGroup:{code:option.code,reason:'Fixture'}}]}
 assert.deepEqual(resolveOverrideTargets({plan,snapshot,date}).map(t=>t.key),['plan:'+id+':1'])
 const unlinked={...snapshot,life:{...snapshot.life,workoutArchive:[]}}
 assert.equal(resolveOverrideTargets({plan,snapshot:unlinked,date}).length,2)
 const cell=calendarMonthDays('2026-12',{today:plan.today,plans:[entry],options:[option],choices:[choice],coachDays:plan.days,trackLinks:trackLinksForSnapshot(snapshot,[entry])}).find(c=>c.date===date)
 assert.equal(cell.saved.length,1);assert.equal(cell.groups.length,0);assert.equal(cell.suggestion,null)
})
