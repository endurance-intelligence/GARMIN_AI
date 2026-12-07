/** One-time configuration of an officially supported optional wellness field.
 * No measurements are written; never edit/delete existing definitions. */
const code='BodyBatteryMax'
const inspect=items=>{
 if(!Array.isArray(items))throw Error('custom-items-invalid')
 const matches=items.filter(x=>x?.content?.code===code)
 if(matches.length>1)throw Error('body-battery-definition-ambiguous')
 if(matches.length===1){
  const item=matches[0]
  if(item.type!=='INPUT_FIELD'||item.content.type!=='numeric')throw Error('body-battery-definition-incompatible')
  return true
 }
 return false
}
export async function provisionBodyBatteryMax(request,verifyOwner){
 if(inspect(await request('GET')))return 'existing'
 await verifyOwner()
 await request('POST',{name:'Body Battery Max',type:'INPUT_FIELD',visibility:'PRIVATE',description:'Maximum of the recorded daily Body Battery; populated by Intervals wellness import when available.',content:{code,name:'Body Battery Max',type:'numeric'}})
 await verifyOwner()
 if(!inspect(await request('GET')))throw Error('body-battery-readback-unconfirmed')
 return 'created'
}
