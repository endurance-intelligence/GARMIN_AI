import {useEffect,useMemo,useRef,useState} from 'react'
import {Icon} from '../components/Icon'
import {ExerciseComic} from '../components/ExerciseComic'
import {EI_EXERCISES,KETTLEBELL_EXERCISES,kettlebellDoseLabel} from '../lib/eiExercises'
import type {EIExercise} from '../lib/eiExercises'
import {MOVEMENT_DURATIONS,MOVEMENT_PREP_SECONDS,advancePlannedMovementSession,buildSmartMovementPlan,MOVEMENT_FOCUSES,movementPlayerCue,movementSideSwitchMoment,movementPlayerPhase,startPlannedMovementSession,tickPlannedMovementSession} from '../lib/movementSession'
import type {StartedMovementSession,MovementStep,MovementFocus,MovementDuration} from '../lib/movementSession'
import {berlinDate,crossKind,daysSince,loadCrossTraining,saveCrossTraining} from '../lib/crossTrainingClient'
import type {CrossResponse,ExercisePerformance} from '../lib/crossTrainingClient'
import {completionPerformanceSummary,isKettlebellCompletionExercise} from '../lib/movementCompletion.mjs'
import {hasConfirmedKettlebell} from '../lib/equipmentProfile.mjs'
import type {EquipmentProfile} from '../lib/equipmentProfile.mjs'
import {loadEquipmentProfile} from '../lib/equipmentProfileClient'
import '../styles/strength-studio.css'
import '../styles/movement-studio-v2.css'

const DAY=berlinDate
const categories=[
 {id:'all',name:'Alle'}, {id:'core',name:'Core'},
 {id:'hips',name:'Hüfte'}, {id:'ankle',name:'Fuß & Wade'},
 {id:'strength',name:'Kraft'}, {id:'back',name:'Rücken'}
] as const
const BODYWEIGHT_EXERCISES=EI_EXERCISES.filter(x=>
 !x.equipment?.some(item=>!['mat'].includes(item))&&
 !(x.equipmentAny?.length))
const STUDIO_EXERCISES=[...BODYWEIGHT_EXERCISES,...KETTLEBELL_EXERCISES]
const byId=new Map(STUDIO_EXERCISES.map(x=>[x.id,x]))
const formatClock=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const short=(n:string)=>n.slice(8,10)+'.'+n.slice(5,7)+'.'
const movementLabel=(part:MovementStep['part'])=>part==='warmup'?'Mobilisieren':part==='strength'?'Kraft & Stabilität':'Auslockern'
const phaseCopy={
 prepare:{icon:'⏳',headline:'STARTVORBEREITUNG',hint:'Position einnehmen · gleich geht es los'},
 work:{icon:'▶',headline:'JETZT AUSFÜHREN',hint:'Übung läuft · kontrolliert weitermachen'},
 rest:{icon:'⏸',headline:'PAUSE – ERHOLEN',hint:'Nichts machen · kurz durchatmen'},
 switch:{icon:'↪',headline:'WECHSEL – BEREIT MACHEN',hint:'Nächste Position einnehmen · gleich starten'},
 'side-change':{icon:'↔',headline:'SEITE / BEIN WECHSELN',hint:'5 Sekunden · andere Seite vorbereiten'},
 paused:{icon:'⏸',headline:'TRAINING ANGEHALTEN',hint:'Die Zeit steht · mit Fortsetzen weiter'},
 done:{icon:'✓',headline:'EINHEIT GESCHAFFT',hint:'Training abgeschlossen'}
} as const
/**
 * iOS Safari may mute Web Audio in silent mode; when available, request a
 * playback-category audio session during sound-enabled workouts.
 * This is optional: other browsers use ordinary Web Audio.
 */
function setWorkoutAudioSession(enabled:boolean){
 try{
  const session=(navigator as Navigator&{audioSession?:{type:string}}).audioSession
  if(session)session.type=enabled?'playback':'auto'
 }catch{/* unsupported or disabled by the browser */}
}
/** Short, locally synthesized tones (no downloaded audio or third-party assets). */
function playMovementBeep(audio:AudioContext|null,cue:'countdown-start'|'countdown-end'|'go'|'switch'){
 if(!audio||audio.state!=='running')return
 const now=audio.currentTime
 const tone=(freq:number,start:number,duration:number)=>{
  const oscillator=audio.createOscillator()
  const gain=audio.createGain()
  oscillator.type='sine'
  oscillator.frequency.value=freq
  gain.gain.setValueAtTime(0.001,start)
  gain.gain.exponentialRampToValueAtTime(0.22,start+0.012)
  gain.gain.exponentialRampToValueAtTime(0.001,start+duration)
  oscillator.connect(gain)
  gain.connect(audio.destination)
  oscillator.start(start)
  oscillator.stop(start+duration+0.01)
  oscillator.onended=()=>{oscillator.disconnect();gain.disconnect()}
 }
 if(cue==='switch'){
  tone(650,now,0.16)
  tone(950,now+0.22,0.24)
 }else{
  tone(cue==='go'?1040:cue==='countdown-start'?820:520,now,cue==='go'?0.30:0.20)
 }
}
export function StrengthPage({active}:{active:boolean}){
 const [date]=useState(DAY)
 const [rotation,setRotation]=useState(0)
 const [focus,setFocus]=useState('all')
 const [trainingFocus,setTrainingFocus]=useState<MovementFocus>('combined')
 const [durationMinutes,setDurationMinutes]=useState<MovementDuration>(30)
 const [combinedKettlebell,setCombinedKettlebell]=useState(false)
 const [search,setSearch]=useState('')
 const [libraryOpen,setLibraryOpen]=useState(false)
 const [detail,setDetail]=useState<EIExercise|null>(null)
 const [session,setSession]=useState<StartedMovementSession|null>(null)
 const player=session?.player??null
 const [soundOn,setSoundOn]=useState(true)
 const [audioState,setAudioState]=useState<'idle'|'ready'|'blocked'>('idle')
 const [wakeStatus,setWakeStatus]=useState<'off'|'active'|'pending'|'unavailable'|'unsupported'>('off')
 const wakeRef=useRef<WakeLockSentinel|null>(null)
 const audioRef=useRef<AudioContext|null>(null)
 const lastCueRef=useRef('')
 const [history,setHistory]=useState<CrossResponse|null>(null)
 const [equipment,setEquipment]=useState<EquipmentProfile|null>(null)
 const [loading,setLoading]=useState(false)
 const [equipmentLoading,setEquipmentLoading]=useState(false)
 const [error,setError]=useState('')
 const [equipmentError,setEquipmentError]=useState('')
 const [completionRpe,setCompletionRpe]=useState<number|null>(null)
 const [completionActuals,setCompletionActuals]=useState<Record<string,{weightKg:string;volume:string}>>({})
 const [completionState,setCompletionState]=useState<'idle'|'saving'|'saved'>('idle')
 const [completionError,setCompletionError]=useState('')
 const completionRequestRef=useRef('')
 const selectedFocus=MOVEMENT_FOCUSES.find(x=>x.id===trainingFocus)!
 const equipmentConfirmed=hasConfirmedKettlebell(equipment)
 const includeKettlebell=trainingFocus==='kettlebell'||(trainingFocus==='combined'&&combinedKettlebell)
 const recentExerciseIds=useMemo(()=>history?.manual.filter(x=>{const d=daysSince(x.session_date,date);return d>=0&&d<=7}).flatMap(x=>x.exercise_ids||[])||[],[history,date])
 const selectedPlan=useMemo(()=>buildSmartMovementPlan({
  day:date,rotation,focus:trainingFocus,durationMinutes,includeKettlebell,
  equipment:equipment?{kettlebellWeightsKg:equipment.kettlebellWeightsKg,kettlebellCount:equipment.kettlebellCount,
   kettlebellExperience:equipment.kettlebellExperience,kettlebellSwingConfirmed:equipment.kettlebellSwingConfirmed}:null,
  recentExerciseIds
 }),[date,rotation,trainingFocus,durationMinutes,includeKettlebell,equipment,recentExerciseIds])
 // A running session owns the exact preview chosen at Start. The fallback is
 // only for passive calculations when no startable preview exists.
 const visiblePlan=session?.plan??selectedPlan
 const plan=visiblePlan??buildSmartMovementPlan({day:date,rotation:0,focus:'combined',durationMinutes,includeKettlebell:false,recentExerciseIds})!
 const focusLabel=trainingFocus==='combined'?(combinedKettlebell?'Stabi + Mobility + Kettlebell':'Stabi + Mobility'):selectedFocus.name
 const plannedKettlebellExercises=useMemo(()=>{
  const seen=new Set<string>()
  return plan.exerciseIds.map(id=>byId.get(id)).filter((exercise):exercise is EIExercise=>{
   if(!exercise?.kettlebellDose||seen.has(exercise.id))return false
   seen.add(exercise.id);return true
  })
 },[plan.exerciseIds])
 function selectTrainingFocus(next:MovementFocus){
  if(player)return
  setTrainingFocus(next);setFocus('all');setSearch('');setRotation(0);setCombinedKettlebell(false);setLibraryOpen(next==='kettlebell');setError('')
 }
 const catalogue=trainingFocus==='kettlebell'?KETTLEBELL_EXERCISES:trainingFocus==='combined'?(combinedKettlebell?STUDIO_EXERCISES:BODYWEIGHT_EXERCISES):BODYWEIGHT_EXERCISES
 const exercises=useMemo(()=>catalogue.filter(x=>{
  if(focus!=='all'&&!x.focusAreas?.includes(focus))return false
  const text=(x.name+' '+x.group+' '+(x.purpose||'')).toLocaleLowerCase('de-DE')
  return text.includes(search.trim().toLocaleLowerCase('de-DE'))
 }),[catalogue,focus,search])
 useEffect(()=>{
  if(!active)return
  let mounted=true
  setLoading(true);setError('')
  void loadCrossTraining().then(x=>{if(mounted)setHistory(x)})
   .catch(e=>{if(mounted)setError(e instanceof Error?e.message:'Verlauf nicht erreichbar')})
   .finally(()=>{if(mounted)setLoading(false)})
  return ()=>{mounted=false}
 },[active])
 useEffect(()=>{
  if(!active)return
  let mounted=true
  const load=()=>{setEquipmentLoading(true);setEquipmentError('');void loadEquipmentProfile().then(p=>{if(mounted)setEquipment(p)}).catch(e=>{if(mounted){setEquipment(null);setEquipmentError(e instanceof Error?e.message:'Ausrüstung nicht erreichbar')}}).finally(()=>{if(mounted)setEquipmentLoading(false)})}
  load();window.addEventListener('garmin-ai-equipment-changed',load)
  return ()=>{mounted=false;window.removeEventListener('garmin-ai-equipment-changed',load)}
 },[active])
 useEffect(()=>{
  if(!active||!player?.running||player.done)return
  const interval=setInterval(()=>setSession(s=>s?tickPlannedMovementSession(s):s),1000)
  return ()=>clearInterval(interval)
 },[active,player?.running,player?.done])
 // The wake lock is requested only for a foreground, actively running workout.
 // Safari/OS can still revoke it (low battery, locked device, background tab).
 useEffect(()=>{
  let cancelled=false
  const shouldHold=active&&!!player?.running&&!player.done
  function release(){
   const lock=wakeRef.current
   wakeRef.current=null
   if(lock)void lock.release().catch(()=>{})
  }
  async function acquire(){
   if(!shouldHold||document.visibilityState!=='visible'){
    release();setWakeStatus('off');return
   }
   if(!('wakeLock' in navigator)){setWakeStatus('unsupported');return}
   if(wakeRef.current&&!wakeRef.current.released){setWakeStatus('active');return}
   setWakeStatus('pending')
   try{
    const lock=await navigator.wakeLock.request('screen')
    if(cancelled||document.visibilityState!=='visible'){void lock.release();return}
    wakeRef.current=lock
    setWakeStatus('active')
    lock.addEventListener('release',()=>{
     if(wakeRef.current===lock){wakeRef.current=null;setWakeStatus('unavailable')}
    })
   }catch{if(!cancelled)setWakeStatus('unavailable')}
  }
  function onVisibility(){
   if(document.visibilityState==='hidden'){
    // Browser background throttling would otherwise silently skip the next beep.
    setSession(s=>s?.player.running?{...s,player:{...s.player,running:false}}:s)
    release();setWakeStatus('off')
   }else void acquire()
  }
  void acquire()
  document.addEventListener('visibilitychange',onVisibility)
  return ()=>{cancelled=true;document.removeEventListener('visibilitychange',onVisibility);release()}
 },[active,player?.running,player?.done])
 useEffect(()=>{
  if(!active||!player?.running||player.done)return
  const exercise=byId.get(plan.steps[player.index]?.exerciseId)
  const half=!!exercise?.sideSwitch&&movementSideSwitchMoment(player,plan)
  const cue=half?'switch':movementPlayerCue(player,plan)
  if(!cue)return
  const key=[player.index,player.prestart?'pre':player.rest?'rest':'work',player.remaining].join(':')
  if(lastCueRef.current===key)return
  lastCueRef.current=key
  if(soundOn)playMovementBeep(audioRef.current,cue)
 },[active,player,plan,soundOn])
 useEffect(()=>()=>{
  setWorkoutAudioSession(false)
  void audioRef.current?.close()
 },[])
 useEffect(()=>{
  if(!active||!player?.running||player.done||!soundOn)setWorkoutAudioSession(false)
 },[active,player?.running,player?.done,soundOn])
 useEffect(()=>{if(!active)setSession(s=>s?.player.running?{...s,player:{...s.player,running:false}}:s)},[active])
 /** This must be invoked synchronously by a real user tap (iOS autoplay policy). */
 function unlockAudio(testTone=false){
  try{
   setWorkoutAudioSession(true)
   if(!audioRef.current||audioRef.current.state==='closed')audioRef.current=new AudioContext()
   const audio=audioRef.current
   // Prime Web Audio inside the user gesture; Safari will not reliably unlock
   // a context created in a later effect or timeout.
   const buffer=audio.createBuffer(1,1,audio.sampleRate)
   const source=audio.createBufferSource()
   source.buffer=buffer
   source.connect(audio.destination)
   source.start()
   source.onended=()=>source.disconnect()
   const ready=audio.state==='running'?Promise.resolve():audio.resume()
   void ready.then(()=>{
    setAudioState('ready')
    if(testTone)playMovementBeep(audio,'go')
   }).catch(()=>setAudioState('blocked'))
  }catch{setAudioState('blocked')}
 }
 function mixAgain(){
  if(player||!selectedPlan)return
  setRotation(x=>x+1)
 }
 function begin(){
  if(player||!selectedPlan)return
  lastCueRef.current=''
  completionRequestRef.current=crypto.randomUUID()
  setCompletionRpe(null);setCompletionActuals({});setCompletionState('idle');setCompletionError('')
  if(soundOn)unlockAudio()
  setSession(startPlannedMovementSession(selectedPlan))
  setError('')
 }
 function completionPerformance():ExercisePerformance[]|null{
  const rows:ExercisePerformance[]=[]
  for(const exercise of plannedKettlebellExercises){
   const actual=completionActuals[exercise.id]
   const weight=Number(actual?.weightKg),volume=Number(actual?.volume)
   if(!actual||!plan.kettlebellWeightsKg.includes(weight)||!Number.isSafeInteger(volume)||volume<1)return null
   const timed=exercise.kettlebellDose?.unit==='seconds'
   if((timed&&volume>600)||(!timed&&volume>200))return null
   rows.push({exerciseId:exercise.id,weightKg:weight,reps:timed?null:volume,seconds:timed?volume:null})
  }
  return rows
 }
 async function saveCompletedPlayerSession(){
  if(!player?.done||completionState==='saving'||completionState==='saved')return
  if(!completionRpe){setCompletionError('Bitte Belastung von 1 bis 10 angeben.');return}
  const performance=completionPerformance()
  if(plannedKettlebellExercises.length&&!performance){
   setCompletionError('Bitte für jede Kettlebell-Übung tatsächliches Gewicht und Wiederholungen bzw. Zeit eintragen.')
   return
  }
  if(!completionRequestRef.current)completionRequestRef.current=crypto.randomUUID()
  setCompletionState('saving');setCompletionError('')
  try{
   await saveCrossTraining({
    clientRequestId:completionRequestRef.current,
    kind:plan.focus==='mobility'?'mobility':'strength',
    date,durationMinutes:plan.minutes,distanceMeters:null,rpe:completionRpe,
    exerciseIds:[...new Set(plan.exerciseIds)],note:'Player · '+focusLabel,
    recordingSource:'movement_player',exercisePerformance:performance||[]
   })
   const refreshed=await loadCrossTraining()
   setHistory(refreshed);setCompletionState('saved')
   window.dispatchEvent(new Event('garmin-ai-coach-changed'))
  }catch(e){
   setCompletionState('idle')
   setCompletionError(e instanceof Error?e.message:'Einheit konnte nicht gespeichert werden.')
  }
 }
 const records=useMemo(()=>{
  if(!history)return []
  const g=history.garmin.map(a=>({id:'g-'+a.activity_id,
   date:a.start_time_local.slice(0,10),name:a.activity_name||a.sport_type,
   kind:crossKind(a.sport_type),minutes:Math.round((a.duration_s||0)/60),source:'Garmin',actuals:''}))
  const m=history.manual.map(a=>({id:'m-'+a.id,date:a.session_date,
   name:a.kind==='strength'?(a.exercise_ids?.some(isKettlebellCompletionExercise)?'Kettlebell':a.note?.startsWith('Stabi ·')?'Stabi':'Stabi & Mobility'):a.kind==='mobility'?'Mobility':'Rudern',
   kind:a.kind,minutes:a.duration_minutes,source:a.recording_source==='movement_player'?'Player':'Manuell',
   actuals:completionPerformanceSummary(a.exercise_performance)}))
  return [...g,...m].filter(x=>x.kind==='strength'||x.kind==='mobility')
   .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6)
 },[history])
 if(!active)return null
 const current=player?plan.steps[player.index]:null
 const currentExercise=current?byId.get(current.exerciseId):null
 const upcoming=player?.rest?plan.steps[player.index+1]:null
 const shownStep=upcoming||current
 const shownExercise=shownStep?byId.get(shownStep.exerciseId):null
 const phase=player?movementPlayerPhase(player):'prepare'
 const phaseMessage=phaseCopy[phase]
 const sideMovement=!!player&&!player.done&&!player.rest&&!player.prestart&&!!currentExercise?.sideSwitch
 const sideSwitchNow=sideMovement&&player.sideChange
 return <section className="ss-root page active ms-root" aria-label="Stabi und Mobility Studio">
  <header className="ss-hero ms-hero">
   <div><span className="ss-kicker">GARMIN_AI / MOVEMENT STUDIO</span>
    <h1>Stark laufen.<br/><em>Stabil bleiben.</em></h1>
    <p>Dein Ergänzungstraining fürs Laufen. Wähle Stabilität, Beweglichkeit, Kraft oder eine Mischung – alles im selben Studio.</p></div>
   <div className="ms-hero-time"><strong>{durationMinutes}<span>min</span></strong><small>DEINE EINHEIT</small></div>
  </header>
  <section className="ss-session ms-focus-section" aria-label="Trainingsschwerpunkt">
   <div className="ss-section-title"><div><span>DEIN ERGÄNZUNGSTRAINING</span><h2>Wähle deinen Trainingsschwerpunkt</h2></div></div>
   <div className="ms-focus-grid" role="group" aria-label="Trainingsschwerpunkt auswählen">
    {MOVEMENT_FOCUSES.map(item=><button type="button" key={item.id} className={'ms-focus-option'+(item.id===trainingFocus?' is-selected':'')}
     aria-pressed={item.id===trainingFocus} disabled={!!player} onClick={()=>selectTrainingFocus(item.id)}>
      <Icon name={item.id==='stabi'?'shield-check':item.id==='mobility'?'activity':item.id==='kettlebell'?'dumbbell':'activity'}/>
      <span><strong>{item.name}</strong><small>{item.description}</small>{item.id==='kettlebell'&&<small>11 Übungen · Technik</small>}</span>
      {item.id===trainingFocus&&<span className="ms-focus-check" aria-hidden="true">✓</span>}
    </button>)}
   </div>
   <div className="ms-config-grid">
    <div className="ms-config-card"><span>DAUER</span><strong>Wie viel Zeit hast du?</strong>
     <div className="ms-duration-options" role="group" aria-label="Trainingsdauer">
      {MOVEMENT_DURATIONS.map(value=><button type="button" key={value} aria-pressed={durationMinutes===value}
       disabled={!!player} className={durationMinutes===value?'is-selected':''}
       onClick={()=>{setDurationMinutes(value);setRotation(0)}}>{value} Min.</button>)}
     </div></div>
    {trainingFocus==='combined'&&<div className="ms-config-card"><span>KOMBINIERTER MIX</span><strong>Ausrüstung für diese Einheit</strong>
     <div className="ms-duration-options" role="group" aria-label="Kettlebell im kombinierten Training">
      <button type="button" aria-pressed={!combinedKettlebell} className={!combinedKettlebell?'is-selected':''}
       disabled={!!player} onClick={()=>{setCombinedKettlebell(false);setRotation(0)}}>Ohne Kettlebell</button>
      <button type="button" aria-pressed={combinedKettlebell} className={combinedKettlebell?'is-selected':''}
       disabled={!!player||!equipmentConfirmed} onClick={()=>{setCombinedKettlebell(true);setRotation(0)}}>Mit Kettlebell</button>
     </div><small>{equipmentLoading?'Ausrüstung wird geprüft …':equipmentConfirmed?'Mit Kettlebell nutzt nur dein bestätigtes Profil.':'Mit Kettlebell erst nach Bestätigung unter Einstellungen › Ausrüstung.'}</small>
    </div>}
    {(trainingFocus==='kettlebell'||combinedKettlebell)&&<div className={'ms-config-card ms-equipment-state'+(equipmentConfirmed?' is-ready':' is-blocked')}>
     <span>KETTLEBELL-PROFIL</span><strong>{equipmentConfirmed?'Ausrüstung bestätigt':'Ausrüstung fehlt'}</strong>
     {equipmentConfirmed?<small>{equipment!.kettlebellCount} Kettlebell{equipment!.kettlebellCount===1?'':'s'} · {equipment!.kettlebellWeightsKg.join(' / ')} kg · {equipment!.kettlebellExperience==='beginner'?'Einsteiger':equipment!.kettlebellExperience==='familiar'?'Geübt':'Erfahren'}{equipment!.kettlebellSwingConfirmed?' · Swing bestätigt':' · kein Swing im Auto-Mix'}</small>
      :<small>{equipmentError||'Gewichte, Anzahl und Erfahrung unter Einstellungen › Ausrüstung bestätigen. Ohne diese Angaben startet kein gewichteter Mix.'}</small>}
    </div>}
   </div>
  </section>
  {!visiblePlan?<section className="ss-session ms-session" aria-label="Kettlebell Übungsbibliothek">
   <div className="ss-section-title"><div><span>KRAFT & LAUFSTABILITÄT</span><h2>{equipmentLoading?'Ausrüstung wird geprüft …':'Kettlebell-Mix noch gesperrt'}</h2><p>{equipmentError||'Ein gewichteter Mix wird erst erstellt, wenn verfügbare Gewichte, Anzahl und Erfahrung im Ausrüstungsprofil bestätigt sind. Die Bibliothek bleibt zum Nachschlagen verfügbar.'}</p></div></div>
  </section>:<section className="ss-session ms-session">
   <div className="ss-section-title">
    <div><span>DEIN MIX / AUSGEWOGEN STATT BELIEBIG</span>
     <h2>{focusLabel}</h2>
     <p>{trainingFocus==='mobility'?'Ruhige Mobilisation ohne Kraftintervalle. Bewegungsumfang kontrollieren, nicht erzwingen.':trainingFocus==='stabi'?plan.strengthIds.length+' Stabilitätsbewegungen, 3 Runden · Fokus auf Körpermitte, Hüfte und Beinachse.':plan.strengthIds.length+' Kraftbewegungen, 3 Runden · Mobilität am Anfang und Ende. Die Varianten wechseln.'}</p></div>
    <div className="ss-session-stat"><strong>{plan.minutes}</strong><small>Minuten</small></div>
   </div>
   <div className="ms-structure" aria-label={'Aufteilung der '+plan.minutes+' Minuten'}>
    {trainingFocus==='mobility'?<div style={{flex:plan.minutes}}><b>{plan.minutes}'</b><small>Mobility</small></div>:<>
    <div style={{flex:plan.warmupMinutes}}><b>{plan.warmupMinutes}'</b><small>Warm-up</small></div>
    <div style={{flex:plan.strengthMinutes}}><b>{plan.strengthMinutes}'</b><small>{trainingFocus==='stabi'?'Stabi':includeKettlebell?'Kraft / Kettlebell':'Kraft / Stabi'}</small></div>
    <div style={{flex:plan.cooldownMinutes}}><b>{plan.cooldownMinutes}'</b><small>Mobility</small></div></>}
   </div>
   <div className="ms-plan-preview">
    {(['warmup','strength','cooldown'] as const).map(part=>{
     const steps=plan.steps.filter(x=>x.part===part)
     if(!steps.length)return null
     const unique=part==='strength'?steps.filter(x=>x.round===1):steps.filter((s,i)=>steps.findIndex(x=>x.exerciseId===s.exerciseId)===i)
     return <div className="ms-plan-section" key={part}>
      <div className="ms-plan-heading"><strong>{movementLabel(part)}</strong>
       <span>{part==='strength'?Math.round(steps.length/3)+' Bewegungen × 3 Runden':steps.length+' Min.'}</span></div>
      <div className="ms-plan-exercises">{unique.map((s,i)=>{
       const e=byId.get(s.exerciseId)
       return <button type="button" key={s.exerciseId+'-'+i}
        onClick={()=>e&&setDetail(e)} title="Übungsanleitung öffnen">
        <span>{e?.name||s.exerciseId}</span><small>{part==='strength'?(e?.kettlebellDose?'Kettlebell · '+kettlebellDoseLabel(e):s.pattern.replace('-',' ')):'Mobility'}</small>
       </button>
      })}</div>
     </div>
    })}
   </div>
   {plan.includeKettlebell&&<div className="ms-load-note"><strong>Bestätigte Gewichte: {plan.kettlebellWeightsKg.join(' / ')} kg</strong><span>GARMIN_AI wählt kein Gewicht automatisch und erhöht nichts selbstständig. Wiederholungen bleiben die Technik-Richtwerte der jeweiligen Übung.</span></div>}
   <div className="ss-actions">
    <button className="ss-main-action" type="button" onClick={begin} disabled={!!player}>
     <Icon name="play"/> {plan.minutes}-Minuten-Einheit starten</button>
    <button className="ss-alt-action" type="button" onClick={mixAgain} disabled={!!player}>
     Neu zusammenstellen</button>
   </div>
   <p className="ms-caption">Die Mischung ist ein Vorschlag, keine automatische Trainingsfreigabe.
    Für echten Zugkraftaufbau im oberen Rücken wäre später ein Widerstand nötig – Bodenübungen trainieren hier vor allem die Schulterblätter.
    Die Rotation vermeidet – soweit bekannte Übungsdaten vorliegen – Wiederholungen aus den letzten sieben Tagen und erhält die Bewegungsmuster. Start mit 5-Sekunden-Countdown, 3‑2‑1-Tönen, Halbzeit-Signal für einseitige Übungen und aktiviertem Bildschirm-Wachhalten (wenn unterstützt).</p>
  </section>}
  <section className={'ss-library '+(libraryOpen?'is-open':'is-collapsed')} aria-label="Übungsbibliothek">
   <div className="ss-section-title"><div>
    <span>DEINE ÜBUNGSBIBLIOTHEK</span><h2>Alle Übungen, ein Studio.</h2>
    <p>Technik, häufige Fehler und leichtere/schwerere Varianten aus Endurance Intelligence.
     Körpergewichtsübungen ohne Geräte und Kettlebell-Technik mit klarer Ausrüstungsangabe. Ausgangsdosierungen sind Richtwerte, keine persönliche Trainingsvorgabe.</p></div>
    <div className="ss-library-summary">
     <span className="ss-count">{catalogue.length} Übungen</span>
     <button type="button" className="ss-library-toggle" aria-expanded={libraryOpen}
      aria-controls="movement-exercise-library" onClick={()=>setLibraryOpen(open=>!open)}>
      {libraryOpen?'Übungen einklappen':'Übungen anzeigen'}</button>
    </div></div>
   {libraryOpen&&<div id="movement-exercise-library" className="ss-library-content">
    <div className="ss-filters">
     <input type="search" value={search} onChange={e=>setSearch(e.target.value)}
      placeholder="Übung suchen …" aria-label="Übungen suchen"/>
     <div>{categories.map(cat=><button type="button" key={cat.id}
      className={focus===cat.id?'active':''} aria-pressed={focus===cat.id}
      onClick={()=>setFocus(cat.id)}>{cat.name}</button>)}</div>
    </div>
    <div className="ss-exercises">{exercises.map(exercise=>
     <article className="ss-exercise" key={exercise.id}>
      <div className="ss-exercise-icon"><Icon name={exercise.focusAreas?.includes('core')?'shield-check':exercise.focusAreas?.includes('ankle')?'footprints':'activity'}/></div>
      <div className="ss-exercise-info">
       <span>{exercise.group} · {exercise.kettlebellDose?kettlebellDoseLabel(exercise):(exercise.seconds||60)+' Sek.'}</span>
       <h3>{exercise.name}</h3><p>{exercise.purpose||exercise.instruction}</p>{exercise.kettlebellDose&&<small>{exercise.kettlebellDose.bells===2?'2 gleich schwere Kettlebells':'1 Kettlebell'}{exercise.kettlebellDose.techniqueRequired?' · Nur bei sicherer Technik':''}</small>}</div>
      <div className="ss-exercise-art"><ExerciseComic id={exercise.id} name={exercise.name} compact/></div>
      <div className="ss-exercise-buttons">
       <button type="button" onClick={()=>setDetail(exercise)}>Anleitung öffnen</button>
       {visiblePlan&&plan.exerciseIds.includes(exercise.id)&&
        <span className="ms-in-session">✓ Im heutigen Mix</span>}
      </div>
     </article>)}</div>
   </div>}
  </section>
  <section className="ss-history">
   <div className="ss-section-title"><div><span>DEINE LETZTEN EINHEITEN</span>
    <h2>Konstanz statt Punktesammeln.</h2><p>Garmin und bestätigte, manuelle Stabi-/Mobility-Einheiten.</p></div></div>
   {loading&&<p>Lade Verlauf …</p>}
   {error&&<p className="ss-error" role="alert">{error}</p>}
   <div className="ss-history-list">{records.map(r=><div className="ss-history-item" key={r.id}>
    <span>🧘</span><div><strong>{r.name}</strong><small>{short(r.date)} · {r.source}{r.actuals?' · '+r.actuals:''}</small></div>
    <b>{r.minutes} Min.</b></div>)}</div>
   {!loading&&!records.length&&<p className="ss-info">Noch keine Einträge vorhanden.</p>}
   <p className="ms-caption">Weitere Ausdauerbelastungen fließen über Garmin in den Coach ein – ohne künstliche Umrechnung in Laufkilometer.</p>
  </section>
  {detail&&<div className="ss-overlay" role="presentation" onPointerDown={e=>{
   if(e.target===e.currentTarget)setDetail(null)}}>
   <section className="ss-detail" role="dialog" aria-modal="true" aria-label={'Anleitung '+detail.name}>
    <button type="button" className="ss-close" onClick={()=>setDetail(null)} aria-label="Schließen">×</button>
    <span className="ss-kicker">{detail.group} / COACH-GEPRÜFTE ÜBUNGEN</span>
    <h2>{detail.name}</h2><p>{detail.quickStart||detail.instruction}</p>
    <div className="ss-detail-illustration">
     <ExerciseComic id={detail.id} name={detail.name} priority/>
    </div>
    <div className="ss-detail-meta"><span>{detail.kettlebellDose?kettlebellDoseLabel(detail):(detail.seconds||60)+' Sekunden'}</span>
     <span>{detail.kettlebellDose?(detail.kettlebellDose.bells===2?'2 gleich schwere Kettlebells':'1 Kettlebell'):'Ohne Geräte · ggf. weiche Unterlage'}</span></div>
    {detail.kettlebellDose&&<p className="ms-caption">Ausgangsdosierung: Gewicht und Wiederholungen an Erfahrung und Belastbarkeit anpassen. Technik vor Last; bei Schmerzen abbrechen. {detail.kettlebellDose.techniqueRequired?'Swing nur bei sicher erlernter Technik; sonst Deadlift.':''}</p>}
    <h3>So geht's</h3><ol>{(detail.steps||[]).map((s,i)=><li key={i}>{s}</li>)}</ol>
    <div className="ss-guide-grid">
     <div><h3>Darauf achten</h3><ul>{(detail.cues||[]).map((s,i)=><li key={i}>{s}</li>)}</ul></div>
     <div><h3>Typische Fehler</h3><ul>{(detail.mistakes||[]).map((s,i)=><li key={i}>{s}</li>)}</ul></div></div>
    <div className="ss-easier"><p><b>Leichter:</b> {detail.easier||'Bewegung leichter ausführen.'}</p>
     <p><b>Schwieriger:</b> {detail.harder||'Bewegung kontrollierter oder einbeinig ausführen.'}</p></div>
    
    <button className="ss-main-action" type="button" onClick={()=>setDetail(null)}>Zurück zum Training</button>
   </section></div>}
  {player&&<div className="ss-overlay" role="presentation">
   <section className={'ss-player ms-phase-'+phase} role="dialog" aria-modal="true" aria-label={plan.minutes+'-Minuten-Ergänzungstraining'}>
    <span className="ss-kicker">WORKOUT PLAYER / {current?movementLabel(current.part).toUpperCase():'FERTIG'}</span>
    <h2>{player.done?plan.minutes+' Minuten geschafft.':player.prestart?'Bereit machen':player.rest?(player.remaining<=MOVEMENT_PREP_SECONDS?'5-Sekunden-Wechsel':'Erholung'):currentExercise?.name||'Übung'}</h2>
    {player.rest&&shownExercise&&<p className="ss-player-next">
     <strong>Als Nächstes:</strong> {shownExercise.name}</p>}
    <p>{player.done?'Einheit abgeschlossen. Gute Arbeit.':
     (current?.part==='strength'?'Runde '+current.round+' von 3 · ':'')+
     'Schritt '+(player.index+1)+' von '+plan.steps.length+
     (phase==='prepare'?' · Start in 5 Sekunden':phase==='rest'?' · Erholungszeit':phase==='switch'?' · nächste Übung vorbereiten':phase==='side-change'?' · Seite wechseln':phase==='paused'?' · Timer gestoppt':' · Kontrolliert ausführen')}</p>
    {!player.done&&shownExercise&&<div className="ss-player-art">
     <ExerciseComic id={shownExercise.id} name={shownExercise.name} priority/>
    </div>}
    <div className="ss-player-timer" aria-live="off">{formatClock(player.remaining)}</div>
    <div className="ms-phase-banner" role="status" aria-live="polite">
     <span className="ms-phase-symbol" aria-hidden="true">{phaseMessage.icon}</span>
     <div><strong>{phaseMessage.headline}</strong><small>{phaseMessage.hint}</small></div>
    </div>
    {sideMovement&&<div className={'ms-side-prompt'+(sideSwitchNow?' is-switching':'')} role="status">
     {sideSwitchNow?'↔ SEITE / FUSS WECHSELN · '+player.remaining+' SEK.':!player.secondSide?
      'Erste Seite · dann 5 Sekunden wechseln':'Zweite Seite ausführen'}
    </div>}
    {!player.done&&player.running&&player.remaining<=3&&<div className="ms-countdown" aria-live="off">
     {player.prestart||player.rest||player.sideChange?'Los in ':'Noch '}{player.remaining} · {player.sideChange?'andere Seite starten':player.prestart||player.rest?'gleich starten':'Übung endet'}</div>}
    {!player.done&&<div className="ms-device-status" role="status">
     <span>{wakeStatus==='active'?'☀ Display bleibt an':wakeStatus==='pending'?'Display wird aktiviert …':
      wakeStatus==='unsupported'?'Display-Wachhalten hier nicht unterstützt':
      wakeStatus==='unavailable'?'Display-Wachhalten vom Gerät abgelehnt':
      'Display-Wachhalten bei laufender Session'}</span>
     <button type="button" aria-pressed={soundOn} onClick={()=>{
      if(!soundOn)unlockAudio()
      else{setWorkoutAudioSession(false);setAudioState('idle')}
      setSoundOn(s=>!s)
     }}>{soundOn?'🔊 Piep-Töne an':'🔇 Piep-Töne aus'}</button>
     <button type="button" onClick={()=>unlockAudio(true)}>♪ Ton testen</button>
     {soundOn&&<small>{audioState==='ready'?'Audio aktiviert':audioState==='blocked'?
      'Ton blockiert: Handylautstärke und Lautlosmodus prüfen':'Ton mit „Ton testen“ prüfen'}</small>}
    </div>}
    {player.done&&<section className="ms-completion" aria-label="Training abschließen">
     <div className="ms-completion-head"><span>ABSCHLUSS</span><strong>Ist-Daten speichern</strong>
      <small>Nichts wird aus Sollwerten übernommen. Trage ein, was du tatsächlich gemacht hast.</small></div>
     {plannedKettlebellExercises.length>0&&<div className="ms-completion-list">
      {plannedKettlebellExercises.map(exercise=>{const actual=completionActuals[exercise.id]||{weightKg:'',volume:''};const timed=exercise.kettlebellDose?.unit==='seconds';return <div className="ms-completion-row" key={exercise.id}>
       <strong>{exercise.name}</strong>
       <label>Gewicht
        <select aria-label={'Tatsächliches Gewicht '+exercise.name} value={actual.weightKg}
         disabled={completionState!=='idle'} onChange={e=>setCompletionActuals(all=>({...all,[exercise.id]:{...actual,weightKg:e.target.value}}))}>
         <option value="">– kg</option>{plan.kettlebellWeightsKg.map(kg=><option key={kg} value={kg}>{kg} kg</option>)}
        </select></label>
       <label>{timed?'Zeit':'Wiederholungen'+(exercise.kettlebellDose?.per==='side'?' / Seite':exercise.kettlebellDose?.per==='direction'?' / Richtung':'')}
        <input aria-label={(timed?'Tatsächliche Zeit ':'Tatsächliche Wiederholungen ')+exercise.name} type="number" inputMode="numeric"
         min="1" max={timed?600:200} value={actual.volume} disabled={completionState!=='idle'}
         onChange={e=>setCompletionActuals(all=>({...all,[exercise.id]:{...actual,volume:e.target.value}}))}/>
       </label>
      </div>})}
     </div>}
     <div className="ms-completion-rpe"><span>EMPFUNDENE ANSTRENGUNG / RPE</span><strong>Wie fordernd war die Einheit?</strong>
      <div role="group" aria-label="Empfundene Anstrengung RPE">{Array.from({length:10},(_,i)=>i+1).map(value=><button type="button" key={value}
       aria-pressed={completionRpe===value} disabled={completionState!=='idle'} onClick={()=>setCompletionRpe(value)}>{value}</button>)}</div>
      <small>1 = sehr leicht · 10 = maximal</small>
     </div>
     {completionError&&<p className="ss-error" role="alert">{completionError}</p>}
     {completionState==='saved'&&<p className="ms-completion-saved" role="status">✓ Gespeichert. Kalender und Coach verwenden diese Ist-Daten.</p>}
    </section>}
    {!player.done&&shownExercise&&<div className="ss-player-guide">
     <small>{phase==='prepare'?'STARTVORBEREITUNG':phase==='rest'?'ALS NÄCHSTES – NOCH NICHT STARTEN':phase==='switch'?'NÄCHSTE ÜBUNG JETZT VORBEREITEN':phase==='side-change'?'ANDERE SEITE VORBEREITEN':phase==='paused'?'TRAINING ANGEHALTEN':'SAUBERE AUSFÜHRUNG'}</small>
     <span>{shownExercise.quickStart||shownExercise.instruction}</span>
     {shownExercise.kettlebellDose&&<span className="ms-player-load">⚖ {kettlebellDoseLabel(shownExercise)} · Gewicht aus deinem bestätigten Bestand selbst wählen.</span>}
     {(shownExercise.cues||[]).slice(0,2).map((cue,i)=>
      <span key={i}>✓ {cue}</span>)}
    </div>}
    <div className="ss-player-actions">
     {!player.done&&<button type="button" onClick={()=>{if(!player.running&&soundOn)unlockAudio();setSession(s=>s?{...s,player:{...s.player,running:!s.player.running}}:s)}}>
      {player.running?'Training anhalten':'Fortsetzen'}</button>}
     {!player.done&&<button type="button" onClick={()=>setSession(s=>s?advancePlannedMovementSession(s):s)}>Nächster Abschnitt</button>}
     {player.done&&completionState!=='saved'&&<button type="button" disabled={completionState==='saving'} onClick={()=>void saveCompletedPlayerSession()}>
      {completionState==='saving'?'Wird gespeichert …':'Einheit & Ist-Daten speichern'}</button>}
     <button type="button" onClick={()=>setSession(null)}>{player.done&&completionState!=='saved'?'Ohne Speichern schließen':player.done?'Fertig':'Schließen'}</button>
    </div>
    <p>Eigene Comic-Illustrationen · Technik vor Tempo. {trainingFocus==='mobility'?'55 Sekunden Mobilisation und 5 Sekunden Wechsel (letzter Schritt 60 Sekunden).':'40 Sekunden Arbeit / 20 Sekunden Wechsel im Kraftteil (15 Sekunden Erholung + 5 Sekunden Vorbereitung).'} Einseitige Übungen: zur Halbzeit fünf Sekunden Seitenwechselpause; Gesamtdauer bleibt exakt {plan.minutes} Minuten.
     Keine automatische Übertragung an Garmin.</p>
   </section></div>}
 </section>
}
