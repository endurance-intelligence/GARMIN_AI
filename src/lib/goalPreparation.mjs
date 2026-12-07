import {normalizeGarminRpe} from './garminPerception.mjs'
/** Preparation is independent of goal priority. Explicit intent never
 * overrides health warnings, actual training load or calendar commitments.
 * Days are planning heuristics, not medical clearance or mandatory rest. */
export const PREPARATION_MODES=['classic','adapted','participation']
export const preparationLabel=mode=>({classic:'Klassische Vorbereitung',adapted:'Gezielt entlasten',participation:'Nebenbei mitlaufen'})[mode]||'Klassische Vorbereitung'
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(Date.parse(d+'T12:00:00Z')).toISOString().slice(0,10)===d
const dayDiff=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000)
export function preparationProfile(goal,{secondary=false}={}){
 const mode=PREPARATION_MODES.includes(goal?.preparation_mode)?goal.preparation_mode:secondary?'participation':'classic'
 const km=Number(goal?.distance_km)
 const known=Number.isFinite(km)&&km>0
 const adaptedDays=!known?2:km>=42?5:km>25?4:km>12?3:2
 const days=mode==='classic'?10:mode==='adapted'?adaptedDays:known&&km<=12?0:adaptedDays
 const label=preparationLabel(mode)
 const reason=mode==='classic'?'Zielgerichteter Aufbau und Tapering; Belastung am tatsächlichen Training ausrichten.':mode==='adapted'?'Gewohntes Training beibehalten, vor dem Start etwa '+days+' Tage gezielt entlasten.':days===0?'Kein eigener Aufbau und kein automatisches Tapering. Veranstaltung ersetzt einen Trainingslauf; Tagesform und tatsächliche Belastung bleiben maßgeblich.':'Mitlaufen ohne Leistungsziel; wegen der Distanz dennoch etwa '+days+' Tage vorsichtig entlasten. Keine zusätzliche Umfangssteigerung.'
 return {mode,label,days,reason}
}
export function longestRecentRun(boards,today){
 if(!validDate(today)||!Array.isArray(boards))return null
 const first=new Date(Date.parse(today+'T12:00:00Z')-28*86400000).toISOString().slice(0,10)
 const runs=boards.flatMap(b=>Array.isArray(b?.activities)?b.activities:[]).filter(a=>/running|trail_run|treadmill/i.test(String(a.sport_type||''))&&typeof a.start_time_local==='string'&&a.start_time_local.slice(0,10)>=first&&a.start_time_local.slice(0,10)<=today&&typeof a.distance_m==='number'&&Number.isFinite(a.distance_m)&&a.distance_m>0)
 return runs.length?Math.max(...runs.map(a=>a.distance_m))/1000:null
}
export function recommendPreparation(goal,boards,today){
 const km=Number(goal?.distance_km),longest=longestRecentRun(boards,today)
 if(!Number.isFinite(km)||km<=0)return 'Coach: persönliche Distanz zuerst festlegen.'
 if(goal?.target_hours!=null)return 'Coach: Bei einem konkreten Leistungsziel klassische Vorbereitung prüfen.'
 if(km<=12&&(longest===null||longest>=km))return 'Coach: Nebenbei mitlaufen ist eine mögliche Wahl'+(longest===null?'; aktuelle Laufbasis noch nicht belegt.':'; die Distanz ist in deiner jüngsten Laufhistorie vorhanden.')
 if(km>=42||longest!==null&&km>longest*1.3)return 'Coach: Gezielt entlasten und die Verträglichkeit der langen Belastung prüfen; kein Extremumfang nachholen. Eine volle Vorbereitung kann bei fehlender Basis sinnvoll sein.'
 return 'Coach: Gezielt entlasten oder bei lockerer Teilnahme im gewohnten Rahmen bleiben; tatsächliche Belastung entscheidet.'
}
export function preparationForDay(goal,others,day){
 if(!validDate(day))return null
 const rows=[...(goal?[{goal,secondary:false}]:[]),...(Array.isArray(others)?others.filter(x=>PREPARATION_MODES.includes(x?.preparation_mode)).map(goal=>({goal,secondary:true})):[])]
 return rows.flatMap(x=>{
  if(!validDate(x.goal?.race_date))return []
  const remaining=dayDiff(day,x.goal.race_date),prep=preparationProfile(x.goal,{secondary:x.secondary})
  return remaining>=0&&remaining<=prep.days?[{...x,...prep,remaining}]:[]
 }).sort((a,b)=>Number(a.remaining!==0)-Number(b.remaining!==0)||Number(a.secondary)-Number(b.secondary)||a.remaining-b.remaining)[0]||null
}
/** A short explicitly easy event is not itself proof of a race needing two
 * weeks of recovery. Actual warning, hard feedback or much longer actual run
 * keeps the ordinary protected-race path. Existing daily health/load guards
 * are independent and never disabled. */
export function routineParticipation(goal,boards,checks){
 if(goal?.preparation_mode!=='participation'||!(Number(goal.distance_km)>0&&Number(goal.distance_km)<=12))return false
 if(Array.isArray(checks)&&checks.some(x=>x?.raceDate===goal.race_date&&(x.warning||Number(x.fatigue)>=4||Number(x.soreness)>=4)))return false
 const rows=(Array.isArray(boards)?boards:[]).flatMap(b=>Array.isArray(b?.activities)?b.activities:[])
 return !rows.some(a=>String(a?.start_time_local||'').slice(0,10)===goal.race_date&&(/running|trail_run|treadmill/i.test(String(a.sport_type||'')))&&((Number(a.distance_m)>12000)||(normalizeGarminRpe(a.rpe_raw)??0)>=7))
}
