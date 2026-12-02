import {healthFreshness} from '../lib/healthOverview.mjs'
const labels:Record<string,string>={hrv_ms:'HRV',resting_heart_rate:'Ruhepuls',sleep_seconds:'Schlaf',stress_avg:'Tagesstress',body_battery_max:'Body Battery'}
const dateLabel=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)+'.'+d.slice(0,4)
export function HealthFreshness({rows,today}:{rows:unknown;today:string}){
 const status=healthFreshness(rows,today)
 if(!status)return null
 const sync=status.lastRowSync?new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'}).format(new Date(status.lastRowSync)):null
 return <details className="health-freshness" aria-label="Garmin-Datenaktualität">
  <summary>{status.available}/{status.total} erwartete Messwerte vorhanden{status.available<status.total?' · Datenlücken':''}{sync?' · Abgleich '+sync.split(', ').at(-1)+' Uhr':''}</summary>
  <p>{sync?'Letzter gespeicherter Datensatz aktualisiert: '+sync+' Uhr (Berlin).':'Kein bestätigter Synchronisierungszeitpunkt.'} Das ist kein Zeitstempel jeder einzelnen Messung.</p>
  <ul>{status.details.map(d=><li key={d.key}><strong>{labels[d.key]}</strong> · {d.status==='current'?'Vorhanden':d.status==='ambiguous'?'Mehrdeutige Daten':d.status==='older'?'Fehlt am erwarteten Tag · letzter Wert '+dateLabel(d.latestDate!):'Kein Messwert'} ({dateLabel(d.expected)})</li>)}</ul>
  <small>Schlaf, HRV und Ruhepuls: heute. Stress und Body Battery: letzter abgeschlossener Tag. Fehlende Werte sind keine Entwarnung; eine erfolgreiche Synchronisierung bedeutet nicht vollständige Messdaten.</small>
 </details>
}
