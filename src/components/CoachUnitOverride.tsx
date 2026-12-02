import {useRef,useState} from 'react'
import type {SevenDayPlan} from '../lib/coachSevenDay.mjs'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import {UNIT_CHOICES,resolveOverrideTargets} from '../lib/coachUnitOverride.mjs'
import type {UnitChoice,OverrideTarget} from '../lib/coachUnitOverride.mjs'
import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from '../lib/garminSupabase'
import {CoachAvatar} from './CoachAvatar'
import '../styles/coach-unit-override.css'

export function CoachUnitOverride({plan,snapshot,date,disabled=false,compact=false}:{plan:SevenDayPlan|null;snapshot:CoachSnapshot|null;date:string;disabled?:boolean;compact?:boolean}){
 const [saving,setSaving]=useState<string|null>(null)
 const [error,setError]=useState('')
 const lock=useRef(false)
 // A previous backend cannot safely persist these decisions. Keep existing
 // approval UI usable and do not pretend a local-only choice is persisted.
 if(!plan||!snapshot||!Array.isArray(snapshot.life.context.unit_overrides))return null
 const targets=resolveOverrideTargets({plan,snapshot,date})
 if(!targets.length)return null
 async function save(target:OverrideTarget,choice:UnitChoice|'open'){
  if(!garminSupabase||disabled||lock.current||!plan)return
  lock.current=true;setSaving(target.key);setError('')
  try{
   const {data:{session}}=await garminSupabase.auth.getSession()
   if(!session)throw Error('Bitte erneut anmelden.')
   const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-coach-context',{
    method:'POST',cache:'no-store',headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,'content-type':'application/json'},
    body:JSON.stringify({action:'set_unit_override',date:target.date,unitKey:target.key,choice,startDate:plan.days[0]?.date,confirm:true})
   })
   const result=await response.json().catch(()=>({}))
   if(!response.ok||result.saved!==true||result.garminChanged!==false||result.intervalsChanged!==false||
    (choice==='open'?result.unitOverride!==null:result.unitOverride?.choice!==choice||result.unitOverride?.unit_key!==target.key||result.unitOverride?.training_date!==target.date))
    throw Error(result.error||'Entscheidung nicht bestätigt. Bitte aktualisieren.')
   window.dispatchEvent(new Event('garmin-ai-coach-changed'))
  }catch(e){setError(e instanceof Error?e.message:'Entscheidung nicht gespeichert.')}
  finally{lock.current=false;setSaving(null)}
 }
 return <section className={'cuo-card'+(compact?' cuo-compact':'')} aria-label="Deine Entscheidung pro Trainingseinheit">
  <header>{!compact&&<CoachAvatar small mood="supportive" role="training"/>}<div><h4>Du entscheidest.</h4><p>Die Coach-Empfehlung bleibt sichtbar. Deine Entscheidung gilt nur für die gewählte Einheit.</p></div></header>
  {targets.map(target=><article className="cuo-unit" key={target.key}>
   <strong>{target.title}</strong>
   <details><summary>Coach-Empfehlung</summary><p>{target.reason}</p></details>
   {target.choice&&<p className="cuo-saved" role="status"><strong>Deine Entscheidung:</strong> {UNIT_CHOICES[target.choice]} · Danke für deine Rückmeldung.</p>}
   <div className="cuo-buttons" role="group" aria-label={'Entscheidung für '+target.title}>
    {(Object.keys(UNIT_CHOICES) as UnitChoice[]).map(choice=><button type="button" key={choice} aria-pressed={target.choice===choice} disabled={disabled||saving!==null||target.choice===choice} onClick={()=>void save(target,choice)}>{UNIT_CHOICES[choice]}</button>)}
   </div>
   {target.choice&&<button type="button" className="cuo-reset" disabled={disabled||saving!==null} onClick={()=>void save(target,'open')}>Entscheidung zurücksetzen</button>}
  </article>)}
  <small>Keine medizinische Freigabe. Bei Warnzeichen nicht trainieren. Bestehende Kalendertermine, Freigaben und Garmin-/Intervals-Übertragungen werden hier nicht verändert.</small>
  {error&&<p role="alert">{error}</p>}
 </section>
}
