// Exact float relationships are intentionally separate from generic jog pace.
const validPace=p=>Number.isSafeInteger(p)&&p>=120&&p<=900
export const isOrcFloatStep=s=>s?.kind==='recovery'&&(s.pauseRole!==undefined?s.pauseRole==='float':/\b(?:float(?:s|ing)?|aktive\s+(?:pause|erholung)|zügige\s+(?:pause|erholung))\b/i.test(s.notes||''))
const clean=s=>String(s??'').trim().replace(/[–—]/g,'-').replace(/\s+/g,' ')
// Only source contracts already reviewed against original metadata are supported.
// Range targets handled separately below; timed recovery, terrain, and ambiguous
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

// A range must remain visible even though v1 workout exports require a scalar
// target. The athlete explicitly selects a point within the validated range.
const clock=p=>Math.floor(p/60)+':'+String(p%60).padStart(2,'0')
export function orcFloatRange(entry,group){
 if(entry?.number!==8||entry.individualRule?.anchor!=='work_pace'||entry.individualRule?.offsetSecondsPerKm!==0)return null
 const offsets=entry.individualRule.recoveryOffsetFromWork
 if(!Array.isArray(offsets)||offsets.length!==2||offsets[0]!==20||offsets[1]!==25)return null
 if(clean(entry.sourceNotes)!=='Je Paar 400 m schnell + 400 m Float. Trinkpause nach Hälfte zusätzlich, nicht Ersatz der Float-Strecke; Grafik zeigt Paare. Vor Export prüfen.'||clean(group?.notes)!=='')return null
 const steps=group?.steps
 if(!Array.isArray(steps))return null
 const effort=steps[0]?.paceSecondsPerKm
 if(!validPace(effort)||!validPace(effort+25))return null
 let pairs=0,drinks=0,drinkAfter=0,expectRun=true
 for(const s of steps){
  if(s.kind==='recovery'&&clean(s.notes)==='Trinkpause'){
   if(!expectRun||!pairs||++drinks!==1||s.distanceMeters!==null||s.durationSeconds!==60||s.paceSecondsPerKm!==null)return null
   drinkAfter=pairs;continue
  }
  if(s.distanceMeters!==400||s.durationSeconds!==null||!['lap','distance'].includes(s.endMode??'lap'))return null
  if(expectRun){
   if(s.kind!=='run'||s.paceSecondsPerKm!==effort||clean(s.notes)!=='')return null
  }else{
   const expected='Zügige Pause: '+clock(effort+20)+'-'+clock(effort+25)+' min/km'
   if(!isOrcFloatStep(s)||s.paceSecondsPerKm!==effort+20||clean(s.notes)!==expected)return null
   pairs++
  }
  expectRun=!expectRun
 }
 if(!expectRun||drinks!==1||pairs<10||pairs>14||Math.abs(drinkAfter-(pairs-drinkAfter))>1)return null
 return {min:20,max:25}
}
export function individualOrcFloatRangeGroup(entry,group,targetPace,offset){
 const range=orcFloatRange(entry,group)
 if(!range)return {group:null,error:'Float-Bereich nicht eindeutig geprüft.'}
 if(!Number.isSafeInteger(offset)||offset<range.min||offset>range.max)return {group:null,error:'Bitte einen Float-Abstand von 20 bis 25 s/km ausdrücklich wählen.'}
 if(!validPace(targetPace)||!validPace(targetPace+range.max))return {group:null,error:'Bitte eine gültige Belastungs-Pace und einen gültigen Float-Bereich eingeben.'}
 const copy=structuredClone(group)
 for(const s of copy.steps){
  if(s.kind==='run')s.paceSecondsPerKm=targetPace
  else if(isOrcFloatStep(s)){
   s.paceSecondsPerKm=targetPace+offset
   s.notes='Float-Bereich '+clock(targetPace+range.min)+'–'+clock(targetPace+range.max)+' min/km; gewählt '+clock(s.paceSecondsPerKm)+' min/km (+ '+offset+' s/km). Exportbereich.'
  }
 }
 return {group:copy,error:null}
}
