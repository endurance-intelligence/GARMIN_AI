import {healthFreshness} from '../lib/healthOverview.mjs'
import {healthGapNote} from '../lib/healthGap.mjs'
const labels:Record<string,string>={hrv_ms:'HRV',resting_heart_rate:'Ruhepuls',sleep_seconds:'Schlaf',stress_avg:'Tagesstress',body_battery_max:'Body Battery'}
const dateLabel=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)+'.'+d.slice(0,4)
export function HealthFreshness({rows,today,gapReport}:{rows:unknown;today:string;gapReport?:unknown}){
 const status=healthFreshness(rows,today)
 if(!status)return null
 const sync=status.lastRowSync?new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'}).format(new Date(status.lastRowSync)):null
 const gapNote=healthGapNote(gapReport,today,rows)
 return <>{gapNote&&<p className="co-data-note" role="status">{gapNote}</p>}<details className="health-freshness" aria-label="Gesundheitsdaten-Aktualität">
  <summary>{status.available}/{status.total} erwartete Messwerte vorhanden{status.available<status.total?' · Datenlücken':''}{sync?' · Abgleich '+sync.split(', ').at(-1)+' Uhr':''}</summary>
  <p>{sync?'Letzter gespeicherter Datensatz aktualisiert: '+sync+' Uhr (Berlin).':'Kein bestätigter Synchronisierungszeitpunkt.'} Das ist kein Zeitstempel jeder einzelnen Messung.</p>
  <ul>{status.details.map(d=><li key={d.key}><strong>{labels[d.key]}</strong> · {d.status==='current'?'Vorhanden':d.status==='ambiguous'?'Mehrdeutige Daten':d.status==='older'?'Fehlt am erwarteten Tag · letzter Wert '+dateLabel(d.latestDate!):'Kein Messwert'} ({dateLabel(d.expected)}){d.latestDate&&<small> · {d.source==='intervals'?'Intervals.icu':d.source==='garmin'?'Garmin':'Garmin-Bestandswert · Herkunft nicht einzeln protokolliert'}{d.importedAt?' · Import '+new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'}).format(new Date(d.importedAt)):''}</small>}</li>)}</ul>
  <small>Schlaf, HRV und Ruhepuls: heute. Stress und Body Battery: letzter abgeschlossener Tag. Fehlende Werte sind keine Entwarnung. Intervals.icu ist die Hauptquelle. Garmin ergänzt ausschließlich fehlende Spezialwerte, sofern verfügbar. Historische Werte bleiben erhalten. Nicht gelieferte Gerätewerte bleiben als fehlend gekennzeichnet. Der Importzeitpunkt ist kein Messzeitpunkt.</small>
 </details></>
}
