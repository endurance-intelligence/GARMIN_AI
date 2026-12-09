import {calendarDayOffset} from './recoveryComparison.ts'
import {recoveryRisk} from './recoveryRisk.mjs'
import {healthGapNote} from './healthGap.mjs'

const finite=v=>typeof v==='number'&&Number.isFinite(v)
const fmt=n=>Math.round(n).toLocaleString('de-DE')
export function coachRecoveryAdvice({today,history=[],plan=null,context=null,training=null,completed=false,gapReport=null}={}){
 const risk=recoveryRisk({today,history,training})
 const {latest,sleep,hrv,pulse,comparable,fresh,lowSleep,lowHrv,highPulse,shortSleep,sleepQuality,elevatedStress,lowBattery,persistent,weekHrv,weekPulse,weekSleep,rising,risingMinutes,longTerm,mainCount}=risk
 const currentPlan=plan?.today===today?plan:null
 const day=currentPlan?.days?.find(d=>d.date===today)
 const feedback=currentPlan?.garminPerception
 const recentFeedback=!!feedback?.latest?.date&&feedback.latest.date>=calendarDayOffset(today,-2)&&feedback.latest.date<=today
 const poorFeedback=recentFeedback&&feedback.needsRecovery===true
 const hardFeedback=recentFeedback&&feedback.qualityCaution===true
 const race=currentPlan?.autoRaceRecovery
 const raceCaution=!!race&&race.recoveryCaution===true&&currentPlan?.raceReturn?.status!=='routine'
 const exhausted=!!currentPlan?.checkedRecently&&finite(currentPlan?.reportedExhaustion)&&currentPlan.reportedExhaustion>=7
 const blocked=!!context?.blocked_periods?.some(b=>b.start<=today&&b.end>=today)
 const sick=context?.illness_state==='sick'||currentPlan?.ill||day?.kind==='illness'
 const returning=context?.illness_state==='returning'||currentPlan?.returning||day?.kind==='return_easy'
 const reasons=(currentPlan?.recoveryEvidence?.date===today?currentPlan.recoveryEvidence.objective:risk.evidence).map(e=>e.text)
 const missing=(currentPlan?.recoveryEvidence?.date===today?currentPlan.recoveryEvidence.missingMorning:risk.missingMorning).map(k=>({hrv_ms:'HRV',sleep_seconds:'Schlaf',resting_heart_rate:'Ruhepuls'})[k]||k)
 const missingText=missing.length?'Für heute fehlen '+missing.join(', ')+'. Fehlende Messungen (etwa durch Laden oder Nichttragen der Uhr) sind kein negatives Erholungssignal.'+(latest?.metric_date?' Letzter Morgenwert: '+latest.metric_date+'.':''):''
 if(missingText)reasons.push(missingText)
 const reportedGap=healthGapNote(gapReport,today,history)
 if(reportedGap)reasons.push(reportedGap)
 if(currentPlan?.checkedRecently&&finite(currentPlan.reportedExhaustion)&&currentPlan.reportedExhaustion<4&&!race?.check?.warning)reasons.push('Dein Erholungs-Check ist positiv ('+currentPlan.reportedExhaustion+'/10).')
 if(currentPlan?.raceReturn?.active&&currentPlan.raceReturn.reason)reasons.push(currentPlan.raceReturn.reason)
 if(longTerm.summary)reasons.push(longTerm.summary)
 if(sleepQuality.text)reasons.push(sleepQuality.text)
 if(lowSleep)reasons.push(fmt(Math.abs(sleep.difference)/60)+' Minuten weniger Schlaf als üblich.')
 if(shortSleep&&!lowSleep)reasons.push('Heute weniger als sechs Stunden Schlaf gemessen.')
 if(lowHrv)reasons.push('HRV deutlich unter deinem üblichen Bereich.')
 if(highPulse)reasons.push('Ruhepuls merklich über deinem üblichen Bereich.')
 else if(finite(pulse?.difference)&&pulse.difference>=3)reasons.push('Ruhepuls leicht erhöht (+'+fmt(pulse.difference)+' bpm), allein noch kein starkes Warnsignal.')
 if(finite(hrv?.difference)&&hrv.difference>0)reasons.push('HRV höher als üblich; ein positiver Einzelwert gleicht die übrigen Signale nicht automatisch aus.')
 if(persistent)reasons.push('Mindestens ein auffälliges Signal wiederholt sich in den letzten drei Tagen.')
 if(weekHrv||weekPulse||weekSleep)reasons.push('Auch der Vergleich der beiden letzten Sieben-Tage-Zeiträume zeigt eine ungünstige Entwicklung.')
 if(elevatedStress)reasons.push('Gestern lag dein Tagesstress über deinem üblichen Wert.')
 if(lowBattery)reasons.push('Gestern lag deine maximale Body Battery unter deinem üblichen Wert.')
 if(risingMinutes)reasons.push('Deine gesamte Trainingszeit der letzten sieben Tage liegt deutlich über der Vorwoche.')
 if(rising)reasons.push('Der jüngste Sieben-Tage-Laufumfang ist gegenüber den sieben Tagen davor deutlich gestiegen.')
 if(poorFeedback||hardFeedback)reasons.push('Deine jüngsten Garmin-Bewertungen zeigen hohe Anstrengung oder schwaches Gefühl.')
 if(raceCaution||exhausted)reasons.push('Die aktuelle Wettkampf-/Erholungsphase erfordert zusätzliche Rücksicht.')
 const evidence=[...new Set(reasons)].join(' ')
 // Speak in short, grounded sentences. Never forward internal planner prose.
 const plain=[]
 if(fresh){
  if(lowSleep)plain.push('Du hast '+fmt(Math.abs(sleep.difference)/60)+' Minuten weniger geschlafen als sonst.')
  else if(shortSleep)plain.push('Du hast weniger als sechs Stunden geschlafen.')
  else if(sleepQuality.disrupted)plain.push('Deine Schlafwerte sind schwächer als sonst.')
  if(lowHrv)plain.push('Deine HRV liegt deutlich unter deinem Normalwert.')
  if(highPulse)plain.push('Dein Ruhepuls ist deutlich höher als sonst.')
 }
 if(longTerm.persistentLow)plain.push('Deine HRV ist schon seit mehreren Tagen niedriger als sonst.')
 if(poorFeedback||hardFeedback)plain.push('Deine letzten Einheiten haben dich gefordert.')
 if(rising||risingMinutes)plain.push('Du hast zuletzt deutlich mehr trainiert.')
 if(exhausted)plain.push('Du hast angegeben, dass du noch ziemlich erschöpft bist.')
 if(elevatedStress||lowBattery)plain.push(elevatedStress?'Gestern hattest du mehr Stress als sonst.':'Gestern waren deine Energiereserven niedriger als sonst.')
 if(!plain.length&&(persistent||weekHrv||weekPulse||weekSleep))plain.push('Deine Werte waren in den letzten Tagen wiederholt auffällig.')
 const raceRest=currentPlan?.raceReturn?.status!=='routine'&&Number.isInteger(race?.daysSince)&&race.daysSince>=0&&race.daysSince<=21&&['matched','ambiguous','awaiting-sync'].includes(race.status)&&day?.kind==='recovery'&&/wettkampf|renn/i.test(day.title||'')
 const why=(fallback,limit=2)=>plain.slice(0,limit).join(' ')||fallback
 const canSayOtherValuesOkay=fresh&&finite(hrv?.difference)&&finite(pulse?.difference)&&!lowHrv&&!highPulse&&Math.abs(pulse.difference)<5&&!longTerm.persistentLow&&hrv.median>0&&Math.abs(hrv.difference/hrv.median)<.25
 const otherValues=canSayOtherValuesOkay&&(lowSleep||shortSleep)&&plain.length===1?' HRV und Ruhepuls sind im kurzfristigen Vergleich unauffällig.':''
 const bodyCheck='Dein aktuelles Körpergefühl kann ich nicht messen. Bei Schmerzen, Schwindel, ungewöhnlicher Atemnot oder deutlichem Krankheitsgefühl nicht trainieren und Beschwerden bei Bedarf medizinisch abklären.'
 const planText=day?'Aktueller Coach-Plan: '+(day.selectedGroup?day.selectedGroup.title+' (Zusage) · '+day.title:day.title)+'.':'Der gemeinsame Tagesplan ist aktuell nicht vollständig verfügbar.'
 const result=(level,title,advice,tip)=>({level,title,advice,tip:tip+(longTerm.severeLow?' Ein anhaltender, unerklärlicher HRV-Einbruch sollte ärztlich abgeklärt werden. Bei akuten schweren Beschwerden medizinische Hilfe holen.':''),evidence,planText,bodyCheck,comparable,latestDay:latest?.metric_date||null})
 if(sick||race?.check?.warning)return result('pause','Heute geht Gesundheit vor.',race?.check?.warning?'Du hast nach dem Wettkampf Warnzeichen gemeldet. Auch gute Werte sind dann kein Grund, Sport zu machen.':'Du hast Beschwerden gemeldet. Auch gute Werte sind dann kein Grund, Sport zu machen.','Ruh dich aus. Trainiere erst wieder, wenn der Wiedereinstieg passt.')
 if(blocked||day?.kind==='blocked')return result('pause','Heute ist keine Belastung vorgesehen.',day?.selectedGroup?'Deine Zusage für '+day.selectedGroup.title+' bleibt sichtbar. Deine gemeldete Verfügbarkeit hat aber Vorrang.':'Du hast heute keine Trainingszeit eingeplant.','Nichts nachholen.')
 if(day?.decision==='declined'&&!day.selectedGroup)return result('rest','Heute bleibt frei.','Du hast den Coach-Vorschlag abgelehnt.','Nichts nachholen.')
 if(completed||day?.kind==='completed')return result('rest','Für heute genug getan.',why('Dein Training ist bereits erledigt.',1),'Trinken, essen, erholen. Keine Extra-Einheit.')
 if(longTerm.severeLow)return result('caution','Anhaltend ungewöhnlich niedrige HRV.','Deine HRV ist seit vielen Tagen deutlich niedriger als früher. Das würde ich nicht einfach als normal abhaken.','Keine harte oder lange Einheit. Lass die Ursache abklären.')
 if(day?.selectedGroup?.advice==='skip'){
  const cause=currentPlan.personalRecovery?.reason||currentPlan.raceReturn?.active&&currentPlan.raceReturn.reason||missingText||plain.join(' ')||currentPlan.attentionText||day.reason||'Der bestätigte Gruppentermin widerspricht der aktuellen vorsichtigen Tagesempfehlung.'
  return result('caution',day.selectedGroup.title+' steht an – heute lieber auslassen.',cause,'Deine Zusage bleibt bestehen, ist aber keine Trainingsfreigabe. Keine intensive Belastung; mit neuen Daten oder morgen erneut prüfen.')
 }
 if(risk.limited||!currentPlan||!day)return result('limited','Mir fehlen noch Daten.',missingText||(!fresh?'Für heute habe ich noch keine aktuellen Morgenwerte.':comparable<2?'Ich kenne deinen Normalbereich noch nicht gut genug.':'Ich kenne deinen heutigen Trainingsplan gerade nicht.'),'Nichts erzwingen. Erst die Daten prüfen und auf dein Gefühl hören.')
 const combined=mainCount>=2||(mainCount>=1&&(persistent||weekHrv||weekPulse||weekSleep||((elevatedStress||lowBattery)&&!lowHrv)||rising||risingMinutes||hardFeedback))
 const strong=combined||longTerm.persistentLow||poorFeedback||raceCaution||exhausted||day.selectedGroup?.advice==='skip'
 const protectedDay=['recovery','mobility','gym','illness','blocked','return_easy','rest'].includes(day.kind)||day.qualityBlocked||day.selectedGroup?.advice==='easy'||returning
 if(day.recoverySupplement&&!strong&&!risk.restrict&&!day.selectedGroup&&['mobility','rowing','gym'].includes(day.kind))return result('caution','Heute bewusst leicht ergänzen.','Deine aktuelle Rückmeldung ist positiv. '+day.title+' ist ein verkürzter Vorschlag; die vorsichtige Laufprogression bleibt bestehen.','Nur beschwerdefrei und ohne Ausbelastung trainieren. Nichts nachholen; keine medizinische Freigabe.')
 if(['recovery','rest','mobility'].includes(day.kind)&&!day.selectedGroup){
  const explanation=currentPlan.personalRecovery&&today<=currentPlan.personalRecovery.until?currentPlan.personalRecovery.reason:currentPlan.raceReturn?.active&&raceRest?currentPlan.raceReturn.reason:raceRest?'Du bist noch in der Erholung nach dem Wettkampf. '+why('Gib deinem Körper die Zeit, die er braucht.',1):why('Heute steht Erholung auf dem Plan.')+otherValues
  return result('rest','Heute nicht auf Biegen und Brechen.',explanation,'Kein Zusatztraining. Nur locker bewegen, wenn es zum Plan passt und du dich gut fühlst.')
 }
 if(strong)return result('caution','Heute lieber auf die Bremse treten.',why(returning?'Du bist noch im Wiedereinstieg.':raceCaution?'Nach dem Wettkampf brauchst du noch Erholung.':'Heute spricht einiges für weniger Belastung.'),'Keine Intervalle oder lange Einheit erzwingen. Wenn der Plan es zulässt und du dich wirklich gut und beschwerdefrei fühlst, nur locker. Bei ungewöhnlicher Anstrengung abbrechen.')
 if(risk.restrict||hardFeedback||protectedDay||currentPlan.attention)return result('caution','Heute nicht auf Biegen und Brechen.',why(returning?'Du bist noch im Wiedereinstieg.':'Heute würde ich nichts erzwingen.',1)+otherValues+' Trainiere nur, wenn du dich wirklich gut und beschwerdefrei fühlst.','Locker einlaufen. Fühlt es sich ungewöhnlich schwer an, verkürzen oder abbrechen. Keine zusätzliche Intensität.')
 return result('balanced','Sieht heute ordentlich aus.','Deine verfügbaren Werte zeigen keine deutlichen Warnsignale. Wie du dich fühlst, zählt trotzdem.','Bleib beim Tagesplan. Wenn du dich nicht fit fühlst, mach weniger oder Pause.')
}

/** One authoritative recovery recommendation for the current shared snapshot. */
export function recoveryAdviceForSnapshot(snapshot,plan,today){
 if(!snapshot||!plan||plan.today!==today)return null
 const history=Array.isArray(snapshot.health?.longRecoveryMetrics)?snapshot.health.longRecoveryMetrics:snapshot.health?.metrics||[]
 const day=plan.days?.find(d=>d.date===today)
 return coachRecoveryAdvice({today,history,plan,context:snapshot.life?.context,training:snapshot.health?.training,gapReport:snapshot.health?.gapReport,completed:day?.kind==='completed'})
}
