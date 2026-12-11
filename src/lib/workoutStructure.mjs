/** P13.3/13.5. Domain roles are independent of device intensity and end mode.
 * Old notes may be ambiguous: do not infer a set boundary or drinking from a
 * generic recovery step, a pace, or an instruction marked "prüfen".
 */
const normalize=s=>String(s??'').normalize('NFKC').toLocaleLowerCase('de-DE')
export const pauseRoles=Object.freeze(['jog','drink','standing','set-active','set-passive','set-unknown','float','recovery-unknown'])
const validRole=v=>pauseRoles.includes(v)
export function workoutStepRole(s){
 if(!s||typeof s!=='object')return 'unknown'
 if(s.kind==='run')return 'effort'
 if(['warmup','cooldown','drill'].includes(s.kind))return s.kind
 if(s.kind!=='recovery')return 'unknown'
 if(validRole(s.pauseRole))return s.pauseRole
 const note=normalize(s.notes).replace(/^[lt]\d+: [^·]+ · /,'')
 // Do not turn generic instructions ("Serienpause prüfen") into boundaries.
 const uncertain=/\b(?:satz|serien|trink|steh)\s*pause\s+(?:noch\s+)?(?:prüfen|unklar|offen|ggf\.?|optional)/.test(note)
 if(!uncertain&&/\b(?:satz|serien)\s*pause\b/.test(note)){
  if(/\b(?:trink|steh)\s*pause\b|\b(passiv|stehend|stehen)\b/.test(note))return 'set-passive'
  if(/\b(aktiv|traben|trabpause|locker laufen)\b/.test(note))return 'set-active'
  return 'set-unknown'
 }
 if(!uncertain&&/\b(?:trink[- ]?pause|drink break|wasserpause)\b/.test(note))return 'drink'
 if(!uncertain&&/\b(?:steh[- ]?pause|passive pause|stehen)\b/.test(note))return 'standing'
 if(/\bfloat\b|zügige pause/.test(note))return 'float'
 if(/trabpause|traben|\btrab\b|locker laufen|aktive pause|bergab.*locker/.test(note))return 'jog'
 return 'recovery-unknown'
}
export function proposedFitIntensity(step){
 const role=workoutStepRole(step)
 if(role==='effort')return 'active'
 if(role==='warmup'||role==='cooldown')return role
 if(role==='drill')return 'other'
 if(['drink','standing','set-passive'].includes(role))return 'rest'
 if(['jog','float','set-active'].includes(role))return 'recovery'
 // Explicitly unresolved, never pretend a passive/active set role is known.
 return null
}
export const roleLabel=role=>({effort:'Belastung',warmup:'Einlaufen',cooldown:'Auslaufen',drill:'Lauf-ABC / Übung',jog:'Trabpause',drink:'Trinkpause',standing:'Stehpause','set-active':'Aktive Serienpause','set-passive':'Passive Serienpause','set-unknown':'Serienpause · Art offen',float:'Float-Pause','recovery-unknown':'Pause · Art offen'}[role]||'Abschnitt')
const isSet=r=>['set-active','set-passive','set-unknown'].includes(r)
const validMeters=m=>Number.isSafeInteger(m)&&m>0&&m<=50000
function declaredSets(title){
 const match=normalize(title).match(/(?:^|[^\d])([2-9]|[1-9]\d)\s*[x×]\s*([1-9]\d?)\s*[x×]\s*(\d{2,5})(?:\s*m)?(?:$|[^\d])/)
 if(!match)return null
 const [sets,repeats,meters]=match.slice(1).map(Number)
 return sets*repeats<=160&&validMeters(meters)?{sets,repeats,meters,efforts:sets*repeats}:null
}
export function summarizeWorkoutStructure(group,title=''){
 const steps=Array.isArray(group?.steps)?group.steps:[],roles=steps.map(workoutStepRole),blocks=[]
 let efforts=[]
 const flush=()=>{if(efforts.length){blocks.push(efforts);efforts=[]}}
 for(let i=0;i<steps.length;i++){
  if(roles[i]==='effort')efforts.push(steps[i])
  else if(isSet(roles[i]))flush()
 }
 flush()
 const counts={}
 for(const role of roles)counts[role]=(counts[role]||0)+1
 const runs=steps.filter(s=>s.kind==='run'),distances=runs.map(s=>s.distanceMeters),declared=declaredSets(title)
 const meters=distances.length&&distances.every(validMeters)&&distances.every(d=>d===distances[0])?distances[0]:null
 const actualSets=blocks.length>1&&blocks.every(b=>b.length===blocks[0].length)?blocks.length:null
 const structure=actualSets&&meters!==null?actualSets+' × '+blocks[0].length+' × '+meters+' m':runs.length+(runs.length===1?' Belastung':' Belastungen')+(meters!==null?' × '+meters+' m':'')
 const mismatch=declared&&(runs.length!==declared.efforts||meters!==declared.meters)?'Titel nennt '+declared.sets+' × '+declared.repeats+' × '+declared.meters+' m, gespeichert sind '+structure+'. Original und Wiederholungszahl prüfen.':declared&&actualSets!==declared.sets?'Wiederholungszahl passt, Seriengrenzen sind in den gespeicherten Schritten nicht eindeutig bestätigt.':null
 return {structure,counts,efforts:runs.length,sets:actualSets,declared,warning:mismatch,roles}
}
