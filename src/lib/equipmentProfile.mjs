/** Explicit, owner-confirmed availability. Activity history never implies ownership. */
export const EQUIPMENT_OPTIONS=[
 {id:'bodyweight',label:'Körpergewicht',description:'Stabi, Kraft und Mobility'},
 {id:'kettlebell',label:'Kettlebell',description:'Kraft & Laufstabilität mit bestätigten Gewichten'},
 {id:'rowing',label:'Rudergerät',description:'Gelenkschonendere aerobe Alternative'},
 {id:'treadmill',label:'Laufband',description:'Indoor-Lauftraining und Power Hiking'},
 {id:'bike',label:'Fahrrad',description:'Ausdauertraining draußen'},
 {id:'trainer',label:'Indoor-Rollentrainer',description:'Ausdauertraining zu Hause'}
]
export const KETTLEBELL_EXPERIENCE_OPTIONS=[
 {id:'beginner',label:'Einsteiger',description:'Grundbewegungen, Technik vor Last'},
 {id:'familiar',label:'Geübt',description:'Grundübungen sicher, komplexere Varianten dosiert'},
 {id:'experienced',label:'Erfahren',description:'Mehrjährige sichere Kettlebell-Praxis'}
]
const ids=EQUIPMENT_OPTIONS.map(x=>x.id)
const experiences=KETTLEBELL_EXPERIENCE_OPTIONS.map(x=>x.id)
function normalizeWeights(value){
 if(value===undefined)return []
 if(!Array.isArray(value)||value.length>8)return null
 const weights=value.map(Number)
 if(weights.some(x=>!Number.isFinite(x)||x<1||x>80||Math.round(x*2)!==x*2))return null
 const unique=[...new Set(weights)].sort((a,b)=>a-b)
 return unique.length===weights.length?unique:null
}
export function normalizeEquipmentProfile(value){
 if(!value||typeof value!=='object'||!Array.isArray(value.available))return null
 if(value.available.some(x=>!ids.includes(x))||new Set(value.available).size!==value.available.length)return null
 const available=ids.filter(x=>value.available.includes(x))
 const incline=value.treadmillMaxInclinePct??null
 if(incline!==null&&(!available.includes('treadmill')||typeof incline!=='number'||!Number.isFinite(incline)||incline<0||incline>40||Math.round(incline*10)!==incline*10))return null
 const weights=normalizeWeights(value.kettlebellWeightsKg)
 if(weights===null)return null
 const count=value.kettlebellCount===undefined?0:Number(value.kettlebellCount)
 const experience=value.kettlebellExperience??null
 const swing=value.kettlebellSwingConfirmed===true
 if(available.includes('kettlebell')){
  if(weights.length<1||!Number.isInteger(count)||count<1||count>8||!experiences.includes(experience))return null
 }else if(weights.length||count!==0||experience!==null||swing)return null
 return {available,treadmillMaxInclinePct:incline,kettlebellWeightsKg:weights,kettlebellCount:count,kettlebellExperience:experience,kettlebellSwingConfirmed:swing}
}
export function hasEquipment(profile,kind){
 const p=normalizeEquipmentProfile(profile)
 return p!==null&&(kind==='cycling'?p.available.includes('bike')||p.available.includes('trainer'):p.available.includes(kind))
}
export function hasConfirmedKettlebell(profile){
 const p=normalizeEquipmentProfile(profile)
 return !!p&&p.available.includes('kettlebell')&&p.kettlebellWeightsKg.length>0&&p.kettlebellCount>0&&!!p.kettlebellExperience
}
