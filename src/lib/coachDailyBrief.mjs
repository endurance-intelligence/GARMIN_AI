/**
 * Read-only daily executive brief of the EXACT Coach plan already used by
 * CoachSevenDay and Calendar. No new fitness/readiness score, recommendations
 * or simulated Garmin measurements.
 */
import {healthGapNote} from './healthGap.mjs'
const DAY=86400000
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T12:00:00Z'))&&
 new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x
const age=(from,to)=>validDate(from)&&validDate(to)?
 Math.round((Date.parse(to+'T12:00:00Z')-Date.parse(from+'T12:00:00Z'))/DAY):null
const tidy=(s,max=450)=>typeof s==='string'?s.replace(/[\u0000-\u001F\u007F]/g,' ')
 .replace(/\s+/g,' ').trim().slice(0,max):''

const messages={
 illness:['TRAININGSPAUSE','Beschwerden haben Vorrang.',
  'Pause beibehalten. Heute nicht trainieren; Beschwerden bei Bedarf aktualisieren.'],
 blocked:['NICHT VERFÜGBAR','Deine Verfügbarkeit hat Vorrang.',
  'Kein Training nachholen. Prüfe deinen Kalender nur bei Bedarf.'],
 recovery:['REGENERATION','Erholung ist heute der Trainingsplan.',
  'Heute keine zusätzliche Laufeinheit.'],
 return_easy:['WIEDEREINSTIEG','Behutsam wieder aufbauen.',
  'Coach-Vorschlag prüfen; nur bei Beschwerdefreiheit und nach deiner Freigabe.'],
 easy:['LOCKER TRAINIEREN','Heute bewusst locker.',
  'Im Sprechtempo laufen. Bei Beschwerden abbrechen.'],
 intervals:['QUALITÄTSEINHEIT · OPTION','Kontrollierte Intervalle statt eines lockeren Laufs.','Nur gut erholt und beschwerdefrei: Belastung und Trabpausen prüfen. Kein Sprint.'],
 long:['GRUNDLAGEN-AUSDAUER','Ausdauer mit Maß aufbauen.',
  'Locker bleiben. Dauer an deine Erholung anpassen.'],
 option:['FREIWILLIGER TERMIN','Du entscheidest über den Gruppentermin.',
  'Terminauswahl und Tagesempfehlung prüfen.'],
 chosen:['GRUPPENTERMIN','Dein Gruppentermin steht.',
  'Teilnahme und Belastung bewusst prüfen; keine zusätzliche Einheit.'],
 existing:['IM KALENDER','Die Einheit ist bereits geplant.',
  'Bestehenden Termin im Kalender prüfen; nichts wird überschrieben.'],
 completed:['ERLEDIGT','Du hast dich heute bereits bewegt.',
  'Erholen, trinken und essen. Nichts nachholen.'],
 race:['WETTKAMPFTAG','Heute zählt der Wettkampf.',
  'Keine zusätzliche Trainingseinheit planen.'],
 gym:['KRAFTTRAINING · FITNESSSTUDIO','Heute kontrolliert Kraft aufbauen.','Trainingsvorschlag und Tagesform prüfen; keine zusätzliche harte Einheit.'],
 rowing:['RUDERN','Ein lockerer Ausdauerreiz ohne Laufbelastung.','Ruhig rudern, im Sprechtempo bleiben.'],
 cycling:['RADFAHREN','Ausdauer ohne zusätzliche Laufkilometer.','Locker radeln, keine harten Antritte.'],
 walking:['WALKING','Heute ruhig in Bewegung bleiben.','Entspannt gehen, nichts erzwingen.'],
 mobility:['STABI & MOBILITY','Heute zählt Stabilität.',
  'Vorschlag und Tagesform prüfen; keine zusätzliche harte Einheit.']
}
export function buildCoachDailyBrief({plan,health,today}={}){
 if(!validDate(today)||!plan||!Array.isArray(plan.days))return null
 const day=plan.days.find(x=>x?.date===today)
 if(!day||typeof day.title!=='string'||typeof day.reason!=='string')
  return null
 const kind=typeof day.kind==='string'?day.kind:'unknown'
 const [label,guidance,next]=messages[kind]||[
  'DEIN TRAININGSTAG','Dein Coach hat den Tag eingeordnet.',
  'Begründung und Tagesplan im Coach prüfen.'
 ]
 const race=plan.autoRaceRecovery
 const raceDays=Number.isInteger(race?.daysSince)?race.daysSince:null
 const raceActive=raceDays!==null&&raceDays>=0&&raceDays<=21&&
  ['matched','awaiting-sync','ambiguous'].includes(race?.status)
 const raceKm=race?.status==='matched'&&Number.isFinite(race?.actualKm)?
  Math.round(race.actualKm*10)/10:null
 const raceInfo=raceActive?{
  name:tidy(race.raceName||'Wettkampf',100),
  daysSince:raceDays,
  actualKm:raceKm,
  linkConfirmed:race?.matchStatus==='confirmed',
  dataMissing:race?.status!=='matched',
  routine:plan.raceReturn?.status==='routine'
 }:null
 const healthRows=Array.isArray(health?.metrics)?health.metrics:[]
 const latestHealth=healthRows.map(x=>x?.metric_date)
  .filter(x=>validDate(x)&&x<=today).sort().at(-1)||null
 const lastMetricAge=latestHealth?age(latestHealth,today):null
 const missingHealth=lastMetricAge===null
 const staleHealth=lastMetricAge!==null&&lastMetricAge>2
 let dataNote=''
 if(missingHealth)dataNote='Garmin-Erholungswerte sind momentan nicht verfügbar. Keine Trainingsfreigabe aus fehlenden Daten.'
 else if(staleHealth)dataNote='Letzte Garmin-Erholungswerte vom '+latestHealth+
  ' (älter als zwei Tage). Keine vermeintlich aktuelle Erholungsbewertung.'
 const evidence=plan.recoveryEvidence?.date===today?plan.recoveryEvidence:null
 if(evidence?.missingMorning?.length){
  const labels={sleep_seconds:'Schlaf',hrv_ms:'HRV',resting_heart_rate:'Ruhepuls'}
  const names=evidence.missingMorning.map(key=>labels[key]||key).join(', ')
  dataNote=(dataNote?dataNote+' ':'')+'Heute fehlen '+names+'. '+(!dataNote&&evidence.latestDay?'Letzter verfügbarer Morgenwert: '+evidence.latestDay+'. ':'')+(!dataNote?'Keine Trainingsfreigabe aus fehlenden Daten.':'')+' Fehlende Messungen (z. B. Laden oder Nichttragen der Uhr) sind kein negatives Erholungssignal.'
 }
 const reportedGap=healthGapNote(health?.gapReport,today,healthRows)
 if(reportedGap)dataNote=(dataNote?dataNote+' ':'')+reportedGap
 const extraCaution=kind==='existing'&&raceActive&&raceDays<=9?
  'Achtung: Trotz Regenerationsphase steht bereits ein Termin im Kalender. Bitte vor Belastung selbst prüfen.':null
 const group=day.selectedGroup
 const facts=[]
 if(kind==='illness'||plan.ill)facts.push('Du hast Beschwerden gemeldet.')
 else if(kind==='blocked')facts.push('Du bist heute nicht verfügbar.')
 else {
  if(plan.checkedRecently&&typeof plan.reportedExhaustion==='number'&&Number.isFinite(plan.reportedExhaustion))facts.push('Dein Erholungscheck: '+plan.reportedExhaustion+'/10 Erschöpfung.')
  if(evidence?.missingMorning?.length){const labels={sleep_seconds:'Schlaf',hrv_ms:'HRV',resting_heart_rate:'Ruhepuls'};facts.push('Heute fehlen '+evidence.missingMorning.map(key=>labels[key]||key).join(', ')+'.')}
  else if(evidence?.objective?.length)facts.push(tidy(evidence.objective[0].text,180))
  else if(raceInfo&&raceInfo.daysSince>0&&['recovery','return_easy'].includes(kind))facts.push('Tag '+raceInfo.daysSince+' nach '+raceInfo.name+'.')
 }
 const nextText=group?(group.advice==='skip'?'Teilnahme prüfen – Coach rät heute ab. Zusage ist keine Trainingsfreigabe.':group.advice==='easy'?'Nur locker und verkürzt, wenn du dich beschwerdefrei fühlst.':'Teilnahme steht. Belastung vor Ort prüfen.'):(extraCaution||next)
 const motive=kind==='recovery'||kind==='illness'||kind==='blocked'?
  'Ein bewusst ruhiger Tag gehört zu deinem Fortschritt.':
  kind==='completed'?'Konstanz entsteht durch die richtigen Einheiten – nicht durch ständiges Mehr.':
  'Besser werden heißt, passend zu trainieren – nicht jeden Tag härter.'
 return {
  qualityIntent:day.qualityIntent||null,qualityBlocked:!!day.qualityBlocked,
  date:today,kind,label:group?'TEILNAHME BESTÄTIGT':label,
  title:tidy(group?.title||day.title,150),
  guidance:group?(group.advice==='skip'?'Der Coach rät von der Teilnahme ab.':group.advice==='easy'?'Heute bewusst verkürzt und locker.':guidance):guidance,reason:tidy(day.reason,1400),
  next:nextText,shortReason:facts.slice(0,2).join(' '),
  minutes:Number.isFinite(day.minutes)&&day.minutes>0?Math.round(day.minutes):null,
  race:raceInfo,
  dataNote,
  latestHealth,
  source:'Bestehender 7-Tage-Coach · Garmin, Kalender, Rennziele und freiwillige Rückmeldungen',
  actionLabel:kind==='existing'?'Coach und Kalender prüfen':'Training prüfen',
  motive,
  // The athlete's pain/symptom status cannot be inferred from Garmin metrics.
  symptomNote:raceActive?
   'Beschwerden werden nicht aus Garmin-Werten erkannt. Melde sie selbst über „Beschwerden / Pause“.':null
 }
}
