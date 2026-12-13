import {intervalsHealthModel} from '../lib/intervalsLoadModel.mjs'
import '../styles/intervals-intelligence.css'
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
/** Model context only. The Coach owns recommendations and the Calendar owns decisions. */
export function IntervalsHealthModel({training,today}:{training:unknown;today:string}){
 const value=intervalsHealthModel(training,today)
 return <section className="health-section p14-model" aria-label="Modellierte Trainingsbelastung">
  <h2>Modellierte Trainingsbelastung</h2>
  <p>Intervals.icu · Fitness, Ermüdung und Form aus erfasster Belastung. Keine direkten Erholungsmesswerte.</p>
  {value?<><p role="status">{value.fresh?'Letzter abgeschlossener Tag':'Älterer Modellstand'} · {value.asOf.slice(8,10)}.{value.asOf.slice(5,7)}.{value.asOf.slice(0,4)}</p>
   <div className="ii-grid">
    <div className="ii-tile"><small>Fitness / CTL</small><strong>{fmt(value.ctl)}</strong></div>
    <div className="ii-tile"><small>Ermüdung / ATL</small><strong>{fmt(value.atl)}</strong></div>
    <div className="ii-tile"><small>Form</small><strong>{value.form>0?'+':''}{fmt(value.form)}</strong></div>
   </div>
   {!value.fresh&&<p>Für den letzten abgeschlossenen Tag ist kein Modellwert verfügbar.</p>}
  </>:<p role="status">Kein belastbarer Modellstand verfügbar. Fehlende Werte sind keine Nullwerte.</p>}
  <small>Gleiche Datengrundlage wie im Coach. Die Modellwerte allein sind keine Trainingsempfehlung. Garmin-sourced data: Garmin Connect.</small>
 </section>
}
