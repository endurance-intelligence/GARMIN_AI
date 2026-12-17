import test from 'node:test'
import assert from 'node:assert/strict'
import {portionNutrients,buildPassageFuelPlan,summarizeActualFuel} from '../src/lib/racePortions.mjs'
const product=(id,kind,values={})=>({id,name:'Fixture '+id,kind,unit:'Portion',carbsG:20,sodiumMg:40,caffeineMg:0,fluidMl:0,stock:2,priority:1,...values})
const products=[product('gel','gel'),product('drink','drink',{fluidMl:500,carbsG:40,sodiumMg:null}),product('food','food',{carbsG:null,stock:1})]
const passagePlan={status:'ready',passages:[{id:'p1',arrivalMinutes:60,departureMinutes:65},{id:'p2',arrivalMinutes:120,departureMinutes:125}]}
const portion=(id,productId,quantity,patch={})=>({id,productId,quantity,passageId:'p1',confirmed:true,reserveConfirmed:false,...patch})

test('portions retain measured zero, missing nutrients and fractional serving units',()=>{
 assert.deepEqual(portionNutrients(products[1],0.5),{carbsG:20,sodiumMg:null,caffeineMg:0,fluidMl:250})
 assert.equal(portionNutrients(products[0],0),null)
 assert.equal(portionNutrients({...products[0],fluidMl:undefined},1),null)
})
test('same canonical stock spans gel, drink and food and identifies shopping needs without debiting',()=>{
 const portions=[portion('a','gel',2),portion('b','drink',.5,{passageId:'p2'}),portion('c','food',2)]
 const plan=buildPassageFuelPlan({products,portions,passagePlan})
 assert.equal(plan.status,'partial')
 assert.deepEqual(plan.totals.carbsG,{known:60,complete:false})
 assert.deepEqual(plan.totals.fluidMl,{known:250,complete:true})
 assert.deepEqual(plan.totals.sodiumMg,{known:160,complete:false})
 assert.equal(plan.aidEvents.reduce((sum,e)=>sum+e.carbsG,0),60)
 assert.equal(plan.stock.find(s=>s.id==='food').toBuy,1)
 assert.equal(products[0].stock,2)
})
test('unconfirmed, orphaned, protected and disallowed caffeine entries do not feed automatic coverage',()=>{
 const p=[products[0],product('reserve','gel',{priority:3}),product('caf','gel',{caffeineMg:50})]
 const plan=buildPassageFuelPlan({products:p,passagePlan,portions:[
  portion('a','gel',1,{confirmed:false}),portion('b','gel',1,{passageId:'missing'}),
  portion('c','reserve',1),portion('d','caf',1)]})
 assert.equal(plan.status,'partial')
 assert.equal(plan.rows.length,0)
 assert.equal(plan.aidEvents.length,0)
 assert.equal(plan.caffeineRemaining,0)
 assert.deepEqual(plan.issues.map(i=>i.reason).sort(),['caffeine-policy','missing-product-or-passage','protected','unconfirmed'])
})
test('actual intake is optional, separate and based only on explicit consumed portions',()=>{
 assert.equal(summarizeActualFuel([]).totals,null)
 const review=summarizeActualFuel([{id:'actual1',product:products[1],quantity:0.25,tolerance:'watch',note:'Fixture observation'}])
 assert.equal(review.status,'recorded')
 assert.deepEqual(review.totals.carbsG,{known:10,complete:true})
 assert.equal(review.totals.fluidMl.known,125)
 assert.equal(review.toleranceEvidence[0].tolerance,'watch')
 assert.equal(summarizeActualFuel([{id:'actual1',product:products[0],quantity:1,tolerance:'unknown',note:''},{id:'actual1',product:products[0],quantity:1,tolerance:'unknown',note:''}]).status,'invalid')
})

import {buildGelPlan} from '../src/lib/gelTiming.mjs'
import {buildRaceFuelRoadmap} from '../src/lib/raceFuelRoadmap.mjs'

test('manual confirmed portions reduce automatic gel budget and appear exactly once in roadmap totals',()=>{
 const plan=buildPassageFuelPlan({products,passagePlan,portions:[portion('a','gel',1),portion('b','drink',.5,{passageId:'p2'})]})
 const stock=[{id:'gel',name:'Fixture gel',brand:'Fixture',carbsG:20,caffeineMg:0,quantity:plan.stock.find(s=>s.id==='gel').remaining,priority:1}]
 const automatic=buildGelPlan({durationMinutes:150,targetCarbsGPerHour:40,inventory:stock,aidEvents:plan.aidEvents})
 const checkpoints=[{index:1,arrivalMinutes:60,departureMinutes:65,pauseMinutes:5,longBreakMinutes:0,finish:false,passageId:'p1'},
  {index:2,arrivalMinutes:150,departureMinutes:150,pauseMinutes:0,longBreakMinutes:0,finish:true}]
 const roadmap=buildRaceFuelRoadmap({checkpoints,gelEvents:automatic.events,aidEvents:[],targetCarbsGPerHour:40,manualPortions:plan.rows})
 assert.equal(automatic.aidCarbsG,40)
 assert.equal(roadmap.totals.manualCarbsG,40)
 assert.equal(roadmap.totals.plannedTotalCarbsG,automatic.totalPlannedCarbsG)
 assert.ok(automatic.used.every(x=>x.quantity<=1))
})
