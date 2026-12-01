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
 const {cycleEnabled,...planning}=p
 return planning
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
export function athleteRunDays(profile){
 if(!profile)return [2,4,7]
 if(!athleteAllowsSport(profile,'running'))return []
 return [...new Set([...profile.preferredDays,2,4,7,5,1,3,6])].slice(0,Math.min(profile.daysPerWeek,3))
}
const open=d=>!d.selectedGroup&&!d.decision&&(d.approvable||d.kind==='option')&&['easy','long','mobility','gym','rowing','cycling','intervals','option'].includes(d.kind)
const sportFor=(d,options)=>d.kind==='option'?options.find(o=>o.enabled&&o.weekday===weekday(d.date)&&d.title.startsWith(o.title))?.sport:({rowing:'rowing',cycling:'cycling',gym:'strength',mobility:'strength',intervals:'running'}[d.kind]||d.sport)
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
 for(const d of days)if(d.date>=today&&(d.selectedGroup||d.kind==='chosen'||d.kind==='existing'||d.kind==='completed'||d.kind==='race'||d.kind==='return_easy'||d.decision==='accepted'))used.add(d.date)
 const changed=new Map()
 const candidates=days.filter(d=>d.date>=today&&open(d)).sort((a,b)=>Number(profile.preferredDays.includes(weekday(b.date)))-Number(profile.preferredDays.includes(weekday(a.date)))||a.date.localeCompare(b.date))
 for(const d of candidates){
  const sport=sportFor(d,options)
  const preferred=profile.preferredDays.length<profile.daysPerWeek||profile.preferredDays.includes(weekday(d.date))
  const full=[...used].filter(x=>monday(x)===monday(d.date)).length>=profile.daysPerWeek
  if(!sport||!athleteAllowsSport(profile,sport)||!preferred||full||used.has(d.date)){
   changed.set(d.date,rest(d,'Persönliche Sportarten und Trainingstage haben Vorrang. Kein Nachholen.'));continue
  }
  if(d.kind==='intervals'&&(!Number.isFinite(d.minutes)||d.minutes>profile.sessionMinutes||profile.level!=='regular')){
   changed.set(d.date,rest(d,'Qualitätseinheit passt nicht sicher in dein persönliches Zeitbudget bzw. deinen aktuellen Trainingsstand.'));continue
  }
  const cap=profile.level==='regular'?profile.sessionMinutes:Math.min(profile.sessionMinutes,30)
  if(d.kind!=='option'&&Number.isFinite(d.minutes)&&d.minutes>cap){
   const minutes=Math.floor(cap/5)*5
   const kind=d.kind==='long'&&minutes<60?'easy':d.kind
   const label={easy:'Lockerer Lauf',long:'Langer lockerer Lauf',rowing:'Lockeres Rudern',cycling:'Lockeres Radfahren',mobility:'Stabi / Mobility',gym:'Fitnessstudio · Krafttraining'}[kind]
   if(label)changed.set(d.date,{...d,kind,minutes,title:label+' · '+minutes+' Min.',reason:d.reason+' Auf dein persönliches Zeitbudget und Trainingsniveau begrenzt.',...(d.rhythm?{rhythm:d.rhythm.map(r=>r.status==='suggested'?{...r,minutes}:r)}:{})})
  }
  used.add(d.date)
 }
 return days.map(d=>changed.get(d.date)||d)
}
