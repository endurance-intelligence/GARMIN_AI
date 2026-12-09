import {sanitizeSleep,sleepComposition} from '../lib/recoverySleep.mjs'
import {formatSleep} from '../lib/recoveryComparison'
import {SPECIAL_HEALTH_UNAVAILABLE} from '../lib/specialHealthNotice.mjs'
import {Icon} from './Icon'
import {RecoveryStatusMark} from './RecoveryStatusMark'
import type {RecoveryStatus} from '../lib/recoveryStatus.mjs'
const stages=[['deepSeconds','Tiefschlaf','deep'],['lightSeconds','Leichtschlaf','light'],['remSeconds','REM','rem'],['awakeSeconds','Wach','awake']] as const
export function RecoverySleepDetails({value,status,scoreSource,stageSource}:{value:unknown;status:RecoveryStatus;scoreSource?:unknown;stageSource?:unknown}){
 const data=sanitizeSleep(value),composition=sleepComposition(data)
 const presentStages=stages.filter(([key])=>typeof data?.[key]==='number')
 if(!data)return <p className="p10-sleep-unavailable" role="status"><Icon name="moon"/> Schlafphasen noch nicht verfügbar. {SPECIAL_HEALTH_UNAVAILABLE}</p>
 return <section className="co-sleep-detail" aria-label="Schlafqualität und Schlafphasen">
  <header><div><span className="co-eyebrow">DEINE LETZTE NACHT</span><h3><Icon name="moon"/> Schlafqualität</h3></div>{typeof data?.score==='number'&&<div className="co-sleep-score"><strong>{data.score}</strong><span>/ 100 · {scoreSource==='intervals'?'Intervals.icu':scoreSource==='garmin'?'Garmin Sleep Score':'Schlafscore'}</span></div>}</header>
  <RecoveryStatusMark status={status}/>
  {composition&&<div className="co-sleep-bar" role="img" aria-label="Anteile der geschätzten Schlafphasen und Wachzeit, keine zeitliche Abfolge">{stages.map(([key,label,tone])=><span key={key} className={'co-sleep-stage '+tone} style={{flexGrow:data?.[key]??0}} title={label+' '+formatSleep(data?.[key]??null)}/>)}</div>}
  {presentStages.length>0?<div className="co-sleep-legend">{presentStages.map(([key,label,tone])=><div key={key}><span className={'co-sleep-dot '+tone}/><span>{label}</span><strong>{formatSleep(data?.[key]??null)}</strong></div>)}</div>:<p className="co-trend-meaning">Schlafphasen: {SPECIAL_HEALTH_UNAVAILABLE}</p>}
  {presentStages.length>0&&presentStages.length<4&&<p className="co-trend-meaning">Einzelne Schlafphasen fehlen. {SPECIAL_HEALTH_UNAVAILABLE}</p>}
  {typeof data?.sleepStress==='number'&&<p>Garmin-Schlafstress: {data.sleepStress} / 100</p>}
  {!data&&<p role="status">Schlafdetails noch nicht importiert.</p>}
  <small>{stageSource==='intervals'?'Schlafphasen: Intervals.icu · ':stageSource==='garmin'?'Schlafphasen: Garmin · ':''}Geschätzte Phasen, keine Schlaflabor-Messung. {composition?'Balken zeigt gemessene Anteile, nicht den zeitlichen Verlauf.':'Fehlende Schlafphasen werden nicht geschätzt.'} Der Coach bewertet Schlafqualität zusammen mit Dauer und Verlauf.</small>
 </section>
}
