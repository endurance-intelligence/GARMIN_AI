/**
 * Garmin-backed post-race context. Read-only: race recognition is only a
 * plausible unique date/distance match, never an official finish certificate.
 * Missing Garmin data or self ratings must never be interpreted as recovery.
 */
import {assessRaceOutcome} from './raceOutcome.mjs'
const DAY=86400000
const isDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
 Number.isFinite(Date.parse(s+'T12:00:00Z'))&&
 new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s
const shift=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*DAY).toISOString().slice(0,10)
const numeric=n=>typeof n==='number'&&Number.isFinite(n)
const median=nums=>{
 const a=[...nums].sort((x,y)=>x-y),mid=Math.floor(a.length/2)
 return a.length?a.length%2?a[mid]:(a[mid-1]+a[mid])/2:null
}
const blank=(status='missing')=>({
 status,raceDate:null,raceName:null,daysSince:null,phase:'none',
 title:'Wettkampfnachbereitung',next:'Renn- und Garmin-Daten für die Auswertung fehlen.',
 matchStatus:'unavailable',activityId:null,actualMinutes:null,actualKm:null,
 garminRpe:null,garminFeeling:null,signals:[],recoveryCaution:false,
 source:'Garmin · echte Aktivitäten und Tagesmessungen',
 checked:false,check:null,healthEvidence:0,objectiveRecoveryUnknown:true,
 careNote:'Keine automatisch erteilte Trainingsfreigabe.'
})
const labels={
 0:['race','Renntag · Ruhe und Versorgung',
  'Nach dem Rennen trinken, essen, umziehen und ausruhen. Keine weitere Trainingseinheit.'],
 1:['rest','Erst regenerieren',
  'Keine Trainingseinheit. Erholung und normales Alltagsgefühl haben Vorrang.'],
  2:['rest','Erst regenerieren',
  'Keine Trainingseinheit. Erholung und normales Alltagsgefühl haben Vorrang.'],
  3:['protect','Erholung und Alltag',
  'Nur sanfte Alltagsbewegung, sofern gut verträglich. Keine Laufeinheit ergänzen.'],
  4:['protect','Erholung und Alltag',
  'Nur sanfte Alltagsbewegung, sofern gut verträglich. Keine Laufeinheit ergänzen.'],
  5:['protect','Erholung und Alltag',
  'Nur sanfte Alltagsbewegung, sofern gut verträglich. Keine Laufeinheit ergänzen.']
}
export function analyzeAutoRaceRecovery({today,goal,boards=[],health={},life={}}={}){
 const raceDate=goal?.race_date
 if(!isDate(today)||!isDate(raceDate)||!(Number(goal?.distance_km)>0))
  return blank()
 const daysSince=Math.round((Date.parse(today+'T12:00:00Z')-
  Date.parse(raceDate+'T12:00:00Z'))/DAY)
 if(daysSince<0)return {...blank('upcoming'),raceDate,
  raceName:String(goal.race_name||'Wettkampf'),daysSince,
  title:'Wettkampf steht bevor',next:'Die Garmin-Auswertung startet nach dem Wettkampftag.'}
 if(daysSince>21)return {...blank('outside'),raceDate,
  raceName:String(goal.race_name||'Wettkampf'),daysSince,
  title:'Rückblick abgeschlossen',next:'Die automatische 21-Tage-Rennphase ist beendet.'}
 const activities=Array.isArray(boards)?boards.flatMap(b=>Array.isArray(b?.activities)?b.activities:[]):[]
 const checks=Array.isArray(life?.context?.race_recovery_checks)?
  life.context.race_recovery_checks:[]
 const links=Array.isArray(life?.context?.race_activity_links)?life.context.race_activity_links:[]
 const outcome=assessRaceOutcome({raceDate,raceName:String(goal.race_name||'Wettkampf'),
  raceDistanceKm:Number(goal.distance_km),plannedMinutes:null,board:{activities},checks,links})
 const validCheck=outcome.raceCheck&&isDate(outcome.raceCheck.reportedOn)&&
  outcome.raceCheck.reportedOn<=today?outcome.raceCheck:null
 const metrics=Array.isArray(health?.metrics)?health.metrics:[]
 const signals=[]
 let healthEvidence=0
 const definitions=[
  ['hrv_ms',10,250,'HRV gegenüber den 14 Tagen vor dem Rennen deutlich niedriger',
   (value,base)=>value<base*.8],
  ['resting_heart_rate',25,110,'Ruhepuls gegenüber den 14 Tagen vor dem Rennen deutlich höher',
   (value,base)=>value>=base+7],
  ['sleep_seconds',10800,57600,'Schlafdauer gegenüber den 14 Tagen vor dem Rennen deutlich kürzer',
   (value,base)=>value<=base-3600]
 ]
 for(const [field,min,max,label,bad] of definitions){
  const baseline=metrics.filter(x=>x?.metric_date>=shift(raceDate,-14)&&
   x.metric_date<raceDate&&numeric(x[field])&&x[field]>=min&&x[field]<=max)
   .map(x=>x[field])
  const recent=metrics.filter(x=>x?.metric_date>raceDate&&x.metric_date<=today&&
   x.metric_date>=shift(today,-2)&&numeric(x[field])&&x[field]>=min&&x[field]<=max)
   .sort((a,b)=>b.metric_date.localeCompare(a.metric_date))[0]
  if(baseline.length<7||!recent)continue
  const normal=median(baseline)
  healthEvidence++
  if(bad(recent[field],normal))signals.push(label+' (Messung '+recent.metric_date+': '+Math.round(recent[field]/(field==='sleep_seconds'?60:1))+' statt '+Math.round(normal/(field==='sleep_seconds'?60:1))+(field==='sleep_seconds'?' Min.':field==='hrv_ms'?' ms':' bpm')+')')
 }
 // Race-day effort is historical evidence, not today's symptom report.
 // Keep it visible as a recorded rating, but after the first week it alone
 // must not veto a carefully monitored easy return with fresh positive evidence.
 const freshCheck=validCheck&&validCheck.reportedOn>=shift(today,-1)&&validCheck.warning===false&&
  numeric(validCheck.fatigue)&&validCheck.fatigue>=0&&validCheck.fatigue<=2&&
  numeric(validCheck.soreness)&&validCheck.soreness>=0&&validCheck.soreness<=2
 const currentEvidence=definitions.every(([field,min,max])=>metrics.some(x=>x?.metric_date===today&&numeric(x[field])&&x[field]>=min&&x[field]<=max))
 const historicalOnly=daysSince>=7&&freshCheck&&currentEvidence&&healthEvidence===3&&signals.length===0&&['unique','confirmed'].includes(outcome.matchStatus)
 if(!historicalOnly&&outcome.garminRpe!==null&&outcome.garminRpe>=8)
  signals.push('Wettkampf in Garmin als sehr anstrengend bewertet')
 if(!historicalOnly&&outcome.garminFeeling!==null&&outcome.garminFeeling<=25)
  signals.push('Garmin-Gefühl nach dem Wettkampf schwach')
 if(validCheck?.warning)
  signals.push('Du hast ungewöhnliche Warnzeichen gemeldet')
 if(validCheck&&Math.max(Number(validCheck.fatigue),Number(validCheck.soreness))>=7)
  signals.push('Deine letzte Erholungseinschätzung zeigt hohe Belastung')
 const recoveryCaution=signals.length>0
 let phase,title,next
 if(daysSince<=5)[phase,title,next]=labels[daysSince]
 else if(daysSince<=9){
  phase='observe';title='Schrittweise in den Alltag zurück'
  next='Leichte Spaziergänge oder sanfte Mobility nach Wohlbefinden. '+
   'Noch keinen Trainingsumfang nachholen und keine Intervalle.'
 }else if(daysSince<=14){
  phase='return';title='Behutsamen Wiedereinstieg prüfen'
  next='Erst wenn du beschwerdefrei bist und dich gut erholt fühlst, '+
   'eine kurze, sehr lockere Einheit bewusst prüfen. Keine automatische Trainingsfreigabe.'
 }else{
  phase='rebuild';title='Ruhigen Aufbau prüfen'
  next='Allmählich zur gewohnten Routine zurückkehren, wenn die Erholung passt. '+
   'Keine versäumten Kilometer nachholen; Intensität erst später gezielt planen.'
 }
 if(historicalOnly)next='Deine aktuelle Rückmeldung und die verfügbaren Erholungswerte sprechen dafür, einen lockeren Wiedereinstieg zu prüfen. Die hohe Belastung am Renntag bleibt berücksichtigt. Rückmeldung und Werte am Folgetag erneut prüfen; keine sofortige Freigabe für intensive Einheiten.'
 if(recoveryCaution)next='Die vorhandenen Garmin-/Erholungsangaben sprechen für mehr Ruhe. '+
  'Keine Intensität und keine Umfangssteigerung. Bei ungewöhnlichen Symptomen medizinisch abklären.'
 const status=['unique','confirmed'].includes(outcome.matchStatus)?'matched':
  outcome.matchStatus==='ambiguous'?'ambiguous':'awaiting-sync'
 return {status,raceDate,raceName:String(goal.race_name||'Wettkampf'),
  daysSince,phase,title,next,matchStatus:outcome.matchStatus,
  shortParticipation:goal.preparation_mode==='participation'&&Number(goal.distance_km)<=12&&numeric(outcome.actualKm)&&outcome.actualKm<=12&&numeric(outcome.actualMinutes)&&outcome.actualMinutes<=120,
  activityId:outcome.activityId,actualMinutes:outcome.actualMinutes,
  actualKm:outcome.actualKm,garminRpe:outcome.garminRpe,
  garminFeeling:outcome.garminFeeling,
  signals,recoveryCaution,healthEvidence,
  objectiveRecoveryUnknown:healthEvidence<2,checked:!!validCheck,check:validCheck,
  source:outcome.matchStatus==='confirmed'?
   'Vom Athleten ausdrücklich bestätigte Garmin-Aufzeichnung; Garmin-RPE und Erholung':
   'Garmin · eindeutige Aktivität nach Datum und Distanz, eigene Garmin-Bewertungen und Erholungsmessungen',
  careNote:status==='matched'?
   (outcome.matchStatus==='confirmed'?
    'Diese Garmin-Aufzeichnung wurde von dir als Renneinsatz bestätigt. ':
    'Zuordnung plausibel anhand Garmin-Datum und -Distanz. ')+
   (outcome.partial?'Die geplante Renndistanz wurde nicht vollständig erreicht. ':'')+
   'kein amtliches Rennergebnis. Gute Messwerte allein erlauben keine Rückkehr zum Laufen.':
   status==='ambiguous'?'Mehrere unterschiedliche Garmin-Läufe passen; keine automatische Zuordnung.':
    'Noch keine eindeutig passende Garmin-Aufzeichnung. Eine spätere Synchronisierung ist möglich.'}
}

/** A return is a sequence of observed, tolerated sessions, not elapsed days.
 * Use existing race check-ins and Garmin ratings; no extra duplicate rating.
 * Never infer a completed workout from a date or missing sync. */
export function assessRaceReturn({today,race,boards,health,life}={}){
 const blank={status:'inactive',active:false,count:0,latestDate:null,reason:'',minutes:null}
 if(!isDate(today)||race?.status!=='matched'||!isDate(race.raceDate)||!Number.isInteger(race.daysSince)||race.daysSince<3||race.daysSince>21)return blank
 const rows=Array.isArray(boards)?boards:[]
 const start=race.raceDate, minDays=(race.actualKm>=42||race.actualMinutes>=240)?6:3
 if(race.daysSince<minDays)return blank
 const check=race.check
 const metrics=Array.isArray(health?.metrics)?health.metrics:[]
 const current=metrics.filter(m=>m.metric_date===today)
 const currentComplete=current.length===1&&[['hrv_ms',10,250],['resting_heart_rate',25,110],['sleep_seconds',10800,57600]].every(([k,min,max])=>numeric(current[0][k])&&current[0][k]>=min&&current[0][k]<=max)
 const freshCheck=check&&isDate(check.reportedOn)&&check.reportedOn>=shift(today,-1)&&check.reportedOn<=today&&check.warning===false&&numeric(check.fatigue)&&numeric(check.soreness)&&Math.min(check.fatigue,check.soreness)>=0&&Math.max(check.fatigue,check.soreness)<=2
 const monday=d=>shift(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
 const covers=d=>rows.filter(b=>b?.start===monday(d)&&Array.isArray(b.activities)&&Array.isArray(b.manual)).length===1
 const fullHistory=health?.training?.historyStatus==='complete'&&health.training.truncated===false&&
  Array.from({length:race.daysSince},(_,i)=>shift(start,i+1)).every(covers)
 const records=rows.flatMap(b=>Array.isArray(b?.activities)?b.activities:[]).filter(a=>String(a?.start_time_local||'').slice(0,10)>start&&String(a?.start_time_local||'').slice(0,10)<=today)
 const running=records.filter(a=>['running','track_running','treadmill_running','trail_running','ultra_run'].includes(a.sport_type)).sort((a,b)=>String(a.start_time_local).localeCompare(String(b.start_time_local)))
 const latest=running.at(-1),latestDate=latest?String(latest.start_time_local).slice(0,10):null
 const result=(status,reason,count=0,minutes=null)=>({status,active:true,count,latestDate,reason,minutes})
 // A return can already have taken place outside our suggested trial sequence.
 // Do not demand retroactive daily check-ins or count missing ratings as good.
 // A recent explicit positive report AFTER actual resumed running, complete
 // activity history and observed recovery evidence can establish a routine.
 const recentRuns=running.filter(a=>{
  const d=String(a.start_time_local).slice(0,10)
  return d>=shift(today,-7)&&d>=shift(start,minDays)&&d<today
 })
 const recentFeedback=Array.isArray(life?.context?.post_workout_feedback)?life.context.post_workout_feedback:[]
 const reportAfterRunning=check&&isDate(check.reportedOn)&&check.reportedOn>=shift(today,-2)&&
  check.reportedOn<=today&&check.reportedOn>(recentRuns.at(-1)?.start_time_local||'').slice(0,10)&&
  check.warning===false&&numeric(check.fatigue)&&numeric(check.soreness)&&Math.min(check.fatigue,check.soreness)>=0&&Math.max(check.fatigue,check.soreness)<=2
 const recentIds=new Set(recentRuns.map(a=>String(a.activity_id)))
 const recentDates=new Set(recentRuns.map(a=>String(a.start_time_local).slice(0,10)))
 const noAdverseRun=recentRuns.every(a=>['string','number'].includes(typeof a.activity_id)&&String(a.activity_id).trim()&&
  numeric(a.duration_s)&&a.duration_s>=600&&a.duration_s<=5400&&
  (a.rpe_raw==null||[10,20,30,40,50,60].includes(a.rpe_raw))&&
  (a.feeling_raw==null||[50,75,100].includes(a.feeling_raw))&&
  running.filter(x=>String(x.activity_id)===String(a.activity_id)).length===1)&&
  !recentFeedback.some(x=>recentIds.has(String(x.activityId))&&(x.symptoms==='clear'||x.symptoms==='light'||x.rpe>=7||['heavy','destroyed'].includes(x.legs)))
 const metricPair=d=>{
  const a=metrics.filter(m=>m.metric_date===d),b=metrics.filter(m=>m.metric_date===shift(d,1))
  if(a.length!==1||b.length!==1)return false
  const [x,y]=[a[0],b[0]]
  return [x,y].every(m=>numeric(m.hrv_ms)&&m.hrv_ms>=10&&m.hrv_ms<=250&&numeric(m.resting_heart_rate)&&m.resting_heart_rate>=25&&m.resting_heart_rate<=110&&numeric(m.sleep_seconds)&&m.sleep_seconds>=10800&&m.sleep_seconds<=57600)&&
   y.hrv_ms>=x.hrv_ms*.8&&y.resting_heart_rate<x.resting_heart_rate+7&&y.sleep_seconds>x.sleep_seconds-3600
 }
 const stableDays=[...recentDates].filter(metricPair).length
 // Only the historical race rating and a single current sleep deficit may be
 // separated from the race phase. Today's sleep still drives recoveryRisk.
 const onlyHistoricalOrSleep=Array.isArray(race.signals)&&race.signals.every(s=>
  s==='Wettkampf in Garmin als sehr anstrengend bewertet'||s==='Garmin-Gefühl nach dem Wettkampf schwach'||s.startsWith('Schlafdauer gegenüber den 14 Tagen vor dem Rennen deutlich kürzer'))
 const sleepRows=metrics.filter(m=>m.metric_date>=shift(today,-2)&&m.metric_date<today&&numeric(m.sleep_seconds)&&m.sleep_seconds>=21600)
 const isolatedSleep= !race.signals?.some(s=>s.startsWith('Schlafdauer'))||new Set(sleepRows.map(m=>m.metric_date)).size===2
 if(race.daysSince>=(minDays===6?10:7)&&currentComplete&&fullHistory&&race.healthEvidence===3&&
  reportAfterRunning&&recentDates.size>=3&&recentIds.size===recentRuns.length&&recentDates.size===recentRuns.length&&
  latestDate&&latestDate>=shift(today,-3)&&noAdverseRun&&stableDays>=2&&onlyHistoricalOrSleep&&isolatedSleep&&
  life?.context?.illness_state==='well'){
  return {...result('routine',recentDates.size+' tatsächliche Lauftage in den letzten sieben Tagen, '+stableDays+' beobachtete stabile Folgetagsverläufe und deine anschließende positive Rückmeldung sprechen für die Rückkehr zur normalen Planung. Aktuelle Erholungswerte und Warnsignale haben weiterhin Vorrang; keine automatische Freigabe für harte Einheiten.',recentDates.size),active:false}
 }
 // A recorded return to training and today's readiness are separate.
 // Late in the recovery window, actual repeated runs and stable measured
 // follow-up can establish routine without demanding a new daily race check.
 const priorPositive=check&&isDate(check.reportedOn)&&check.reportedOn>start&&check.reportedOn<=today&&
  check.warning===false&&numeric(check.fatigue)&&numeric(check.soreness)&&Math.min(check.fatigue,check.soreness)>=0&&Math.max(check.fatigue,check.soreness)<=2
 const confirmedEasy=recentRuns.filter(a=>numeric(a.duration_s)&&a.duration_s>=600&&a.duration_s<=5400&&
  [10,20,30,40,50,60].includes(a.rpe_raw)&&[50,75,100].includes(a.feeling_raw)).length
 const recentSymptoms=recentFeedback.some(x=>recentIds.has(String(x.activityId))&&
  (x.symptoms==='clear'||x.symptoms==='light'||['heavy','destroyed'].includes(x.legs)))
 const credibleRuns=recentRuns.every(a=>['string','number'].includes(typeof a.activity_id)&&String(a.activity_id).trim()&&
  numeric(a.duration_s)&&a.duration_s>=600&&![0,25].includes(a.feeling_raw)&&
  running.filter(x=>String(x.activity_id)===String(a.activity_id)).length===1)
 // A verified short participation race is not an ultra. After a week,
 // observed resumed routine can end the historical race phase; the same
 // objective, symptom, coverage and positive evidence requirements remain.
 const lateRoutine=race.daysSince>=(race.shortParticipation?7:15)&&fullHistory&&recentDates.size>=3&&recentIds.size===recentRuns.length&&
  latestDate&&latestDate>=shift(today,-3)&&credibleRuns&&stableDays>=2&&
  (priorPositive||confirmedEasy>=2)&&!check?.warning&&
  (!check||priorPositive)&&!recentSymptoms&&onlyHistoricalOrSleep&&isolatedSleep&&
  life?.context?.illness_state==='well'
 if(lateRoutine)return {...result('routine',recentDates.size+' tatsächliche Lauftage und '+stableDays+' belegte stabile Folgetagsverläufe zeigen, dass du die Trainingsroutine wieder aufgenommen hast. Die alte Rennbewertung bleibt im Rückblick, löst aber keinen erneuten Wiedereinstieg aus. '+(!currentComplete?'Heutige Messwerte sind teilweise unbekannt (z. B. Uhr geladen oder nicht getragen); fehlend bedeutet nicht schlecht. ':'')+'Aktuelle Beschwerden, Erholungssignale und die Belastung entscheiden weiterhin über die heutige Einheit. Keine automatische Intensitätsfreigabe.',recentDates.size),active:false}
 if(!freshCheck||!currentComplete||!fullHistory||race.healthEvidence!==3||race.recoveryCaution){
  const reasons=[]
  if(freshCheck)reasons.push('Deine aktuelle Rückmeldung ist positiv: Müdigkeit und Muskelbeschwerden liegen bei höchstens 2/10, keine gemeldeten Warnzeichen.')
  else if(check?.warning)reasons.push('Du hast Warnzeichen gemeldet; diese haben Vorrang.')
  else if(!check||!isDate(check.reportedOn)||check.reportedOn<shift(today,-1))reasons.push('Eine aktuelle freiwillige Erholungseinschätzung fehlt.')
  else reasons.push('Deine aktuelle Selbsteinschätzung erfüllt die Voraussetzungen für den lockeren Wiedereinstieg noch nicht.')
  const missing=[['hrv_ms',10,250,'HRV'],['resting_heart_rate',25,110,'Ruhepuls'],['sleep_seconds',10800,57600,'Schlaf']].filter(([k,min,max])=>current.length!==1||!numeric(current[0][k])||current[0][k]<min||current[0][k]>max).map(x=>x[3])
  if(!currentComplete)reasons.push('Für heute fehlen eindeutige Morgenwerte: '+missing.join(', ')+'.')
  if(!fullHistory)reasons.push('Der Aktivitätsverlauf seit dem Wettkampf ist nicht vollständig bestätigt.')
  if(race.healthEvidence!==3)reasons.push('Der Vergleich mit den Werten vor dem Wettkampf ist noch unvollständig.')
  if(race.recoveryCaution)reasons.push(...race.signals.map(s=>s+'.'))
  return result('observe',reasons.join(' ')+' Mit neuen Daten oder einer aktualisierten Rückmeldung erneut prüfen. Keine Intensität oder Kilometer nachholen.')
 }
 if(!latest)return result('first','Du fühlst dich wieder fit und die verfügbaren aktuellen Werte sprechen nicht dagegen. Eine kurze lockere Testeinheit ist möglich; am Folgetag Verträglichkeit und Werte prüfen.',0,20)
 if(latestDate===today)return result('follow-up','Heute bereits gelaufen. Erst morgen mit neuen Werten und deiner Rückmeldung neu bewerten.')
 if(!isDate(latestDate)||check.reportedOn<=latestDate)return result('follow-up','Wie hast du den Wiedereinstieg am Folgetag vertragen? Bitte den vorhandenen Erholungs-Check aktualisieren. Garmin-RPE wird automatisch übernommen.')
 const feedback=Array.isArray(life?.context?.post_workout_feedback)?life.context.post_workout_feedback:[]
 // Require distinct, short, explicitly easy-rated runs on separate dates.
 // A same-day or intervening sport load makes the isolated response uncertain.
 const manual=rows.flatMap(b=>Array.isArray(b?.manual)?b.manual:[])
 const dayOf=a=>String(a?.start_time_local||a?.session_date||'').slice(0,10)
 const shortRun=a=>['string','number'].includes(typeof a.activity_id)&&String(a.activity_id).trim()&&dayOf(a)>=shift(start,minDays)&&numeric(a.duration_s)&&a.duration_s>=600&&a.duration_s<=2400
 const validRun=a=>shortRun(a)&&[10,20,30,40].includes(a.rpe_raw)&&[50,75,100].includes(a.feeling_raw)
 const checks=Array.isArray(life?.context?.race_recovery_checks)?life.context.race_recovery_checks:[]
 const isolated=a=>{
  const d=dayOf(a)
  return records.filter(x=>dayOf(x)===d).length===1&&!manual.some(x=>dayOf(x)===d)&&running.filter(x=>String(x.activity_id)===String(a.activity_id)).length===1
 }
 const follow=a=>{
  const d=dayOf(a),next=shift(d,1)
  // A later generic check-in cannot retroactively validate multiple sessions.
  const nextChecks=checks.filter(c=>c.raceDate===start&&c.reportedOn===next)
  const nextMetrics=metrics.filter(m=>m.metric_date===next),before=metrics.filter(m=>m.metric_date===d)
  const noOther= !records.some(x=>dayOf(x)===next)&&!manual.some(x=>dayOf(x)===next)
  if(nextChecks.length!==1||before.length!==1||nextMetrics.length!==1||!noOther)return false
  const c=nextChecks[0],x=before[0],y=nextMetrics[0]
  return c.warning===false&&numeric(c.fatigue)&&numeric(c.soreness)&&Math.min(c.fatigue,c.soreness)>=0&&Math.max(c.fatigue,c.soreness)<=2&&
   [x,y].every(m=>numeric(m.hrv_ms)&&m.hrv_ms>=10&&m.hrv_ms<=250&&numeric(m.resting_heart_rate)&&m.resting_heart_rate>=25&&m.resting_heart_rate<=110&&numeric(m.sleep_seconds)&&m.sleep_seconds>=10800&&m.sleep_seconds<=57600)&&
   y.hrv_ms>=x.hrv_ms*.8&&y.resting_heart_rate<x.resting_heart_rate+7&&y.sleep_seconds>x.sleep_seconds-3600
 }
 const adverse=a=>feedback.some(x=>String(x.activityId)===String(a.activity_id)&&(x.symptoms==='clear'||x.symptoms==='light'||x.rpe>=7||['heavy','destroyed'].includes(x.legs)))
 const otherLoad=records.some(x=>dayOf(x)>latestDate)||manual.some(x=>dayOf(x)>latestDate&&dayOf(x)<=today)
 const mayRepeat=shortRun(latest)&&isolated(latest)&&!adverse(latest)&&!(numeric(latest.rpe_raw)&&latest.rpe_raw>=70)&&![0,25].includes(latest.feeling_raw)&&today>shift(latestDate,1)
 const repeat=()=>result('retry','Die vorige Testeinheit ist noch nicht vollständig auswertbar. Bei aktueller Beschwerdefreiheit und guten Erholungswerten lieber eine kurze lockere Einheit wiederholen, nicht steigern; am Folgetag erneut prüfen.',0,20)
 if(!validRun(latest)||!isolated(latest)||adverse(latest)||otherLoad)
  return mayRepeat?repeat():result('observe','Der letzte Wiedereinstieg ist noch nicht eindeutig als kurze, gut verträgliche Einheit belegt. Keine Belastungssteigerung; vorhandene Garmin-Bewertung und Körpergefühl prüfen.')
 let count=0
 for(let i=running.length-1;i>=0;i--){
  const a=running[i]
  if(!validRun(a)||!isolated(a)||!follow(a)||adverse(a))break
  if(i<running.length-1&&dayOf(running[i+1])<=shift(dayOf(a),1))break
  count++
 }
 if(!count&&mayRepeat)return repeat()
 if(!count)return result('follow-up','Die Verträglichkeit am Folgetag ist noch nicht ausreichend belegt. Vorhandenen Erholungs-Check und aktuelle Werte prüfen; keine zusätzliche Garmin-Bewertung nötig. Keine Steigerung aus einer unvollständigen Messreihe.')
 if(count>=2&&race.daysSince>14&&validRun(latest)&&latest.duration_s>=1500)return {...result('routine','Mindestens zwei getrennte lockere Läufe und die jeweilige Folgetagsreaktion sind belegt. Wieder in die gewohnte Trainingsroutine hineinfinden; aktuelle Warnsignale und vorhandene Belastungsgrenzen haben weiterhin Vorrang.',count),active:false}
 if(count>=2)return result('rebuild','Zwei getrennte kurze Läufe wurden gut vertragen und die aktuellen Erholungswerte sind unauffällig. Die gewohnte lockere Routine schrittweise wieder aufnehmen; noch keine harte Einheit oder volle Umfangswoche erzwingen.',count,30)
 return result('next','Der erste kurze Lauf wurde gut vertragen. Nächsten lockeren Lauf vorsichtig verlängern und die Reaktion erneut am Folgetag prüfen.',count,25)
}

/** Exact canonical candidate, shared by server draft/approval/export gates. */
export function raceReturnCandidateDate(plan,date,minutes,expectedRaceDate){
 if(!isDate(date)||![20,25,30].includes(minutes)||!plan?.raceReturn?.active||plan.raceReturn.minutes!==minutes)return null
 const raceDate=plan.autoRaceRecovery?.raceDate
 const day=plan.days?.find(d=>d.date===date)
 return isDate(raceDate)&&(!expectedRaceDate||expectedRaceDate===raceDate)&&day?.kind==='return_easy'&&day.minutes===minutes&&day.approvable===true&&!day.decision&&!day.selectedGroup?raceDate:null
}
