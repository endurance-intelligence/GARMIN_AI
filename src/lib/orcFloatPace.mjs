// Exact float relationships are intentionally separate from generic jog pace.
const validPace=p=>Number.isSafeInteger(p)&&p>=120&&p<=900
export const isOrcFloatStep=s=>s?.kind==='recovery'&&/\b(?:float(?:s|ing)?|aktive\s+(?:pause|erholung)|zügige\s+(?:pause|erholung))\b/i.test(s.notes||'')
const clean=s=>String(s??'').trim().replace(/[–—]/g,'-').replace(/\s+/g,' ')
// Only source contracts already reviewed against original metadata are supported.
// Range targets (e.g. 20–25 seconds), timed recovery, terrain, and ambiguous
// pauses remain manual and are not collapsed to a scalar.
export function exactOrcFloatOffset(entry,group,variantSelected=false){
 const n=entry?.number,expected=n===20?25:n===22?30:null
 if(expected===null||entry?.individualRule?.anchor!=='threshold')return null
 const range=entry.individualRule.recoveryOffsetFromWork
 if(!Array.isArray(range)||range.length!==2||range.some(x=>x!==expected))return null
 if(n===20&&clean(entry.sourceNotes)!=='Wettkampfläufer maximal 3 Wiederholungen; Float zwischen Intervallen.')return null
 if(n===22&&clean(entry.sourceNotes)!=='')return null
 const steps=group?.steps
 if(!Array.isArray(steps)||steps.length<5||steps.length%2!==1)return null
 const runs=(steps.length+1)/2,notes=clean(group.notes)
 if(n===20){
  if(runs<3||runs>5)return null
  if(notes!==''&&(notes!=='4-5 Wiederholungen laut Vorlage; obere Grenze als Beispiel.'||!variantSelected))return null
 }else{
  if(runs<5||runs>10)return null
  if(notes!==''&&(notes!=='5-6 Wiederholungen laut Vorlage; obere Grenze als Beispiel.'||!variantSelected||![5,6].includes(runs)))return null
 }
 const effort=steps[0]?.paceSecondsPerKm,restDistance=steps[1]?.distanceMeters
 if(!validPace(effort)||!validPace(effort+expected))return null
 if(n===20?restDistance!==400:![200,400].includes(restDistance))return null
 for(const [i,s] of steps.entries()){
  if(s.durationSeconds!==null||!['lap','distance'].includes(s.endMode??'lap'))return null
  if(i%2===0){
   if(s.kind!=='run'||s.distanceMeters!==(n===20?1600:800)||s.paceSecondsPerKm!==effort||clean(s.notes)!=='')return null
  }else if(!isOrcFloatStep(s)||clean(s.notes)!=='Aktive Pause'||s.distanceMeters!==restDistance||s.paceSecondsPerKm!==effort+expected)return null
 }
 return expected
}
// Manual preview only; caller must retain mandatory source review.
export function individualOrcFloatGroup(entry,group,targetPace,variantSelected=false){
 const offset=exactOrcFloatOffset(entry,group,variantSelected)
 if(offset===null)return {group:null,error:'Float-Vorgabe nicht eindeutig geprüft. Originaltempo beibehalten.'}
 if(!validPace(targetPace)||!validPace(targetPace+offset))return {group:null,error:'Bitte gültige Belastungs-Pace mit gültigem Float-Tempo eingeben.'}
 const copy=structuredClone(group)
 copy.steps.forEach(s=>{s.paceSecondsPerKm=targetPace+(isOrcFloatStep(s)?offset:0)})
 return {group:copy,error:null}
}
