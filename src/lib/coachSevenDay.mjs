import {trainingIntelligence} from './trainingIntelligence.mjs'
import {isolatedDailyCaution,confirmedLoop} from './coachPeriodization.mjs'
import {applyFlexibleWeeks} from './flexibleWeek.mjs'
import {preparationProfile,preparationForDay,routineParticipation,recommendPreparation} from './goalPreparation.mjs'
import {resolveTrackPlanLink} from './trackPlanLink.mjs'
import {planningAthleteProfile,athleteAllowsSport,athleteRunDays,athleteSessionCap,athleteQualityAllowed,applyAthleteLimits,applyAthleteCrossPreferences} from './athleteProfile.mjs'
import {analyzeArchivedWeeks,applyArchivedWeekLearning} from './archivedWeekLearning.mjs'
import {buildLongTermCoachPlan} from './coachLongTermPlan.mjs'
import {buildWeeklyBudget,replacementImpact,protectRhythmReplacements,allocateWeeklyRunning} from './weeklyTraining.mjs'
import {clubQualityWeek,applyClubQuality,proposeClubReplacement} from './clubQuality.mjs'
import {proposeStandaloneQuality} from './qualityWorkout.mjs'
import {qualityIntent,savedQualityIntent,protectQualitySlots} from './trainingIntent.mjs'
import {applyTrainingRhythm} from './trainingRhythm.mjs'
import {crossTrainingEvidence,recentCrossSportLoad,buildGoalProfile,buildGoalSupplement,buildDailyTrainingAlternatives} from './goalTrainingFocus.mjs'
import {latestWorkoutFeedback,evaluateWorkoutFeedback} from './postWorkoutFeedback.mjs'
import {analyzeWorkoutFeedbackTrend} from './feedbackTrend.mjs'
import {summarizeLastCompletedWeek} from './completedWeekReview.mjs'
import {applyPolarizedGuidance} from './polarizedTraining.mjs'
import {recoveryRisk} from './recoveryRisk.mjs'
import {analyzeGarminPerception} from './garminPerception.mjs'
import {analyzeCoachFourWeeks} from './coachFourWeeks.mjs'
import {applyWorkoutToleranceGuidance} from './coachWorkoutTolerance.mjs'
import {getTrainingGoalMode} from './trainingGoalMode.mjs'
import {analyzeAdaptiveVolume,applyAdaptiveVolume} from './coachAdaptiveVolume.mjs'
import {analyzeAutoRaceRecovery,assessRaceReturn} from './raceRecoveryIntelligence.mjs'
import {personalRecoveryWindow} from './coachRecoveryDuration.mjs'
import {recentPurposeFeedback} from './recentPurposeFeedback.mjs'
import {analyzeRecentCoachImpact,applyRecentCoachImpact} from './coachNextImpact.mjs'
/** GARMIN_AI Coach Intelligence v1.0 — conservative, explainable seven-day preview.
 * No synthetic training readiness, direct Garmin write or automatic approval.
 */
const ONE_DAY=86400000
export function coachAddDays(day,delta){
 const millis=Date.parse(day+'T12:00:00Z')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(millis)||
  new Date(millis).toISOString().slice(0,10)!==day)throw Error('Ungültiges Tagesdatum')
 return new Date(millis+delta*ONE_DAY).toISOString().slice(0,10)
}
export function coachMonday(day){
 const d=new Date(day+'T12:00:00Z').getUTCDay()
 return coachAddDays(day,-((d+6)%7))
}
const weekday=day=>((new Date(day+'T12:00:00Z').getUTCDay()+6)%7)+1
export function recentRaceStillProtects(recoveryRaceOffset,raceReturn){
 return typeof recoveryRaceOffset==='number'&&Number.isFinite(recoveryRaceOffset)&&
  recoveryRaceOffset>=-14&&recoveryRaceOffset<=0&&raceReturn?.status!=='routine'
}
const valid=n=>typeof n==='number'&&Number.isFinite(n)
const median=values=>{
 if(!values.length)return null
 const s=[...values].sort((a,b)=>a-b),m=Math.floor(s.length/2)
 return s.length%2?s[m]:(s[m-1]+s[m])/2
}
const quant=(value,label)=>valid(value)?Number(value).toLocaleString('de-DE',{maximumFractionDigits:1})+label:'keine Angabe'
const checkSignal=(metrics,metric,min,max,latestDay)=>{
 const beginning=coachAddDays(latestDay,-14)
 const baseline=metrics.filter(x=>x.metric_date>=beginning&&x.metric_date<latestDay)
  .map(x=>x[metric]).filter(x=>valid(x)&&x>=min&&x<=max)
 const current=metrics.find(x=>x.metric_date===latestDay)?.[metric]
 return {value:valid(current)&&current>=min&&current<=max?current:null,
  median:baseline.length>=7?median(baseline):null,observations:baseline.length}
}
export function buildSevenDayCoach(input){
 const today=input.today
 const athlete=planningAthleteProfile(input.life?.athleteProfile)
 let runDays=athleteRunDays(athlete,today,input.boards||[])
 // Coach preview defaults to the next seven days. Calendar may explicitly
 // request another visible ISO week without changing today's health baseline.
 const windowStart=input.startDate||today
 if(typeof windowStart!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(windowStart))
  throw Error('Ungültiger Coach-Zeitraum')
 const days=Array.from({length:7},(_,i)=>coachAddDays(windowStart,i))
 const health=input.health||{},training=health.training||null
 const metrics=Array.isArray(health.metrics)?health.metrics.filter(x=>x.metric_date<=today):[]
 const latest=metrics.filter(x=>valid(x.hrv_ms)||valid(x.resting_heart_rate)||valid(x.sleep_seconds))
  .sort((a,b)=>b.metric_date.localeCompare(a.metric_date))[0]?.metric_date||null
 const age=latest?Math.round((Date.parse(today+'T12:00:00Z')-Date.parse(latest+'T12:00:00Z'))/ONE_DAY):null
 const hrv=latest?checkSignal(metrics,'hrv_ms',10,250,latest):null
 const pulse=latest?checkSignal(metrics,'resting_heart_rate',25,110,latest):null
 const sleep=latest?checkSignal(metrics,'sleep_seconds',3*3600,16*3600,latest):null
 const signals=[]
 if(latest===today&&hrv?.value!=null&&hrv?.median!=null&&hrv.value<hrv.median*.8)
  signals.push('HRV mehr als 20 % unter dem jüngsten 14-Tage-Median')
 if(latest===today&&pulse?.value!=null&&pulse?.median!=null&&pulse.value>=pulse.median+7)
  signals.push('Ruhepuls mindestens 7 Schläge über dem jüngsten Median')
 if(latest===today&&sleep?.value!=null&&sleep?.median!=null&&sleep.value<=sleep.median-3600)
  signals.push('Schlafdauer mindestens 60 Minuten unter dem jüngsten Median')
 // Shared snapshot history is also available to the server-side planner.
 // Do not use the UI-only 90-day extension for a different calendar decision.
 const healthRisk=recoveryRisk({today,history:Array.isArray(health.longRecoveryMetrics)?health.longRecoveryMetrics:metrics,training})
 const longRecovery=healthRisk.longTerm
 if(healthRisk.restrict&&!signals.length)signals.push(...healthRisk.evidence.map(e=>e.text))
 const freshHrv=metrics.some(r=>r.metric_date>=coachAddDays(today,-2)&&r.metric_date<=today&&valid(r.hrv_ms)&&r.hrv_ms>=10&&r.hrv_ms<=250)
 const sustainedRecovery=!!(freshHrv&&longRecovery.persistentLow)
 const severeRecovery=!!(freshHrv&&longRecovery.severeLow)
 if(sustainedRecovery)signals.push(longRecovery.summary)
 const previous=training?.previousRunKm7,nowKm=training?.runKm7
 const volumeRise=valid(previous)&&previous>=10&&valid(nowKm)&&nowKm>previous*1.4
 if(volumeRise)signals.push('Laufumfang gegenüber der Vorwoche deutlich erhöht')
 const dataReady=!!training&&!training.truncated&&metrics.length>0
 const recentHealth=age!==null&&age<=2
 const observationLimited=!recentHealth||healthRisk.limited||!dataReady||
  training.historyStatus!=='complete'||![hrv,pulse,sleep].some(x=>x?.median!=null)
 const life=input.life?.context||{illness_state:'well',blocked_periods:[],run_reviews:[]}
 const returning=life.illness_state==='returning'
 const ill=life.illness_state==='sick'
 // Even after user confirmation, build volume back gradually rather than
 // offering a long run immediately after two tolerated short sessions.
 const returnAge=life.return_started_on?
  Math.round((Date.parse(today+'T12:00:00Z')-
   Date.parse(life.return_started_on+'T12:00:00Z'))/ONE_DAY):null
 const postIllness=life.illness_state==='well'&&returnAge!==null&&returnAge>=0&&returnAge<14
 const runs=Array.isArray(input.life?.runs)?input.life.runs:[]
 const reviews=Array.isArray(life.run_reviews)?life.run_reviews:[]
 const concern=returning&&reviews.some(x=>x.assessment==='concern')
 const acknowledged=runs.filter(x=>reviews.some(y=>
  y.activityId===x.activity_id&&y.assessment==='ok'))
 const hasUnreviewed=runs.some(x=>!reviews.some(y=>y.activityId===x.activity_id))
 const blocks=Array.isArray(life.blocked_periods)?life.blocked_periods:[]
 const dayDecisions=Array.isArray(life.day_decisions)?life.day_decisions:[]
 const checks=Array.isArray(life.race_recovery_checks)?life.race_recovery_checks:[]
 // Garmin already records RPE / feeling after a workout: never demand a second check.
 const garminPerception=analyzeGarminPerception(input.boards,today)
 const feedbackTrend=analyzeWorkoutFeedbackTrend(life.post_workout_feedback,today)
 const trendReducing=feedbackTrend.kind==='reduce'
 const trendShortening=feedbackTrend.kind==='shorten'
 const workoutFeedback=latestWorkoutFeedback(life.post_workout_feedback,today)
 const workoutAssessment=workoutFeedback?evaluateWorkoutFeedback(workoutFeedback):null
 const purposeFeedback=recentPurposeFeedback({today,boards:input.boards,plans:input.plans?.entries,evidence:input.life?.purposeEvidence,assignments:input.life?.sessionAssignments})
 const purposeCaution=purposeFeedback.active
 const structuredCaution=purposeFeedback.findings.some(f=>f.kind==='intervals')
 const purposeForDay=day=>purposeFeedback.findings.find(f=>day>=today&&day>f.date&&day<=f.until)
 const purposeDay=day=>!!purposeForDay(day)
 const feedbackCaution=workoutAssessment?.avoidHard===true||garminPerception.qualityCaution||purposeCaution
 const caution=!!input.symptoms||sustainedRecovery||healthRisk.restrict||signals.length>=2||volumeRise
 const feedbackNextDay=(day)=>workoutFeedback&&day>=today&&
  day>workoutFeedback.activityDate&&day<=coachAddDays(workoutFeedback.activityDate,2)
 const garminNextDay=(day)=>garminPerception.qualityCaution&&
  garminPerception.latest&&day>=today&&
  day<=coachAddDays(garminPerception.latest.date,2)
 const lastRaceCheck=[...checks].filter(x=>typeof x.raceDate==='string'&&x.raceDate<=today)
  .sort((a,b)=>String(b.raceDate).localeCompare(String(a.raceDate))||
    String(b.reportedOn).localeCompare(String(a.reportedOn)))[0]||null
 const isUnavailable=day=>blocks.find(b=>day>=b.start&&day<=b.end)
 const goal=input.goal?.goal||null
 const trainingGoalMode=getTrainingGoalMode(goal,today)
 const prep=preparationProfile(goal)
 const others=Array.isArray(input.racePortfolio?.others)?input.racePortfolio.others:[]
 const classicRaceDate=prep.mode==='classic'?goal?.race_date:null
 const upcomingPrep=Array.from({length:7},(_,i)=>preparationForDay(goal,others,coachAddDays(today,i))).some(p=>p&&p.remaining>0&&p.days>0&&(p.mode!=='classic'||p.secondary))
 const raceDate=typeof goal?.race_date==='string'&&
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(goal.race_date)?goal.race_date:null
 const raceOffset=raceDate?Math.round((Date.parse(raceDate+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/ONE_DAY):null
 // When a new primary Goal is chosen, the previous event is still present
 // in the owner-scoped Goals portfolio. Preserve its postrace recovery window.
 const history=Array.isArray(input.racePortfolio?.others)?
  input.racePortfolio.others.filter(x=>x&&typeof x.race_date==='string'&&
   /^\d{4}-\d{2}-\d{2}$/.test(x.race_date)&&x.race_date<=today&&
   Number(x.distance_km)>0&&x.race_date>=coachAddDays(today,-21)&&!routineParticipation(x,input.boards,checks))
   .sort((a,b)=>b.race_date.localeCompare(a.race_date)):[]
 const historicGoal=history[0]||null
 // A previously recorded finish stays relevant even after the next goal is selected.
 const routinePrimary=routineParticipation(goal,input.boards,checks)
 const recoveryRaceDate=raceDate&&raceDate<=today&&!routinePrimary&&(!historicGoal||raceDate>=historicGoal.race_date)?raceDate:
  historicGoal?.race_date||lastRaceCheck?.raceDate||(routinePrimary?null:raceDate)
 const recoveryGoal=recoveryRaceDate===raceDate?goal:
  history.find(x=>x.race_date===recoveryRaceDate)||null
 const raceCheck=[...checks].filter(x=>x.raceDate===recoveryRaceDate&&x.reportedOn<=today)
  .sort((a,b)=>String(b.reportedOn).localeCompare(String(a.reportedOn)))[0]||null
 const checkAge=raceCheck?Math.round((Date.parse(today+'T12:00:00Z')-
  Date.parse(raceCheck.reportedOn+'T12:00:00Z'))/ONE_DAY):null
 const checkedRecently=checkAge!==null&&checkAge>=0&&checkAge<=2
 const reportedExhaustion=raceCheck?Math.max(Number(raceCheck.fatigue),Number(raceCheck.soreness)):null
 const ultraRecovery=Number(recoveryGoal?.distance_km)>=42
 const autoRaceRecovery=analyzeAutoRaceRecovery({
  today,goal:recoveryGoal||(routinePrimary&&raceDate<today?null:goal),boards:input.boards,health,life:input.life
 })
 let raceReturn=assessRaceReturn({today,race:autoRaceRecovery,boards:input.boards,health,life:input.life})
 const personalRecovery=personalRecoveryWindow({today,boards:input.boards,health})
 const returnProtected=raceReturn.active||!!personalRecovery
 const activeRaceRecovery=autoRaceRecovery.raceDate===recoveryRaceDate&&
  ['matched','ambiguous','awaiting-sync'].includes(autoRaceRecovery.status)
 const activities=(input.boards||[]).flatMap(x=>Array.isArray(x?.activities)?x.activities:[])
 const manual=(input.boards||[]).flatMap(x=>Array.isArray(x?.manual)?x.manual:[])
 const options=Array.isArray(input.options?.options)?input.options.options:[]
 const choices=Array.isArray(input.options?.choices)?input.options.choices:[]
 const plans=Array.isArray(input.plans?.entries)?input.plans.entries.filter(x=>x.state!=='cancelled'):[]
 const completedWeek=summarizeLastCompletedWeek({today,boards:input.boards,plans:input.plans})
 const recentImpact=analyzeRecentCoachImpact({today,boards:input.boards,
  plans:input.plans?.entries})
 const fourWeekReview=analyzeCoachFourWeeks({today,boards:input.boards,
  plans:input.plans,life:input.life})
 const allowWeekAdjustment=completedWeek.adjustment==='shorten'&&!structuredCaution&&!returnProtected&&!ill&&!returning&&!postIllness&&
  !caution&&!input.symptoms&&!feedbackCaution&&!trendReducing&&!trendShortening&&
  (prep.mode!=='classic'||raceOffset===null||raceOffset>10)&&!upcomingPrep
 const last7=activities.filter(a=>String(a.start_time_local||'').slice(0,10)>=coachAddDays(today,-6)&&
   String(a.start_time_local||'').slice(0,10)<=today)
 const crossEvidence=crossTrainingEvidence({today,boards:input.boards})
 const crossLoad=recentCrossSportLoad({today,evidence:crossEvidence})
 const hardCross=!!crossLoad?.blocksQuality
 const globalCrossProtection=hardCross&&crossLoad?.loadFamily!=='muscular'
 if(raceReturn.active&&raceReturn.minutes!==null&&(ill||returning||postIllness||input.symptoms||caution||feedbackCaution||trendReducing||trendShortening||observationLimited||hardCross||personalRecovery))
  raceReturn={...raceReturn,status:'observe',minutes:null,reason:'Deine bisherige Rückmeldung ist erfasst, aber aktuelle Belastungs- oder Erholungssignale haben Vorrang. Keine Steigerung; den nächsten offenen Tag mit neuen Daten prüfen.'}
 const crossDay=day=>hardCross&&day>=today&&day<=crossLoad.until
 const crossCautionDay=day=>!!crossLoad?.qualityCaution&&day>=today&&day<=crossLoad.until
 const countText=value=>value===null?'unbekannt':value
 const crossNote='Ergänzend in 7 Tagen: '+countText(crossEvidence.footballDays)+' × Fußball, '+
  countText(crossEvidence.strengthDays)+' × Kraft/Stabi (davon '+countText(crossEvidence.kettlebellDays)+' × Kettlebell), '+
  countText(crossEvidence.mobilityDays)+' × Mobility, '+countText(crossEvidence.rowingDays)+' Rudertage, '+
  countText(crossEvidence.cyclingDays)+' Radtage. Ohne Umrechnung in Laufkilometer.'
 const flags=[
  training?'Garmin: '+quant(training.runKm7,' km Laufumfang in 7 Tagen')+'; Vorwoche '+quant(training.previousRunKm7,' km'):'Trainingsumfang nicht verfügbar',
  latest?'Erholung: letzter Messwert '+latest+(age>2?' (veraltet)':''):'Erholungsdaten fehlen',
  latest&&hrv?.median!=null?'HRV '+quant(hrv.value,' ms')+'; Median '+quant(hrv.median,' ms')+' (14 Tage davor)':'HRV: kein ausreichender Vergleich',
  latest&&pulse?.median!=null?'Ruhepuls '+quant(pulse.value,' bpm')+'; Median '+quant(pulse.median,' bpm'):'Ruhepuls: kein ausreichender Vergleich',
  latest&&sleep?.median!=null?'Schlaf '+quant(sleep.value===null?null:sleep.value/3600,' h')+
   '; Median '+quant(sleep.median/3600,' h'):'Schlaf: kein ausreichender Vergleich',
  trainingGoalMode.mode==='race'?'Wettkampfziel '+goal.race_name+' am '+raceDate:
   trainingGoalMode.mode==='maintenance'?'Fit halten · '+trainingGoalMode.weeklyKm+' km/Woche als Richtwert, kein Kilometerzwang':
   raceDate?'Vergangener Wettkampf: '+goal.race_name+' · neues Ziel oder Trainingsniveau wählen':'Kein Wettkampfziel verfügbar',
  crossNote
 ]
 if(purposeFeedback.structured?.length)flags.push('Letztes strukturiertes Training: '+purposeFeedback.structured[0].reason+' '+purposeFeedback.structured[0].tip)
 if(purposeCaution)flags.push('Trainingsziel verfehlt ('+purposeFeedback.latest.date+'): '+purposeFeedback.latest.reason+' Keine zusätzliche Intensität oder Umfangssteigerung erzwingen.')
 if(crossLoad)flags.push(crossLoad.blocksQuality?
  'Ergänzende Belastung: '+crossLoad.description+' ('+crossLoad.date+'). Den unmittelbar betroffenen Qualitätsreiz schützen; keine Nachholeinheit.':
  'Muskuläre Vorbelastung: '+crossLoad.description+' ('+crossLoad.date+'). Beim nächsten Laufreiz berücksichtigen; keine automatische Trainingssperre.')
 if(personalRecovery)flags.push('Persönliche Regeneration: '+personalRecovery.reason)
 if(raceReturn.active)flags.push('Wiedereinstieg: '+raceReturn.reason)
 if(raceReturn.status==='routine')flags.push('Trainingsroutine: '+raceReturn.reason)
 if(activeRaceRecovery)flags.push(
  'Wettkampfnachbereitung: '+(autoRaceRecovery.status==='matched'?
   'Eindeutig passende Garmin-Aufzeichnung zugeordnet. ':
   'Garmin-Rennaufzeichnung noch nicht eindeutig zugeordnet. ')+
  (raceReturn.status==='routine'?raceReturn.reason:autoRaceRecovery.next))
 if(fourWeekReview.qualityCaution)flags.push('Vierwochen-Verlauf: '+
  fourWeekReview.explanation+' '+fourWeekReview.suggestion)
 if(completedWeek.status==='ready')flags.push(
  'Letzte abgeschlossene Trainingswoche ('+completedWeek.start+' bis '+completedWeek.end+'): '+
  completedWeek.summary+' '+completedWeek.next)
 if(garminPerception.count14>0||garminPerception.feelingCount14>0)
  flags.push('Garmin-Selbsteinschätzung (automatisch): '+
   garminPerception.summary+' '+garminPerception.advice)
 if(feedbackTrend.count14>=3)flags.push(
  'Persönlicher Belastungsverlauf: '+feedbackTrend.count14+
  ' Rückmeldungen in 14 Tagen ('+feedbackTrend.count28+' in 28 Tagen). '+
  feedbackTrend.title+'. '+feedbackTrend.suggestion)
 if(workoutFeedback&&workoutAssessment)flags.push(
  'Letzte persönliche Rückmeldung ('+workoutFeedback.activityDate+'): '+
  'Anstrengung '+workoutFeedback.rpe+'/10 · Beine '+workoutFeedback.legs+
  ' · '+workoutAssessment.title)
 if(raceCheck)flags.push('Renn-Erholung: eigener Check-in vom '+raceCheck.reportedOn+
  ' · Erschöpfung '+raceCheck.fatigue+'/10 · Beine '+raceCheck.soreness+'/10'+
  (raceCheck.warning?' · Warnzeichen gemeldet':''))
 for(const event of others.filter(g=>g.race_date>=today&&g.race_date<=coachAddDays(today,21)&&g.preparation_mode))flags.push(event.race_name+' · '+preparationProfile(event,{secondary:true}).label+'. '+recommendPreparation(event,input.boards,today))
 const make=(day,kind,title,minutes,reason,sport='running')=>{
  const base={date:day,kind,title,minutes,reason,sport,
   approvable:['easy','long','mobility','return_easy'].includes(kind)}
  return crossCautionDay(day)?{...base,complementaryLoad:{
   date:crossLoad.date,profile:crossLoad.profile,loadFamily:crossLoad.loadFamily,
   intensity:crossLoad.intensity,description:crossLoad.description,
   qualityCaution:crossLoad.qualityCaution,blocksQuality:crossLoad.blocksQuality
  }}:base
 }
 const roadmap=buildLongTermCoachPlan({today,goal:input.goal,health,life:input.life,racePortfolio:input.racePortfolio,history:fourWeekReview,options,boards:input.boards,plans:input.plans?.entries})
 const capacity=roadmap.capacity
 if(!athlete&&capacity?.stable&&capacity.runDays.length>=3)runDays=capacity.runDays
 const isolated=capacity?.stable&&isolatedDailyCaution(healthRisk)&&!input.symptoms&&!sustainedRecovery&&!volumeRise
 const longWeekday=capacity?.longDay&&runDays.includes(capacity.longDay)?capacity.longDay:7
 // The last days are relative to the race, but training slots are relative
 // to the athlete's actual weekly rhythm, not a particular race weekday.
 const taperIntentFor=day=>{
  const remaining=raceDate&&prep.mode==='classic'?Math.round((Date.parse(raceDate+'T12:00:00Z')-Date.parse(day+'T12:00:00Z'))/ONE_DAY):null
  if(remaining===null||remaining<1||remaining>prep.days)return null
  const opts=options.filter(o=>o.enabled&&o.weekday===weekday(day))
  const group=opts.find(o=>(o.sport==='running'||!o.sport&&/run|track|lauf|bahn|intervall/i.test(o.title||''))&&!choices.some(c=>c.training_date===day&&c.option_code===o.code&&c.choice==='skipped'))
  const football=opts.some(o=>o.sport==='football'||!o.sport&&/fußball|football/i.test(o.title||''))
  const recentFootball=day===today&&crossEvidence.rows.some(r=>r.kind==='football'&&r.date===coachAddDays(today,-1))
  const rest=remaining<=2||football||recentFootball||crossDay(day)||(!group&&!runDays.includes(weekday(day)))
  if(rest)return {title:football?'Fußball auslassen':remaining===1?'Ruhetag / Anfahrt':'Ruhetag',minutes:null,reason:recentFootball?'Fußball vom Vortag ist als Belastung erfasst.':remaining===1?'Morgen ist der Wettkampf.':football?'Sprints, Zweikämpfe und zusätzliche Ermüdung im Taper vermeiden.':'Regeneration zwischen lockeren Reizen.'}
  const track=group&&/track|bahn|intervall/i.test(group.title)
  const ceiling=remaining===3?25:remaining===4?30:40
  const minutes=Math.min(ceiling,capacity?.easyMinutes??30)
  return {title:track?'Locker statt '+group.title:group?group.title+' · locker':'Lockerer Lauf',minutes,
   runTitle:track?minutes+' Min. locker statt Intervallen':group&&remaining===3?minutes+' Min. sehr locker statt vollem '+group.title:group?group.title+' · locker · '+minutes+' Min.':minutes+' Min. locker',
   reason:'Taper vor '+goal.race_name+': kurzer lockerer Reiz im Sprechtempo, kein Tempo und keine fehlenden Kilometer nachholen.'}
 }
 let comebackCandidateUsed=false
 let raceCandidateUsed=plans.some(p=>p.training_date>=today&&p.training_date<=coachAddDays(today,6)&&p.archive_snapshot?.coachKind==='return_easy')
 const items=days.map((day,i)=>{
  const dayFeedbackCaution=(feedbackCaution&&feedbackNextDay(day))||garminNextDay(day)||purposeDay(day)
  const actualUntilRace=raceDate?Math.round((Date.parse(raceDate+'T12:00:00Z')-Date.parse(day+'T12:00:00Z'))/ONE_DAY):null
  const untilRace=prep.mode==='classic'||actualUntilRace===0?actualUntilRace:null
  const eventPrep=preparationForDay(goal,others,day)
  const existing=plans.find(p=>p.training_date===day)
  const done=activities.some(a=>a.start_time_local?.slice(0,10)===day)||
   manual.some(a=>a.session_date===day)
  if(ill||input.symptoms)
   return make(day,'illness','Trainingspause · krank / Beschwerden',null,
    'Selbst gemeldete Beschwerden: kein Training vorgeschlagen.'+
    (existing?' Vorhandenen Kalendertermin bitte selbst prüfen.':'')+
    (done?' Bereits absolvierte Aktivität wird nicht rückwirkend verändert.':''))
  // An explicitly recorded race is always visible, even when a club option
  // (e.g. Saturday track) is also stored. Health warnings are higher priority.
  if(untilRace===0){
   const hours=typeof goal?.race_start_time==='string'?
    goal.race_start_time.slice(0,5):null
   const km=Number(goal?.distance_km)
   const distance=Number.isFinite(km)&&km>0?km.toLocaleString('de-DE')+' km':null
   const place=typeof goal?.race_location==='string'?goal.race_location.trim():''
   return make(day,'race',goal.race_name+(distance?' · '+distance:''),null,
    'WETTKAMPFTAG'+(hours?' · Start '+hours+' Uhr':'')+(place?' · '+place:'')+
    '. Keine ORC-Einheit und kein zusätzliches Training. '+
    (existing?'Achtung: gespeicherten Trainingstermin am Renntag prüfen.':'')+
    (isUnavailable(day)?' Achtung: eigener Sperrtag überschneidet sich mit dem Rennen.':''))
  }
  const block=isUnavailable(day)
  if(block)
   return make(day,'blocked',block.reason==='vacation'?'Urlaub · kein Training':'Nicht verfügbar',null,
    'Von dir geblockter Tag. Keine Nachholeinheit geplant.'+
    (existing?' Achtung: Bereits geplanter Termin bleibt bestehen – im Kalender prüfen.':''))
  if(existing)return make(day,'existing',existing.title,null,
   raceCheck?.warning&&day>=today&&activeRaceRecovery?'Warnzeichen nach dem Wettkampf gemeldet. Keine weitere Belastung; bestehenden Termin prüfen und Beschwerden abklären.':sustainedRecovery&&day>=today?longRecovery.summary+' Bestehenden Termin bewusst prüfen; keine automatische Änderung.':personalRecovery&&day>=today&&day<=personalRecovery.until?personalRecovery.reason+' Bestehenden Termin selbst prüfen; keine automatische Änderung.':raceReturn.active&&day>=today?raceReturn.reason+' Bestehenden Termin selbst prüfen; keine automatische Änderung.':crossDay(day)?crossLoad.description+'. Bestehenden Termin bewusst prüfen; keine automatische Änderung.':crossCautionDay(day)?crossLoad.description+'. Muskuläre Vorbelastung berücksichtigen; bestehenden Termin nicht automatisch ändern.':purposeDay(day)?(purposeForDay(day).kind==='intervals'?purposeForDay(day).reason:'Der letzte lockere Auftrag war zu intensiv.')+' Bestehenden Termin prüfen; keine automatische Änderung.':feedbackNextDay(day)&&feedbackCaution?
    'Dein letztes Trainingsfeedback empfiehlt mehr Erholung. Den bestehenden Termin im Kalender prüfen; keine automatische Änderung.':
    'Bereits in GARMIN_AI geplant. Keine zweite Einheit erzeugen.',existing.sport||'running')
  if(done)return make(day,'completed','Bereits trainiert',null,'Absolvierte Garmin-/Stabi-Aktivität; keine zusätzliche Planung.')
  if(severeRecovery&&day>=today&&day<=coachAddDays(today,1))
   return make(day,'recovery','Anhaltend niedrige HRV · Erholung',null,
    longRecovery.summary+' Keine harte oder lange Einheit. Anhaltende unerklärliche Veränderungen ärztlich abklären. Morgen mit neuen Werten erneut prüfen.')
  if(feedbackNextDay(day)&&workoutAssessment?.preferRest){
   if(workoutFeedback.symptoms==='clear')return make(day,'illness',
    'Beschwerden nach der Einheit · Pause',null,
    'Du hast deutliche Beschwerden gemeldet. Keine weitere Belastung empfehlen; bei anhaltenden oder ungewöhnlichen Symptomen medizinisch abklären.')
   return make(day,'recovery','Erholung nach harter Einheit',null,
    'Dein Feedback: '+workoutFeedback.rpe+'/10 Anstrengung, Beine '+
    workoutFeedback.legs+'. '+workoutAssessment.message+' Keine Nachholeinheit.')
  }
  if(returning){
   if(concern)return make(day,'illness','Wiedereinstieg unterbrechen',null,
    'Nach einem Wiedereinstiegslauf wurden Beschwerden gemeldet. Nicht weitertrainieren; medizinisch klären.')
   if(!dataReady)return make(day,'recovery','Wiedereinstieg pausiert',null,
    'Trainingsdaten unvollständig. Bitte erst Garmin synchronisieren.')
   if(hasUnreviewed)return make(day,'recovery','Ersten Lauf am Folgetag prüfen',null,
    'Wiedereinstiegslauf noch nicht bewertet. Verträglichkeit und Beschwerden nach 24 Stunden prüfen.')
   if(acknowledged.length>=2)return make(day,'recovery','Wiedereinstieg gemeinsam abschließen',null,
    'Die ersten zwei Läufe wurden ohne Beschwerden bestätigt. Normales Training nur nach eigener Entscheidung wieder freigeben.')
   if(!comebackCandidateUsed){
    const last=runs.length?runs[runs.length-1].start_time_local?.slice(0,10):null
    if(last&&day<=coachAddDays(last,1))return make(day,'recovery','Ruhe nach Wiedereinstieg',null,
     'Nach dem letzten Lauf einen ruhigen Folgetag einhalten.')
    comebackCandidateUsed=true
    return make(day,'return_easy',runs.length?
     'Sehr locker · 20–30 Min.':'Kurzer Wiedereinstieg · 10–20 Min.',runs.length?25:15,
     'Nur falls symptomfrei und keine medizinischen Warnzeichen. Sprechtest, keine Intervalle; bei Beschwerden sofort stoppen. Am Folgetag selbst bewerten.')
   }
   return make(day,'recovery','Rückmeldung abwarten',null,
    'Vor weiterer Belastungssteigerung den nächsten realen Garmin-Lauf und die Verträglichkeit prüfen.')
  }
  if(personalRecovery&&day>=today&&day<=personalRecovery.until)
   return make(day,'recovery','Persönliche Regeneration · erneut prüfen',null,personalRecovery.reason)
  const daysPostRace=recoveryRaceDate?
   Math.round((Date.parse(day+'T12:00:00Z')-Date.parse(recoveryRaceDate+'T12:00:00Z'))/ONE_DAY):null
  if(raceReturn.active&&day>=today&&daysPostRace!==null&&daysPostRace>=3&&daysPostRace<=21){
   if(raceCheck?.warning)return make(day,'illness','Warnzeichen · Belastung abklären',null,'Du hast Warnzeichen gemeldet. Keine weitere Belastung; Beschwerden medizinisch abklären.')
   if(!raceCandidateUsed&&raceReturn.minutes!==null&&dataReady&&!observationLimited&&!caution&&!dayFeedbackCaution&&!feedbackCaution&&!trendReducing&&!trendShortening&&!hardCross&&!(untilRace!==null&&untilRace>=0&&untilRace<=10)){
    const afterRun=raceReturn.latestDate&&day<=coachAddDays(raceReturn.latestDate,1)
    if(!afterRun){raceCandidateUsed=true;return make(day,'return_easy','Wiedereinstieg · '+raceReturn.minutes+' Min. locker',raceReturn.minutes,raceReturn.reason+' Nur beschwerdefrei im Sprechtempo; bei Beschwerden abbrechen. Freigabe bleibt bei dir.')}
   }
   return make(day,'recovery','Wettkampf-Wiedereinstieg · Erholung prüfen',null,(raceReturn.minutes!==null&&raceCandidateUsed?'Erst die vorgeschlagene kurze Einheit absolvieren und am Folgetag die Verträglichkeit prüfen.':raceReturn.reason)+' Keine weitere Laufeinheit vor der Neubewertung.')
  }
  if(raceReturn.status!=='routine'&&daysPostRace!==null&&daysPostRace>0&&daysPostRace<=14){
   // The optional athlete warning check remains higher priority than Garmin
   // metrics. Other subjective ratings retain their original numeric advice.
   if(raceCheck?.warning)
    return make(day,'illness','Warnzeichen · Belastung abklären',null,
     'Du hast Warnzeichen gemeldet. Kein Laufvorschlag. Bei Brustschmerzen, Atemnot, '+
     'Schwindel oder starken Beschwerden medizinisch abklären.')
   // Recovery is not a blanket ban on movement. Do not treat a missing
   // optional barometer as clearance, and never replace a protected day.
   const objectiveCaution=activeRaceRecovery&&autoRaceRecovery.signals.some(x=>
    /HRV|Ruhepuls|Schlafdauer/i.test(x))
   const lowReported=checkedRecently&&Number.isFinite(reportedExhaustion)&&reportedExhaustion<4
   const unknownReported=!raceCheck||!checkedRecently
   const staleHigh=!!raceCheck&&(!Number.isFinite(reportedExhaustion)||reportedExhaustion>=4)
   const stableRecovery=activeRaceRecovery&&autoRaceRecovery.status==='matched'&&
    !autoRaceRecovery.objectiveRecoveryUnknown&&!observationLimited&&!objectiveCaution&&
    !caution&&!dayFeedbackCaution&&!feedbackCaution&&!trendReducing&&!trendShortening
   const gentleMovement=daysPostRace>=3&&!objectiveCaution&&!dayFeedbackCaution&&
    !feedbackCaution&&!trendReducing&&!trendShortening&&!staleHigh&&
    (unknownReported||lowReported)
   // A limited core session is an optional, explicit calendar draft,
   // not the regular randomized strength session. Never plan it on race
   // day or the first days, or on a day already assigned to something else.
   const coreDay=(ultraRecovery?[4,7,10,13]:[3,6,9,12]).includes(daysPostRace)
   if(coreDay&&day>=today&&gentleMovement&&stableRecovery&&
    !dayDecisions.some(x=>x.date===day&&['accepted','declined'].includes(x.choice))&&
    (lowReported||unknownReported))
    return make(day,'mobility','Leichte Rumpfstabi / Mobility · 10 Min.',10,
     'Nur wenn du dich aktuell erholt und beschwerdefrei fühlst: sanfte Mobilität, '+
     'leichte Rumpfaktivierung (z. B. Dead Bug oder Bird Dog), ohne Ermüdung, Widerstand oder Beinlast. '+
     'Kein reguläres Stabi-Workout, keine Sprünge, keine Kniebeugen oder Ausfallschritte. '+
     'Bei Schmerzen oder ungewöhnlicher Müdigkeit auslassen. Freiwillig; am Tag selbst erneut prüfen.','strength')
   const movementNote=gentleMovement?
    ' Optional 5–10 Minuten sanfte Mobility ohne Dehnzwang oder Ermüdung, nur nach Wohlbefinden.':''
   const crossNote=stableRecovery&&lowReported&&daysPostRace>=(ultraRecovery?7:5)?
    ' Wenn bereits leichte Bewegung gut vertragen wurde: statt Laufen eventuell sehr lockeres Radfahren oder Rudern ohne Widerstandsspitzen; keine zusätzliche Einheit.':''
   if(!raceCheck||!checkedRecently)
    return {...make(day,'recovery','Regeneration nach dem Wettkampf',null,
     day>today?
      'Nach dem Wettkampf ist Erholung vorgesehen. Keine zusätzliche Einheit einplanen.':
      (activeRaceRecovery&&autoRaceRecovery.status==='matched'?
       'Die Garmin-Aufzeichnung ist erkannt. '+autoRaceRecovery.next+' ':
       'Keine eindeutige Garmin-Rennaufzeichnung verfügbar. Regeneration vor weiteren Laufvorschlägen. ')+
      'Das Renn-Barometer ist freiwillig; fehlende Angaben gelten niemals als gute Erholung.'+movementNote),
     ...(gentleMovement&&day>=today?{recoveryMobility:true}:{})}
   if(raceCheck.warning)
    return make(day,'illness','Warnzeichen · Belastung abklären',null,
     'Du hast Warnzeichen gemeldet. Kein Laufvorschlag. Bei Brustschmerzen, Atemnot, '+
     'Schwindel oder starken Beschwerden medizinisch abklären.')
   if(!Number.isFinite(reportedExhaustion)||reportedExhaustion>=7)
    return make(day,'recovery','Stark erschöpft · Erholung priorisieren',null,
     'Eigene Belastungseinschätzung: '+reportedExhaustion+'/10. '+
     'Heute Ruhe und höchstens sehr leichte Alltagsbewegung. Morgen neu einschätzen.')
   if(reportedExhaustion>=4)
    return make(day,'recovery','Noch belastet · nur leichte Bewegung',null,
     'Eigene Belastungseinschätzung: '+reportedExhaustion+'/10. '+
     'Spaziergang oder sanfte Mobility statt Trainingskilometern; morgen erneut prüfen.')
   // Objective Garmin warning signals can only make the plan more conservative.
   // Athlete-submitted exhaustion is already protected by the branches above.
   if(activeRaceRecovery&&autoRaceRecovery.recoveryCaution&&
    autoRaceRecovery.signals.some(x=>
    /Garmin|HRV|Ruhepuls|Schlafdauer/i.test(x)))
    return make(day,'recovery','Garmin-Erholungssignale · Regeneration',null,
     autoRaceRecovery.signals.join(' · ')+'. '+
     'Weitere Erholung statt Laufvorschlag. Bestehende Termine selbst prüfen.')
   if(daysPostRace<=2||(ultraRecovery&&daysPostRace<=5))
    return {...make(day,'recovery','Nach dem Rennen · ruhig regenerieren',null,
     'Subjektiv schon frischer ('+reportedExhaustion+'/10), aber '+daysPostRace+
     ' Tage nach '+(ultraRecovery?'einem langen Ultra':'dem Rennen')+
     ' noch keine Laufeinheit automatisch freigeben.'+movementNote),
     ...(gentleMovement&&day>=today?{recoveryMobility:true}:{})}
   if(!dataReady||caution||dayFeedbackCaution)
    return make(day,'recovery','Erholung & Garmin-Daten prüfen',null,
     'Barometer '+reportedExhaustion+'/10, aber Garmin-Verlauf oder Erholungssignale '+
     'reichen noch nicht für einen Laufvorschlag.')
   const minutes=ultraRecovery?20:25
   return make(day,'easy','Behutsam zurück · '+minutes+' Min. locker',minutes,
    'Barometer '+reportedExhaustion+'/10, '+daysPostRace+' Tage nach dem Rennen. '+
    'Nur symptomfrei im Sprechtempo, keine Intervalle und kein Nachholen. Am Folgetag bewerten.'+crossNote)
  }
  if(eventPrep?.secondary&&eventPrep.remaining===0&&!isUnavailable(day)&&!existing&&!done){
   const event=eventPrep.goal
   if(!dataReady||caution||dayFeedbackCaution||feedbackCaution||trendReducing||trendShortening||observationLimited||sustainedRecovery)return make(day,'recovery','Teilnahme prüfen · '+event.race_name,null,'Aktuelle Erholungs- oder Belastungssignale haben Vorrang. Kein Startzwang; bei Beschwerden auslassen.')
   return make(day,'race',event.race_name+' · '+event.distance_km+' km',null,eventPrep.label+'. '+eventPrep.reason+' Ersetzt die reguläre Trainingseinheit; keine zusätzliche Belastung. Kein Startzwang und keine automatische Freigabe. Bei Warnsignalen auslassen.')
  }
  const option=options.find(o=>o.enabled&&o.weekday===weekday(day))
  const choice=option?choices.find(c=>c.training_date===day&&c.option_code===option.code)?.choice:null
  if(purposeDay(day)&&(untilRace===null||untilRace>10)){const finding=purposeForDay(day);return make(day,'recovery',finding.kind==='intervals'?'Erholung nach intensiver Intervallausführung':'Erholung nach zu intensivem Grundlagenlauf',null,(finding.kind==='intervals'?'':'Der letzte lockere Auftrag war zu intensiv. ')+finding.reason+' Keine zusätzlichen Intervalle oder Nachholeinheit. Bestehende Zusagen bleiben sichtbar.')}
  if(crossDay(day)&&(untilRace===null||untilRace>10))return make(day,'recovery','Erholung nach Ergänzungstraining',null,crossLoad.description+'. Zusätzliche Intensität vermeiden; keine Nachholeinheit. Mit neuen Erholungswerten erneut prüfen.')
  if(postIllness){
   if(option&&choice==='selected')return make(day,'option',option.title+' · nach Krankheit prüfen',null,
    'Bereits ausgewählter Termin: noch keine harte Belastung. Teilnahme und Intensität bewusst selbst prüfen.')
   return [2,4,7].includes(weekday(day))&&dataReady?
    make(day,'easy','Locker bleiben · 20–35 Min.',30,
     'Die ersten Wiedereinstiegsläufe wurden bestätigt, aber voller Umfang und Tempo werden nicht direkt wiederhergestellt.'):
    make(day,'recovery','Erholung / Mobility',null,
     'Zwei verträgliche Läufe bedeuten noch keine automatische Rückkehr zur früheren Trainingsbelastung.')
  }
  // A short easy run is still a TRAINING recommendation; do not propose it
  // when Garmin evidence is incomplete or meaningful recovery flags exist.
  if(untilRace!==null&&untilRace>0&&untilRace<=10&&(!dataReady||dayFeedbackCaution||!!input.symptoms||sustainedRecovery||healthRisk.mainCount>=2||healthRisk.persistent||healthRisk.weekHrv||healthRisk.weekPulse||healthRisk.weekSleep||healthRisk.rising||healthRisk.risingMinutes||volumeRise))
   return make(day,'recovery','Frische vor dem Rennen priorisieren',null,
    !dataReady?'Garmin-Daten unvollständig. Keine Laufeinheit freigeben, erst Daten prüfen.':
    'Aktuelle Erholungssignale / Umfang sprechen gegen zusätzliche Belastung. '+
    'Ruhen und Beschwerden prüfen; keine automatische Trainingsfreigabe.')
  // Race-first coach: use actual days and saved group options, not a
  // hard-coded weekday offset from one particular race.
  const taper=taperIntentFor(day)
  if(taper)return taper.minutes===null?
   make(day,'recovery',taper.title,null,taper.reason+' Frische vor '+goal.race_name+' hat Vorrang.'):
   make(day,'easy',taper.runTitle,taper.minutes,taper.reason+' Nur bei Beschwerdefreiheit; Freigabe bleibt bei dir.')
  if(eventPrep&&eventPrep.remaining>0&&(eventPrep.mode!=='classic'||eventPrep.secondary)){
   if(!dataReady||caution||dayFeedbackCaution||feedbackCaution||trendReducing||trendShortening||observationLimited)return make(day,'recovery','Erholung vor '+eventPrep.goal.race_name,null,'Aktuelle Erholungs- oder Belastungssignale haben Vorrang. '+eventPrep.reason)
   return eventPrep.remaining===1?make(day,'recovery','Entlastung / lockere Bewegung',null,eventPrep.reason+' Morgen '+eventPrep.goal.race_name+'.'):
    make(day,'easy','20–30 Min. locker · gezielte Entlastung',25,eventPrep.reason+' Keine harte Einheit oder versäumten Kilometer nachholen.')
  }
  if(option&&choice==='selected')return make(day,'chosen',option.title,null,
   'Von dir ausgewählter Verein-/Gruppentermin. Keine zusätzliche Einheit.')
  if(option&&choice!=='skipped'){
   return make(day,'option',option.title+' (optional)',null,
    'Regelmäßige Trainingsoption, Teilnahme nicht festgelegt. Über die Wochenoptionen auswählen; kein automatischer Kalendereintrag.')
  }
  if(!dataReady)
   return make(day,'recovery','Keine belastbare Planung',null,
    'Garmin-Trainingsdaten fehlen oder sind unvollständig. Bitte zunächst synchronisieren.')
  if(isolated&&!dayFeedbackCaution&&!feedbackCaution&&!trendReducing&&!trendShortening&&(untilRace===null||untilRace>10))
   return runDays.includes(weekday(day))?make(day,'easy','Lockerer Lauf · 25 Min.',25,'Einzelnes Erholungssignal: gewohnter Lauftag als kurze lockere Option. Keine lange oder harte Einheit; bei Beschwerden auslassen. Trainingsblock bleibt bestehen.'):make(day,'recovery','Regulärer freier Tag',null,'Gewohnter Wochenrhythmus; aktuelle Erholungssignale beachten.')
  if(caution||dayFeedbackCaution)
   return i%2===0?make(day,'recovery','Erholung / lockere Bewegung',null,
    signals.length?signals.join(' · '):'Aktuelle Symptome oder Belastung erfordern Zurückhaltung.'):
    make(day,'easy','Lockerer Lauf · 20–30 Min.',25,
    'Konservativer Vorschlag wegen der aktuellen Belastungs-/Erholungsdaten.')
  if(untilRace!==null&&untilRace<=10&&untilRace>=0){
   return [2,4,7].includes(weekday(day))&&untilRace>=3?
    make(day,'easy','Kurzer lockerer Lauf · 20–35 Min.',30,
     'Tapering: Trainingsumfang reduzieren, Intensität vermeiden; nach Wohlbefinden entscheiden.'):
    make(day,'recovery','Erholung / Mobility',null,
     'Tapering: keine versäumten Kilometer nachholen.')
  }
  if(observationLimited){
   return (capacity?.stable?runDays:[2,4,7]).includes(weekday(day))?
    make(day,'easy','Lockerer Lauf · 25–40 Min.',35,
     'Datenlage eingeschränkt: nur ruhiger, gut kontrollierbarer Lauf; Sprechtest statt starrem Pace-Ziel.'):
    make(day,'recovery','Erholung / Mobility',null,'Keine hohe Intensität ohne belastbare Verlaufssignale.')
  }
  if(choice==='skipped'&&option?.sport==='running'&&!feedbackCaution&&!trendReducing&&!trendShortening&&
   !fourWeekReview.qualityCaution&&(untilRace===null||untilRace>10)){
   return make(day,'easy','Optionaler Ersatzlauf · 30 Min. locker',30,
    option.title+' wurde abgesagt oder ausgelassen. Wenn du an diesem Tag tatsächlich Zeit hast, sind 30 Minuten locker eine mögliche Alternative. Keine verlorenen Kilometer nachholen, kein Ersatzintervall und kein zusätzlicher Termin ohne deine Freigabe.')
  }
  const weekRoadmap=roadmap.weeks.find(w=>day>=w.start&&day<=w.end)
  if(capacity?.stable&&capacity.longMinutes!==null&&runDays.includes(weekday(day))&&weekday(day)===longWeekday&&(weekRoadmap?.longRunMinutes>=45||!roadmap.hasGoal&&roadmap.weeks.length===0)&&!feedbackCaution&&!trendReducing&&!trendShortening&&!fourWeekReview.qualityCaution){
   const minutes=Math.min(capacity.longMinutes,weekRoadmap?.longRunMinutes??150,150)
   const loop=confirmedLoop(goal,input.life?.goalStrategy)
   return make(day,'long',(loop!==null&&['specific','peak'].includes(weekRoadmap?.phase)?'Rundenrhythmus / Versorgung':Number(goal?.distance_km)>=42?'Zeit auf den Beinen':'Langer lockerer Lauf')+' · '+minutes+' Min.',minutes,'Aus belegten, vertragenen längeren Läufen; kein neuer Extremumfang. '+(weekRoadmap?.keyStimulus||'Lockere Ausdauer; nach Wohlbefinden entscheiden.'))
  }
  if((!capacity?.stable||capacity.longMinutes===null)&&runDays.includes(weekday(day))&&weekday(day)===7&&valid(nowKm)&&nowKm>=25)
   return make(day,'long','Langer lockerer Lauf · 60–75 Min.',65,
    'Ausdauerreiz bei stabilem Verlauf; nur wenn du dich gut fühlst, keine Nachholung versäumter Kilometer.')
  if(runDays.includes(weekday(day)))
   return make(day,'easy',capacity?.easyMinutes?'Lockerer Lauf · '+capacity.easyMinutes+' Min.':'Lockerer Lauf · 35–50 Min.',capacity?.easyMinutes||40,
    'Aerober Grundlagenreiz; Sprechtest und Herzfrequenz wichtiger als Pace.')
  if(weekday(day)===5&&!input.life?.trainingRhythm)return make(day,'mobility','Stabi / Mobility · 20 Min.',20,
   'Leichte Kräftigung und Beweglichkeit; keine zusätzliche harte Einheit.','strength')
  return make(day,'recovery','Erholung / freier Tag',null,
   'Abstand zwischen Belastungen erhalten, optionale Vereinstrainings bleiben freiwillig.')
 }).map(item=>{
  // A saved attendance choice is a calendar fact, not medical clearance.
  // Keep health/race advice separate, and do not propose a duplicate workout.
  const linked=resolveTrackPlanLink({date:item.date,plans,options,choices,archive:input.life?.workoutArchive})
  const group=options.find(o=>o.enabled&&o.weekday===weekday(item.date)&&o.code!==linked?.code&&
   choices.some(c=>c.training_date===item.date&&c.option_code===o.code&&c.choice==='selected'))
  if(!group||item.date<today||item.kind==='race')return linked&&item.kind==='existing'?{...item,reason:'Gespeichertes Track-Workout · '+linked.startTime+' Uhr · '+linked.location+'. '+item.reason}:item
  const daysAfter=recoveryRaceDate?Math.round((Date.parse(item.date+'T12:00:00Z')-
   Date.parse(recoveryRaceDate+'T12:00:00Z'))/ONE_DAY):null
  const recovering=raceReturn.status!=='routine'&&daysAfter!==null&&daysAfter>0&&(daysAfter<=14||raceReturn.active&&daysAfter<=21)
  const hardSafety=['illness','blocked'].includes(item.kind)
  const hardLoadDay=crossDay(item.date)
  const softLoadDay=!hardLoadDay&&crossCautionDay(item.date)
  const cautionDay=returnProtected||hardLoadDay||caution||feedbackCaution||trendReducing||trendShortening||observationLimited||
   returning||postIllness||fourWeekReview.qualityCaution
  const restAdvice=item.kind==='recovery'||(recovering&&item.kind==='mobility')||hardSafety||item.kind==='completed'||
   (item.kind==='existing')||((recovering||cautionDay)&&group.sport==='football')
  const advice=restAdvice?'skip':recovering||cautionDay||softLoadDay||['easy','return_easy'].includes(item.kind)?
   'easy':'review'
  const isFootball=group.sport==='football'||/fußball|football/i.test(group.title)
  const track=/track|intervall|bahn/i.test(group.title)
  const event= recovering?' '+daysAfter+' Tage nach '+(recoveryGoal?.race_name||'dem Wettkampf')+'.':''
  const stop=' Bei zunehmenden Schmerzen, verändertem Laufstil, Schwindel oder ungewöhnlicher Erschöpfung sofort abbrechen. Bei Brustschmerz oder ungewöhnlicher Atemnot medizinische Hilfe holen.'
  let guidance
  if(hardSafety)guidance='Zusage bleibt sichtbar, aber heute nicht teilnehmen. '+item.reason
  else if(item.kind==='completed')guidance='Du hast bereits trainiert. Keine weitere Einheit nachholen; die Zusage ist kein Nachweis der Teilnahme.'
  else if(item.kind==='existing')guidance='Es gibt zusätzlich einen gespeicherten Trainingsplan. Keine Doppelbelastung; bestehenden Termin und Teilnahme prüfen. '+item.reason
  else if(advice==='skip')guidance='Teilnahme zugesagt.'+event+' Der Coach rät heute von der Laufeinheit bzw. dem Training ab: '+item.reason+
   (isFootball?' Keine Sprints oder Zweikämpfe.':' Falls du trotzdem zur Gruppe gehst: lieber nur begleiten oder bei Beschwerdefreiheit spazieren, statt den gesamten Lauf mitzulaufen.')+stop
  else if(advice==='easy')guidance='Teilnahme zugesagt.'+event+' '+item.reason+
   (isFootball?' Keine intensive Teilnahme; lieber auslassen.':
    ' Wenn du teilnimmst: nur symptomfrei, sehr locker im Sprechtempo, höchstens '+Math.min(item.minutes||20,30)+' Minuten; keine Intervalle, kein Mitziehen mit der Gruppe, bei Bedarf frühzeitig umdrehen.')+stop
  else guidance='Teilnahme zugesagt. '+(isFootball?
   'Fußball ist eine intensive Belastungsoption. Keine zusätzliche harte Laufeinheit.':
   track?'Bahntraining zählt als mögliche Qualitätseinheit. Intensität vor Ort prüfen und bei Müdigkeit locker bleiben oder auslassen.':
   'Als lockeren Grundlagenlauf im Sprechtempo gestalten, nicht das Tempo der Gruppe erzwingen.')+stop
  const selectedGroup={code:String(group.code),title:String(group.title),startTime:typeof group.start_time==='string'?group.start_time.slice(0,5):null,
   location:typeof group.location_label==='string'?group.location_label:null,advice,reason:guidance}
  return {...item,approvable:false,reason:guidance,selectedGroup}
 }).map(item=>{
  // The coach decision is metadata, never a replacement for the original
  // training/rest/travel recommendation shown in both Coach and Calendar.
  const choice=dayDecisions.find(x=>x.date===item.date)?.choice
  if(!['accepted','declined'].includes(choice)||
    ['race','illness','blocked','existing','completed'].includes(item.kind))return item
  return {...item,decision:choice,approvable:false}
 }).map(item=>{
  // Only future suggestions change. Never overwrite calendar, race, illness or decisions.
  if(item.selectedGroup||item.decision||!['easy','long','return_easy'].includes(item.kind)||
    item.date<today||item.date>coachAddDays(today,6))return item
  if(trendReducing)return {...item,kind:'recovery',title:'Nach Feedback: Erholung priorisieren',
   minutes:null,approvable:false,
   reason:'Deine letzten '+feedbackTrend.count14+' Rückmeldungen: '+
    feedbackTrend.summary+' '+feedbackTrend.suggestion+
    ' Kein vorhandener Kalendereintrag wird geändert.'}
  if(trendShortening){
   const shorter=item.kind==='long'?Math.min(item.minutes||45,45):
    Math.min(item.minutes||25,25)
   return {...item,kind:'easy',title:'Weniger Umfang · '+shorter+' Min. locker',
    minutes:shorter,approvable:true,
    reason:'Nach deinen letzten '+feedbackTrend.count14+
     ' Rückmeldungen empfiehlt der Coach einen kürzeren, lockeren Lauf. '+
     'Statt '+item.minutes+' Minuten jetzt '+shorter+' Minuten. '+
     'Nur ein Vorschlag – Freigabe bleibt bei dir.'}
  }
  return item
 }).map((item,_,all)=>{
  // One evidence-based adjustment at most, to a still-open suggestion only.
  // Race taper, illness, recovery, saved plans and athlete choices take priority.
  if(!allowWeekAdjustment||item.decision||!item.approvable||
   !['easy','long'].includes(item.kind)||item.date<today||
   item.date>coachAddDays(today,6))return item
  const eligible=all.find(d=>d.date>=today&&d.date<=coachAddDays(today,6)&&
   d.approvable&&!d.decision&&['easy','long'].includes(d.kind))
  if(eligible!==item)return item
  const revised=Math.max(15,Math.round((item.minutes*.8)/5)*5)
  if(revised>=item.minutes)return item
  return {...item,kind:'easy',minutes:revised,
   title:'Wochenrückblick · '+revised+' Min. locker',
   reason:'Plan-Ist-Abgleich der letzten abgeschlossenen Woche: '+
    completedWeek.overlongCount+' zeitlich plausibel zugeordnete Coach-Läufe '+
    'dauerten deutlich länger als geplant. Deshalb diesen noch offenen Lauf von '+
    item.minutes+' auf '+revised+' Minuten verkürzen. Nur Vorschlag; '+
    'kein bestehender Kalendertermin und keine Garmin-Daten wurden geändert.'}
 })
 const weekAdjusted=items.some(d=>d.title.startsWith('Wochenrückblick · '))
 const athleteContext={today,boards:input.boards,plans,options,choices}
 const initialPersonalDays=applyAthleteLimits(items,athlete,athleteContext)
 const adapted=applyRecentCoachImpact(initialPersonalDays,recentImpact,{today,raceDate:classicRaceDate,ill,returning,postIllness,protectedPhase:returnProtected||structuredCaution||upcomingPrep,otherAdjustment:weekAdjusted})
 if(adapted.impact.latest)flags.push('Letzte passende Coach-Einheit: '+
  adapted.impact.evidence+' '+adapted.impact.reason+' '+adapted.impact.message)
 const volume=analyzeAdaptiveVolume({today,history:fourWeekReview,goal,athlete,
  ill,returning,postIllness,symptoms:!!input.symptoms,caution:caution||globalCrossProtection||returnProtected,feedbackCaution,
  trendReducing,trendShortening,observationLimited,
  recentImpactEffect:weekAdjusted?'shortened':adapted.impact.effect})
 // A completed race is not a mandate for further progression. Keep reductions and
 // all race/health guards, but never add volume while waiting for a new goal or holding fitness.
 const archivedLearning=analyzeArchivedWeeks({today,boards:input.boards,revisions:input.life?.weekRevisions})
 const guardedVolume=archivedLearning.caution&&volume.status==='progress'?{...volume,status:'maintain',changeMinutes:0,title:'Wochenhistorie: Umfang halten',reason:archivedLearning.summary}:volume
 const profileMaintain=athlete&&athlete.goal==='fitness'&&trainingGoalMode.mode!=='race'
 const effectiveVolume=(profileMaintain||prep.mode!=='classic'||trainingGoalMode.mode!=='race'&&raceDate)&&guardedVolume.status==='progress'?
  {...volume,status:'maintain',title:'Trainingsniveau beibehalten',changeMinutes:0,
   reason:profileMaintain?'Dein Ziel ist Fitness erhalten. Keine automatische Umfangssteigerung.':trainingGoalMode.mode==='maintenance'?'Fit halten · '+trainingGoalMode.weeklyKm+' km/Woche als Richtwert. Keine automatische Umfangssteigerung.':'Wettkampf vorbei. Erst neues Ziel oder Trainingsniveau wählen.'}:guardedVolume
 const volumeStep=returnProtected||structuredCaution||upcomingPrep||weekAdjusted||adapted.impact.effect==='shortened'?{days:adapted.days,appliedDate:null}:applyAdaptiveVolume(adapted.days,effectiveVolume,{today})
 if(volumeStep.appliedDate)flags.push('Adaptive Umfangssteuerung ('+
  volumeStep.appliedDate+'): '+volume.reason)
 // A workout-type signal can only refine an open suggestion in normal
 // training. Protect the entire preview if it overlaps taper or recovery,
 // including a recent archived race even when a new goal is active.
 const recentRaceOffset=recoveryRaceDate?Math.round((Date.parse(recoveryRaceDate+'T12:00:00Z')-
  Date.parse(today+'T12:00:00Z'))/ONE_DAY):null
 const postRaceProtected=recentRaceStillProtects(recentRaceOffset,raceReturn)
 const typeCaution= fourWeekReview.lowIntensityCautionKinds.length>0
 const toleranceStep=applyWorkoutToleranceGuidance(volumeStep.days,fourWeekReview,{
  today,protectedPhase:returnProtected||ill||returning||postIllness||!!input.symptoms||caution||
   feedbackCaution||trendReducing||trendShortening||observationLimited||
   (prep.mode==='classic'&&raceOffset!==null&&raceOffset>=0&&raceOffset<=16)||upcomingPrep||postRaceProtected,
  otherAdjustment:allowWeekAdjustment||adapted.impact.effect==='shortened'||!!volumeStep.appliedDate
 })
 if(toleranceStep.appliedDate)flags.push('Coach-Lernschleife ('+
  toleranceStep.appliedDate+'): '+toleranceStep.message)
 else if(typeCaution)flags.push('Coach-Lernschleife: Wiederholt hohe Belastung bei geplanten lockeren oder langen Läufen; keine zusätzliche Umfangssteigerung.')
 const learned=applyArchivedWeekLearning(toleranceStep.days,archivedLearning,{today,protectedPhase:returnProtected||ill||returning||postIllness||!!input.symptoms||caution||feedbackCaution||trendReducing||trendShortening||observationLimited||globalCrossProtection||(prep.mode==='classic'&&raceOffset!==null&&raceOffset>=0&&raceOffset<=21)||upcomingPrep||postRaceProtected,otherAdjustment:allowWeekAdjustment||adapted.impact.effect==='shortened'||!!volumeStep.appliedDate||!!toleranceStep.appliedDate})
 if(archivedLearning.caution)flags.push(archivedLearning.summary+(learned.appliedDate?' Nächster offener Lauf am '+learned.appliedDate+' um fünf Minuten verkürzt.':''))
 const personalDays=applyAthleteLimits(learned.days,athlete,athleteContext)
 const polarized=applyPolarizedGuidance(personalDays,{
  today,raceDate:classicRaceDate,ill,returning,postIllness,caution,
  feedbackCaution,trendReducing,observationLimited,
  qualityLocked:archivedLearning.caution||garminPerception.qualityCaution||fourWeekReview.qualityCaution||typeCaution||globalCrossProtection||returnProtected||!athleteQualityAllowed(athlete)||postRaceProtected||upcomingPrep,
  boards:input.boards,feedback:life.post_workout_feedback
 })
 const goalProfile=buildGoalProfile({today,goal:input.goal,route:input.goalRoute})
 const supplementInput={today,profile:goalProfile,days:polarized.days,boards:input.boards,equipment:input.life?.equipmentProfile,
  protectedPhase:returnProtected||archivedLearning.caution||globalCrossProtection||ill||returning||postIllness||!!input.symptoms||caution||feedbackCaution||trendReducing||trendShortening||observationLimited||allowWeekAdjustment||adapted.impact.effect==='shortened'||fourWeekReview.qualityCaution||typeCaution||postRaceProtected||(prep.mode==='classic'&&raceOffset!==null&&raceOffset>=0&&raceOffset<=10)||upcomingPrep,qualityDay:polarized.qualityDay}
 const raceDates=[raceDate,recoveryRaceDate,...history.map(g=>g.race_date),...others.filter(g=>g.race_date>=today).map(g=>g.race_date)].filter(Boolean)
 const budgetFor=(weekDays,date)=>buildWeeklyBudget({today,start:coachMonday(date),days:weekDays,boards:input.boards,plans,roadmap:roadmap.weeks,protectedPhase:supplementInput.protectedPhase||globalCrossProtection,raceDates,rhythm:input.life?.trainingRhythm})
 // A fresh positive self-report can reopen a conservative complementary
 // preference without bypassing the separate, evidence-based running return.
 // Only the current day is eligible; missing morning evidence and every
 // independent recovery, taper, symptom or load guard retain precedence.
 const freshRaceReadiness=!!raceCheck&&checkAge!==null&&checkAge>=0&&checkAge<=1&&raceCheck.warning===false&&
  Number.isFinite(raceCheck.fatigue)&&raceCheck.fatigue>=0&&raceCheck.fatigue<=2&&
  Number.isFinite(raceCheck.soreness)&&raceCheck.soreness>=0&&raceCheck.soreness<=2
 const raceSupplementDate=raceReturn.active&&recentRaceOffset!==null&&recentRaceOffset<=-7&&recentRaceOffset>=-21&&
  freshRaceReadiness&&autoRaceRecovery.status==='matched'&&!autoRaceRecovery.recoveryCaution&&
  !personalRecovery&&!ill&&!returning&&!postIllness&&!input.symptoms&&!caution&&!hardCross&&!feedbackCaution&&
  !trendReducing&&!trendShortening&&!observationLimited&&!healthRisk.missingMorning.length&&healthRisk.mainCount===0&&
  !archivedLearning.caution&&!allowWeekAdjustment&&adapted.impact.effect!=='shortened'&&!fourWeekReview.qualityCaution&&!typeCaution&&
  !((prep.mode==='classic'&&raceOffset!==null&&raceOffset>=0&&raceOffset<=10)||upcomingPrep)?today:null
 const rhythmProposed=applyTrainingRhythm(polarized.days,input.life?.trainingRhythm,{today,protectedPhase:supplementInput.protectedPhase||globalCrossProtection,qualityDay:polarized.qualityDay,evidence:crossEvidence.rows,equipment:input.life?.equipmentProfile,options,choices,recoveryMovementDate:raceSupplementDate})
 const rhythmProtected=protectRhythmReplacements(polarized.days,rhythmProposed,budgetFor)
 const crossProposed=applyAthleteCrossPreferences(rhythmProtected,athlete,{today,protectedPhase:supplementInput.protectedPhase||globalCrossProtection,equipment:input.life?.equipmentProfile,rhythm:input.life?.trainingRhythm,evidence:crossEvidence.rows,qualityDay:polarized.qualityDay})
 const rhythmAdjusted=applyAthleteLimits(crossProposed,athlete,athleteContext)
 const historicalVolume=trainingIntelligence({today,boards:input.boards??[]})
 const volumeReference=historicalVolume?.weeks.at(-1)?.km!==null?historicalVolume?.weeks.slice(-5,-1).map(w=>w.km)??null:null
 const allocation=allocateWeeklyRunning(rhythmAdjusted,budgetFor,{today,referenceWeeks:volumeReference,protectedPhase:supplementInput.protectedPhase||globalCrossProtection,volumeStatus:effectiveVolume.status,maxMinutes:athlete?athleteSessionCap(athlete):60,alreadyAdjusted:weekAdjusted||adapted.impact.effect==='shortened'||!!volumeStep.appliedDate||!!toleranceStep.appliedDate||!!learned.appliedDate})
 const clubWeeks=[...new Set([coachMonday(today),...allocation.days.map(d=>coachMonday(d.date))])].map(start=>clubQualityWeek({today,start,options,choices,days:allocation.days,boards:input.boards,plans})).filter(Boolean)
 const clubWeek=clubWeeks.find(w=>w.start===coachMonday(today))
 const standalone=clubWeek?proposeClubReplacement(allocation.days,{today,week:clubWeek,boards:input.boards,plans,archive:input.life?.workoutArchive,roadmap:roadmap.weeks,budget:budgetFor(allocation.days,today),protectedPhase:supplementInput.protectedPhase||globalCrossProtection||!!volumeStep.appliedDate||!!toleranceStep.appliedDate||allocation.changes.length>0,volumeStatus:effectiveVolume.status}):proposeStandaloneQuality(allocation.days,{today,boards:input.boards,plans,roadmap:roadmap.weeks,budget:budgetFor(allocation.days,today),polarized,protectedPhase:supplementInput.protectedPhase||globalCrossProtection||!!volumeStep.appliedDate||!!toleranceStep.appliedDate||allocation.changes.length>0,volumeStatus:effectiveVolume.status})
 const finalPersonalDays=applyAthleteLimits(standalone.days,athlete,athleteContext)
 const proposedQualityDate=standalone.date||polarized.qualityDay
 const candidateDate=!athlete||finalPersonalDays.some(d=>d.date===proposedQualityDate&&d.kind!=='recovery')?proposedQualityDate:null
 const actualStandaloneDate=athlete?(finalPersonalDays.some(d=>d.date===standalone.date&&d.kind==='intervals')?standalone.date:null):standalone.date
 const qualityDays=clubWeek?applyClubQuality(finalPersonalDays,{today,weeks:clubWeeks,roadmap:roadmap.weeks,protectedPhase:supplementInput.protectedPhase||globalCrossProtection,boards:input.boards}):protectQualitySlots(finalPersonalDays,plans,roadmap.weeks,{today,qualityDay:candidateDate})
 const qualitySuppressed=qualityDays.some(d=>d.date===candidateDate&&d.qualitySlotBlocked)
 const effectiveQualityDay=clubWeek?(actualStandaloneDate||qualityDays.find(d=>d.date>=today&&d.clubQualitySlot&&d.qualityIntent&&!d.qualityBlocked)?.date||null):qualitySuppressed?null:candidateDate
 const methodMessage=clubWeek?(actualStandaloneDate?'Beide ORC-Track-Termine entfallen: Ersatzqualität zur Freigabe.':clubWeek.bothSkipped?'Beide ORC-Track-Termine entfallen. Aktuell kein sicherer Ersatzslot belegt.':'ORC Track Dienstag und Samstag als reguläre Qualitätsreize berücksichtigen; keine zusätzlichen Intervalle bei offenen oder bestätigten Terminen.'):qualitySuppressed?'Kein weiterer harter Reiz: vorhandene Qualitätseinheit oder Wochenphase hat Vorrang.':actualStandaloneDate?'Kontrollierte Einzelintervalle statt eines lockeren Laufs; Freigabe erforderlich.':polarized.message
 flags.push('Trainingsmethode: polarisiert (überwiegend locker; harte Reize gezielt, keine starre Quote). '+methodMessage)
 const rhythmDaysBeforeAvailability=qualityDays.map(day=>{
  if(day.date<today||day.clubQualitySlot)return day
  const saved=plans.filter(p=>p.training_date===day.date)
  const intent=day.kind==='existing'&&saved.length===1?savedQualityIntent(saved[0]):qualityIntent(day,{qualityDay:polarized.qualityDay,protectedPhase:day.qualitySlotBlocked||supplementInput.protectedPhase||globalCrossProtection||polarized.status==='protected'||(!clubWeek&&polarized.status==='recover')})
  return intent?{...day,qualityIntent:intent,qualityBlocked:day.kind==='existing'&&(supplementInput.protectedPhase||globalCrossProtection||polarized.status==='protected'||polarized.status==='recover')}:day
 })
 const flexible=applyFlexibleWeeks(rhythmDaysBeforeAvailability,{today,weeks:(Array.isArray(input.life?.flexibleWeeks)?input.life.flexibleWeeks:[]).flatMap(r=>r?.week?[r.week]:[]),budgetFor})
 const intentEligible=d=>{
  const intent=taperIntentFor(d.date)
  return d.kind==='recovery'&&intent?.minutes!=null&&d.date>today&&dataReady&&!!capacity?.ready&&
   (d.availabilityMaxMinutes==null||intent.minutes<=d.availabilityMaxMinutes)&&raceReturn.active&&
   autoRaceRecovery.shortParticipation===true&&!purposeFeedback.findings.some(f=>f.date>=today)&&
   !d.selectedGroup&&!d.decision&&!ill&&!returning&&!input.symptoms&&!raceCheck?.warning
 }
 // Check the *hypothetical* future rhythm against the same athlete cap.
 // Keep it separate from the executable decisions used for saving/export.
 const previewDays=applyAthleteLimits(flexible.days.map(d=>intentEligible(d)?
  {...d,kind:'easy',sport:'running',minutes:taperIntentFor(d.date).minutes,approvable:true}:d),athlete,athleteContext)
 const rhythmDays=flexible.days.map(d=>{
  const intent=taperIntentFor(d.date)
  if(!intent||d.date<today||['illness','blocked','completed','existing','race'].includes(d.kind)||d.decision||d.selectedGroup||raceCheck?.warning||ill||returning||input.symptoms)return d
  const candidate=previewDays.find(p=>p.date===d.date)
  const conditional=intentEligible(d)&&candidate?.kind==='easy'&&candidate.approvable===true
  return {...d,taperIntent:{...intent,minutes:conditional?candidate.minutes:intent.minutes,conditional}}
 })
 const availabilityQualityBlocked=effectiveQualityDay&&rhythmDays.some(d=>d.date===effectiveQualityDay&&d.availabilityMaxMinutes!=null&&(d.kind==='recovery'||d.qualityBlocked&&!d.decision))
 const allowedByAvailability=a=>{const d=rhythmDays.find(x=>x.date===a.date);return !d||d.availabilityMaxMinutes==null||a.minutes<=d.availabilityMaxMinutes}
 for(const s of flexible.summaries)flags.push('Flexible Woche '+s.weekStart+': '+s.note)
 const weeklyBudgets=[...new Set([coachMonday(today),...rhythmDays.map(d=>coachMonday(d.date))])].map(start=>{const b=budgetFor(rhythmDays,start),w=clubWeeks.find(x=>x.start===start);if(!b||!w)return b;const active=d=>d>=today&&d>=w.start&&d<=w.end&&!w.actualDates.includes(d);const planned=new Set([...plans.filter(p=>active(p.training_date)&&savedQualityIntent(p)==='planned').map(p=>p.training_date),...rhythmDays.filter(d=>active(d.date)&&d.qualityIntent==='planned').map(d=>d.date)]);const candidates=new Set([...plans.filter(p=>active(p.training_date)&&savedQualityIntent(p)==='candidate').map(p=>p.training_date),...rhythmDays.filter(d=>active(d.date)&&d.qualityIntent==='candidate'&&!d.qualityBlocked).map(d=>d.date)]);return {...b,qualityActual:w.actual,qualityPlanned:planned.size,qualityCandidates:candidates.size,trackSlots:w.slots}})
 const unfilteredAlternatives=buildDailyTrainingAlternatives({...supplementInput,days:rhythmDays,athleteProfile:athlete}).filter(a=>(!athlete||athleteAllowsSport(athlete,a.kind)&&a.minutes<=athlete.sessionMinutes)&&allowedByAvailability(a))
 const alternatives=unfilteredAlternatives.flatMap(a=>{
  const original=rhythmDays.find(d=>d.date===a.date)
  // Non-running replacements do not remove any forecast running kilometers.
  if(original&&['rowing','cycling','mobility','gym'].includes(original.kind))return [a]
  const impact=replacementImpact(budgetFor(rhythmDays,a.date),a.date)
  return impact.allowed?[{...a,reason:a.reason+' '+impact.reason}]:[]
 })
 const proposedSupplement=buildGoalSupplement({...supplementInput,days:rhythmDays})
 const rawSupplement=proposedSupplement.suggestion&&(!allowedByAvailability(proposedSupplement.suggestion)||athlete&&(!athleteAllowsSport(athlete,proposedSupplement.suggestion.kind)||proposedSupplement.suggestion.minutes>athlete.sessionMinutes))?{...proposedSupplement,suggestion:null,reason:'Persönlicher Trainingsrahmen hat Vorrang.'}:proposedSupplement
 const supplement=rawSupplement.suggestion?.mode==='alternative'&&!alternatives.some(a=>a.date===rawSupplement.suggestion.date)?{...rawSupplement,suggestion:null,reason:'Laufspezifischer Wochenumfang hat Vorrang.'}:rawSupplement
 const currentBudget=weeklyBudgets.find(w=>w?.current)
 if(currentBudget?.target)flags.push('Laufumfang dieser ISO-Woche: Richtwert '+currentBudget.target.low+'–'+currentBudget.target.high+' km; '+(currentBudget.forecastKm===null?'Prognose noch offen.':currentBudget.forecastKm+' km aus bekannten Messungen und Vorschlägen. Keine fehlenden Kilometer nachholen.'))
 if(athlete)flags.push('Dein Trainingsrahmen: bis zu '+athlete.daysPerWeek+' Trainingstage pro Woche, '+athlete.sessionMinutes+' Minuten je Einheit; persönliche Sportarten und Wunschtage. Bestehende Zusagen bleiben erhalten.')
 if(allocation.changes.length)flags.push('Wochenplanung: '+allocation.changes.map(c=>c.date+' '+c.from+' → '+c.to+' Min.').join('; ')+' · nur offene Vorschläge.')
 return {today,days:rhythmDays,signals,flags,recoveryEvidence:{version:1,date:today,latestDay:healthRisk.latest?.metric_date||null,missingMorning:healthRisk.missingMorning,limited:observationLimited,objective:healthRisk.evidence},goalProfile,supplement,alternatives,weeklyBudgets,flexibleWeeks:flexible.summaries,weeklyAllocation:allocation.changes,archivedLearning:{...archivedLearning,appliedDate:learned.appliedDate},
  trainingMethod:{id:'polarized',qualityDay:availabilityQualityBlocked?null:effectiveQualityDay,
   status:availabilityQualityBlocked?'protected':clubWeek?(actualStandaloneDate?'optional-hard':supplementInput.protectedPhase||globalCrossProtection?'protected':effectiveQualityDay?'optional-hard':'easy-first'):qualitySuppressed?'protected':actualStandaloneDate?'optional-hard':polarized.status,plannedEasy:polarized.easyCount,
   message:availabilityQualityBlocked?'Zeitfenster reicht nicht für den Qualitätsvorschlag. Kein zusätzlicher Ersatzreiz.':methodMessage},
  attention:returnProtected||ill||returning||postIllness||!!input.symptoms||hardCross||caution||feedbackCaution||trendReducing||trendShortening||allowWeekAdjustment||
  adapted.impact.effect==='shortened'||fourWeekReview.qualityCaution||typeCaution||observationLimited,
  attentionText:ill||input.symptoms?'Krank-Modus aktiv: Trainingsvorschläge sind gesperrt, bis du deine Genesung meldest.':
   returning?'Wiedereinstieg aktiv: erste Läufe und deine Folgetag-Rückmeldungen haben Vorrang. Keine automatische Freigabe.':
   postIllness?'Nach dem Wiedereinstieg Belastung weiter schrittweise aufbauen; keine Nachholeinheiten.':
   sustainedRecovery?longRecovery.summary+' Keine neue Intensität oder Umfangssteigerung. '+(severeRecovery?'Anhaltende unerklärliche Veränderungen ärztlich abklären. ':'')+'Bestehende Termine bleiben erhalten.':
   hardCross?crossLoad.description+'. Der unmittelbar betroffene Qualitätsreiz wird geschützt; die restliche Woche bleibt von aktuellen Erholungsdaten und dem Laufplan abhängig. Bestehende Termine werden nicht automatisch verändert.':
    purposeCaution?(purposeFeedback.latest.kind==='intervals'?purposeFeedback.latest.reason:'Der letzte lockere Auftrag war zu intensiv.')+' Die nächsten Tage werden konservativ geplant, keine zusätzliche Intensität. Freigegebene Termine bitte prüfen.':
   feedbackCaution?(garminPerception.qualityCaution?
    'Garmin-Bewertungen zeigen zuletzt hohe Belastung oder schwaches Gefühl. '+
    'Weitere Intensität erst nach Erholung, keine zusätzliche Eingabe notwendig.':
    'Deine bisherige Rückmeldung spricht für mehr Ruhe. Die nächsten Tage werden vorsichtiger geplant.'):
   trendReducing||trendShortening?'Dein Feedback aus mehreren Einheiten spricht für weniger Belastung. Vorschläge angepasst, nicht im Kalender geändert.':
   personalRecovery?personalRecovery.reason:
   raceReturn.active?raceReturn.reason:
   toleranceStep.appliedDate?'Garmin-Bewertungen zeigen über mehrere Wochen hohe Belastung bei diesem geplanten Trainingstyp. Deshalb einen kürzeren nächsten offenen Lauf vorschlagen. Deine Freigabe bleibt erforderlich.':
   fourWeekReview.qualityCaution?'Über mehrere Wochen zeigt Garmin wiederholt harte Eigenbewertungen. Keine zusätzliche harte Bahnoption; vorhandene Einträge bleiben unverändert.':
   adapted.impact.effect==='shortened'?'Die letzte Garmin-Bewertung und die Plan-Ist-Abweichung sprechen zusammen für einen kürzeren nächsten offenen Vorschlag. Bitte prüfen und freigeben.':
   allowWeekAdjustment?'Dein Plan-Ist-Abgleich der letzten Woche spricht für einen kürzeren lockeren Lauf. Bitte selbst prüfen und freigeben.':
   observationLimited?'Datenlage ist eingeschränkt. Nur konservative Vorschläge. '+(healthRisk.missingMorning.length?'Heutige Messwerte fehlen: '+healthRisk.missingMorning.map(k=>({hrv_ms:'HRV',sleep_seconds:'Schlaf',resting_heart_rate:'Ruhepuls'})[k]).join(', ')+'. ':''):
   caution?healthRisk.evidence.map(e=>e.text).join(' ')||'Gemeldete Beschwerden oder Belastung erfordern Zurückhaltung.':
   'Vorschläge sind eine Planungshilfe, keine medizinische Freigabe.',
  basedOnActual:true,source:'Garmin & bestehender Kalender',raceDate,returning,ill,postIllness,concern,acknowledgedRuns:acknowledged.length,
  recoveryRaceDate,checkedRecently,reportedExhaustion,
  latestWorkoutFeedback:workoutFeedback?.activityId||null,
  garminPerception,purposeFeedback,
  completedWeek,
  fourWeekReview,
  autoRaceRecovery:raceReturn.status==='routine'?{...autoRaceRecovery,title:'Trainingsroutine wieder aufgenommen',next:raceReturn.reason,signals:autoRaceRecovery.signals.filter(s=>s!=='Wettkampf in Garmin als sehr anstrengend bewertet'&&s!=='Garmin-Gefühl nach dem Wettkampf schwach'),recoveryCaution:autoRaceRecovery.signals.some(s=>s!=='Wettkampf in Garmin als sehr anstrengend bewertet'&&s!=='Garmin-Gefühl nach dem Wettkampf schwach')}:autoRaceRecovery,raceReturn,personalRecovery,
  nextImpact:adapted.impact,
  trainingGoalMode,
  adaptiveVolume:{...effectiveVolume,appliedDate:volumeStep.appliedDate},
  feedbackTrend:{level:feedbackTrend.level,kind:feedbackTrend.kind,
   count14:feedbackTrend.count14,count28:feedbackTrend.count28}}
}
