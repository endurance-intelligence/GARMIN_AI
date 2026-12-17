import type {DetailedRacePassage} from '../lib/racePassageDetails.mjs'
import type {OwnedFuelProduct,PortionDraft,PortionPlan} from '../lib/racePortions.mjs'
import {Icon} from './Icon'
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:2})
const issueText:Record<string,string>={unconfirmed:'Noch nicht bestätigt','missing-product-or-passage':'Produkt oder Versorgungspunkt fehlt',protected:'Notfallreserve nicht bestätigt','caffeine-policy':'Nicht mit deinen Koffeineinstellungen vereinbar','portion-carb-range':'Portionsmenge prüfen'}
export function PassagePortionEditor({passages,products,portions,plan,disabled,onChange}:{passages:DetailedRacePassage[];products:OwnedFuelProduct[];portions:PortionDraft[];plan:PortionPlan;disabled:boolean;onChange:(rows:PortionDraft[])=>void}){
 if(!passages.length&&!portions.length)return null
 const update=<K extends keyof PortionDraft,>(id:string,key:K,value:PortionDraft[K])=>onChange(portions.map(p=>p.id===id?{...p,[key]:value,...(key==='productId'?{confirmed:false,reserveConfirmed:false}:key==='passageId'||key==='quantity'?{confirmed:false}:{})}:p))
 const totals=plan.totals
 return <details className="gip-crew-backup" open>
  <summary><Icon name="droplets"/> Individuelle Portionen an Versorgungspunkten</summary>
  <p>Wähle vorhandene Produkte und bestätige die geplante Menge. Unbekannte Nährwerte bleiben offen. Es gibt keine automatische Bestandsabbuchung.</p>
  {portions.map(entry=>{
   const product=products.find(p=>p.id===entry.productId)
   const passage=passages.find(p=>p.id===entry.passageId)
   const issue=plan.issues?.find(i=>i.id===entry.id)
   const row=plan.rows.find(p=>p.id===entry.id)
   return <div key={entry.id} className="gip-portion-row">
    <div className="gip-custom">
     <label>Versorgungspunkt<select aria-label="Versorgungspunkt" disabled={disabled} value={entry.passageId} onChange={e=>update(entry.id,'passageId',e.target.value)}>
      {!passages.some(p=>p.id===entry.passageId)&&<option value={entry.passageId}>Punkt fehlt – neu zuordnen</option>}
      {passages.map(p=><option key={p.id} value={p.id}>km {fmt(p.distanceKm)} · {p.name} {p.direction}</option>)}
     </select>{passage&&<small className="gip-selected-detail">km {fmt(passage.distanceKm)} · {passage.name} {passage.direction}</small>}</label>
     <label>Produkt<select aria-label="Produkt" disabled={disabled} value={entry.productId} onChange={e=>update(entry.id,'productId',e.target.value)}>
      {!product&&<option value={entry.productId}>Produkt fehlt – neu zuordnen</option>}
      {products.map(p=><option key={p.id} value={p.id}>{p.name} · {p.unit}</option>)}
     </select>{product&&<small className="gip-selected-detail">{product.name} · {product.unit}</small>}</label>
     <label>Anzahl Portionen<input type="number" min=".001" max="500" step=".001" disabled={disabled} value={entry.quantity} onChange={e=>update(entry.id,'quantity',Number(e.target.value))}/></label>
    </div>
    {product?.priority===3&&<label className="gip-portion-check"><input type="checkbox" checked={entry.reserveConfirmed} disabled={disabled} onChange={e=>update(entry.id,'reserveConfirmed',e.target.checked)}/> Notfallreserve ausdrücklich für diesen Stopp einplanen</label>}
    <label className="gip-portion-check"><input type="checkbox" checked={entry.confirmed} disabled={disabled} onChange={e=>update(entry.id,'confirmed',e.target.checked)}/> Menge für diesen Punkt bestätigt</label>
    {row&&<p className="gip-guidance">{fmt(row.quantity)} × {row.product.unit} · KH {row.nutrients.carbsG===null?'unbekannt':fmt(row.nutrients.carbsG)+' g'} · Flüssigkeit {row.nutrients.fluidMl===null?'unbekannt':fmt(row.nutrients.fluidMl)+' ml'}</p>}
    {issue&&<p className="gip-note" role="status">{issueText[issue.reason]||'Eingabe prüfen'} – nicht angerechnet.</p>}
    <div className="gip-crew-actions"><button type="button" disabled={disabled} onClick={()=>onChange(portions.filter(p=>p.id!==entry.id))}>Portion entfernen</button></div>
   </div>
  })}
  <div className="gip-crew-actions"><button type="button" disabled={disabled||portions.length>=300||!products.length||!passages.length} onClick={()=>onChange([...portions,{id:crypto.randomUUID(),passageId:passages[0].id,productId:products[0].id,quantity:1,confirmed:false,reserveConfirmed:false}])}><Icon name="plus"/> Portion hinzufügen</button></div>
  {plan.status==='invalid'&&<p className="gip-error" role="alert">Ungültige Portionsangabe. Bitte prüfen; kein automatischer Plan daraus.</p>}
  {totals&&portions.length>0&&<div className="gip-portion-row">
   <strong>Bestätigte Mengen an individuellen Punkten</strong>
   <div className="gip-carb-balance">{([['carbsG','Kohlenhydrate','g'],['sodiumMg','Natrium','mg'],['caffeineMg','Koffein','mg'],['fluidMl','Flüssigkeit','ml']] as const).map(([k,label,unit])=><div key={k}><small>{label}</small><strong>{fmt(totals[k].known)} {unit}</strong><small>{totals[k].complete?'Vollständig bekannt':'Bekannter Teil · weitere Angaben offen'}</small></div>)}</div>
   {plan.stock.filter(s=>s.toBuy>0).map(s=><p key={s.id} className="gip-note">{products.find(p=>p.id===s.id)?.name}: {fmt(s.toBuy)} Portion(en) fehlen im Vorrat.</p>)}
  </div>}
 </details>
}
