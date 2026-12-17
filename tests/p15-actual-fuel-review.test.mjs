import test from 'node:test'
import assert from 'node:assert/strict'
import {actualFuelFingerprint,actualFuelTargetDelta,fuelProductSnapshot,inventoryFuelProducts,summarizeActualFuel,validActualFuelRequest} from '../src/lib/racePortions.mjs'
import {fuelActualReviewApi,readCoachFuelEvidence} from '../supabase/functions/_shared/fuel-actual-review-api.ts'

const owned=[{id:'p1',catalog_id:null,custom_brand:'Fixture',custom_name:'Drink',custom_kind:'drink',custom_serving_label:'500 ml',custom_carbs_g:40,custom_sodium_mg:null,custom_caffeine_mg:0,custom_fluid_ml:500,quantity:4,priority:1}]
const product=fuelProductSnapshot(inventoryFuelProducts(owned,[])[0])
const row=(patch={})=>({id:'intake1',product,quantity:.5,tolerance:'good',note:'Fixture observation',...patch})
const request=(entries,expectedRevision=null)=>({action:'replace',confirm:true,expectedRevision,entries})
test('actual review uses the same inventory, immutable snapshots, unknown values and arbitrary fractional portions',()=>{
 assert.equal(product.stock,undefined);assert.equal(product.priority,undefined)
 assert.deepEqual(summarizeActualFuel([row()]).totals.sodiumMg,{known:0,complete:false})
 assert.deepEqual(summarizeActualFuel([row()]).totals.fluidMl,{known:250,complete:true})
 assert.equal(actualFuelTargetDelta([row()],30),-10)
 assert.equal(actualFuelTargetDelta([row({product:{...product,carbsG:null}})],30),null)
 assert.equal(actualFuelTargetDelta([],30),null)
 assert.equal(owned[0].quantity,4)
 assert.equal(validActualFuelRequest(request([row()])),true)
 assert.equal(validActualFuelRequest({...request([row()]),confirm:false}),false)
 assert.equal(validActualFuelRequest(request([row(),row()])),false)
 assert.equal(validActualFuelRequest(request([row({quantity:0})])),false)
 assert.equal(validActualFuelRequest(request([row({quantity:.0001})])),false)
 assert.equal(validActualFuelRequest(request([row({product:{...product,fluidMl:undefined}})])),false)
 assert.equal(validActualFuelRequest(request([row({product:{...product,stock:4}})])),false)
 assert.equal(validActualFuelRequest(request([row({tolerance:'diagnosis'})])),false)
 assert.equal(validActualFuelRequest(request([row()],'invalid')),false)
 assert.equal(actualFuelFingerprint([row()]),actualFuelFingerprint([row({product:Object.fromEntries(Object.entries(product).reverse())})]))
 owned[0].custom_carbs_g=70
 assert.equal(summarizeActualFuel([row()]).totals.carbsG.known,20,'recorded product is immutable after catalog/stock edits')
 owned[0].custom_carbs_g=40
})
const ownerA='00000000-0000-4000-8000-000000000001',ownerB='00000000-0000-4000-8000-000000000002'
function fakeDb(){
 const tables={
  garmin_activities:[{activity_id:'12345',sport_type:'running'},{activity_id:'12346',sport_type:'running'}],
  garmin_logical_training_members:[{user_id:ownerA,activity_id:'12345',group_id:'g'},{user_id:ownerA,activity_id:'12346',group_id:'g'}],
  garmin_fuel_actual_review:[]
 }
 const db={tables,failCAS:false,from(name){
  const filters=[];let operation='read',value,columns,limit=Infinity
  const get=()=>{
   const all=tables[name],match=x=>filters.every(([k,v])=>Array.isArray(v)?v.includes(x[k]):x[k]===v)
   let found=all.filter(match)
   if(operation==='update'){
    if(db.failCAS)return {data:[],error:null}
    for(const entry of found)Object.assign(entry,structuredClone(value))
   }
   if(operation==='insert'){
    if(all.some(e=>e.user_id===value.user_id&&e.activity_id===value.activity_id))return {data:null,error:{code:'23505'}}
    const entry=structuredClone(value);all.push(entry);found=[entry]
   }
   const data=found.slice(0,limit).map(x=>columns&&columns!=='*'?Object.fromEntries(columns.split(',').map(k=>[k,x[k]])):structuredClone(x))
   return {data,error:null}
  }
  const q={select(c){columns=c;return q},eq(k,v){filters.push([k,v]);return q},in(k,v){filters.push([k,v]);return q},limit(n){limit=n;return q},
   update(v){operation='update';value=v;return q},insert(v){operation='insert';value=v;return q},
   maybeSingle(){const r=get();return Promise.resolve({data:r.data?.[0]??null,error:r.error})},then(resolve,reject){return Promise.resolve(get()).then(resolve,reject)}}
  return q
 }}
 return db
}
async function call(db,owner=ownerA,id='12345',body){
 const req=new Request('https://fixture.invalid/?fuel_review=1&id='+id,{method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})})
 const res=await fuelActualReviewApi(req,db,owner,id,{'Content-Type':'application/json'})
 return {status:res.status,data:await res.json()}
}
test('owner session actual review: create, exact readback, original activity scope, stale update and explicit clear',async()=>{
 const db=fakeDb()
 const empty=await call(db)
 assert.equal(empty.data.recordingCount,2);assert.equal(empty.data.revision,null)
 const saved=await call(db,ownerA,'12345',request([row()]))
 assert.equal(saved.status,200);assert.equal(saved.data.saved,true)
 const revision=saved.data.revision
 assert.ok(revision)
 assert.deepEqual((await call(db)).data.entries,[row()])
 assert.equal((await call(db,ownerA,'12346')).data.entries.length,0,'split recording does not duplicate actual intake')
 assert.equal((await call(db,ownerB)).data.entries.length,0,'different owner sees nothing')
 const stale=await call(db,ownerA,'12345',request([row({quantity:9})]))
 assert.equal(stale.status,409)
 db.failCAS=true
 assert.equal((await call(db,ownerA,'12345',request([row({quantity:2})],revision))).status,409)
 db.failCAS=false
 assert.deepEqual((await call(db)).data.entries,[row()])
 assert.equal((await call(db,ownerA,'12345',request([row({quantity:0})],revision))).status,422)
 const cleared=await call(db,ownerA,'12345',request([],revision))
 assert.equal(cleared.status,200);assert.deepEqual(cleared.data.entries,[])
 assert.notEqual(cleared.data.revision,revision)
 assert.equal((await call(db,ownerA,'12345',request([row()],revision))).status,409)
 assert.equal((await call(db)).data.entries.length,0)
 assert.equal((await call(db,ownerA,'99999')).status,404)
})

test('Coach reads only bounded, rated, owner-scoped actual evidence, never notes or inferred recommendations',async()=>{
 const db=fakeDb(),activity=(id,date,sport_type='running')=>({activity_id:id,start_time_local:date+'T12:00:00',sport_type})
 db.tables.garmin_fuel_actual_review.push(
  {user_id:ownerB,activity_id:'12345',entries:[row({tolerance:'bad'})]},
  {user_id:ownerA,activity_id:'12345',entries:[row({tolerance:'unknown'})]},
  {user_id:ownerA,activity_id:'12346',entries:[row({tolerance:'watch'}),row({id:'intake2',tolerance:'good'})]},
  {user_id:ownerA,activity_id:'12347',entries:[row({tolerance:'bad'})]},
  {user_id:ownerA,activity_id:'12348',entries:[row({tolerance:'bad'})]},
  {user_id:ownerA,activity_id:'12349',entries:[]})
 const activities=[activity('12345','2026-11-17'),activity('12346','2026-11-16'),activity('12347','2026-10-10'),activity('12348','2026-11-18'),activity('12349','2026-11-17'),activity('12346','2026-11-16')]
 const before=structuredClone(db.tables)
 assert.deepEqual(await readCoachFuelEvidence(db,ownerA,'2026-11-17',activities),{activityId:'12346',date:'2026-11-16',tolerances:['good','watch']})
 assert.deepEqual(await readCoachFuelEvidence(db,ownerB,'2026-11-17',activities),{activityId:'12345',date:'2026-11-17',tolerances:['bad']})
 assert.deepEqual(db.tables,before,'read-only evidence does not mutate records')
 assert.equal(await readCoachFuelEvidence(db,ownerA,'2026-11-17',[activity('12346','2026-11-16','cycling')]),null)
 assert.equal(await readCoachFuelEvidence({from(){throw Error('missing optional table')}},ownerA,'2026-11-17',activities),null)
})
