import {preparationProfile} from './goalPreparation.mjs'
/** Goal-dependent priorities; never infer terrain from race title or manufacture fitness data.
 * Phase targets are coaching heuristics, not validated individual prescriptions.
 * Complementary sessions are optional alternatives, not extra training or automatic calendar writes.
 */
import {reconcileActualRows,sportGroup} from './trainingHistory.mjs'
import {normalizeGarminRpe} from './garminPerception.mjs'
import {hasEquipment,normalizeEquipmentProfile} from './equipmentProfile.mjs'
import {buildTreadmillSession} from './treadmillTraining.mjs'
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const finite=n=>typeof n==='number'&&Number.isFinite(n)
const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const monday=d=>add(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const offset=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000)
export function exactGoalRoute(goal,records){
 if(!goal||!validDate(goal.race_date)||typeof goal.race_name!=='string'||!Array.isArray(records))return null
 const matches=records.filter(r=>(r?.details?.goalName??r?.event_title)===goal.race_name&&r.race_date===goal.race_date&&finite(r.details?.ascentM)&&r.details.ascentM>=0&&r.details.ascentM<=30000)
 if(matches.length!==1)return null
 return {raceName:goal.race_name,raceDate:goal.race_date,ascentM:matches[0].details.ascentM}
}
export function buildGoalProfile({today,goal,route}={}){
 const target=goal?.goal||null
 const upcoming=validDate(today)&&validDate(target?.race_date)&&target.race_date>=today
 const maintenance=!upcoming&&finite(target?.maintenance_weekly_km)&&target.maintenance_weekly_km>0
 const km=upcoming&&finite(target.distance_km)&&target.distance_km>0?target.distance_km:null
 const ascent=upcoming&&route?.raceName===target.race_name&&route?.raceDate===target.race_date&&finite(route.ascentM)&&route.ascentM>=0?route.ascentM:null
 const density=km!==null&&ascent!==null?Math.round(ascent/km*10)/10:null
 const kind=km===null?(maintenance?'maintenance':'unknown'):km<=10?'short':km<=22?'half':km<=42.195?'marathon':'ultra'
 const labels={short:'Kurze Laufdistanz',half:'Mittlere Laufdistanz / Halbmarathon',marathon:'Lange Laufdistanz / Marathon',ultra:'Ultra-Ausdauer',maintenance:'Fitness erhalten',unknown:'Zielprofil noch offen'}
 // 15 m/km is a transparent product heuristic, NOT a universal trail classification.
 const hills=density!==null&&density>=15
 const requirements={
 short:['Laufökonomie','Gezielte schnelle Reize','Aerobe Basis'],
 half:['Aerobe Basis','Tempohärte','Laufökonomie'],
 marathon:['Ermüdungsresistenz','Lange lockere Läufe','Verpflegung und Renntempo'],
 ultra:['Zeit auf den Beinen','Lauf-/Gehstrategie','Ermüdungsresistenz und Versorgung'],
 maintenance:['Konstanz','Aerobe Basis','Kraft erhalten'],
 unknown:['Ziel und Distanz festlegen']
 }
 return {kind,label:labels[kind],km,ascentM:ascent,ascentPerKm:density,hills,
  preparationDays:preparationProfile(target).days,daysUntil:upcoming?offset(today,target.race_date):null,
  name:upcoming?target.race_name:null,
  requirements:[...requirements[kind],...(hills?['Bergauf-Ausdauer und kontrollierte Bergabbelastung']:[])],
  terrainNote:ascent===null?'Höhenprofil nicht bekannt – keine Annahme über Gelände.':hills?'Höhenmeter sind als eigener Trainingsschwerpunkt berücksichtigt.':'Höhenmeter bekannt; Gelände und technische Schwierigkeit daraus nicht ableitbar.'}
}
export function goalPhaseFocus(profile,phase,{deload=false,hasBase=true}={}){
 if(['paused','recovery','race'].includes(phase))return {title:'Erholung hat Vorrang',focus:'Kein zusätzlicher Aufbau in dieser Phase.',complement:'Kein verpflichtendes Zusatztraining.'}
 if(phase==='taper')return {title:'Frische erhalten',focus:'Bekannte Reize verkürzen und Belastung reduzieren.',complement:'Keine neuen oder ermüdenden Kraft- und Zusatztrainings.'}
 if(deload)return {title:'Reize verarbeiten',focus:'Ermüdung abbauen; kein Nachholen von Umfang.',complement:'Nur gewohnte, leichte Bewegung oder Mobility nach Bedarf.'}
 if(profile.kind==='unknown')return {title:'Ziel klären',focus:'Erst ein konkretes Ziel oder Trainingsniveau festlegen.',complement:'Keine zusätzlichen Belastungsziele aus fehlenden Daten.'}
 const early=phase==='base'||phase==='build'
 const title=early?'Belastbarkeit aufbauen':phase==='peak'?'Spezifische Reize sichern':'Zielspezifisch trainieren'
 const focus={
  short:early?'Aerobe Basis, Lauftechnik und Kraft.':'Ökonomisches Laufen und gezielte kurze schnelle Reize im Rahmen des Coach-Plans.',
  half:early?'Lockere Ausdauer und Kraftbasis.':'Längere kontrollierte Läufe und gezielte wettkampfspezifische Reize.',
  marathon:early?'Regelmäßige lockere Läufe und robuste Beine.':'Ermüdungsresistenz, Verpflegung und verträgliche längere Läufe.',
  ultra:early?'Lockere Ausdauer, Zeit auf den Beinen und stabile Muskulatur.':'Lauf-/Gehstrategie, Verpflegung und verträgliche lange Belastung statt Extremumfänge.',
  maintenance:'Regelmäßig trainieren, Belastung und Erholung im Gleichgewicht halten.'
 }[profile.kind]
 const complement=early?'Körpergewicht-Kraft und Stabi aufbauen; bei Bedarf bekannte lockere Ausdaueralternativen.':'Gewohnte Kraftreize erhalten, Laufqualität nicht durch Zusatzbelastung beeinträchtigen.'
 return {title,focus:focus+(profile.hills?' Gezielte Anstiege bzw. Power Hiking einbeziehen, Bergabbelastung langsam gewöhnen.':''),complement:!hasBase?'Erst vollständige Belastungsdaten prüfen. Noch keine konkrete Zusatzdauer.':complement}
}
function activityKind(s){
 s=String(s||'').toLowerCase()
 if(/strength|weight|stabi/.test(s))return 'strength'
 if(/mobility|yoga|pilates/.test(s))return 'mobility'
 if(/rowing|rower/.test(s))return 'rowing'
 if(/cycling|biking|bike/.test(s))return 'cycling'
 if(/soccer|football/.test(s))return 'football'
 return sportGroup(s)
}
const kettlebellExercise=id=>/^(?:kettlebell-|goblet-squat$|single-leg-romanian-deadlift$|suitcase-carry$|half-kneeling-press$)/.test(String(id||''))
/** Explainable complementary-load classification. It uses only an explicit
 * session kind, known exercise IDs and a recorded RPE; it never invents load
 * from heart rate, duration or equipment ownership.
 */
export function complementarySessionLoad(row={}){
 const ids=(Array.isArray(row.exerciseIds)?row.exerciseIds:Array.isArray(row.exercise_ids)?row.exercise_ids:[])
  .filter(x=>typeof x==='string').slice(0,40)
 const name=String(row.activityName||row.activity_name||'').trim()
 const baseKind=activityKind(row.kind||row.sport_type)
 const hasKettlebell=baseKind==='strength'&&(ids.some(kettlebellExercise)||/kettlebell|goblet/i.test(name))
 const hasStability=baseKind==='strength'&&!hasKettlebell&&(ids.length>0||/stabi|stability|rumpf|core/i.test(name))
 const profile=baseKind==='strength'?(hasKettlebell?'kettlebell':hasStability?'stability':'strength'):baseKind
 const loadFamily=['kettlebell','stability','strength'].includes(profile)?'muscular':profile==='mobility'?'mobility':'aerobic'
 const manualRpe=Number.isInteger(row.rpe)&&row.rpe>=1&&row.rpe<=10?row.rpe:null
 const rpe=manualRpe??normalizeGarminRpe(row.rpeRaw??row.rpe_raw)
 let intensity='unknown',qualityCaution=false,blocksQuality=false
 if(loadFamily==='muscular'){
  if(rpe!==null){intensity=rpe<=4?'light':rpe<=7?'moderate':'high'}
  qualityCaution=intensity==='moderate'||intensity==='high'
  blocksQuality=intensity==='high'
 }else if(profile==='mobility'){
  if(rpe===null)intensity='recovery'
  else intensity=rpe<=4?'recovery':rpe<=6?'light':rpe<=8?'moderate':'high'
  qualityCaution=intensity==='high'
 }else if(profile==='football'){
  intensity=rpe===null?'unknown':rpe<=4?'light':rpe<=6?'moderate':'high'
  qualityCaution=rpe===null||rpe>=7
  blocksQuality=qualityCaution
 }else if(['rowing','cycling'].includes(profile)){
  intensity=rpe===null?'unknown':rpe<=4?'light':rpe<=6?'moderate':'high'
  qualityCaution=rpe!==null&&rpe>=7
  blocksQuality=qualityCaution
 }
 const label={kettlebell:'Kettlebell',stability:'Stabi',strength:'Krafttraining',mobility:'Mobility',
  football:'Fußball',rowing:'Rudern',cycling:'Radfahren'}[profile]||'Ergänzungstraining'
 const intensityLabel={recovery:'regenerativ',light:'leicht',moderate:loadFamily==='muscular'?'muskulär moderat':'moderat',
  high:loadFamily==='muscular'?'muskulär intensiv':'intensiv',unknown:'Belastung nicht quantifiziert'}[intensity]
 const minutes=finite(row.minutes)&&row.minutes>0?' · '+Math.round(row.minutes)+' Min.':''
 const rating=rpe===null?' · RPE nicht erfasst':' · RPE '+rpe+'/10'
 return {profile,loadFamily,intensity,rpe,qualityCaution,blocksQuality,label,
  description:label+minutes+rating+' · '+intensityLabel}
}
export function crossTrainingEvidence({today,boards}={}){
 if(!validDate(today)||!Array.isArray(boards))return {complete:false,strengthDays:null,mobilityDays:null,kettlebellDays:null,stabilityDays:null,rowingDays:null,cyclingDays:null,footballDays:null,minutes:null,recentHard:false,rows:[]}
 const begin=add(today,-6),weeks=new Set([monday(begin),monday(today)])
 const complete=[...weeks].every(w=>boards.some(b=>b?.start===w&&Array.isArray(b.activities)&&Array.isArray(b.manual)))
 const recent=add(today,-27),seen=new Set(),rows=[]
 const reconciled=reconcileActualRows(boards.flatMap(b=>Array.isArray(b?.activities)?b.activities:[]),boards.flatMap(b=>Array.isArray(b?.manual)?b.manual:[]),today)
 for(const a of reconciled.activities){
   const date=String(a.start_time_local||'').slice(0,10)
   if(!validDate(date)||date<recent||date>today||a.activity_id==null||!finite(a.duration_s)||a.duration_s<=0)continue
   const key='g:'+a.activity_id
   if(seen.has(key))continue
   seen.add(key)
   const matched=reconciled.matchedManual.get(String(a.activity_id))
   const garminRpe=normalizeGarminRpe(a.rpe_raw)
   const manualRpe=matched?.rpe
   const rpe=Number.isInteger(manualRpe)&&manualRpe>=1&&manualRpe<=10?Math.max(garminRpe??0,manualRpe):garminRpe
   const exerciseIds=Array.isArray(matched?.exercise_ids)?matched.exercise_ids:[]
   const kind=exerciseIds.some(kettlebellExercise)?'strength':activityKind(a.sport_type)
   const base={date,kind,minutes:a.duration_s/60,rpe,source:'Garmin',activityName:a.activity_name||'',exerciseIds}
   rows.push({...base,...complementarySessionLoad(base)})
 }
 for(const a of reconciled.manual){
   const date=a.session_date,kind=activityKind(a.kind),key='m:'+a.id
   if(!validDate(date)||date<recent||date>today||a.id==null||seen.has(key)||!finite(a.duration_minutes)||a.duration_minutes<=0)continue
   seen.add(key)
   const base={date,kind,minutes:a.duration_minutes,rpe:Number.isInteger(a.rpe)&&a.rpe>=1&&a.rpe<=10?a.rpe:null,
    source:'Manuell',activityName:'',exerciseIds:Array.isArray(a.exercise_ids)?a.exercise_ids:[]}
   rows.push({...base,...complementarySessionLoad(base)})
 }
 const seven=rows.filter(r=>r.date>=begin)
 const count=fn=>complete?new Set(seven.filter(fn).map(r=>r.date)).size:null
 const recentHard=seven.some(r=>r.date>=add(today,-1)&&r.blocksQuality===true)
 return {complete,
  strengthDays:count(r=>r.kind==='strength'),mobilityDays:count(r=>r.profile==='mobility'),
  kettlebellDays:count(r=>r.profile==='kettlebell'),stabilityDays:count(r=>r.profile==='stability'),
  rowingDays:count(r=>r.kind==='rowing'),cyclingDays:count(r=>r.kind==='cycling'),footballDays:count(r=>r.kind==='football'),
  minutes:complete?Math.round(seven.reduce((s,r)=>s+r.minutes,0)):null,recentHard,rows}
}
/** Recent complementary load is evidence, not equivalent running mileage.
 * Light Stabi and ordinary Mobility never become a hard-running block.
 * Moderate muscular work is visible as preload; only recorded high muscular
 * effort protects the immediate quality window. Football / aerobic cross-load
 * retain their existing high-load guard.
 */
export function recentCrossSportLoad({today,evidence}={}){
 if(!validDate(today)||!Array.isArray(evidence?.rows))return null
 const matches=evidence.rows.filter(r=>r&&validDate(r.date)&&r.date>=add(today,-1)&&r.date<=today&&finite(r.minutes)&&r.minutes>0&&
  (r.blocksQuality===true||r.qualityCaution===true))
 if(!matches.length)return null
 const latest=[...matches].sort((a,b)=>Number(b.blocksQuality)-Number(a.blocksQuality)||
  b.date.localeCompare(a.date)||(b.rpe??0)-(a.rpe??0))[0]
 return {date:latest.date,until:add(latest.date,1),description:latest.description,kind:latest.kind,
  profile:latest.profile,loadFamily:latest.loadFamily,intensity:latest.intensity,rpe:latest.rpe,
  qualityCaution:latest.qualityCaution===true,blocksQuality:latest.blocksQuality===true}
}
export function buildGoalSupplement({today,profile,days,boards,protectedPhase,qualityDay,equipment,candidateDate}={}){
 const evidence=crossTrainingEvidence({today,boards})
 const none=(reason)=>({suggestion:null,evidence,reason})
 if(!validDate(today)||!profile||!Array.isArray(days)||profile.kind==='unknown')return none('Konkretes Ziel oder Trainingsniveau fehlt.')
 if(protectedPhase||profile.daysUntil!==null&&profile.daysUntil<=(profile.preparationDays??10)||evidence.recentHard)return none('Erholung und bestehende Belastung haben Vorrang.')
 if(!evidence.complete)return none('Ergänzende Aktivitäten der letzten sieben Tage nicht vollständig geladen.')
 if(!normalizeEquipmentProfile(equipment))return none('Ausrüstungsprofil noch nicht bestätigt. Unter Einstellungen verfügbare Trainingsmöglichkeiten auswählen.')
 const open=d=>(!candidateDate||d.date===candidateDate)&&d.date>=today&&d.date<=add(today,6)&&d.approvable&&!d.decision&&!d.selectedGroup&&finite(d.minutes)&&d.minutes>=15
 // Do not introduce new strength immediately before a possible hard day, or a confirmed/scheduled group.
 const nextDemanding=d=>days.some(x=>x.date===add(d.date,1)&&(x.date===qualityDay||x.kind==='race'||x.kind==='existing'||!!x.selectedGroup||x.intensityIntent==='hard-option'||x.kind==='long'))
 const slot=days.find(d=>open(d)&&d.kind==='mobility'&&!nextDemanding(d))
 if(hasEquipment(equipment,'bodyweight')&&evidence.strengthDays===0&&slot){
  const emphasis=profile.hills?'Waden, Hüfte, Gesäß und einbeinige Stabilität':profile.kind==='short'?'Waden, Hüftstreckung und Rumpfstabilität':'Rumpf, Hüfte und Beinachsenstabilität'
  return {evidence,reason:'Noch kein Krafttraining in den geladenen letzten sieben Tagen.',suggestion:{date:slot.date,kind:'strength',title:'Gezieltes Stabi & Krafttraining',minutes:slot.minutes,intensity:'Leicht bis moderat, keine Ausbelastung',reason:emphasis+' passend zum Ziel. Bestehenden Stabi-/Mobility-Vorschlag nutzen, nicht zusätzlich trainieren.',mode:'existing-slot'}}
 }
 // Offer an aerobic alternative only if that sport was actually recorded recently,
 // at least three actual running days in the last seven days are evidenced,
 // and the currently proposed easy session is not adjacent to a demanding planned day.
 const begin=add(today,-6),runDays=new Set(evidence.rows.filter(r=>r.kind==='running'&&r.date>=begin).map(r=>r.date)).size
 const lowImpact=['rowing','cycling'].find(k=>hasEquipment(equipment,k)&&evidence.rows.some(r=>r.kind===k&&r.minutes>=10)&&evidence[k==='rowing'?'rowingDays':'cyclingDays']===0)
 const easy=days.find(d=>open(d)&&d.kind==='easy'&&d.intensityIntent==='low'&&!nextDemanding(d)&&d.minutes>=20)
 // One optional replacement only. A confirmed hilly course may justify a
 // gentle incline rather than generic cross-training; no new hard sessions.
 const treadmill=easy&&runDays>=3?buildTreadmillSession({equipment,profile,minutes:easy.minutes,preferHills:true}):null
 if(treadmill?.kind==='treadmill-hike')return {evidence,reason:'Bestätigtes Höhenprofil und verfügbares Laufband.',suggestion:{date:easy.date,...treadmill,mode:'alternative'}}
 if(lowImpact&&runDays>=3&&easy&&['base','build'].includes(profile.daysUntil===null||profile.daysUntil>98?'base':profile.daysUntil>56?'build':'specific')){
  return {evidence,reason:'Bekannte alternative Ausdauerform, mindestens drei beobachtete Lauftage.',suggestion:{date:easy.date,kind:lowImpact,title:lowImpact==='rowing'?'Lockeres Rudern als Alternative':'Lockeres Radfahren als Alternative',minutes:Math.min(30,easy.minutes),intensity:'Locker · Sprechtempo',reason:'Nur statt des offenen lockeren Laufs, um laufbedingte Stoßbelastung zu reduzieren. Kein Laufkilometer-Ersatz und keine neue Pflicht.',mode:'alternative'}}
 }
 if(treadmill)return {evidence,reason:'Bestätigtes Laufband und mindestens drei beobachtete Lauftage.',suggestion:{date:easy.date,...treadmill,mode:'alternative'}}
 return none('Keine passende zusätzliche Option ohne Konflikt mit dem bestehenden Plan. Kein Training erzwingen.')
}

/** One mutually exclusive replacement for an eligible open training slot.
 * Protect race, recovery, hard and long-run purposes; no additional training. */
export function buildDailyTrainingAlternatives(input){
 if(!Array.isArray(input?.days))return []
 const {today,profile,equipment,protectedPhase,qualityDay,athleteProfile}=input
 const evidence=crossTrainingEvidence(input)
 if(!validDate(today)||!profile||protectedPhase||profile.daysUntil!==null&&profile.daysUntil<=(profile.preparationDays??10)||!evidence.complete||evidence.recentHard||!normalizeEquipmentProfile(equipment))return []
 return input.days.filter(d=>['easy','rowing','mobility','cycling'].includes(d.kind)&&d.approvable&&!d.decision&&!d.selectedGroup&&d.date>=today&&d.date<=add(today,6)&&d.date!==qualityDay&&!d.recoveryMobility&&!d.qualityIntent&&finite(d.minutes)&&d.minutes>=15).flatMap(day=>{
  if(day.kind==='easy'){
   if(profile.kind==='unknown')return []
   const result=buildGoalSupplement({...input,candidateDate:day.date})
   return result.suggestion?.mode==='alternative'?[result.suggestion]:[]
  }
  const demanding=input.days.some(d=>d.date===add(day.date,1)&&(d.date===qualityDay||d.kind==='race'||d.kind==='existing'||d.kind==='long'||d.intensityIntent==='hard-option'||!!d.selectedGroup))
  if(demanding)return []
  if(day.kind==='mobility'){
   if(profile.kind==='unknown')return []
   const result=buildGoalSupplement({...input,candidateDate:day.date})
   return result.suggestion?.kind==='strength'&&result.suggestion.mode==='existing-slot'?[{...result.suggestion,mode:'alternative',reason:result.suggestion.reason+' Wähle entweder die ursprüngliche Mobility-Einheit oder gezielte leichte Kraftarbeit.'}]:[]
  }
  const kind=day.kind==='rowing'?'cycling':'rowing'
  const selected=Array.isArray(athleteProfile?.sports)&&(kind==='cycling'?athleteProfile.sports.some(x=>x==='cycling'||x==='trainer'):athleteProfile.sports.includes(kind))
  if(!hasEquipment(equipment,kind)||!selected&&!evidence.rows.some(r=>r.kind===kind&&r.minutes>=10))return []
  if(profile.kind==='unknown'&&!selected)return []
  return [{date:day.date,kind,title:kind==='cycling'?'Lockeres Radfahren als Alternative':'Lockeres Rudern als Alternative',minutes:Math.min(30,day.minutes),intensity:'Locker · Sprechtempo',reason:'Gleichartiger lockerer aerober Reiz mit einer selbst gewählten oder bereits genutzten Sportart. Nur statt der ursprünglich geplanten Einheit; kein zusätzlicher Trainingsreiz oder Laufkilometer-Ersatz.',mode:'alternative'}]
 })
}
export function trainingAlternativeForDate(plan,date){
 const day=plan?.days?.find(d=>d.date===date)
 if(!day||!['easy','rowing','mobility','cycling'].includes(day.kind)||!day.approvable||day.decision||day.selectedGroup||day.recoveryMobility||day.qualityIntent)return null
 return plan.alternatives?.find(s=>s.date===date&&s.mode==='alternative')||null
}
