import type {EventRacePlan} from '../lib/raceEventPlan.mjs'
import {raceRouteNotice} from '../lib/raceRouteEvidence.mjs'
import type {RouteStatus} from '../lib/raceRouteEvidence.mjs'
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
export function EventRacePlanCard({plan,section,routeStatus='missing'}:{plan:EventRacePlan;section:'fuel'|'strategy';routeStatus?:RouteStatus}){
 return <section className="race-event-plan" aria-label="Automatische Empfehlung aus deinen Zieldaten">
  <small>RACE INTELLIGENCE · AUS DEINEN ZIELDATEN</small><h3>{section==='fuel'?'Deine Versorgung':'Dein Rennplan'}</h3>
  <div className="race-plan-facts">
   {plan.km!==null&&<div><small>Persönliche Distanz</small><strong>{fmt(plan.km)} km</strong></div>}
   {plan.laps!==null&&plan.loop!==null&&<div><small>Runden · offiziell</small><strong>{plan.laps} × {fmt(plan.loop)} km</strong>{plan.lastLapKm!==null&&plan.lastLapKm<plan.loop&&<small>Letzte anteilig {fmt(plan.lastLapKm)} km · Reglement prüfen</small>}</div>}
   {plan.durationMinutes!==null&&<div><small>{plan.durationSource==='target'?'Persönliche Zielzeit':'Veranstaltungsfenster · keine Zielzeit'}</small><strong>{plan.durationMinutes} min</strong></div>}
   {plan.paceLabel&&<div><small>Ø-Tempo inkl. Stopps</small><strong>{plan.paceLabel} min/km</strong></div>}
   {plan.ascentM!==null?<div><small>GPX-Anstieg · {plan.routeScope}</small><strong>{plan.ascentM} m</strong></div>:plan.manualAscent!==null&&<div><small>Hinterlegte Höhenmeter · Bezugsstrecke offen</small><strong>{plan.manualAscent} m</strong></div>}
  </div>
  {plan.cutoffConflict&&<p role="alert">Deine Zielzeit liegt über dem gespeicherten Veranstaltungsfenster. Reglement prüfen.</p>}
  {plan.durationSource==='missing'&&<p>Persönliche Zielzeit bzw. Veranstaltungsende fehlt. Keine erfundene Rennzeit.</p>}
  {section==='fuel'?<>
   {plan.fuelRange&&plan.totalCarbs&&<p><strong>{plan.fuelRange[0]}–{plan.fuelRange[1]} g KH/h · {plan.totalCarbs[0]}–{plan.totalCarbs[1]} g gesamt</strong> {plan.durationSource==='window'?'für das maximal hinterlegte Zeitfenster':'für die persönliche Zielzeit'} (Richtwert, keine Pflichtmenge).</p>}
   <p>{plan.fuelAdvice}</p><p>{plan.hydrationAdvice}</p>
   {!plan.completeWeather&&<p>Wetterzeitraum noch nicht vollständig verfügbar; Versorgung näher am Start erneut prüfen.</p>}
   <small>Keine automatische Produktbuchung oder Übertragung. Gel Buddy nutzt deine bestätigten Produkte; Koffein und Verträglichkeit bleiben individuelle Entscheidungen.</small>
  </>:<>
   {plan.lapMinutes!==null&&<p>Gleichmäßiger Richtwert: {fmt(plan.lapMinutes)} min je voller Runde einschließlich möglicher Stopps; keine vorgeschriebene Zwischenzeit.</p>}
   {plan.routeKm===null?<p role="status">{raceRouteNotice(routeStatus)}</p>:<>
    <p>{fmt(plan.routeKm)} km analysiert ({plan.routeScope}). {plan.scope==='lap'?'Abschnitte gelten geometrisch je Runde; Wind späterer Runden kann abweichen.':plan.scope==='track'?'GPX-Distanz weicht von persönlicher bzw. offizieller Rundenlänge ab; keine Hochrechnung.':''}</p>
    {!plan.elevationKnown&&<p>GPX ohne vollständige Höhenangaben: keine Steigung erfunden.</p>}
    {!plan.windKnown&&<p>Keine Windrichtungsprognose zur Startzeit vorhanden: kein Gegen- oder Rückenwind behauptet.</p>}
    {plan.windKnown&&<small>{plan.weatherWindow} · Modell aus Prognose am Startort {plan.weatherPlace||''}. Gebäude, Wald und lokale Böen sind nicht berücksichtigt.</small>}
    {plan.sections.length?<div className="race-plan-segments">{plan.sections.map(s=><article key={s.fromKm+'|'+s.toKm}><strong>km {fmt(s.fromKm)}–{fmt(s.toKm)}{plan.scope==='lap'?' je Runde':''}</strong><small>{[s.windComponent===null?null:(s.windComponent>=0?'Gegenwind ':'Rückenwind ')+fmt(Math.abs(s.windComponent))+' km/h',s.grade===null?null:'Ø Steigung '+fmt(s.grade)+' %'].filter(Boolean).join(' · ')}</small>{s.advice.map(t=><p key={t}>{t}</p>)}</article>)}</div>:<p>{plan.elevationKnown||plan.windKnown?'Keine auffälligen Abschnitte aus den verfügbaren Daten ableitbar.':'Abschnittsanalyse benötigt Höhen- oder Winddaten.'}</p>}
   </>}
  </>}
 </section>
}
