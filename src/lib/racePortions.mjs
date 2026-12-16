/**
 * Shared portion math for the existing Gel Buddy inventory and race plan.
 * This module calculates recorded quantities; it does not prescribe nutrition,
 * invent unknown nutrients, debit inventory, or declare actual consumption.
 */
const limits={carbsG:250,sodiumMg:3000,caffeineMg:500,fluidMl:3000}
const keys=Object.keys(limits)
const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max
const round=n=>Math.round(n*1000)/1000
const quantityValid=n=>finite(n,0.001,500)&&Math.abs(round(n)-n)<1e-8
const idValid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id)
const textValid=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max
function validProduct(p){
 return p&&idValid(p.id)&&textValid(p.name,200)&&textValid(p.unit,80)&&
  ['gel','drink','food','other'].includes(p.kind)&&
  keys.every(k=>p[k]===null||finite(p[k],0,limits[k]))
}
export function portionNutrients(product,quantity){
 if(!validProduct(product)||!quantityValid(quantity))return null
 return Object.fromEntries(keys.map(k=>[k,product[k]===null?null:round(product[k]*quantity)]))
}
export function summarizePortions(rows){
 if(!Array.isArray(rows))return null
 const metrics=Object.fromEntries(keys.map(k=>[k,{known:0,complete:true}]))
 for(const row of rows){
  const values=portionNutrients(row?.product,row?.quantity)
  if(!values)return null
  for(const k of keys){
   if(values[k]===null)metrics[k].complete=false
   else metrics[k].known=round(metrics[k].known+values[k])
  }
 }
 return metrics
}
/** Resolve manual portions against the same owned inventory and saved passage IDs.
 * Nothing unconfirmed, orphaned, disallowed or ambiguous enters the automatic
 * gel plan. Known nutrient subtotals are not represented as full totals if a
 * portion has unknown nutritional values.
 */
export function buildPassageFuelPlan({products=[],portions=[],passagePlan=null,
 allowCaffeine=false,caffeineStartMinute=0,caffeineMaxMg=0}={}){
 const invalid=reason=>({status:'invalid',reason,rows:[],aidEvents:[],totals:null,stock:[],caffeineRemaining:0,planOnly:true})
 if(!Array.isArray(products)||!Array.isArray(portions)||portions.length>300||
  !finite(caffeineStartMinute,0,1440)||!finite(caffeineMaxMg,0,400)||typeof allowCaffeine!=='boolean')return invalid('input')
 const byProduct=new Map()
 for(const p of products){
  if(!validProduct(p)||!finite(p.stock,0,500)||!Number.isInteger(p.stock)||
   ![1,2,3].includes(p.priority)||byProduct.has(p.id))return invalid('product')
  byProduct.set(p.id,p)
 }
 const timings=passagePlan?.status==='ready'&&Array.isArray(passagePlan.passages)?
  new Map(passagePlan.passages.map(p=>[p.id,p])):new Map()
 const ids=new Set(),rows=[],issues=[],used=new Map()
 let caffeineKnown=0,caffeineComplete=true
 const ordered=[...portions].sort((a,b)=>(timings.get(a?.passageId)?.arrivalMinutes??Infinity)-(timings.get(b?.passageId)?.arrivalMinutes??Infinity)||String(a?.id).localeCompare(String(b?.id)))
 for(const entry of ordered){
  if(!entry||!idValid(entry.id)||ids.has(entry.id)||!idValid(entry.passageId)||!idValid(entry.productId)||
   !quantityValid(entry.quantity)||typeof entry.confirmed!=='boolean'||typeof entry.reserveConfirmed!=='boolean')return invalid('portion')
  ids.add(entry.id)
  if(!entry.confirmed){issues.push({id:entry.id,reason:'unconfirmed'});continue}
  const p=byProduct.get(entry.productId),t=timings.get(entry.passageId)
  if(!p||!t||!finite(t.arrivalMinutes,0,2880)||!finite(t.departureMinutes,t.arrivalMinutes,2880)){
   issues.push({id:entry.id,reason:'missing-product-or-passage'});continue
  }
  if(p.priority===3&&!entry.reserveConfirmed){issues.push({id:entry.id,reason:'protected'});continue}
  const nutrients=portionNutrients(p,entry.quantity)
  if(nutrients.carbsG!==null&&nutrients.carbsG>300){
   issues.push({id:entry.id,reason:'portion-carb-range'});continue
  }
  if(nutrients.caffeineMg!==null&&nutrients.caffeineMg>0&&(!allowCaffeine||
   t.arrivalMinutes<caffeineStartMinute||caffeineKnown+nutrients.caffeineMg>caffeineMaxMg)){
   issues.push({id:entry.id,reason:'caffeine-policy'});continue
  }
  if(nutrients.caffeineMg===null)caffeineComplete=false
  else caffeineKnown=round(caffeineKnown+nutrients.caffeineMg)
  rows.push({...entry,product:p,nutrients,minute:t.arrivalMinutes,planOnly:true})
  used.set(p.id,round((used.get(p.id)||0)+entry.quantity))
 }
 rows.sort((a,b)=>a.minute-b.minute||a.id.localeCompare(b.id))
 const totals=summarizePortions(rows)
 if(issues.length)for(const k of keys)totals[k].complete=false
 const stock=products.map(p=>{
  const planned=used.get(p.id)||0
  return {id:p.id,planned,available:p.stock,remaining:Math.max(0,p.stock-Math.ceil(planned)),toBuy:Math.max(0,Math.ceil(planned)-p.stock)}
 })
 const aidEvents=rows.filter(r=>r.nutrients.carbsG!==null).map(r=>({passageId:r.passageId,
  portionId:r.id,minute:r.minute,carbsG:r.nutrients.carbsG,planOnly:true}))
 return {status:issues.length||!keys.every(k=>totals[k].complete)?'partial':'ready',
  issues,rows,totals,aidEvents,stock,caffeineRemaining:allowCaffeine&&caffeineComplete&&!issues.some(i=>i.reason==='caffeine-policy')?
  Math.max(0,round(caffeineMaxMg-caffeineKnown)):0,planOnly:true}
}
/** Actual review uses immutable product-at-entry values, not the current
 * plan or mutable stock. No intake is inferred from planned items. */
export function summarizeActualFuel(entries){
 if(!Array.isArray(entries)||entries.length>300)return {status:'invalid',totals:null,rows:[]}
 const ids=new Set(),rows=[]
 for(const e of entries){
  if(!e||!idValid(e.id)||ids.has(e.id)||!validProduct(e.product)||!quantityValid(e.quantity)||
   !['unknown','good','watch','bad'].includes(e.tolerance)||
   typeof e.note!=='string'||e.note.length>300)return {status:'invalid',totals:null,rows:[]}
  ids.add(e.id);rows.push({...e,nutrients:portionNutrients(e.product,e.quantity)})
 }
 const totals=summarizePortions(rows)
 return {status:rows.length?'recorded':'empty',totals:rows.length?totals:null,rows,actualOnly:true,
  toleranceEvidence:rows.filter(r=>r.tolerance!=='unknown').map(r=>({productId:r.product.id,tolerance:r.tolerance,note:r.note}))}
}

/** A snapshot is separate from mutable stock and priority. Both plan and
 * actual review use this exact projection of the existing inventory. */
export function inventoryFuelProducts(inventory,catalog){
 const byId=new Map(catalog.map(p=>[p.id,p]))
 const num=x=>x===null||x===undefined?null:Number(x)
 return inventory.map(item=>{
  const p=item.catalog_id?byId.get(item.catalog_id):null
  return {id:item.id,name:[p?.brand||item.custom_brand,p?.name||item.custom_name,p?.flavor||item.flavor_note].filter(Boolean).join(' · ').slice(0,200),
   kind:p?(p.is_bulk?'other':'gel'):item.custom_kind??'gel',
   unit:p?(num(p.serving_g)!==null&&Number(p.serving_g)>0?Number(p.serving_g).toLocaleString('de-DE',{maximumFractionDigits:1})+' g':'Portion'):item.custom_serving_label||'Portion',
   carbsG:num(p?.carbs_g??item.custom_carbs_g),caffeineMg:num(p?.caffeine_mg??item.custom_caffeine_mg),
   sodiumMg:num(p?.sodium_mg??item.custom_sodium_mg),fluidMl:p?null:num(item.custom_fluid_ml),stock:item.quantity,priority:item.priority}
 })
}
export function fuelProductSnapshot(p){
 if(!validProduct(p))return null
 return {id:p.id,name:p.name,unit:p.unit,kind:p.kind,carbsG:p.carbsG,sodiumMg:p.sodiumMg,caffeineMg:p.caffeineMg,fluidMl:p.fluidMl}
}
const exact=(value,expected)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===expected.length&&expected.every(k=>Object.hasOwn(value,k))
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)
export function validActualFuelRequest(body){
 return Boolean(exact(body,['action','confirm','expectedRevision','entries'])&&body.action==='replace'&&body.confirm===true&&
  (body.expectedRevision===null||uuid(body.expectedRevision))&&Array.isArray(body.entries)&&
  body.entries.every(e=>exact(e,['id','product','quantity','tolerance','note'])&&exact(e.product,['id','name','unit','kind',...keys]))&&
  summarizeActualFuel(body.entries).status!=='invalid')
}
/** JSONB object key order is not stable. Compare canonical values, never
 * blindly replace a saved review or trust only a success flag. */
export function actualFuelFingerprint(entries){
 if(summarizeActualFuel(entries).status==='invalid')return null
 return JSON.stringify(entries.map(e=>[e.id,e.product.id,e.product.name,e.product.unit,e.product.kind,
  ...keys.map(k=>e.product[k]),e.quantity,e.tolerance,e.note]))
}
export function actualFuelTargetDelta(entries,targetCarbsG){
 const summary=summarizeActualFuel(entries)
 if(summary.status!=='recorded'||!summary.totals.carbsG.complete||!finite(targetCarbsG,0,100000))return null
 return round(summary.totals.carbsG.known-targetCarbsG)
}
