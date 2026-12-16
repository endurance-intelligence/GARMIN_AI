import test from 'node:test'
import assert from 'node:assert/strict'
import {cockpitLocalKey,cockpitPlanSignature,validCockpitSnapshot,validCockpitEnvelope,validCockpitRequest,decideCockpitSync,cockpitFingerprint} from '../src/lib/raceCockpitSync.mjs'
import {raceCockpitApi} from '../supabase/functions/_shared/race-cockpit-api.ts'
const owner='00000000-0000-4000-8000-000000000001',owner2='00000000-0000-4000-8000-000000000002',revision='00000000-0000-4000-8000-000000000010',revision2='00000000-0000-4000-8000-000000000011'
const scope={project:'https://fixture.supabase.co',owner,raceDate:'2026-01-01',raceName:'Fixture race'}
const signature=cockpitPlanSignature([{index:1,distanceKm:5,finish:false,passageId:'out'},{index:2,distanceKm:10,finish:true}])
const snapshot=(patch={})=>({version:1,raceDate:scope.raceDate,raceName:scope.raceName,planSignature:signature,total:2,startTime:'06:00',marks:{},runnerCompleted:0,runnerTapAt:null,fuelMarks:{},...patch})
const local=(s,rev=null,pending=true)=>({version:2,scope,revision:rev,pending,snapshot:s})
const remote=(s,rev=revision)=>({revision:rev,snapshot:s})
const empty={revision:null,snapshot:null}
const one=snapshot({runnerCompleted:1,fuelMarks:{1:'different'},marks:{1:{arrivalMinutes:20,departureMinutes:22}},runnerTapAt:1000})
const two=snapshot({runnerCompleted:2,fuelMarks:{1:'different',2:'skipped'},marks:{1:{arrivalMinutes:20},2:{arrivalMinutes:47}},runnerTapAt:2000})
test('cockpit identity, strict chronology and plan shape',()=>{
 assert.ok(cockpitLocalKey(scope))
 assert.notEqual(cockpitLocalKey(scope),cockpitLocalKey({...scope,project:'https://other.supabase.co'}))
 assert.notEqual(cockpitLocalKey(scope),cockpitLocalKey({...scope,owner:owner2}))
 assert.notEqual(cockpitLocalKey(scope),cockpitLocalKey({...scope,raceName:'Another'}))
 assert.equal(validCockpitSnapshot(one,scope,signature),true)
 assert.equal(validCockpitSnapshot(two),true)
 assert.equal(validCockpitSnapshot(snapshot({marks:{2:{arrivalMinutes:30}}})),false)
 assert.equal(validCockpitSnapshot(snapshot({marks:{1:{arrivalMinutes:30},2:{arrivalMinutes:20}}})),false)
 assert.equal(validCockpitSnapshot(snapshot({marks:{1:{arrivalMinutes:20},2:{arrivalMinutes:30,departureMinutes:35}}})),false)
 assert.equal(validCockpitSnapshot(snapshot({fuelMarks:{1:'planned'}})),false)
 assert.equal(validCockpitSnapshot(snapshot({raceName:'Other'}),scope),false)
 assert.equal(validCockpitEnvelope(local(one),{...scope,owner:owner2},signature),false)
 assert.equal(cockpitFingerprint(two),cockpitFingerprint({...two,marks:{2:two.marks[2],1:two.marks[1]}}))
})
test('offline queue and cross-device revisions: lost acknowledgement, stale edits, plan change, remote reset',()=>{
 assert.equal(decideCockpitSync(local(one),empty,scope,signature).action,'push')
 assert.equal(decideCockpitSync(local(one),remote(one),scope,signature).action,'adopt','lost response with identical snapshot')
 assert.equal(decideCockpitSync(local(two),remote(one),scope,signature).action,'conflict')
 assert.equal(decideCockpitSync(local(two,revision),remote(one),scope,signature).action,'push')
 assert.equal(decideCockpitSync(local(two,revision),remote(one,revision2),scope,signature).action,'conflict')
 assert.equal(decideCockpitSync(local(one,revision,false),remote(two,revision2),scope,signature).action,'adopt')
 assert.equal(decideCockpitSync(local(one,revision,false),remote(snapshot(),revision2),scope,signature).action,'adopt','explicit remote reset is authoritative')
 const changed=cockpitPlanSignature([{index:1,distanceKm:4,finish:false},{index:2,distanceKm:10,finish:true}])
 assert.equal(decideCockpitSync(local(one),remote(snapshot({planSignature:changed})),scope,signature).action,'conflict')
 assert.equal(decideCockpitSync(null,empty,scope,signature).action,'empty')
 assert.equal(decideCockpitSync(null,remote(one),scope,signature).action,'adopt')
})
const request=(action,s,expectedRevision=null)=>({action,targetGoalId:'primary',raceDate:scope.raceDate,raceName:scope.raceName,...(action==='cockpit_save'?{snapshot:s,confirm:true,expectedRevision}:{})})
function dbFake(){
 const goal={user_id:owner,race_date:scope.raceDate,race_name:scope.raceName}
 const rows={garmin_coach_goals:[goal,{...goal,user_id:owner2}],garmin_coach_secondary_goals:[],garmin_race_cockpit:[]}
 const db={rows,conflict:false,from(table){
  let fields,action='read',value;const filters=[]
  const execute=()=>{
   let list=rows[table].filter(r=>filters.every(([k,v])=>r[k]===v))
   if(action==='update'){if(db.conflict)return {data:[],error:null};list.forEach(r=>Object.assign(r,structuredClone(value)))}
   if(action==='insert'){if(rows[table].some(r=>r.user_id===value.user_id&&r.race_date===value.race_date&&r.race_name===value.race_name))return {data:null,error:{code:'23505'}};list=[structuredClone(value)];rows[table].push(list[0])}
   return {data:list.map(r=>Object.fromEntries(fields.split(',').map(k=>[k,r[k]]))),error:null}
  }
  const q={select(f){fields=f;return q},eq(k,v){filters.push([k,v]);return q},insert(v){action='insert';value=v;return q},update(v){action='update';value=v;return q},maybeSingle(){const r=execute();return Promise.resolve({data:r.data?.[0]??null,error:r.error})},then(resolve,reject){return Promise.resolve(execute()).then(resolve,reject)}}
  return q
 }}
 return db
}
async function call(db,input,who=owner){const r=await raceCockpitApi(db,who,input,{'content-type':'application/json'});return {status:r.status,data:await r.json()}}
test('owner API validates selected event and refuses stale writes; reset has a new durable revision',async()=>{
 const db=dbFake()
 assert.equal(validCockpitRequest(request('cockpit_save',one)),true)
 assert.equal(validCockpitRequest({...request('cockpit_save',one),confirm:false}),false)
 assert.equal((await call(db,{...request('cockpit_read'),raceName:'Other'})).status,404)
 const saved=await call(db,request('cockpit_save',one))
 assert.equal(saved.status,200);assert.equal(saved.data.saved,true)
 assert.equal((await call(db,request('cockpit_read'),owner2)).data.snapshot,null)
 assert.equal((await call(db,request('cockpit_save',two))).status,409)
 db.conflict=true
 assert.equal((await call(db,request('cockpit_save',two,saved.data.revision))).status,409)
 db.conflict=false
 assert.deepEqual((await call(db,request('cockpit_read'))).data.snapshot,one)
 const reset=await call(db,request('cockpit_save',snapshot(),saved.data.revision))
 assert.equal(reset.status,200);assert.notEqual(reset.data.revision,saved.data.revision)
 assert.equal((await call(db,request('cockpit_save',two,saved.data.revision))).status,409)
 assert.equal((await call(db,request('cockpit_read'))).data.snapshot.runnerCompleted,0)
})
