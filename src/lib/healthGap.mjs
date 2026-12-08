// Explicit self-report, never a measurement or training clearance.
export const GAP_REASONS={not_worn:'Uhr geladen / nicht getragen',sync_pending:'Synchronisierung steht noch aus',other:'Anderer Grund'}
const numeric=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi
export function normalizeGapReport(value,today){
 if(!value||typeof value!=='object'||Array.isArray(value)||value.metric_date!==today||typeof value.reason!=='string'||!Object.hasOwn(GAP_REASONS,value.reason)||typeof value.reported_at!=='string'||!Number.isFinite(Date.parse(value.reported_at)))return null
 return {metric_date:today,reason:value.reason,reported_at:value.reported_at}
}
export function missingMorningFields(rows,today){
 const same=Array.isArray(rows)?rows.filter(r=>r?.metric_date===today):[]
 const r=same.length===1?same[0]:{}
 return [!numeric(r.hrv_ms,1,500)&&'HRV',!numeric(r.resting_heart_rate,20,220)&&'Ruhepuls',!numeric(r.sleep_seconds,1,86400)&&'Schlafdauer',!numeric(r.sleepDetail?.score,0,100)&&'Schlafscore'].filter(Boolean)
}
export function healthGapNote(value,today,rows){
 const report=normalizeGapReport(value,today)
 if(!report)return ''
 const missing=missingMorningFields(rows,today)
 const head='Deine Angabe: '+GAP_REASONS[report.reason]+'. '
 if(!missing.length)return head+'Die Morgenwerte sind inzwischen vorhanden; echte Messungen haben Vorrang.'
 if(report.reason==='not_worn')return head+'Fehlende Nachtmessungen bleiben unbekannt. Ruhepuls und andere fällige Werte werden weiter regulär geprüft. Keine automatische Trainingsfreigabe.'
 return head+'Fehlende Messungen bleiben unbekannt; der reguläre Datenabgleich läuft weiter.'
}
