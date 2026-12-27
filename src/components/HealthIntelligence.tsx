import {useState} from 'react'
import {Icon} from './Icon'
import {AssessmentMark} from './AssessmentMark'
import type {HealthIntelligence as Model,HealthWindow} from '../lib/healthIntelligence.mjs'

const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
const signed=(n:number)=> (n>0?'+':'')+fmt(n)
const date=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)+'.'
const measurement=(n:number|null,unit:string)=>n===null?'–':fmt(n)+' '+unit
const span=(start:string,end:string)=>date(start)+' – '+date(end)
const outcome:Record<Model['status'],{title:string;description:string}> = {
 observe:{title:'Erholung im Blick behalten',description:'Es gibt beobachtete Abweichungen oder erhöhte Belastung. Betrachte sie zusammen mit deinem Befinden.'},
 limited:{title:'Noch kein vollständiges Bild',description:'Für eine heutige Einordnung fehlen aktuelle Messungen oder ausreichende persönliche Vergleiche.'},
 context:{title:'Deine aktuellen Messwerte im Kontext',description:'In der vorhandenen Erholungsevidenz wurde kein auffälliges Signal erkannt. Das ist keine Aussage über vollständige Erholung.'}
}
export function HealthCompass({model,onCoach}:{model:Model;onCoach:()=>void}){
 const o=outcome[model.status]
 return <section className={'health-section hi-compass hi-'+model.status} aria-label="Gesundheitskompass">
  <div className="hi-heading hi-compass-lead"><div><h2>Dein Gesundheitskompass</h2><AssessmentMark tone={model.status==='observe'?'caution':'neutral'} label={o.title}/><p>{o.description}</p></div></div>
  <p className="hi-coverage">{model.observed}/5 erwartete Tagesmesswerte für die Einordnung nutzbar · {model.compared}/5 mit persönlichem Vergleich{model.limited?' · Einordnung eingeschränkt':''}</p>
  <div className="hi-daily-grid">{model.daily.map(m=><article key={m.key} className={'hi-tile hi-tone-'+m.tone}>
   <small>{m.label} · {date(m.day)}</small><strong>{measurement(m.current,m.unit)}</strong>
   <span>{m.status}</span><small className="hi-baseline">14 Tage davor: {measurement(m.previous,m.unit)} · {m.count}/14</small>
   {m.delta!==null&&<small>Abweichung: {signed(m.delta)} {m.unit}</small>}
  </article>)}</div>
  <div className="hi-findings">
   <div className="hi-tile"><h3><Icon name="activity"/> Was fällt auf?</h3>
    {model.signals.length?<ul>{model.signals.slice(0,3).map((s,i)=><li key={s.key+i}>{s.text}</li>)}</ul>:<p>{model.limited?'Keine verlässliche Entwarnung aus den fehlenden Werten.':'Keine zusätzliche Auffälligkeit in den derzeit verfügbaren Signalen erkannt.'}</p>}
    {model.signals.length>3&&<details><summary>Weitere Beobachtungen ({model.signals.length-3})</summary><ul>{model.signals.slice(3).map((s,i)=><li key={s.key+i}>{s.text}</li>)}</ul></details>}
   </div>
   <div className="hi-tile hi-positive"><h3><Icon name="check-circle"/> Positive Beobachtungen</h3>
    {model.positive.length?<ul>{model.positive.map(s=><li key={s.key}>{s.text}</li>)}</ul>:<p>Heute kein zusätzlicher günstiger Vergleich hinreichend belegt. Stabile Werte sind ebenfalls wertvoll.</p>}
    <small>Vergleich mit deiner eigenen Historie, keine Norm oder Trainingsfreigabe.</small>
   </div>
  </div>
  <div className="hi-actions"><div><h3>Für deinen Alltag</h3><div className="hi-tips">{model.tips.map(t=><div key={t.title}><strong>{t.title}</strong><p>{t.text}</p></div>)}</div></div>
   <div className="hi-tile hi-training"><h3>Für dein Training</h3>{model.load?<><strong className="hi-load-number">{fmt(model.load.km)} km <small>letzte 7 Tage</small></strong><p>Vorherige 7 Tage: {fmt(model.load.previousKm)} km{model.load.minutes!==null&&model.load.previousMinutes!==null?' · Trainingszeit '+fmt(model.load.minutes)+' statt '+fmt(model.load.previousMinutes)+' Min.':''}.</p></>:<p>Trainingsbelastung derzeit nicht vollständig verfügbar.</p>}
    <p>Der Coach verbindet diese Erholungssignale mit deinen tatsächlichen Einheiten, Zielen, Rückmeldungen und deinem Kalender.</p><button className="secondary" type="button" onClick={onCoach}>Training im Coach prüfen</button>
   </div></div>
 </section>
}
function WindowReport({report}:{report:HealthWindow}){
 return <><p className="hi-period">{span(report.start,report.end)} im Vergleich zu {span(report.priorStart,report.priorEnd)} · abgeschlossene Tage</p>
  <div className="hi-trend-grid">{report.items.map(m=><article className={'hi-tile hi-tone-'+m.tone} key={m.key}>
   <small>{m.label}</small><strong>{measurement(m.current,m.unit)}</strong>
   <span>{m.status}{m.delta!==null?' · '+signed(m.delta)+' '+m.unit:''}</span>
   <small>Vorher: {measurement(m.previous,m.unit)}</small>
   <small>{m.currentCount}/{report.days} · vorher {m.previousCount}/{report.days} Messungen</small>
  </article>)}</div>
 </>
}
export function HealthDevelopment({model}:{model:Model}){
 const [period,setPeriod]=useState<'week'|'month'>('week')
 const report=period==='week'?model.weekly:model.monthly
 const measured=report.items.filter(m=>m.delta!==null)
 const favorable=measured.filter(m=>m.tone==='higher'||m.key==='sleep_seconds'&&m.status==='Länger als sonst')
 const noticeable=measured.filter(m=>m.tone==='notice'||m.tone==='mild')
 return <section className="health-section hi-development" aria-label="Gesundheitsentwicklung">
  <div className="hi-heading"><h2>Deine Entwicklung</h2><div className="hi-switch" role="group" aria-label="Vergleichszeitraum"><button type="button" aria-pressed={period==='week'} onClick={()=>setPeriod('week')}>7 Tage</button><button type="button" aria-pressed={period==='month'} onClick={()=>setPeriod('month')}>28 Tage</button></div></div>
  <div className="hi-report"><h3>{period==='week'?'Dein Wochenreport':'Dein 28-Tage-Report'}</h3>
   <p>{!measured.length?'Noch nicht genügend Messungen in beiden Zeiträumen.':[
    favorable.length?'Günstige Beobachtungen: '+favorable.map(m=>m.label).join(', ')+'.':'Keine zusätzliche günstige Veränderung eindeutig im Vergleich.',
    noticeable.length?'Beobachten: '+noticeable.map(m=>m.label).join(', ')+'.':'Keine deutliche Abweichung in den vergleichbaren Werten.'
   ].join(' ')} {measured.length>0&&measured.length<5?'Nicht alle Kennzahlen sind vergleichbar.':''}</p>
  </div><WindowReport report={report}/>
  {model.longTerm&&<p className="hi-persistent">{model.longTerm} Das längerfristige Signal bleibt getrennt vom rollierenden Vergleich.</p>}
  <small>Mediane aus getrennten Zeiträumen, mindestens {period==='week'?4:14} Messungen je Zeitraum. Einzelwerte und kleine Veränderungen sind kein Ursachen- oder Gesundheitsnachweis.</small>
 </section>
}
export function HealthPatterns({model}:{model:Model}){
 const p=model.patterns
 return <section className="health-section hi-patterns" aria-label="Persönliche Muster">
  <h2>Was dein Alltag und Training zeigen</h2>
  <p>Letzte 28 abgeschlossene Tage; beobachtete Zusammenhänge aus deinen erfassten Einheiten und Messwerten, keine Ursache-Wirkungs-Aussagen.</p>
  {!p.historyComplete&&<p className="hi-coverage">Die Trainingshistorie ist nicht vollständig abgedeckt. Nur eindeutig belegte Tage werden einbezogen.</p>}
  <div className="hi-pattern-grid">
   <article className="hi-tile"><h3>Schlaf nach Training</h3>
    {p.lateSleep?<><div className="hi-pair"><div><small>Start ab 18 Uhr</small><strong>{fmt(p.lateSleep.late.median)} Min.</strong><small>{p.lateSleep.late.count} Nächte</small></div><div><small>Start vor 18 Uhr</small><strong>{fmt(p.lateSleep.earlier.median)} Min.</strong><small>{p.lateSleep.earlier.count} Nächte</small></div></div><p>Schlafdauer am Folgemorgen nach jeweils einer aufgezeichneten Einheit. Vergleiche ggf. deine Abendroutine.</p></>:<p>Noch nicht genug eindeutige Trainingstage mit Startzeit und Schlafwert für beide Gruppen.</p>}
   </article>
   <article className="hi-tile"><h3>Stress im Wochenverlauf</h3>
    {p.stress?<><div className="hi-pair"><div><small>Mo–Fr</small><strong>{fmt(p.stress.weekday.median)} /100</strong><small>{p.stress.weekday.count} Tage</small></div><div><small>Sa–So</small><strong>{fmt(p.stress.weekend.median)} /100</strong><small>{p.stress.weekend.count} Tage</small></div></div><p>Vergleich der Kalenderwochentage. Arbeitszeiten oder private Ursachen werden nicht unterstellt.</p></>:<p>Noch nicht genug abgeschlossene Tagesstressmessungen an Wochentagen und Wochenenden.</p>}
   </article>
  </div>
  <article className="hi-tile hi-sports"><h3>Erholungsreaktion nach Sportarten</h3>
   {p.sports.length?<div className="hi-sport-grid">{p.sports.map(s=><div key={s.kind} className="hi-sport"><strong>{s.label}</strong><span>HRV {signed(s.hrv)} ms · Ruhepuls {signed(s.pulse)} bpm</span><small>{s.count} Folgetage aus {s.weeks} Wochen</small></div>)}</div>:<p>{p.historyComplete?'Noch nicht genug Tage mit genau einer zuordenbaren Einheit und beiden Morgenmessungen.':'Aktivitätshistorie nicht vollständig verfügbar. Kein Vergleich aus unvollständigen Aufzeichnungen.'}</p>}
   <small>Median der Veränderung vom Trainingstag zum Folgemorgen. Umfang, Intensität und andere Einflüsse können unterschiedlich sein.</small>
  </article>
  <article className="hi-tile hi-sports"><h3>Wie reagierst du auf lockere und harte Läufe?</h3>
   {p.response?<div className="hi-pair">{([{title:'Locker · RPE 1–4',row:p.response.low},{title:'Sehr hart · RPE 8–10',row:p.response.high}]).map(({title,row})=><div key={title}><strong>{title}</strong><span>HRV {signed(row.hrvDelta)} ms · Ruhepuls {signed(row.pulseDelta)} bpm</span><small>{row.count} Läufe aus {row.weeks} Wochen</small></div>)}</div>:<p>Für den Vergleich fehlen ausreichend einzeln aufgezeichnete Läufe mit Anstrengungsbewertung und Folgemessung.</p>}
   {p.duration?<div className="hi-duration"><h4>Annäherung an die Werte am Lauftag</h4><div className="hi-duration-grid"><div><strong>{p.duration.day2}/{p.duration.count}</strong><small>Tag 2, bestätigt an Tag 3</small></div><div><strong>{p.duration.day3}/{p.duration.count}</strong><small>Tag 3</small></div><div><strong>{p.duration.notByDay3}/{p.duration.count}</strong><small>An Tag 3 noch nicht</small></div></div><small>{p.duration.count} vergleichbare sehr harte Läufe mit zunächst gesunkener HRV und erhöhtem Ruhepuls · {p.duration.weeks} Wochen.</small></div>:<p>Für die persönliche Annäherungsdauer liegen noch nicht genügend vollständige Folgemessungen nach sehr harten Läufen vor.</p>}
   <small>Dieselben Lernberechnungen wie im Coach. Annäherung ist keine vollständige Regeneration oder Freigabe.</small>
  </article>
  <article className="hi-tile hi-sports"><h3>Belastung und Erholung im Wochenvergleich</h3>
   {p.weeklyBlocks.length?<div className="hi-sport-grid">{p.weeklyBlocks.map(w=><div key={w.start} className="hi-sport"><small>{span(w.start,w.end)}</small><strong>{fmt(w.minutes)} Min. erfasst</strong><small>{w.count} Einheiten</small><span>HRV {measurement(w.hrv,'ms')} · {w.hrvCount}/7</span><span>Ruhepuls {measurement(w.pulse,'bpm')} · {w.pulseCount}/7</span></div>)}</div>:<p>Keine ausreichend vollständig abgedeckten Trainingswochen verfügbar.</p>}
   <small>Getrennte 7-Tage-Blöcke. Der Vergleich zeigt erfasste Belastung neben messbarer Entwicklung, nicht deine sichere Belastungsgrenze. Nicht erfasste Bewegung bleibt unbekannt.</small>
  </article>
  <details className="hi-method"><summary>Wie werden Muster gebildet?</summary><p>Mindestens drei Beobachtungen aus zwei Kalenderwochen je Gruppe. Nur eindeutige Tage, echte Folgemessungen, bereits zusammengeführte Trainingsaufzeichnungen. Ohne gültige Startzeit kein Uhrzeitvergleich. Fehlende Messungen werden nicht ergänzt. Garmin-sourced data: Garmin Connect.</p></details>
 </section>
}
