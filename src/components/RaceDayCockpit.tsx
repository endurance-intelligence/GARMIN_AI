import {useEffect,useMemo,useRef,useState} from 'react'
import type {CoachGoal} from '../lib/coachGoal'
import type {GelPlanEvent} from '../lib/gelTiming.mjs'
import type {AidPlanEvent} from '../lib/raceAidPlan.mjs'
import type {RaceMarks} from '../lib/raceDayCockpit.mjs'
import {buildRaceDayCockpit,formatRaceElapsed,parseRaceElapsed,raceElapsedNow,
 recordRaceMark,sanitizeRaceMarks,undoLastRaceMark,raceDayLogText} from '../lib/raceDayCockpit.mjs'
import {clockAt} from '../lib/gelTiming.mjs'
import {Icon} from './Icon'
import {RaceRunnerFocus} from './RaceRunnerFocus'
import {RaceDayPreflight} from './RaceDayPreflight'
import {updateFuelMark} from '../lib/raceFuelLog.mjs'
import type {FuelMarks,FuelMarkStatus} from '../lib/raceFuelLog.mjs'
import {assessRunnerAdvance,assessRunnerCorrection} from '../lib/raceRunnerSafety.mjs'
import {cockpitPlanSignature} from '../lib/raceCockpitSync.mjs'
import {useRaceCockpitCloud} from '../lib/useRaceCockpitCloud'
import '../styles/race-day-cockpit.css'

type Input={distanceKm:number;courseMode:string;loopKm:number|null;
 movingMinutes:number|null;regularPauseMinutes:number|null;longStopEvery:number|null;
 longStopMinutes:number|null;paceSeconds:number|null;targetHours:number|null;
 carbsGPerHour:number|null;fluidMlPerHour:number|null;sodiumMgPerHour:number|null}
const clockOK=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const fmt=(n:number)=>n.toLocaleString('de-DE',{maximumFractionDigits:1})
const signed=(n:number)=>n===0?'genau im Plan':Math.abs(n)+' Min. '+(n>0?'Vorsprung':'Rückstand')
const fuelName=(e:GelPlanEvent)=>e.brand+' · '+e.name

/** Athlete-entered record with verified local and revisioned cloud persistence. No synthetic GPS. */
export function RaceDayCockpit({active,goal,goalId='primary',input,saved,viewerId,fuelSchedule,aidSchedule,feelsLike}:{
 active:boolean;goal:CoachGoal;goalId?:string;input:Input;saved:boolean;viewerId:string;
 fuelSchedule:GelPlanEvent[]|null;aidSchedule:AidPlanEvent[]|null;
 feelsLike:[number,number]|null
}){
 const base=useMemo(()=>buildRaceDayCockpit({input,marks:{},startTime:null}),[input])
 const signature=cockpitPlanSignature(base.plan.checkpoints)
 const cloud=useRaceCockpitCloud({active,viewerId,goalId,raceDate:goal.race_date,raceName:goal.race_name,signature,
  total:base.plan.checkpoints.length,defaultStart:goal.race_start_time?.slice(0,5)||''})
 const snapshot=cloud.envelope?.snapshot
 const marks:RaceMarks=snapshot?.marks??{}
 const fuelMarks:FuelMarks=snapshot?.fuelMarks??{}
 const runnerCompleted=snapshot?.runnerCompleted??0
 const runnerTapAt=snapshot?.runnerTapAt??null
 const lastTapRef=useRef<number|null>(null)
 const {key,loaded,storageReady,needsRepair}=cloud
 const startTime=snapshot?.startTime??goal.race_start_time?.slice(0,5)??''
 const [runnerNotice,setRunnerNotice]=useState('')
 const [runnerError,setRunnerError]=useState('')
 const [correctCount,setCorrectCount]=useState('0')
 const [startInput,setStartInput]=useState(startTime)
 const [editIndex,setEditIndex]=useState(1)
 const [editKind,setEditKind]=useState<'arrival'|'departure'>('arrival')
 const [editValue,setEditValue]=useState('')
 const [status,setStatus]=useState('')
 const [error,setError]=useState('')
 const [backupOpen,setBackupOpen]=useState(false)
 const model=useMemo(()=>buildRaceDayCockpit({input,marks,startTime:clockOK(startTime)?startTime:null}),[input,marks,startTime])
 useEffect(()=>{setStartInput(startTime);lastTapRef.current=runnerTapAt},[startTime,runnerTapAt,key])
 const persist=(next:RaceMarks,nextStart=startTime,nextCompleted=runnerCompleted,
  nextTapAt=runnerTapAt,nextFuelMarks=fuelMarks)=>{
  if(!loaded||!viewerId||!storageReady||!signature){
   setRunnerError('Runde NICHT übernommen: Speicher nicht bereit.')
   setError('Bitte zuerst anmelden und Rennspeicher prüfen.')
   return false
  }
  const values=sanitizeRaceMarks(next,model.plan.checkpoints)
  const success=cloud.persist({version:1,raceDate:goal.race_date,raceName:goal.race_name,
   planSignature:signature,total:model.plan.checkpoints.length,startTime:nextStart,marks:values,runnerCompleted:nextCompleted,runnerTapAt:nextTapAt,fuelMarks:nextFuelMarks})
  if(success){setRunnerError('');setError('');return true}
  setRunnerError('Runde NICHT gespeichert! Lokalen Rennspeicher prüfen.')
  setError('Auf diesem Gerät konnte nicht gespeichert werden. Bitte Browser-Speicher prüfen.')
  return false
 }
 const capture=(index:number,kind:'arrival'|'departure',manual=false)=>{
  if(model.status!=='ready')return
  const elapsed=manual?parseRaceElapsed(editValue):
   raceElapsedNow({raceDate:goal.race_date,startTime:clockOK(startTime)?startTime:null})
  if(elapsed===null){setError(manual?'Bitte Zeit ab Start als HH:MM eingeben (z. B. 02:15).':
   '„Jetzt“ funktioniert nur mit bestätigter Startuhrzeit während des Rennens. Zeit manuell eintragen oder Startzeit korrigieren.')
   return}
  const update=recordRaceMark(model.marks,model.plan.checkpoints,index,kind,elapsed)
  if(!update.ok){setError(update.reason||'Eintrag ungültig.');return}
  if(persist(update.marks)){
   setStatus('Abschnitt '+index+' · '+(kind==='arrival'?'Ankunft':'Weiterlauf')+
    ' nach '+formatRaceElapsed(elapsed)+' ab Start auf diesem Gerät gespeichert.')
   setEditValue('')
  }
 }
 const undo=()=>{
  const update=undoLastRaceMark(model.marks,model.plan.checkpoints)
  if(!update.ok){setError(update.reason||'Kein Eintrag vorhanden.');return}
  if(window.confirm('Letzte erfasste Zwischenzeit auf diesem Gerät zurücknehmen?')&&
   persist(update.marks))setStatus('Letzte Zwischenzeit zurückgenommen.')
 }
 const reset=()=>{
  if(!window.confirm('Alle erfassten Runden, Crew-Zeiten und Verpflegungsmarken für dieses Event bewusst zurücksetzen? Der Reset wird mit dem Server abgeglichen.'))return
  const success=needsRepair||!loaded?cloud.resetLocal():persist({},startTime,0,null,{})
  if(success){lastTapRef.current=null;setStatus('Renn-Zwischenzeiten lokal zurückgesetzt.');setRunnerNotice('Rennlog bewusst zurückgesetzt.');setBackupOpen(false)}
 }
 const saveStart=()=>{
  const raw=startInput.trim()
  if(!clockOK(raw)){setError('Startuhrzeit als HH:MM im 24-Stunden-Format eingeben.');return}
  if(raw!==startTime&&model.recorded>0&&!window.confirm(
   'Die Startuhrzeit ändern? Bereits erfasste Zeiten seit Start bleiben unverändert.'))return
  if(persist(model.marks,raw))setStatus('Startuhrzeit '+raw+' für dieses Rennen lokal hinterlegt.')
 }
 const completeRunner=()=>{
  const done=Math.max(model.recorded,runnerCompleted)
  const decision=assessRunnerAdvance({
   completed:done,total:model.rows.length,lastTapAt:lastTapRef.current,now:Date.now()
  })
  if(!decision.ok){setRunnerError(decision.reason||'Rundenzähler nicht bereit.');return}
  if(!loaded||!storageReady){setRunnerError('Runde NICHT übernommen: Speicher nicht bereit.');return}
  if(persist(model.marks,startTime,decision.next!,decision.stamp!)){
   lastTapRef.current=decision.stamp!
   setRunnerNotice('Runde '+decision.next+' lokal gespeichert. Weiter geht es mit der nächsten Runde.')
   setStatus('Runde '+decision.next+' als geschafft markiert.')
  }
 }
 const undoRunner=()=>{
  if(!loaded)return
  if(runnerCompleted<=model.recorded){
   setRunnerError('Diese Runde besitzt bereits eine Crew-Zwischenzeit. Bitte im Crew-Bereich korrigieren.')
   return
  }
  if(window.confirm('Letzte bestätigte Runde zurücknehmen?')&&
   persist(model.marks,startTime,runnerCompleted-1,null,
    Object.fromEntries(Object.entries(fuelMarks).filter(([round])=>Number(round)<runnerCompleted)))){
   lastTapRef.current=null
   setRunnerNotice('Letzte Runde zurückgenommen. Der Rundenzähler ist korrigiert.')
   setStatus('Letzte Runde korrigiert.')
  }
 }
 const correctRunner=()=>{
  const decision=assessRunnerCorrection({
   count:Number(correctCount),total:model.rows.length,recorded:model.recorded
  })
  if(!decision.ok){setError(decision.reason||'Rundenzahl ungültig.');return}
  if(!window.confirm('Den Rundenzähler bewusst auf '+decision.count+
   ' abgeschlossene Runden setzen?'))return
  if(persist(model.marks,startTime,decision.count!,null,
   Object.fromEntries(Object.entries(fuelMarks).filter(([round])=>Number(round)<=decision.count!)))){
   lastTapRef.current=null
   setRunnerNotice('Rundenzähler auf '+decision.count+' abgeschlossen korrigiert.')
   setStatus('Rundenzähler korrigiert.')
  }
 }
 const runnerCount=Math.max(model.recorded,runnerCompleted)
 const recordFuel=(round:number,status:FuelMarkStatus|null)=>{
  if(!loaded||!storageReady)return
  const update=updateFuelMark(fuelMarks,{round,completed:runnerCount,
   total:model.rows.length,status})
  if(!update.ok){setRunnerError(update.reason||'Eintrag ungültig.');return}
  if(persist(model.marks,startTime,runnerCount,runnerTapAt,update.marks))
   setRunnerNotice('Verpflegung für Runde '+round+' auf diesem Gerät gespeichert.')
 }
 const exportText='RUNNER MODE: '+runnerCount+' von '+model.rows.length+
  ' Runden manuell bestätigt.\nOhne GPS-Distanz und ohne erfundene Zwischenzeiten.\n\n'+
  'VERPFLEGUNG (nur manuell bestätigt):\n'+
  Object.entries(fuelMarks).sort((a,b)=>Number(a[0])-Number(b[0]))
   .map(([round,status])=>'Runde '+round+': '+status).join('\n')+'\n\n'+
  raceDayLogText({goal,model,startTime:clockOK(startTime)?startTime:null})
 const copy=async()=>{
  try{await navigator.clipboard.writeText(exportText)
   setStatus('Rennprotokoll kopiert. Du kannst es als Nachricht oder Notiz sichern.')
  }catch{setBackupOpen(true);setError('Kopieren ist hier blockiert. Protokoll unten öffnen und manuell kopieren.')}
 }
 if(!active||model.status!=='ready')return null
 const {rows,next,lastAction,latest,finished,buffer,plan}=model
 const nextGel=(fuelSchedule||[]).filter(g=>g.minute>=
  (lastAction?.actualMinutes??0)).slice(0,3)
 const canNow=clockOK(startTime)&&Boolean(viewerId)&&loaded
 const recentPause=latest&&!latest.finish&&latest.departure===null?latest:null
 const manualPoint=rows.find(r=>r.index===editIndex)
 const planBuffer=plan.target?.remaining??null
 return <>
  <section className="rdc-cloud" aria-label="Rennstand Synchronisierung">
   <strong>{cloud.status==='synced'?'Cloud-Abgleich bestätigt':cloud.status==='offline'?'Offline · lokaler Rennstand':cloud.status==='conflict'?'Rennstand-Konflikt':cloud.status==='pending'?'Synchronisierung ausstehend':cloud.status==='loading'?'Rennstand wird geladen':'Rennstand nicht bereit'}</strong>
   <p role="status">{cloud.message}</p>
   {cloud.remote&&cloud.status==='conflict'&&<p>Dieses Gerät: {runnerCompleted} bestätigte Runden · Cloud: {cloud.remote.snapshot?.runnerCompleted??0}. Kein automatisches Zusammenführen.</p>}
   <div className="rdc-cloud-actions"><button type="button" onClick={cloud.syncNow}>Rennstand abgleichen</button>
   {cloud.status==='conflict'&&cloud.remote?.snapshot?.planSignature===signature&&<button type="button" onClick={cloud.acceptRemote}>Cloud-Stand übernehmen</button>}
   {cloud.status==='conflict'&&cloud.remote&&cloud.envelope&&<button type="button" onClick={cloud.keepLocal}>Diesen lokalen Stand übernehmen</button>}
   {cloud.status==='conflict'&&!loaded&&<button type="button" onClick={reset}>Rennstand bewusst zurücksetzen</button>}
   {cloud.legacy&&<button type="button" onClick={cloud.importLegacy}>Alten lokalen Rennstand übernehmen</button>}</div>
  </section>
  <RaceRunnerFocus active={active} goal={goal} checkpoints={model.plan.checkpoints}
   completed={Math.max(model.recorded,runnerCompleted)} fuelSchedule={fuelSchedule}
   aidSchedule={aidSchedule} fuelMarks={fuelMarks}
   onFuelMark={recordFuel}
   startTime={startTime} loaded={loaded&&storageReady}
   storageReady={storageReady} planSaved={saved}
   notice={runnerNotice} warning={runnerError}
   onComplete={completeRunner} onUndo={undoRunner}/>
  <RaceDayPreflight keyName={key} raceDate={goal.race_date}
   raceName={goal.race_name} total={model.plan.checkpoints.length}
   completed={runnerCompleted} loaded={loaded} storageReady={storageReady}
   saved={saved} startTime={startTime} fuelSchedule={fuelSchedule}
   aidSchedule={aidSchedule}/>
  <details className="rrf-crew">
   <summary>Für die Crew: Zeiten, Puffer und erweiterte Erfassung anzeigen</summary>
  <section className="rdc-root" aria-label="Race Day Cockpit mit manuell erfassten Zwischenzeiten">
  <header className="rdc-head">
   <div><span className="rdc-kicker"><Icon name="flag"/> RACE PREP / RACE DAY COCKPIT</span>
    <h2>{goal.race_name} · {fmt(input.distanceKm)} km</h2>
    <p>Runden, Stopps und Zeitpuffer live nach <strong>deiner Eingabe</strong> – ohne Garmin-Livetracking.</p></div>
   <span className="rdc-mode">{finished?'Ziel erfasst':model.recorded>0?'Rennlog aktiv':'Vor dem Start'}</span>
  </header>
  <div className="rdc-metrics">
   <div><span>GEPLANT</span><strong>{formatRaceElapsed(plan.estimate!.totalMinutes)}</strong>
    <small>{rows.length} Abschnitte</small></div>
   <div><span>DEIN LIMIT</span><strong>{model.targetMinutes===null?'–':formatRaceElapsed(model.targetMinutes)}</strong>
    <small>{planBuffer===null?'Kein Zeitlimit':planBuffer>=0?planBuffer+' Min. Startpuffer':'Plan über Limit'}</small></div>
   <div><span>JETZT · NACH EINTRAG</span><strong>{lastAction?
    formatRaceElapsed(lastAction.actualMinutes):'–'}</strong>
    <small>{lastAction?'Ab Start, zuletzt erfasst':'Noch kein Ist-Wert'}</small></div>
   <div className={buffer===null?'rdc-buffer':buffer<0?'rdc-buffer is-behind':'rdc-buffer is-ahead'}>
    <span>RECHNERISCHER RESTPUFFER</span>
    <strong>{buffer===null?'–':(buffer>=0?'+':'−')+Math.abs(buffer)+' Min.'}</strong>
    <small>{buffer===null?'Erst nach erstem Eintrag':buffer>=0?
     'Restplan würde ins Limit passen':'Restplan würde Zeitlimit überschreiten'}</small>
   </div>
  </div>
  {buffer!==null&&<p className="rdc-precision">Puffer = Zielzeit minus bereits erfasste Zeit minus
   verbleibende <em>geplante</em> Zeit. Keine Prognose deiner tatsächlichen Zielzeit.</p>}
  {!saved&&<p className="rdc-warning">Die Rennstrategie ist noch nicht gespeichert.
   Zeitvergleiche verwenden die aktuelle Vorschau; Änderungen können die Sollzeiten verschieben.</p>}
  <div className="rdc-context">
   <div className="rdc-start">
    <label>Bestätigte Startuhrzeit (HH:MM)
     <input aria-label="Startuhrzeit" value={startInput} maxLength={5}
      inputMode="numeric" placeholder="z. B. 06:00"
      onChange={e=>setStartInput(e.target.value)}/></label>
    <button type="button" onClick={saveStart}>Startzeit übernehmen</button>
   </div>
   {feelsLike&&<span className="rdc-weather"><Icon name="cloud-sun"/>
    Wetterprognose gefühlt {feelsLike[0]} bis {feelsLike[1]} °C · keine Messwerte</span>}
  </div>
  {error&&<p role="alert" className="rdc-error">{error}</p>}
  {status&&<p role="status" className="rdc-status">{status}</p>}
  <div className="rdc-next">
   <div className="rdc-next-text">
    <small>{finished?'ZIEL':'NÄCHSTER KONTROLLPUNKT'}</small>
    <strong>{finished?'Zielankunft eingetragen':next?
     'Abschnitt '+next.index+' · '+fmt(next.distanceKm)+' km':'Keine weitere Runde'}</strong>
    <p>{finished?'Die finale Zeit stammt aus deiner Eingabe.':
     next?'Soll-Ankunft +'+formatRaceElapsed(next.arrivalMinutes)+
     (next.plannedClock?' · '+next.plannedClock+' Uhr':'')+
     ' · geplante Laufzeit '+fmt(next.moveMinutes)+' Min.':
     'Die nächste Runde ist noch nicht verfügbar.'}</p>
   </div>
   <div className="rdc-next-actions">
    {recentPause&&<button type="button" className="rdc-depart" disabled={!canNow}
     onClick={()=>capture(recentPause.index,'departure')}>
     <Icon name="play"/> Weiter jetzt · Abschnitt {recentPause.index}</button>}
    {next&&!finished&&<button type="button" className="rdc-arrive"
     disabled={!canNow} onClick={()=>capture(next.index,'arrival')}>
     <Icon name="map-pin"/> Ankunft jetzt erfassen</button>}
   </div>
  </div>
  {!canNow&&<p className="rdc-tip">Für „Jetzt erfassen“ muss eine Startuhrzeit hinterlegt sein.
   Die Zeit wird erst beim Antippen berechnet. Manuelle Zeiten sind jederzeit möglich.</p>}
  <details className="rdc-manual">
   <summary><Icon name="pencil"/> Zwischenzeit manuell eintragen oder korrigieren</summary>
   <div className="rdc-manual-row">
    <label>Abschnitt<select value={editIndex} onChange={e=>{setEditIndex(Number(e.target.value));setEditValue('')}}>
     {rows.map(r=><option key={r.index} value={r.index}>
      {r.index} · {fmt(r.distanceKm)} km{r.finish?' · Ziel':''}</option>)}
    </select></label>
    <label>Zeitpunkt<select value={editKind} onChange={e=>{setEditKind(e.target.value as 'arrival'|'departure');setEditValue('')}}>
     <option value="arrival">Ankunft</option>
     {!manualPoint?.finish&&<option value="departure">Weiterlauf</option>}
    </select></label>
    <label>Zeit seit Start (HH:MM)<input type="text" inputMode="numeric" maxLength={5}
     placeholder={manualPoint?.arrival!==null?formatRaceElapsed(manualPoint!.arrival):'00:42'}
     value={editValue} onChange={e=>setEditValue(e.target.value)}/></label>
    <button type="button" onClick={()=>capture(editIndex,editKind,true)}>
     <Icon name="check"/> Zeit speichern</button>
   </div>
   <p>Beispiel: <strong>02:15</strong> bedeutet 2 Stunden 15 Minuten nach dem Start,
    keine Uhrzeit. Bereits erfasste Werte dürfen korrigiert werden. Zeitliche
    Widersprüche und übersprungene Ankünfte werden abgewiesen.</p>
  </details>
  <div className="rdc-fuel">
   <header><strong><Icon name="droplets"/> Verpflegung nach deinem Rennplan</strong>
    <small>Nur Sollwerte, keine behauptete Einnahme</small></header>
   <div className="rdc-fuel-targets">
    {input.carbsGPerHour!==null&&<span>{fmt(input.carbsGPerHour)} g KH/h</span>}
    {input.fluidMlPerHour!==null&&<span>{fmt(input.fluidMlPerHour)} ml/h</span>}
    {input.sodiumMgPerHour!==null&&<span>{fmt(input.sodiumMgPerHour)} mg Na/h</span>}
   </div>
   {aidSchedule===null?<p>Getränke und Essen an der Strecke sind noch nicht bestätigt und werden nicht als KH angerechnet.</p>:
    aidSchedule.length>0?<p><strong>Bestätigt geplant:</strong> {aidSchedule.length} Stopps mit
     {' '}{fmt(aidSchedule.reduce((s,e)=>s+e.drinkCarbsG,0))} g KH aus Maurten Drink Mix und
     {' '}{fmt(aidSchedule.reduce((s,e)=>s+e.foodCarbsG,0))} g KH aus Essen.
     Das sind Sollwerte, kein Verzehrprotokoll.</p>:<p>Kein Streckenangebot in den KH-Plan übernommen.</p>}
   {fuelSchedule===null?<p>Gel-Plan wird aus deinem Vorrat geladen.</p>:
    fuelSchedule.length===0?<p>Keine Gels aus deinem Vorrat im Plan. Unter „Gel Buddy“
     Vorrat, Prioritäten und Getränkekohlenhydrate prüfen.</p>:
    nextGel.length>0?<div className="rdc-gels">
     {nextGel.map(g=><div key={g.minute+'-'+g.id}>
      <span>+{formatRaceElapsed(g.minute)}{clockOK(startTime)?
       ' · '+clockAt(startTime,g.minute)+' Uhr':''}</span>
      <strong>{fuelName(g)}</strong><small>{fmt(g.carbsG)} g KH geplant</small>
     </div>)}
    </div>:<p>Im bestehenden Gel-Plan sind keine späteren Portionen mehr vorgesehen.
     Das bedeutet nicht, dass bereits Gels eingenommen wurden.</p>}
  </div>
  <details className="rdc-timeline">
   <summary><Icon name="list"/> Alle {rows.length} Abschnitte, Pausen und Soll-/Ist-Zeiten</summary>
   <p className="rdc-timeline-explain">Alle Angaben sind Sollzeiten aus deinem Rundenplan.
    Laufzeit und Pause pro Runde getrennt; „Weiter“ zeigt auch die Uhrzeit bei
    hinterlegtem Start. Ist-Werte nur nach manueller Erfassung.</p>
   <div className="rdc-scroll"><table>
    <thead><tr><th>Runde</th><th>km</th><th>Laufzeit Soll</th><th>Ankunft Soll</th>
     <th>Pause Soll</th><th>Weiter bei · Soll</th>
     <th>Ankunft Ist</th><th>Pause Ist</th><th>Weiter Ist</th><th>Abweichung</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.index} className={r.arrival!==null?'is-recorded':''}>
     <td>{r.index}{r.finish?' · Ziel':''}</td><td>{fmt(r.distanceKm)}</td>
     <td><strong>{fmt(r.moveMinutes)} Min.</strong></td>
     <td>+{formatRaceElapsed(r.arrivalMinutes)}</td>
     <td>{r.finish?'—':<strong>{fmt(r.pauseMinutes)} Min.
      {r.longBreakMinutes>0?' · langer Stopp':''}</strong>}</td>
     <td>{r.finish?'Ziel':<>
      <strong>+{formatRaceElapsed(r.departureMinutes)}</strong>
      {clockOK(startTime)&&<small> · {clockAt(startTime,r.departureMinutes)} Uhr</small>}
     </>}</td>
     <td>{r.arrival===null?'–':'+'+formatRaceElapsed(r.arrival)}</td>
     <td>{r.finish?'—':r.arrival!==null&&r.departure!==null?
      fmt(r.departure-r.arrival)+' Min.':'–'}</td>
     <td>{r.departure===null?'–':'+'+formatRaceElapsed(r.departure)}</td>
     <td>{r.arrivalDelta===null?'–':signed(r.arrivalDelta)}</td>
    </tr>)}</tbody>
   </table></div>
  </details>
  <div className="rdc-footer">
   <div><strong><Icon name="shield-check"/> Offline auf diesem Gerät</strong>
    <p>Die Zwischenzeiten werden zuerst auf diesem Gerät und anschließend privat in der Cloud gespeichert, nicht in Garmin.
     Vor einem Gerätewechsel den bestätigten Cloud-Abgleich prüfen. Noch nicht synchronisierte Einträge
     können beim Löschen der Browserdaten verloren gehen. Das Protokoll lässt sich zusätzlich kopieren.</p></div>
   <div className="rdc-footer-actions">
    <button type="button" onClick={()=>void copy()}><Icon name="copy"/> Rennprotokoll kopieren</button>
    <button type="button" onClick={()=>setBackupOpen(x=>!x)}>
     {backupOpen?'Protokoll ausblenden':'Protokoll anzeigen'}</button>
    <button type="button" disabled={!model.recorded} onClick={undo}>Letzten Eintrag rückgängig</button>
    <button type="button" disabled={!needsRepair&&!model.recorded&&runnerCompleted===0} onClick={reset}>Rennlog zurücksetzen</button>
   </div>
   {backupOpen&&<textarea readOnly aria-label="Kopierbares Rennprotokoll"
    className="rdc-backup" value={exportText} rows={10}/>}
    <details className="rdc-correction" onToggle={event=>{
     if(event.currentTarget.open)setCorrectCount(String(runnerCount))
    }}>
     <summary>Rundenzähler im Notfall korrigieren</summary>
     <div className="rdc-correction-body">
      <label>Abgeschlossene Runden
       <input type="number" min={model.recorded} max={model.rows.length} step={1}
        inputMode="numeric" value={correctCount}
        onChange={e=>setCorrectCount(e.target.value)}/></label>
      <button type="button" disabled={!loaded||!storageReady} onClick={correctRunner}>
       Rundenzahl nach Bestätigung übernehmen
      </button>
      <p>Nur bei Bedarf korrigieren. Die Zahl wird nicht aus Garmin-Kilometern abgeleitet.
       Crew-Zwischenzeiten bleiben erhalten. Es wird keine Uhrzeit erfunden.</p>
     </div>
    </details>
  </div>
 </section>
  </details>
 </>
}
