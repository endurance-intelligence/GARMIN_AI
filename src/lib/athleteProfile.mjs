/** Explicit preferences, not inferred identity, fitness or sex. */
export const ATHLETE_SPORTS=[['running','Laufen'],['walking','Walking / Wandern'],['football','Fußball'],['strength','Stabi & Mobility'],['rowing','Rudern'],['treadmill','Laufband'],['trainer','Rollentrainer'],['cycling','Fahrrad']]
export const ATHLETE_LEVELS=[['beginner','Einsteigerin / Einsteiger'],['returning','Wiedereinstieg'],['regular','Regelmäßig trainierend']]
export const ATHLETE_GOALS=[['fitness','Allgemeine Fitness'],['endurance','Ausdauer aufbauen'],['race','Wettkampf vorbereiten']]
export const emptyAthleteProfile=()=>({sports:[],daysPerWeek:null,sessionMinutes:null,preferredDays:[],level:null,goal:null,cycleEnabled:false})
const oneOf=(x,options)=>options.some(([id])=>id===x)
export function normalizeAthleteProfile(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||!Array.isArray(p.sports)||!p.sports.length||p.sports.some(x=>!oneOf(x,ATHLETE_SPORTS))||new Set(p.sports).size!==p.sports.length||
 !Number.isInteger(p.daysPerWeek)||p.daysPerWeek<1||p.daysPerWeek>7||!Number.isInteger(p.sessionMinutes)||p.sessionMinutes<15||p.sessionMinutes>180||
 !Array.isArray(p.preferredDays)||p.preferredDays.some(d=>!Number.isInteger(d)||d<1||d>7)||new Set(p.preferredDays).size!==p.preferredDays.length||p.preferredDays.length>p.daysPerWeek||
 !oneOf(p.level,ATHLETE_LEVELS)||!oneOf(p.goal,ATHLETE_GOALS)||typeof p.cycleEnabled!=='boolean')return null
 return {sports:ATHLETE_SPORTS.filter(([id])=>p.sports.includes(id)).map(([id])=>id),daysPerWeek:p.daysPerWeek,sessionMinutes:p.sessionMinutes,preferredDays:[...p.preferredDays].sort((a,b)=>a-b),level:p.level,goal:p.goal,cycleEnabled:p.cycleEnabled}
}
/** Do not decode numeric phase codes without verified Garmin payload semantics.
 * No pregnancy, notes, symptoms, or sexual data are retained or returned. */
export function cycleAvailability(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return 'unavailable'
 if(Number.isInteger(value.dayInCycle)&&value.dayInCycle>=1&&value.dayInCycle<=400&&Number.isInteger(value.currentPhase)&&value.currentPhase>=0)return 'schema-review'
 return 'unavailable'
}

// Capability flags only. Never return values, infer units, or store raw profiles.
// Explicit key presence is a schema candidate, not verified semantics.
export function profileFieldAvailability(raw){
 const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{}
 const root=obj(raw)
 const scopes=[root,obj(root.userData),obj(root.profile),obj(root.settings),obj(root.userProfile)]
 const has=(keys)=>scopes.some(x=>keys.some(k=>Object.hasOwn(x,k)&&x[k]!==null&&x[k]!==undefined&&x[k]!==''))
 return {heightCandidate:has(['height','heightCm','heightInCentimeters']),
  ageCandidate:has(['age','birthDate','dateOfBirth','birthYear']),
  sexCandidate:has(['gender','sex']),weightCandidate:has(['weight','weightKg','weightInGrams'])}
}

/** Only explicitly saved planning preferences; never forward cycle consent or health data. */
export function planningAthleteProfile(value){
 const p=normalizeAthleteProfile({...value,cycleEnabled:false})
 if(!p)return null
 return {sports:p.sports,daysPerWeek:p.daysPerWeek,sessionMinutes:p.sessionMinutes,preferredDays:p.preferredDays,level:p.level,goal:p.goal}
}
export function athleteAllowsSport(profile,sport){
 if(!profile)return true
 if(sport==='running')return profile.sports.includes('running')||profile.sports.includes('treadmill')
 if(sport==='cycling')return profile.sports.includes('cycling')||profile.sports.includes('trainer')
 if(sport==='mobility'||sport==='gym')return profile.sports.includes('strength')
 if(sport==='treadmill-hike'||sport==='treadmill-run')return profile.sports.includes('treadmill')
 return profile.sports.includes(sport)
}
const weekday=date=>(new Date(date+'T12:00:00Z').getUTCDay()+6)%7+1
const monday=date=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-weekday(date)+1);return d.toISOString().slice(0,10)}
/** Prefer stated days, then existing spaced defaults. A preference is not a mandate to fill every slot. */
export function athleteRunDays(profile,today,boards=[]){
 if(!profile)return [2,4,7]
 if(!athleteAllowsSport(profile,'running'))return []
 const defaults=[2,4,7,5,1,3,6]
 // An additional running day requires actual regularity, not a chosen goal alone.
 const complete=[]
 if(typeof today==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(today)){
  const start=monday(today)
  for(let i=1;i<=3;i++){
   const d=new Date(start+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-7*i)
   const board=boards.find(b=>b.start===d.toISOString().slice(0,10)&&Array.isArray(b.activities)&&Array.isArray(b.manual))
   if(board)complete.push(new Set(board.activities.filter(a=>/^(running|track_running|treadmill_running|trail_running|ultra_run|virtual_running)$/.test(a.sport_type)).map(a=>String(a.start_time_local||'').slice(0,10)).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x))).size)
  }
 }
 const observed=complete.length===3?[...complete].sort((a,b)=>a-b)[1]:null
 const base=profile.level==='regular'?Math.max(3,observed??0):Math.min(3,Math.max(2,observed??0))
 const cross=profile.sports.some(x=>['rowing','cycling','trainer','strength','walking','football'].includes(x))
 const reserve=profile.goal!=='race'&&cross&&profile.daysPerWeek>=3?1:0
 return [...new Set([...profile.preferredDays,...defaults])].slice(0,Math.min(profile.daysPerWeek-reserve,base))
}
export const athleteSessionCap=p=>p.level==='regular'?p.sessionMinutes:Math.min(p.sessionMinutes,30)
export const athleteQualityAllowed=p=>!p||p.level==='regular'&&p.daysPerWeek>=3&&p.sessionMinutes>=36&&athleteAllowsSport(p,'running')
const open=d=>!d.selectedGroup&&!d.decision&&(d.approvable||d.kind==='option')&&['easy','long','mobility','gym','rowing','cycling','walking','intervals','option'].includes(d.kind)
const sportFor=(d,options)=>d.kind==='option'?options.find(o=>o.enabled&&o.weekday===weekday(d.date)&&d.title.startsWith(o.title))?.sport:({rowing:'rowing',cycling:'cycling',gym:'strength',mobility:'strength',walking:'walking',intervals:'running'}[d.kind]||d.sport)
const rest=(d,reason)=>({date:d.date,kind:'recovery',title:'Erholung / persönlicher Trainingsrahmen',minutes:null,sport:'rest',approvable:false,reason:d.reason+' '+reason,...(d.rhythm?{rhythm:d.rhythm.map(r=>r.status==='suggested'?{...r,status:'paused',reason}:r)}:{})})
/** Constrain proposals only, never modify accepted, actual, medical or race decisions.
 * Count distinct days across all sports within each ISO week. Unknown-duration
 * structured sessions are not shortened or assumed to fit. */
export function applyAthleteLimits(days,profile,{today,boards=[],plans=[],options=[],choices=[]}={}){
 if(!profile)return days
 const used=new Set()
 for(const b of boards||[]){
  for(const a of b?.activities||[]){const d=String(a.start_time_local||'').slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&d<=today)used.add(d)}
  for(const a of b?.manual||[]){const d=a.session_date;if(typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d<=today)used.add(d)}
 }
 for(const p of plans||[])if(p?.state!=='cancelled'&&p?.sport!=='rest'&&typeof p.training_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.training_date)&&p.training_date>=today)used.add(p.training_date)
 for(const c of choices||[])if(c?.choice==='selected'&&typeof c.training_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(c.training_date)&&c.training_date>=today)used.add(c.training_date)
 for(const d of days)if(d.date>=today&&(d.selectedGroup||d.kind==='chosen'||d.kind==='existing'&&d.sport!=='rest'||d.kind==='completed'||d.kind==='race'||d.kind==='return_easy'||d.decision==='accepted'&&d.kind!=='recovery'))used.add(d.date)
 const changed=new Map()
 const candidates=days.filter(d=>d.date>=today&&open(d)).sort((a,b)=>Number(profile.preferredDays.includes(weekday(b.date)))-Number(profile.preferredDays.includes(weekday(a.date)))||a.date.localeCompare(b.date))
 for(const d of candidates){
  const sport=sportFor(d,options)
  const preferred=profile.preferredDays.length<profile.daysPerWeek||profile.preferredDays.includes(weekday(d.date))
  const full=[...used].filter(x=>monday(x)===monday(d.date)).length>=profile.daysPerWeek
  if(!sport||!athleteAllowsSport(profile,sport)||!preferred||full||used.has(d.date)){
   changed.set(d.date,rest(d,'Persönliche Sportarten und Trainingstage haben Vorrang. Kein Nachholen.'));continue
  }
  if(d.kind==='intervals'&&(!Number.isFinite(d.minutes)||d.minutes>profile.sessionMinutes||!athleteQualityAllowed(profile))){
   changed.set(d.date,rest(d,'Qualitätseinheit passt nicht sicher in dein persönliches Zeitbudget bzw. deinen aktuellen Trainingsstand.'));continue
  }
  const cap=athleteSessionCap(profile)
  if(d.kind!=='option'&&Number.isFinite(d.minutes)&&d.minutes>cap){
   const minutes=Math.floor(cap/5)*5
   const kind=d.kind==='long'&&minutes<60?'easy':d.kind
   const label={easy:'Lockerer Lauf',long:'Langer lockerer Lauf',rowing:'Lockeres Rudern',cycling:'Lockeres Radfahren',walking:'Lockeres Walking',mobility:'Stabi / Mobility',gym:'Fitnessstudio · Krafttraining'}[kind]
   if(label)changed.set(d.date,{...d,kind,minutes,title:label+' · '+minutes+' Min.',reason:d.reason+' Auf dein persönliches Zeitbudget und Trainingsniveau begrenzt.',...(d.rhythm?{rhythm:d.rhythm.map(r=>r.status==='suggested'?{...r,minutes}:r)}:{})})
  }
  used.add(d.date)
 }
 return days.map(d=>changed.get(d.date)||d)
}

/** Only replace ordinary unallocated free slots. No extra hard or recovery
 * sessions; equipment is explicit, never inferred from activity history. */
export function applyAthleteCrossPreferences(days,profile,{today,protectedPhase=false,equipment,rhythm,evidence=[],qualityDay=null}={}){
 if(!profile||protectedPhase)return days
 const available=Array.isArray(equipment?.available)?equipment.available:[]
 const options=[]
 if(profile.sports.includes('rowing')&&available.includes('rowing'))options.push({kind:'rowing',sport:'other',title:'Lockeres Rudern'})
 if(profile.sports.includes('cycling')&&available.includes('bike'))options.push({kind:'cycling',sport:'cycling',title:'Lockeres Radfahren'})
 else if(profile.sports.includes('trainer')&&available.includes('trainer'))options.push({kind:'cycling',sport:'cycling',title:'Lockerer Rollentrainer'})
 if(profile.sports.includes('strength')&&(available.includes('bodyweight')||rhythm?.strength?.mode==='gym'))options.push(rhythm?.strength?.mode==='gym'?{kind:'gym',sport:'strength',title:'Fitnessstudio · leichtes Krafttraining'}:{kind:'mobility',sport:'strength',title:'Stabi & Mobility'})
 if(profile.sports.includes('walking'))options.push({kind:'walking',sport:'other',title:'Lockeres Walking'})
 if(!options.length)return days
 const counts=new Map()
 const choiceDays=profile.preferredDays.length?profile.preferredDays:[2,4,7]
 return days.map(d=>{
  if(d.date<today||d.kind!=='recovery'||d.title!=='Erholung / freier Tag'||d.decision||d.selectedGroup||d.rhythm?.some(r=>r.status==='suggested')||!choiceDays.includes(weekday(d.date)))return d
  const next=days.find(x=>Date.parse(x.date+'T12:00:00Z')-Date.parse(d.date+'T12:00:00Z')===86400000)
  if(next&&(next.date===qualityDay||next.kind==='long'||next.kind==='race'||next.kind==='existing'||next.selectedGroup||next.intensityIntent==='hard-option'||next.kind==='option'&&/fußball|football|track|intervall|bahn/i.test(next.title)))return d
  const start=monday(d.date),count=counts.get(start)||0
  // At most one fallback cross-sport slot in a mixed running week; cross-only
  // profiles can have up to three easy slots. Weekly day cap is applied later.
  if(count>=(athleteAllowsSport(profile,'running')?1:Math.min(3,profile.daysPerWeek)))return d
  const candidates=options.filter(x=>!days.some(y=>y.date>=start&&monday(y.date)===start&&y.kind===x.kind&&y.approvable))
  const picked=(candidates.length?candidates:options).slice().sort((a,b)=>evidence.filter(r=>r.kind===a.kind).length-evidence.filter(r=>r.kind===b.kind).length)[count%(candidates.length||options.length)]
  const minutes=Math.floor(Math.min(30,athleteSessionCap(profile))/5)*5
  counts.set(start,count+1)
  return {...d,...picked,minutes,title:picked.title+' · '+minutes+' Min.',approvable:true,intensityIntent:'low',reason:'Deine gewählte Sportart am Wunschtag, locker und kontrolliert. Kein Laufkilometer-Ersatz, keine Ausbelastung und keine automatische Freigabe.'}
 })
}
