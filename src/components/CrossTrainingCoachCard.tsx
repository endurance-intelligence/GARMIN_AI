/**
 * Real Coach context from Garmin Personal API and manual cross-training.
 * No invented readiness/load score; only recorded modality, duration and RPE.
 */
import {useEffect,useMemo,useState} from 'react'
import {Icon} from './Icon'
import {loadCrossTraining,crossKind,daysSince} from '../lib/crossTrainingClient'
import type {CrossResponse} from '../lib/crossTrainingClient'
import {complementarySessionLoad} from '../lib/goalTrainingFocus.mjs'
import '../styles/cross-training-coach.css'

export function CrossTrainingCoachCard({active,onOpen}:{active:boolean;onOpen:()=>void}){
 const [data,setData]=useState<CrossResponse|null>(null)
 const [error,setError]=useState(false)
 useEffect(()=>{
  if(!active)return
  let mounted=true
  setError(false)
  void loadCrossTraining().then(next=>{if(mounted)setData(next)})
   .catch(()=>{if(mounted)setError(true)})
  return ()=>{mounted=false}
 },[active])
 const context=useMemo(()=>{
  if(!data)return null
  const relevantGarmin=data.garmin.filter(x=>daysSince(x.start_time_local)>=0&&daysSince(x.start_time_local)<=7)
  const recentManual=data.manual.filter(x=>daysSince(x.session_date)>=0&&daysSince(x.session_date)<=7)
  const manualByKey=new Map<string,typeof recentManual>()
  for(const x of recentManual){
   const key=x.kind+'|'+x.session_date
   manualByKey.set(key,[...(manualByKey.get(key)||[]),x])
  }
  const matched=new Set<string>()
  const garminRows=relevantGarmin.map(x=>{
   const kind=crossKind(x.sport_type)||'other',date=x.start_time_local.slice(0,10),key=kind+'|'+date
   const candidates=(manualByKey.get(key)||[]).filter(m=>Math.abs((x.duration_s||0)/60-m.duration_minutes)<=5)
   const m=candidates.length===1?candidates[0]:null
   if(m)matched.add(m.id)
   const base={kind,date,minutes:Math.round((x.duration_s||0)/60),
    rpe:m?.rpe??null,rpeRaw:x.rpe_raw,activityName:x.activity_name||'',exerciseIds:m?.exercise_ids||[],source:'Garmin'}
   return {...base,...complementarySessionLoad(base)}
  })
  const manualRows=recentManual.filter(x=>!matched.has(x.id)).map(x=>{
   const base={kind:x.kind,date:x.session_date,minutes:x.duration_minutes,rpe:x.rpe,
    exerciseIds:x.exercise_ids||[],source:'Manuell'}
   return {...base,...complementarySessionLoad(base)}
  })
  const activities=[...garminRows,...manualRows]
  const count=(profile:string)=>activities.filter(x=>x.profile===profile).length
  const significant=activities.filter(x=>daysSince(x.date)<=1&&(x.blocksQuality||x.qualityCaution))
   .sort((a,b)=>Number(b.blocksQuality)-Number(a.blocksQuality)||b.date.localeCompare(a.date)||(b.rpe??0)-(a.rpe??0))[0]
  const note=significant?.blocksQuality?
   significant.description+'. Der unmittelbar betroffene harte Laufreiz wird geschützt; die restliche Woche bleibt datenabhängig.':
   significant?.qualityCaution?
   significant.description+'. Als muskuläre Vorbelastung sichtbar, aber keine automatische Trainingssperre.':
   count('kettlebell')+count('stability')===0?
   'Diese Woche ist noch kein Kettlebell-/Stabi-Reiz erfasst. Eine leichte Ergänzung bleibt nur eine Option, wenn Erholung und Laufplan dazu passen.':
   'Kettlebell, Stabi und Mobility werden getrennt berücksichtigt. Leichte Einheiten blockieren keine Qualität; fehlendes RPE wird nicht geschätzt.'
  return {football:count('football'),kettlebell:count('kettlebell'),
   stability:count('stability')+count('strength'),mobility:count('mobility'),note}
 },[data])
 if(!active)return null
 return <section className="cx-coach" aria-label="Kraft Mobility und Kettlebell Belastung im Coach">
  <div className="cx-head">
   <div><span className="cx-kicker">COACH / GANZHEITLICHE BELASTUNG</span>
    <h3>Mehr als Laufkilometer.</h3>
    <p>Kettlebell, Stabi, Mobility und Fußball fließen getrennt in die Wochenbetrachtung ein.</p></div>
   <button type="button" onClick={onOpen}><Icon name="arrow-up-right"/> Stabi Studio</button>
  </div>
  {context?<><div className="cx-stats">
   <div><span>⚽</span><strong>{context.football}</strong><small>Fußball · 7 Tage</small></div>
   <div><span>🏋</span><strong>{context.kettlebell}</strong><small>Kettlebell · 7 Tage</small></div>
   <div><span>◫</span><strong>{context.stability}</strong><small>Stabi/Kraft · 7 Tage</small></div>
   <div><span>🧘</span><strong>{context.mobility}</strong><small>Mobility · 7 Tage</small></div>
  </div>
   <p className="cx-evidence"><Icon name="info"/>{context.note}</p>
   <small className="cx-note">Grundlage: echte Garmin-Aktivitäten + bestätigte manuelle Einheiten.
    RPE wird nur verwendet, wenn es tatsächlich erfasst wurde; keine künstlichen Kilometer oder Belastungsscores.</small>
  </>:<p className="cx-note">{error?'Ergänzende Sportarten gerade nicht abrufbar.':'Ergänzende Aktivitäten werden geprüft …'}</p>}
 </section>
}
