import {orcAdaptationBlock} from './orcIndividualPace.mjs'
import {normalizeGarminRpe,normalizeGarminFeeling} from './garminPerception.mjs'
import {compareIntervalTargets} from './intervalTargetComparison.mjs'
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s
const pace=p=>Number.isSafeInteger(p)&&p>=120&&p<=900
const day=s=>String(s||'').slice(0,10)
const med=xs=>{const s=[...xs].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2}
const dist=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(15,b*.05)
const uncertain=/\d{1,2}:\d{2}\s*(?:[-–—]|bis|\/)\s*\d{1,2}:\d{2}|individuell|nach gefühl|frei(?:es|e)? tempo|steigerung|progressiv|alternativ/i
const off=reason=>({pace:null,dates:[],reason})
// Same distance/repetition/recovery structure only. Historical published plan plus exact ordered FIT match.
// Never use average activity pace; never increase speed above the athlete's measured conservative reference.
export function recommendOrcPace({group,anchorIndex,today,qualityAllowed,boards,plans,reviews,templateEvidence=[]}={}){
 if(qualityAllowed!==true)return off('Coach-Freigabe für Qualitätstraining oder aktuelle Erholung fehlt.')
 if(!validDate(today)||!Array.isArray(boards)||!Array.isArray(plans)||!Array.isArray(reviews)||!group?.steps)return off('Trainingsdaten unvollständig.')
 const blocked=orcAdaptationBlock(group)
 if(blocked)return off(blocked)
 const steps=group.steps,anchor=steps[anchorIndex],efforts=steps.filter(s=>s.kind==='run')
 if(anchor?.kind!=='run'||efforts.length<2||efforts.length>23||uncertain.test(group.notes||'')||efforts.some(s=>!pace(s.paceSecondsPerKm)||!Number.isFinite(s.distanceMeters)||s.distanceMeters<200||s.durationSeconds!=null||uncertain.test(s.notes||'')))return off('Keine eindeutige, vergleichbare Intervallstruktur.')
 const anchorNumber=steps.slice(0,anchorIndex+1).filter(s=>s.kind==='run').length-1
 const lower=new Date(Date.parse(today+'T12:00:00Z')-28*86400000).toISOString().slice(0,10)
 const byId=new Map()
 for(const board of boards){
  if(!Array.isArray(board?.activities))return off('Trainingsdaten unvollständig.')
  for(const a of board.activities){
   const id=String(a?.activity_id??'')
   if(id&&!byId.has(id))byId.set(id,a)
  }
 }
 const runSports=new Set(['running','track_running','trail_running','treadmill_running','ultra_run'])
 const activities=[...byId.values()].filter(a=>runSports.has(a.sport_type)).map(a=>({id:String(a.activity_id),date:a.start_time_local,sport:a.sport_type}))
 const accepted=[]
 const accept=(id,date,comparison,prior)=>{
  if(comparison?.status!=='plausible'||comparison.judged!==efforts.length||comparison.near!==efforts.length||comparison.fade)return
  if(!prior?.steps||prior.steps.length!==steps.length)return
  // Recovery distances/durations/paces must agree; no extrapolation between different workouts.
  if(prior.steps.some((p,i)=>{
   const s=steps[i]
   if(p.kind!==s.kind)return true
   if(s.kind==='run')return !dist(p.distanceMeters,s.distanceMeters)
   return (p.pauseRole??null)!==(s.pauseRole??null)||(p.endMode??'lap')!==(s.endMode??'lap')||p.distanceMeters!==s.distanceMeters||p.durationSeconds!==s.durationSeconds||p.paceSecondsPerKm!==s.paceSecondsPerKm||
    (s.kind==='recovery'&&String(p.notes||'').toLowerCase().includes('trinkpause')!==String(s.notes||'').toLowerCase().includes('trinkpause'))
  }))return
  // Preserve the relative tempo profile; allow only one common offset.
  if(!Array.isArray(comparison.rows)||comparison.rows.length!==efforts.length||comparison.rows.some(r=>!pace(Math.round(r.actualPace))||!pace(Math.round(r.targetPace))))return
  const offsets=comparison.rows.map((r,i)=>r.targetPace-efforts[i].paceSecondsPerKm)
  if(Math.max(...offsets)-Math.min(...offsets)>5)return
  const row=comparison.rows[anchorNumber]
  if(!row||!pace(Math.round(row.actualPace)))return
  accepted.push({id,date,pace:Math.max(row.targetPace,row.actualPace)})
 }
 // Owner-confirmed exact template history is preferred to generic published-plan
 // matching. The same quality, recovery structure, target and RPE gates apply.
 for(const item of Array.isArray(templateEvidence)?templateEvidence:[]){
  if(!item||!validDate(item.date)||item.date<lower||item.date>=today||!['running','track_running'].includes(item.sport)||!Number.isFinite(item.rpe)||item.rpe<1||item.rpe>7||![50,75,100].includes(item.feeling)||typeof item.id!=='string')continue
  if(accepted.some(a=>a.id===item.id))continue
  accept(item.id,item.date,item.comparison,item.group)
 }
 const seen=new Set(accepted.map(a=>a.id))
 for(const review of reviews){
  const id=String(review?.activityId??''),raw=byId.get(id),date=day(raw?.start_time_local)
  if(!raw||seen.has(id)||!validDate(date)||date<lower||date>=today||!['running','track_running'].includes(raw.sport_type))continue
  seen.add(id)
  const rpe=normalizeGarminRpe(raw.rpe_raw),feeling=normalizeGarminFeeling(raw.feeling_raw)
  if(rpe===null||rpe>7||feeling===null||feeling<50)continue
  const activity=activities.find(a=>a.id===id)
  const comparison=compareIntervalTargets({activity,activities,plans,review})
  const prior=plans.find(p=>p.training_date===date&&p.sport==='running'&&['pending','confirmed'].includes(p.state))?.archive_snapshot?.group
  accept(id,date,comparison,prior)
 }
 const recent=accepted.sort((a,b)=>b.date.localeCompare(a.date)).filter((x,i,a)=>a.findIndex(y=>y.date===x.date)===i).slice(0,4)
 if(recent.length<2)return off('Mindestens zwei passende, gut verträgliche und bestätigte FIT-Intervalleinheiten in den letzten 28 Tagen fehlen.')
 const values=recent.map(x=>x.pace)
 if(Math.max(...values)-Math.min(...values)>med(values)*.08)return off('Vergleichbare Intervalle zeigen noch zu große Temposchwankungen.')
 const target=Math.ceil(Math.max(med(values),recent[0].pace)/5)*5
 if(!pace(target))return off('Keine gültige Pace ableitbar.')
 return {pace:target,dates:recent.map(x=>x.date),reason:'Aus vergleichbaren FIT-Belastungen und bestätigten Zieltempi abgeleitet. Keine Leistungsdiagnostik oder automatische Freigabe.'}
}
