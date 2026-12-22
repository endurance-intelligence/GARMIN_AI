import {deriveCoachCapacity,isolatedDailyCaution,stableCycleSlot,goalStimulus} from './coachPeriodization.mjs'
import {preparationProfile,recommendPreparation,routineParticipation} from './goalPreparation.mjs'
import {planningAthleteProfile,athleteAllowsSport,athleteRunDays,athleteSessionCap,athleteQualityAllowed} from './athleteProfile.mjs'
import {recentStructuredFeedback} from './recentPurposeFeedback.mjs'
import {isOrcTrack} from './clubQuality.mjs'
import {trainingWeekBaseline,observedEasyPace,weekStart as coachMonday} from './weeklyTraining.mjs'
import {analyzeWorkoutFeedbackTrend} from './feedbackTrend.mjs'
import {POLARIZED_METHOD} from './polarizedTraining.mjs'
import {getTrainingGoalMode} from './trainingGoalMode.mjs'
import {recoveryRisk} from './recoveryRisk.mjs'
import {recentGoalRecovery} from './recentGoalRecovery.mjs'
import {analyzeAutoRaceRecovery,assessRaceReturn} from './raceRecoveryIntelligence.mjs'
import {personalRecoveryWindow} from './coachRecoveryDuration.mjs'

const DAY=86400000
const coachAddDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*DAY).toISOString().slice(0,10)
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
 !Number.isNaN(Date.parse(s+'T12:00:00Z'))&&
 new Date(Date.parse(s+'T12:00:00Z')).toISOString().slice(0,10)===s
const between=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/DAY)
const number=(n,lo,hi)=>typeof n==='number'&&Number.isFinite(n)&&n>=lo&&n<=hi
const round5=n=>Math.max(0,Math.round(n/5)*5)
const phaseForDays=days=>{
 if(days<0)return 'recovery'
 if(days===0)return 'race'
 if(days<=10)return 'taper'
 if(days<=21)return 'peak'
 if(days<=56)return 'specific'
 if(days<=98)return 'build'
 return 'base'
}
const phaseName={
 base:'Grundlage',build:'Aufbau',specific:'Rennspezifisch',peak:'Letzter Trainingsblock',
 taper:'Tapering',race:'Rennwoche',recovery:'Erholung',paused:'Pause'
}
const brief={
 base:'Regelmäßig locker laufen, Kraft und Beweglichkeit beibehalten.',
 build:'Umfang behutsam aufbauen, mit genug Erholung dazwischen.',
 specific:'Wettkampfähnliche Belastung und Verpflegung kontrolliert üben.',
 peak:'Letzte sinnvolle längere Reize; nicht mehr alles nachholen.',
 taper:'Training reduzieren und frisch an die Startlinie kommen.',
 race:'Dein Hauptziel steht an. Ausruhen, packen und die Anreise organisieren.',
 recovery:'Nach dem Rennen erholen. Wiedereinstieg nach deinem Befinden planen.',
 paused:'Gesundheit und Verfügbarkeit haben Vorrang.'
}
const startOfWeek=day=>coachMonday(day)
export function buildLongTermCoachPlan({today,goal,health,life,racePortfolio,history,options=[],boards,plans}){
 if(!validDate(today))throw Error('Ungültiges Coach-Datum')
 const clubSlots=Array.isArray(options)?options.filter(isOrcTrack).length:0
 const athlete=planningAthleteProfile(life?.athleteProfile)
 const target=goal?.goal||null
 const trainingMode=getTrainingGoalMode(target,today)
 const prep=preparationProfile(target)
 const otherGoals=Array.isArray(racePortfolio?.others)?racePortfolio.others:[]
 const raceDate=validDate(target?.race_date)?target.race_date:null
 const name=typeof target?.race_name==='string'?target.race_name.trim():''
 const distance=Number(target?.distance_km)
 const ultra=number(distance,42,500)
 const kind=ultra?'Ultra':number(distance,15,41.99)?'Langer Lauf':'Lauf'
 const training=health?.training||null
 const recentRecovery=recentGoalRecovery({today,racePortfolio,boards,checks:life?.context?.race_recovery_checks})
 const past=[target,...(Array.isArray(racePortfolio?.others)?racePortfolio.others:[])].filter(g=>validDate(g?.race_date)&&g.race_date<today&&Number(g.distance_km)>0&&!routineParticipation(g,boards,life?.context?.race_recovery_checks)).sort((a,b)=>b.race_date.localeCompare(a.race_date))[0]
 const returnState=assessRaceReturn({today,race:analyzeAutoRaceRecovery({today,goal:past,boards,health,life}),boards,health,life})
 // Retire only the calendar-based phase for the same race with a proven return.
 // Keep the rolling mileage exclusion independent from training readiness.
 const routineResumed=returnState.status==='routine'&&recentRecovery?.date===past?.race_date
 const pendingRecentRecovery=recentRecovery&&!routineResumed?recentRecovery:null
 const personal=personalRecoveryWindow({today,boards,health})
 const structured=recentStructuredFeedback({today,boards,plans,evidence:life?.purposeEvidence}).find(f=>f.caution)
 const currentProtection=returnState.active||!!personal||!!structured
 // Two rolling weeks can include the race itself, not a sustainable training base.
 const rollingBase=!recentRecovery&&number(training?.runKm7,5,180)&&
  !training?.truncated&&training.historyStatus==='complete'?
   Math.round((training.runKm7+
    (number(training.previousRunKm7,5,180)?training.previousRunKm7:training.runKm7))/2):null
 const raceDates=[raceDate,...(Array.isArray(racePortfolio?.others)?racePortfolio.others:[]).map(g=>g?.race_date),...(Array.isArray(life?.context?.race_recovery_checks)?life.context.race_recovery_checks:[]).map(c=>c?.raceDate)].filter(Boolean)
 const capacity=deriveCoachCapacity({today,boards:boards||[],raceDates,majorRaceDates:[target,...otherGoals].filter(g=>Number(g?.distance_km)>=42&&!routineParticipation(g,boards,life?.context?.race_recovery_checks)).map(g=>g.race_date).filter(validDate)})
 const useCapacity=capacity.ready&&!training?.truncated&&training?.historyStatus==='complete'
 const baseKm=useCapacity?capacity.baselineKm:history===undefined?rollingBase:pendingRecentRecovery||training?.truncated||training?.historyStatus!=='complete'?null:trainingWeekBaseline(history,raceDates)
 const pace=athlete?observedEasyPace(boards||[],today,raceDates):null
 const capMinutes=athlete?athleteSessionCap(athlete):null
 const capacityKm=athlete&&pace&&athleteAllowsSport(athlete,'running')?Math.floor(athleteRunDays(athlete,today,boards||[]).length*capMinutes*60/pace):null
 const referenceKm=useCapacity?capacity.currentCapKm:baseKm
 const boundedBase=athlete?(baseKm!==null&&capacityKm!==null?Math.min(referenceKm,capacityKm):null):referenceKm
 const qualityAllowed=athleteQualityAllowed(athlete)
 const feedback=analyzeWorkoutFeedbackTrend(life?.context?.post_workout_feedback,today)
 const sick=life?.context?.illness_state==='sick'
 const returning=life?.context?.illness_state==='returning'
 const blocks=Array.isArray(life?.context?.blocked_periods)?life.context.blocked_periods:[]
 // The next seven days are provisional. Do not project a current warning
 // indefinitely into future weeks or restart a rolling 3+1 cycle on each visit.
 const metrics=Array.isArray(health?.metrics)?health.metrics:[]
 const recentHrv=metrics.some(m=>validDate(m?.metric_date)&&m.metric_date>=coachAddDays(today,-2)&&m.metric_date<=today&&number(m.hrv_ms,10,250))
 const objectiveRisk=recoveryRisk({today,history:Array.isArray(health?.longRecoveryMetrics)?health.longRecoveryMetrics:metrics,training})
 const recovery=objectiveRisk.longTerm
 const sustained=recentHrv&&recovery.persistentLow
 const repeated=Array.isArray(history?.lowIntensityCautionKinds)&&history.lowIntensityCautionKinds.length>0
 const isolated=useCapacity&&capacity.stable&&isolatedDailyCaution(objectiveRisk)
 const adaptive=sustained||repeated||objectiveRisk.restrict&&!isolated
 const adaptiveReason=sustained?recovery.summary:repeated?'Wiederholt hohe Anstrengung bei geplanten lockeren oder langen Läufen.':'Gemeinsamer Morgencheck: aktuelle Erholungssignale sprechen gegen zusätzlichen Aufbau.'
 const adaptiveUntil=coachAddDays(today,6)
 const adaptWeek=(start,end)=>adaptive&&start<=adaptiveUntil&&end>=today
 const notes=[]
 if(target&&prep.mode!=='classic')notes.push(prep.label+': '+prep.reason+' '+recommendPreparation(target,boards,today))
 for(const event of otherGoals.filter(g=>validDate(g.race_date)&&g.race_date>=today&&g.preparation_mode))notes.push(event.race_name+' · '+preparationProfile(event,{secondary:true}).label+'. '+preparationProfile(event,{secondary:true}).reason+' '+recommendPreparation(event,boards,today))
 if(athlete)notes.push('Persönlicher Rahmen: bis zu '+athlete.daysPerWeek+' Trainingstage und '+capMinutes+' Minuten pro Einheit. Laufumfang nur aus belegter eigener Laufbasis und lockerem Tempo; kein Kilometerzwang.')
 if(athlete&&capacityKm===null)notes.push('Kein belastbarer laufbezogener Kilometerrahmen aus den gewählten Sportarten und beobachteten lockeren Läufen. Training nach Zeit und Verträglichkeit.')
 if(returnState.active)notes.push(returnState.reason+' Konkrete Wiedereinstiegs-Einheit und Folgetag prüfen; kein Wochenkilometerziel erzwingen.')
 if(personal)notes.push(personal.reason)
 if(structured)notes.push(structured.reason+' '+structured.tip)
 if(isolated)notes.push('Ein einzelnes Tages-Erholungssignal verändert die heutige Einheit, nicht deinen strategischen Trainingsblock. Keine harte oder lange Einheit aus diesem Hinweis ableiten.')
 if(useCapacity)notes.push('Trainingsbasis aus '+capacity.measuredWeeks+' gemessenen Wochen (bis zu acht abgeschlossene Wochen, ohne bekannte Rennwochen). Aktuelle Belastbarkeit begrenzt den Umfang unabhängig von der historischen Basis.')
 if(adaptive)notes.push(adaptiveReason+' Entlastung für die nächsten sieben Tage vorziehen und mit neuen Daten täglich prüfen. Kein Nachholen; spätere Wochen bleiben vorläufig.')

 if(pendingRecentRecovery)notes.push(pendingRecentRecovery.message+' Wochenumfang neu berechnen, sobald die Rennbelastung nicht mehr in den letzten zwei Laufwochen steckt.')
 if(routineResumed)notes.push('Trainingsroutine wieder aufgenommen. Für Wochenziele zählen nur ausreichend belegte Trainingswochen ohne Rennwoche; keine automatische Umfangssteigerung aus der Rennbelastung.')
 if(baseKm===null)notes.push('Für konkrete Wochenumfänge brauchen wir eine vollständige Garmin-Trainingshistorie.')
 if(sick)notes.push('Krank-/Beschwerdenmodus: bis zur Genesung kein Trainingsaufbau.')
 if(returning)notes.push('Wiedereinstieg: Belastung nur vorsichtig und nach deinem Feedback steigern.')
 if(feedback.kind==='reduce'||feedback.kind==='shorten')
  notes.push('Dein Feedback aus den letzten 14 Tagen spricht für einen vorsichtigeren Aufbau.')
 const profileBlock=!!athlete&&athlete.goal!=='race'&&(!raceDate||between(today,raceDate)<-14)
 if(trainingMode.mode==='maintenance'&&raceDate&&between(today,raceDate)<-14||profileBlock){
  const weeks=[]
  const km=trainingMode.mode==='maintenance'?trainingMode.weeklyKm:boundedBase
  const label=profileBlock&&athlete.goal==='endurance'?'Ausdauer aufbauen':'Fitness erhalten'
  for(let i=0;i<4;i++){
   const start=coachAddDays(startOfWeek(today),i*7),end=coachAddDays(start,6)
   const hold=(currentProtection&&i===0)||sick||returning||feedback.kind==='reduce'||feedback.kind==='shorten'||blocks.some(b=>b.start<=end&&b.end>=start)
   const earlyDeload=adaptWeek(start,end)&&!hold
   const deload=(useCapacity?stableCycleSlot(start,null)===3:i===3)||earlyDeload
   const reliable=boundedBase!==null&&km!==null&&!hold&&!(earlyDeload&&sustained)
   const cap=reliable?Math.min(km,boundedBase):null
   const low=cap===null?null:Math.round(cap*(deload?.7:.85)),high=cap===null?null:Math.round(cap*(deload?.85:1))
   weeks.push({index:i+1,start,end,phase:hold?'paused':'base',phaseLabel:hold?'Pause':label,
    trainingMethod:'polarized',deload,qualityOptions:qualityAllowed&&clubSlots&&reliable&&!deload?Math.min(clubSlots,athlete?1:clubSlots):0,polarization:'Überwiegend locker, reguläre ORC-Qualitätsreize nur bei ausreichender Erholung.',
    focus:hold?'Erholung hat Vorrang.':earlyDeload?adaptiveReason+' Locker bleiben; aktuelle Tagesempfehlungen haben Vorrang.':athlete?'Regelmäßige lockere Einheiten in deinen Sportarten, Stabilität und Erholung. Keine Kilometer nachholen.':'Regelmäßige lockere Läufe, Stabilität und Erholung. Keine Kilometer nachholen.',
    key:earlyDeload?'Entlastung vorziehen':profileBlock?label+' · '+athlete.daysPerWeek+' Tage als Obergrenze':'Fit halten · '+km+' km/Woche als gewünschter Richtwert',targetKm:low===null?null:{low,high},longRunMinutes:reliable&&capacity.stable&&capacity.longMinutes!==null&&!earlyDeload?Math.min(capMinutes??150,deload?round5(capacity.longMinutes*.76):capacity.longMinutes):null,strategicPhase:'base',strategicPhaseLabel:label,
    kind:label,isCurrent:i===0,isRaceWeek:false,status:hold||earlyDeload?'caution':'draft'})
  }
  return {raceName:null,raceDate:null,baselineKm:baseKm,capacity:useCapacity?capacity:null,dailyCaution:isolated,weeks,hasGoal:false,
   message:profileBlock?label+' anhand deiner persönlichen Sportarten, Zeit und gemessenen Verträglichkeit. Keine erfundenen Schwellenwerte oder Pflichtkilometer.':'Fitness erhalten bei '+km+' km/Woche als Richtwert. Coach begrenzt den Planungsrahmen auf die belegte aktuelle Laufbasis und berücksichtigt Erholung.',
   notes,period:'4 Wochen',source:'Garmin + gewähltes Trainingsniveau',trainingMethod:POLARIZED_METHOD.id}
 }
 if(!raceDate||between(today,raceDate)<-14)return {
  raceName:name||null,raceDate,baselineKm:baseKm,capacity:useCapacity?capacity:null,dailyCaution:isolated,weeks:[],hasGoal:false,
  message:'Wähle ein neues Ziel oder lege fest, auf welchem Trainingsniveau du fit bleiben möchtest.',
  notes,period:'12 Wochen',source:'Garmin + Ziel + deine Rückmeldungen',
  trainingMethod:POLARIZED_METHOD.id}
 const monday=startOfWeek(today)
 const weeks=[]
 const raceOffset=between(today,raceDate)
 for(let i=0;i<12;i++){
  const start=coachAddDays(monday,i*7)
  const end=coachAddDays(start,6)
  const toRace=between(start,raceDate)
  const fromRace=between(raceDate,start)
  const raceWeek=raceDate>=start&&raceDate<=end
  // Two protected recovery weeks after a near-term race. No invented next goal.
  if(fromRace>14||(prep.mode==='participation'&&prep.days===0&&fromRace>0))break
  let phase=raceWeek?'race':end<raceDate?(prep.mode==='classic'?phaseForDays(between(end,raceDate)):between(end,raceDate)<=prep.days?'taper':'base'):'recovery'
  // Only a whole week inside the actual taper window is a taper week.
  const taperStart=coachAddDays(raceDate,-prep.days)
  const partialTaper=phase==='taper'&&start<taperStart&&end>=taperStart
  if(partialTaper)phase=prep.mode==='classic'?'peak':'base'
  const routineWeek=raceWeek&&prep.mode==='participation'&&prep.days===0
  if(raceWeek)phase=routineWeek?'base':'race'
  const strategicPhase=phase
  const strategicPhaseLabel=phaseName[phase]
  const protectedRecovery=!!pendingRecentRecovery&&!raceWeek&&start<=pendingRecentRecovery.until&&end>=today
  if(protectedRecovery||currentProtection&&i===0&&(!raceWeek||routineWeek))phase='recovery'
  let focus=brief[phase]||brief.base
  let key=phase==='specific'?'Versorgung und Tempo für '+(name||'dein Rennen')+' testen':
   phase==='build'?'Konstanz und ruhigen Umfang aufbauen':
   phase==='peak'?'Qualität vor Quantität':
   phase==='base'?'Lockere Ausdauer und Stabi':
   phase==='race'?'Start frisch, nicht erschöpft':
   phase==='taper'?'Entlasten statt Kilometer sammeln':
   'Erholen und Körpergefühl überprüfen'
  if(protectedRecovery){focus=pendingRecentRecovery.message;key='Regeneration vor neuem Aufbau'}
  if(currentProtection&&i===0&&!raceWeek){focus=returnState.active?returnState.reason:personal?personal.reason:structured.reason;key='Erholung und Wiedereinstieg anhand echter Rückmeldungen'}
  if(ultra&&phase==='specific')
   focus='Zeit auf den Beinen, Lauf-/Gehstrategie und Verpflegung kontrolliert testen.'
  if(ultra&&phase==='peak')focus='Keine neuen Extremumfänge. Bestehende lange Einheiten gut erholen.'
  if(partialTaper&&!protectedRecovery&&!(currentProtection&&i===0)){
   key='Letzte kontrollierte Reize · dann entlasten'
   focus='Bis '+coachAddDays(taperStart,-1).slice(8)+'.'+coachAddDays(taperStart,-1).slice(5,7)+'. im verträglichen Rahmen vorbereiten; ab '+taperStart.slice(8)+'.'+taperStart.slice(5,7)+'. gezielt reduzieren. Keine versäumten Kilometer nachholen; aktuelle Tagesempfehlung hat Vorrang.'
  }
  const unavailable=blocks.some(b=>validDate(b.start)&&validDate(b.end)&&b.start<=end&&b.end>=start)
  const hold=sick||unavailable||(returning&&i<2)||((feedback.kind==='reduce')&&i<2)
  const earlyDeload=adaptWeek(start,end)&&!hold&&!['race','recovery','taper','paused'].includes(phase)
  const deload=((useCapacity?stableCycleSlot(start,raceDate)===3:slotIsRecovery(i))||earlyDeload)&&!hold&&!['race','recovery','taper','paused'].includes(phase)
  let targetKm=null,longRunMinutes=null
  // Keep the measured taper reference even when an acute recovery guard
  // withholds the actionable target. Deliberately not a workout approval.
  const taperReferenceBase=strategicPhase==='taper'&&boundedBase!==null?boundedBase*.6:null
  const strategicTargetKm=taperReferenceBase===null?null:{
   low:Math.round(taperReferenceBase*.87),high:Math.min(boundedBase,Math.round(taperReferenceBase*1.05))
  }
  if(boundedBase!==null&&!hold&&!['race','recovery'].includes(phase)){
   // A rolling 3+1-week cycle with deliberate deload. These are indicative bands,
   // not exact prescriptions and never a guaranteed safe increase.
   const group=useCapacity?0:Math.floor(i/4),slot=useCapacity?stableCycleSlot(start,raceDate):i%4
   const multiplier=useCapacity?(slot===3?.8:1):slot===3?(0.80+group*.04):
    Math.min(1.24,1+group*.055+slot*.035)
   const phaseFactor=phase==='taper'?0.60:partialTaper?((7-(between(taperStart,end)+1))*(prep.mode==='classic'?.91:1)+(between(taperStart,end)+1)*.60)/7:phase==='peak'?0.91:1
   const base=boundedBase*(prep.mode==='classic'?multiplier:Math.min(1,multiplier))*phaseFactor
   targetKm={
    low:Math.max(0,Math.round(base*.87)),
    high:Math.max(0,Math.min(useCapacity?boundedBase:Infinity,Math.round(base*1.05)))
   }
   if(phase!=='taper'){
    // Long-run time depends on the current reliable running base, never on race distance.
    const longBase=baseKm>=40?75:baseKm>=25?65:45
    longRunMinutes=round5(Math.min(110,longBase+Math.min(i,8)*4))
    if(slot===3)longRunMinutes=round5(longRunMinutes*.76)
    if(useCapacity&&capacity.longMinutes!==null){longRunMinutes=capacity.longMinutes;if(slot===3)longRunMinutes=round5(longRunMinutes*.76);if(phase==='peak')longRunMinutes=round5(longRunMinutes*.85)}
    else if(phase==='peak')longRunMinutes=Math.min(longRunMinutes,90)
    if(partialTaper)longRunMinutes=null // no long-run prescription across the taper boundary
   }else longRunMinutes=30
   if(athlete){const high=Math.min(targetKm.high,capacityKm);targetKm={low:Math.min(targetKm.low,high),high};if(longRunMinutes!==null)longRunMinutes=Math.min(longRunMinutes,capMinutes)}
  }
  if(deload){
   key='Entlastungswoche · leichter als die Wochen davor'
   focus='Weniger Umfang und Zeit für Regeneration – kein Rückschritt.'
  }
  if(earlyDeload){
   key='Entlastung vorziehen · aktuelle Belastung'
   focus=adaptiveReason+' Die nächsten sieben Tage vorsichtiger planen und täglich neu prüfen. Keine Kilometer nachholen.'
   if(sustained)targetKm=null
   else if(targetKm&&baseKm!==null){
    const high=Math.min(targetKm.high,Math.round(baseKm*.85))
    targetKm={low:Math.min(targetKm.low,Math.round(baseKm*.7),high),high}
   }
   longRunMinutes=null
  }
  if(unavailable){phase='paused';focus=brief.paused;key='Eingetragene Pause / nicht verfügbar'}
  if(sick){phase='paused';focus=brief.paused;key='Gesundheit vor Training'}
  if(returning&&i<2){phase='paused';focus='Wiedereinstieg langsam angehen; erst nach Feedback steigern.';key='Wiedereinstieg'}
  if(feedback.kind==='reduce'&&i<2&&!sick&&!unavailable&&!returning){
   phase='paused';focus='Mehrere belastende Einheiten gemeldet. Kein neuer Umfangsvorschlag.';key='Feedback zuerst prüfen'
  }
  const controlledQuality=qualityAllowed&&boundedBase!==null&&!hold&&!partialTaper&&
   !['taper','race','recovery','paused'].includes(phase)&&!deload
  const polarization=controlledQuality?(clubSlots===2?'Polarisiert: bis zu zwei reguläre ORC-Qualitätstermine, übrige Läufe locker; Fußball und Erholung mit einbeziehen. Keine Ersatzpflicht.':
   'Polarisiert: alle anderen Lauftage im Sprechtempo, maximal ein harter Intervalltag '+
   'nur bei guter Erholung und genügend lockeren Einheiten. Mittlere Intensität möglichst wenig.'):
   'Polarisiert: lockere Ausdauer und Erholung. Keine harte Einheit nur für eine 80/20-Quote.'
  weeks.push({index:i+1,start,end,phase,phaseLabel:routineWeek&&phase==='base'?'Mitlaufen · normale Trainingswoche':partialTaper&&['peak','base'].includes(phase)?'Übergang zum Tapering':phaseName[phase],deload,
   trainingMethod:'polarized',qualityOptions:controlledQuality?(athlete?1:Math.max(1,clubSlots)):0,polarization,
   focus,key,targetKm,longRunMinutes,kind,strategicPhase,strategicPhaseLabel,strategicTargetKm,keyStimulus:!hold&&!earlyDeload&&!deload?goalStimulus(target,life?.goalStrategy,phase,longRunMinutes):null,
   isCurrent:i===0,isRaceWeek:raceWeek,
   status:hold||earlyDeload?'caution':raceWeek?'race':'draft'})
  if(raceWeek)notes.push(prep.mode==='classic'?'Rennwoche: kein Kilometerziel aus dem normalen Training ableiten.':prep.reason+' Event zählt zur tatsächlichen Wochenbelastung; keine zusätzlichen Pflichtkilometer.')
 }
 if(raceOffset>=0&&raceOffset<=14)notes.push(
  'Nach dem Rennen hat Erholung Vorrang. Ein neuer Aufbau entsteht erst mit dem nächsten Ziel.')
 return {
  raceName:name||null,raceDate,baselineKm:baseKm,capacity:useCapacity?capacity:null,dailyCaution:isolated,weeks,hasGoal:true,
  message:trainingMode.mode==='race'?'Grober Fahrplan für dein Ziel. Die konkreten nächsten sieben Tage entscheidet der Coach mit dir.':
   'Der Wettkampf liegt zurück. Die aktuelle Vorschau dient nur der Regeneration. '+(trainingMode.mode==='maintenance'?'Danach gilt dein gewähltes Trainingsniveau.':'Wähle ein neues Ziel oder fit halten.'),
  notes:[...new Set(notes)],period:'Bis zu 12 Wochen',
  source:'Garmin + Hauptziel + deine Rückmeldungen',
  trainingMethod:POLARIZED_METHOD.id
 }
}
function slotIsRecovery(index){return index%4===3}
