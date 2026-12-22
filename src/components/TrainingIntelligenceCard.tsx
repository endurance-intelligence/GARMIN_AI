import type {TrainingIntelligence} from '../lib/trainingIntelligence.mjs'
import '../styles/training-intelligence.css'
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
const date=(s:string)=>s.slice(8,10)+'.'+s.slice(5,7)+'.'
const pace=(seconds:number)=>Math.floor(Math.round(seconds)/60)+':'+String(Math.round(seconds)%60).padStart(2,'0')
export function TrainingIntelligenceCard({view}:{view:TrainingIntelligence}){
 const scaleMax=Math.max(0,...view.weeks.map(w=>w.km??0)),max=Math.max(1,scaleMax),p=view.performance.value
 return <section className="ti-card" aria-label="Trainingsentwicklung">
  <header><small>TRAININGSENTWICKLUNG · 12 WOCHEN</small><h2>{view.finding?.title??'Noch kein eindeutiger Trainingsbefund.'}</h2><p>{view.finding?.detail??(view.knownWeeks<8?'Weniger als acht abgeschlossene Wochen belegt. Fehlende Daten werden nicht als null gewertet.':'Die belegten Werte ergeben kein eindeutiges Muster, das allein eine Planänderung begründet.')}</p></header>
  {view.finding&&<div className="ti-evidence">{view.finding.evidence.map(e=><div key={e.label}><strong>{e.value}</strong><small>{e.label}</small></div>)}</div>}
  <div className={"ti-chart"+(scaleMax>0?" has-scale":"")} role="group" aria-label="Laufkilometer pro ISO-Woche">
   {scaleMax>0&&<div className="ti-scale" aria-hidden="true"><span>{fmt(max)}</span><span>{fmt(max/2)}</span><span>0</span></div>}
   {view.weeks.map((w,i)=>{const fall=view.fall&&i>=7&&i<11;const alert=w.jump?.flag||fall;const height=w.km===null?0:w.km/max*100;return <div key={w.start} className={'ti-column'+(w.partial?' is-partial':'')+(alert?' is-alert':'')} aria-label={date(w.start)+' bis '+date(w.end)+': '+(w.km===null?'Keine vollständigen Daten':fmt(w.km)+' km')+(w.partial?' · unvollständig':'')+(w.jump?.flag?' · Umfangssprung':'')+(fall?' · Rückgangszeitraum':'')}>
    <div className="ti-bar-track">{w.km===null?<span className="ti-gap">–</span>:<><span className="ti-bar" style={{height:height+'%'}}/>{alert&&<span className="ti-bar-value" style={{bottom:height+'%'}}>{fmt(w.km)}</span>}</>}</div><small>{date(w.start)}{w.partial?'*':''}</small>
   </div>})}
  </div>
  <div className="ti-legend"><span>Km/Woche · Montag–Sonntag</span><span>* unvollständig</span><span>– fehlend</span></div>
  <details className="ti-details"><summary>Wochenwerte und auffällige Einheiten</summary>
   <div className="ti-week-table">{view.weeks.map(w=><div key={w.start}><strong>{date(w.start)} {w.partial?'*':''}</strong><span>{w.km===null?'nicht belegt':fmt(w.km)+' km · '+w.count+' Läufe'}{w.jump?.flag?' · +'+fmt(w.jump.change)+' % vs. Ø '+fmt(w.jump.baseline)+' km':''}{w.dominant?' · '+w.dominant.name+' ('+date(w.dominant.date)+'): '+fmt(w.dominant.km)+' km, '+fmt(w.dominant.share*100)+' % der Woche':''}</span></div>)}</div>
   <p>Sprünge: mehr als 30 % gegenüber dem Mittel der vier Vorwochen; nur ab 30 km in Woche und Vergleichsbasis. Ein einzelner Sprung ist kein Befund. Rot markiert auch einen Rückgang von mindestens 25 % im Vergleich der letzten vier mit den vier davor.</p>
  </details>
  <div className="ti-metrics">
   {view.ratio!==null&&<div><small>7/28-TAGE-VERHÄLTNIS</small><strong>{fmt(view.ratio)}</strong><p>{fmt(view.last7!)} km / {fmt(view.last28!/4)} km pro Woche. Umstrittener Umfangshinweis, kein Urteil zur Belastbarkeit.</p></div>}
   {view.knownWeeks>=4&&<div><small>KONSISTENZ</small><strong>{view.consistent}/{view.knownWeeks}</strong><p>Wochen mit ≥3 Laufeinheiten · längste Serie {view.longest} Wochen.</p></div>}
   {p&&<div><small>TEMPO BEI ÄHNLICHEM PULS</small><strong>{pace(p.early)} → {pace(p.late)}</strong><p>min/km bei {p.low}–{p.high} bpm · {p.earlyCount} / {p.lateCount} Läufe.</p></div>}
   {view.longRunShare!==null&&<div><small>LONGRUN-ANTEIL</small><strong>{fmt(view.longRunShare)} %</strong><p>Ø längste Einheit relativ zum Wochenumfang, nur {view.shareWeeks} Wochen mit ≥3 Läufen.</p></div>}
  </div>
  {!p&&<p className="ti-note">Tempo/Puls: {view.performance.reason}</p>}
  {!!view.performance.exclusions.length&&<details className="ti-details"><summary>{view.performance.exclusions.length} Ausschlüsse aus dem Tempo-Vergleich</summary><div className="ti-week-table">{view.performance.exclusions.map((x,i)=><div key={i}><strong>{date(x.date)} {x.name}</strong><span>{x.reason}</span></div>)}</div></details>}
  <small className="ti-note">Garmin-Archiv · tatsächliche Laufdaten · andere Sportarten nicht als Laufkilometer. Analysehinweise inspiriert von Dan Felser · <a href="https://felsr.com" target="_blank" rel="noreferrer">@felsr</a>.</small>
 </section>
}
