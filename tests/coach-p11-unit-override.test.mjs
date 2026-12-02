import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveOverrideTargets,overrideChoiceValid} from '../src/lib/coachUnitOverride.mjs'
const date='2026-12-02',a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
const fixture=()=>({date,plan:{today:date,days:[{date,kind:'existing',reason:'HRV 30 ms statt 50 ms',title:'Run',approvable:false,selectedGroup:{code:'track',reason:'Only easy'}}]},snapshot:{plans:{entries:[{id:a,revision:1,training_date:date,state:'draft',title:'Run',sport:'running'},{id:b,revision:1,training_date:date,state:'pending',title:'Stabi',sport:'strength'}]},options:{options:[{enabled:true,weekday:3,code:'track',title:'Track'}],choices:[{training_date:date,option_code:'track',choice:'selected'}]},life:{context:{unit_overrides:[{training_date:date,unit_key:'plan:'+a+':1',choice:'pause',updated_at:'2026-12-02T10:00:00Z'}]}}}})
test('independent targets on the same day preserve the original recommendation',()=>{
 const x=fixture(),t=resolveOverrideTargets(x)
 assert.equal(t.length,3);assert.equal(t[0].choice,'pause');assert.equal(t[1].choice,null);assert.equal(t[2].choice,null)
 assert.equal(t[0].reason,'HRV 30 ms statt 50 ms');assert.equal(t[2].reason,'Only easy')
 assert.equal(x.plan.days[0].kind,'existing')
})
test('changed revisions, skipped groups and other days never reuse a choice',()=>{
 const x=fixture();x.snapshot.plans.entries[0].revision=2;x.snapshot.options.choices[0].choice='skipped'
 assert.equal(resolveOverrideTargets(x).length,2);assert.equal(resolveOverrideTargets(x)[0].choice,null)
 assert.deepEqual(resolveOverrideTargets({...x,date:'2026-12-01'}),[])
 assert.deepEqual(resolveOverrideTargets({...x,date:'2026-12-32'}),[])
})
test('proposal identity changes when training dose or archive group changes; no override of generic rest',()=>{
 const x=fixture();x.snapshot.plans.entries=[];x.snapshot.options.choices=[];x.plan.days[0]={date,kind:'intervals',title:'4x800',minutes:40,approvable:true,reason:'Fixture',qualityArchive:{templateId:'a',group:'B'}}
 const first=resolveOverrideTargets(x)[0];x.snapshot.life.context.unit_overrides=[{training_date:date,unit_key:first.key,choice:'reduce'}];assert.equal(resolveOverrideTargets(x)[0].choice,'reduce')
 x.plan.days[0].qualityArchive.group='C';assert.equal(resolveOverrideTargets(x)[0].choice,null)
 x.plan.days[0].kind='illness';assert.deepEqual(resolveOverrideTargets(x),[])
})
test('exact valid choices only, and no global reset of other choices',()=>{
 for(const c of ['planned','reduce','pause','open'])assert.equal(overrideChoiceValid(c),true)
 for(const c of ['accepted','declined','__proto__','constructor',null])assert.equal(overrideChoiceValid(c),false)
})
