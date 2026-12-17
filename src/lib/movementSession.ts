import {EI_EXERCISES,KETTLEBELL_EXERCISES} from './eiExercises.ts'

/** A balanced, reproducible 30-minute circuit – varied, never a random grab-bag.
 * No fictitious workout readiness score. Day and rotation index only pick
 * alternatives within predefined movement patterns. Each date has a stable\n * variation; the Remix button shifts the selection without changing coverage.
 */
export type MovementPart='warmup'|'strength'|'cooldown'
export type MovementStep={exerciseId:string;part:MovementPart;round:number;workSeconds:number;restSeconds:number;pattern:string;sideSwitch:boolean}
export type MovementPlan={steps:MovementStep[];exerciseIds:string[];minutes:number;strengthIds:string[];mobilityIds:string[]}
export const MOVEMENT_MINUTES=30
export const CIRCUIT_ROUNDS=3
export const MOVEMENT_PREP_SECONDS=5
export type MovementPlayerPhase='prepare'|'work'|'rest'|'switch'|'side-change'|'paused'|'done'
export type MovementPlayer={index:number;rest:boolean;prestart:boolean;sideChange:boolean;secondSide:boolean;remaining:number;running:boolean;done:boolean}
export type MovementCue='countdown-start'|'countdown-end'|'go'
/**
 * Each session slot is 60 seconds including movement, side change and rest.
 * Strength unilateral: 20 + 5 side change + 20 + 15 rest.
 * Mobility unilateral: 25 + 5 side change + 25 + 5 rest.
 * Final unilateral cooldown: 27 + 5 side change + 28, no rest.
 */
export function movementFirstSideSeconds(step:MovementStep):number{
 if(!step.sideSwitch)return step.workSeconds
 if(step.part==='strength')return Math.floor(step.workSeconds/2)
 return Math.floor((step.workSeconds-MOVEMENT_PREP_SECONDS)/2)
}
export function movementSecondSideSeconds(step:MovementStep):number{
 if(!step.sideSwitch)return 0
 if(step.part==='strength')return step.workSeconds-movementFirstSideSeconds(step)
 return step.workSeconds-MOVEMENT_PREP_SECONDS-movementFirstSideSeconds(step)
}
export function movementRestSeconds(step:MovementStep):number{
 return step.part==='strength'&&step.sideSwitch
  ?step.restSeconds-MOVEMENT_PREP_SECONDS:step.restSeconds
}
export function movementPlayerPhase(p:MovementPlayer):MovementPlayerPhase{
 if(p.done)return 'done'
 if(!p.running)return 'paused'
 if(p.prestart)return 'prepare'
 if(p.sideChange)return 'side-change'
 if(p.rest)return p.remaining<=MOVEMENT_PREP_SECONDS?'switch':'rest'
 return 'work'
}
export function startMovementPlayer():MovementPlayer{
 return {index:0,rest:false,prestart:true,sideChange:false,secondSide:false,
  remaining:MOVEMENT_PREP_SECONDS,running:true,done:false}
}
export function advanceMovementPlayer(p:MovementPlayer,plan:MovementPlan):MovementPlayer{
 const step=plan.steps[p.index]
 if(!step)return {...p,running:false,done:true,remaining:0}
 if(p.prestart)return {...p,prestart:false,sideChange:false,secondSide:false,
  remaining:movementFirstSideSeconds(step)}
 if(p.sideChange)return {...p,sideChange:false,secondSide:true,
  remaining:movementSecondSideSeconds(step)}
 if(!p.rest&&!p.secondSide&&step.sideSwitch)return {...p,sideChange:true,
  remaining:MOVEMENT_PREP_SECONDS}
 const rest=movementRestSeconds(step)
 if(!p.rest&&rest>0)return {...p,rest:true,remaining:rest}
 const index=p.index+1
 if(index>=plan.steps.length)return {...p,running:false,done:true,remaining:0}
 return {...p,index,rest:false,prestart:false,sideChange:false,secondSide:false,
  remaining:movementFirstSideSeconds(plan.steps[index])}
}
export function tickMovementPlayer(p:MovementPlayer,plan:MovementPlan):MovementPlayer{
 if(!p.running||p.done)return p
 return p.remaining>1?{...p,remaining:p.remaining-1}:advanceMovementPlayer(p,plan)
}
/** Fires once, at the start of the actual five-second side-change phase. */
export function movementSideSwitchMoment(p:MovementPlayer,plan:MovementPlan):boolean{
 return !!plan.steps[p.index]?.sideSwitch&&p.running&&!p.done&&p.sideChange&&
  p.remaining===MOVEMENT_PREP_SECONDS
}
export function movementPlayerCue(p:MovementPlayer,plan:MovementPlan):MovementCue|null{
 if(!p.running||p.done)return null
 if(p.remaining<=3&&p.remaining>=1)
  return p.prestart||p.rest||p.sideChange?'countdown-start':'countdown-end'
 const step=plan.steps[p.index]
 if(!step||p.prestart||p.rest||p.sideChange)return null
 return p.remaining===(p.secondSide?movementSecondSideSeconds(step):movementFirstSideSeconds(step))
  ?'go':null
}
export const MOVEMENT_PATTERNS=[
 {id:'squat',alternatives:['bodyweight-squat']},
 {id:'hinge',alternatives:['glute-bridge','single-leg-glute-bridge']},
 {id:'single-leg',alternatives:['reverse-lunge']},
 {id:'push',alternatives:['push-up']},
 {id:'pull',alternatives:['reverse-snow-angel','prone-ytw']},
 {id:'core',alternatives:['dead-bug','forearm-plank','side-plank','bird-dog']},
 {id:'calf',alternatives:['calf-raise','single-leg-calf-raise','tibialis-raise']},
 {id:'shoulder',alternatives:['pike-push-up']}
] as const
const warmPool=['cat-cow','thoracic-rotation','knee-to-wall','adductor-rockback','short-foot','single-leg-balance','hip-flexor-stretch']
const coolPool=['child-pose-breathing','hip-flexor-stretch','thoracic-rotation','adductor-rockback']
const unilateralIds=new Set(EI_EXERCISES.filter(exercise=>exercise.sideSwitch).map(exercise=>exercise.id))
function dateSeed(day:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Ungültiges Trainingsdatum')
 return Math.floor(Date.parse(day+'T12:00:00Z')/86400000)
}
function choose(pool:readonly string[],step:number,index:number){
 return pool[(step+index)%pool.length]
}
export function buildMovementPlan(day:string,rotation=0):MovementPlan{
 if(!Number.isInteger(rotation)||rotation<0||rotation>9999)throw Error('Ungültige Trainingsvariation')
 const seed=dateSeed(day)+rotation
 // Every exercise requires only body weight and a clear patch of floor.\n // The prone upper-back drills are NOT equivalent to a resisted pulling movement.\n // Spread patterns across the eight strength slots. Any week-to-week
 // variation must preserve the squat/hinge/push/pull/etc. coverage.
 const strengthIds=MOVEMENT_PATTERNS.map((pattern,i)=>
  choose(pattern.alternatives,seed,i))
 const warm=Array.from({length:4},(_,i)=>choose(warmPool,seed,i))
 const cooldown=Array.from({length:2},(_,i)=>choose(coolPool,seed+1,i))
 // Exactly 4*(55+5) + 8*3*(40+20) + (55+5)+60 = 1,800 seconds.
 // Strength rests retain their 20 seconds; their final 5 are the changeover.
 // The initial 5-second countdown occurs before the 30-minute plan.
 const steps:MovementStep[]=[
  ...warm.map(exerciseId=>({exerciseId,part:'warmup' as const,round:0,workSeconds:55,restSeconds:5,pattern:'mobility',sideSwitch:unilateralIds.has(exerciseId)})),
  ...Array.from({length:CIRCUIT_ROUNDS},(_,round)=>strengthIds.map((exerciseId,i)=>({
   exerciseId,part:'strength' as const,round:round+1,workSeconds:40,restSeconds:20,pattern:MOVEMENT_PATTERNS[i].id,sideSwitch:unilateralIds.has(exerciseId)
  }))).flat(),
  ...cooldown.map((exerciseId,i)=>({exerciseId,part:'cooldown' as const,round:0,workSeconds:i===0?55:60,restSeconds:i===0?5:0,pattern:'mobility',sideSwitch:unilateralIds.has(exerciseId)}))
 ]
 const seconds=steps.reduce((sum,step)=>sum+step.workSeconds+step.restSeconds,0)
 for(const step of steps){
  const actual=movementFirstSideSeconds(step)+
   (step.sideSwitch?MOVEMENT_PREP_SECONDS+movementSecondSideSeconds(step):0)+
   movementRestSeconds(step)
  if(actual!==step.workSeconds+step.restSeconds)throw Error('Ungültige Seitenwechselzeit')
 }
 if(seconds!==MOVEMENT_MINUTES*60)throw Error('Ungültige Trainingsdauer')
 const exerciseIds=[...new Set([...warm,...strengthIds,...cooldown])]
 return {steps,exerciseIds,minutes:MOVEMENT_MINUTES,strengthIds,mobilityIds:[...warm,...cooldown]}
}

/** Four studio focuses share the original movement timer. Weighted plans stay
 * unavailable until the verified exercise and equipment integration is ready. */
export const MOVEMENT_FOCUSES=[
 {id:'stabi',name:'Stabi',description:'Stabilität & Körpermitte'},
 {id:'mobility',name:'Mobility',description:'Beweglichkeit & Mobilisation'},
 {id:'kettlebell',name:'Kettlebell',description:'Kraft & Laufstabilität'},
 {id:'combined',name:'Kombiniert',description:'Individuell zusammengestellt'}
] as const
export type MovementFocus=typeof MOVEMENT_FOCUSES[number]['id']
const stabiPools=[
 ['dead-bug','forearm-plank'],['side-plank','bird-dog'],
 ['glute-bridge','single-leg-glute-bridge'],['clamshell','reverse-lunge'],
 ['single-leg-balance','short-foot'],['calf-raise','single-leg-calf-raise'],
 ['bodyweight-squat'],['prone-ytw','reverse-snow-angel']
] as const
const mobilityPools=['cat-cow','thoracic-rotation','knee-to-wall','adductor-rockback','hip-flexor-stretch','child-pose-breathing'] as const
export function movementFocusKind(focus:Exclude<MovementFocus,'kettlebell'>):'strength'|'mobility'{
 return focus==='mobility'?'mobility':'strength'
}
export function buildFocusedMovementPlan(day:string,rotation:number,focus:MovementFocus):MovementPlan|null{
 if(focus==='kettlebell')return null
 const original=buildMovementPlan(day,rotation)
 if(focus==='combined')return original
 const seed=dateSeed(day)+rotation
 const strengthIds=focus==='stabi'?stabiPools.map((pool,i)=>choose(pool,seed,i)):[]
 const steps:MovementStep[]=focus==='stabi'?original.steps.map((step,i)=>{
  if(step.part!=='strength')return step
  const exerciseId=strengthIds[(i-4)%strengthIds.length]
  return {...step,exerciseId,pattern:'stability',sideSwitch:unilateralIds.has(exerciseId)}
 }):Array.from({length:30},(_,i)=>{
  const exerciseId=choose(mobilityPools,seed,i)
  return {exerciseId,part:i===29?'cooldown':'warmup',round:0,workSeconds:i===29?60:55,
   restSeconds:i===29?0:5,pattern:'mobility',sideSwitch:unilateralIds.has(exerciseId)}
 })
 return {steps,minutes:original.minutes,exerciseIds:[...new Set(steps.map(s=>s.exerciseId))],
  strengthIds,mobilityIds:[...new Set(steps.filter(s=>s.part!=='strength').map(s=>s.exerciseId))]}
}


/** P12.3 smart planner. The legacy 30-minute builders above remain intact for
 * backwards compatibility; the Studio uses this explicit configuration path.
 * One plan slot is one minute, so all supported durations are exact.
 */
export const MOVEMENT_DURATIONS=[15,20,30,45] as const
export type MovementDuration=typeof MOVEMENT_DURATIONS[number]
export type MovementKettlebellExperience='beginner'|'familiar'|'experienced'
export type MovementEquipment={
 kettlebellWeightsKg:number[];
 kettlebellCount:number;
 kettlebellExperience:MovementKettlebellExperience|null;
 kettlebellSwingConfirmed:boolean
}
export type SmartMovementConfig={
 day:string;
 rotation:number;
 focus:MovementFocus;
 durationMinutes:MovementDuration;
 includeKettlebell:boolean;
 equipment?:MovementEquipment|null;
 recentExerciseIds?:readonly string[]
}
export type SmartMovementPlan=MovementPlan&{
 focus:MovementFocus;
 includeKettlebell:boolean;
 warmupMinutes:number;
 strengthMinutes:number;
 cooldownMinutes:number;
 kettlebellWeightsKg:number[];
 kettlebellExperience:MovementKettlebellExperience|null;
 recentExerciseIds:string[]
}
const smartLayouts:Record<MovementDuration,{warm:number;strength:number;cool:number}>={
 15:{warm:2,strength:12,cool:1},
 20:{warm:3,strength:15,cool:2},
 30:{warm:4,strength:24,cool:2},
 45:{warm:5,strength:36,cool:4}
}
const kettlebellPools=[
 {pattern:'squat',ids:['goblet-squat']},
 {pattern:'hinge',ids:['kettlebell-deadlift','single-leg-romanian-deadlift','kettlebell-swing']},
 {pattern:'single-leg',ids:['kettlebell-reverse-lunge','kettlebell-split-squat','single-leg-romanian-deadlift']},
 {pattern:'pull',ids:['kettlebell-single-arm-row']},
 {pattern:'push',ids:['half-kneeling-press']},
 {pattern:'core',ids:['suitcase-carry','kettlebell-around-the-world']},
 {pattern:'shoulder',ids:['kettlebell-halo']},
 {pattern:'carry',ids:['suitcase-carry']}
] as const
const kettlebellIdSet=new Set(KETTLEBELL_EXERCISES.map(x=>x.id))
function validSmartDuration(value:number):value is MovementDuration{
 return MOVEMENT_DURATIONS.includes(value as MovementDuration)
}
function smartChoose(pool:readonly string[],seed:number,index:number,recent:Set<string>){
 const start=((seed+index)%pool.length+pool.length)%pool.length
 for(let offset=0;offset<pool.length;offset++){
  const id=pool[(start+offset)%pool.length]
  if(!recent.has(id))return id
 }
 return pool[start]
}
function smartMobilitySteps(day:string,rotation:number,minutes:number){
 const seed=dateSeed(day)+rotation
 return Array.from({length:minutes},(_,i)=>{
  const exerciseId=choose(mobilityPools,seed,i)
  const last=i===minutes-1
  return {exerciseId,part:last?'cooldown' as const:'warmup' as const,round:0,
   workSeconds:last?60:55,restSeconds:last?0:5,pattern:'mobility',sideSwitch:unilateralIds.has(exerciseId)}
 })
}
function eligibleKettlebellIds(equipment:MovementEquipment){
 const experience=equipment.kettlebellExperience
 return new Set(KETTLEBELL_EXERCISES.filter(exercise=>{
  if(exercise.id==='kettlebell-swing')return experience!=='beginner'&&equipment.kettlebellSwingConfirmed
  if(exercise.id==='single-leg-romanian-deadlift')return experience!=='beginner'
  return true
 }).map(x=>x.id))
}
function confirmedKettlebellEquipment(equipment:MovementEquipment|null|undefined){
 return !!equipment&&equipment.kettlebellWeightsKg.length>0&&equipment.kettlebellCount>0&&!!equipment.kettlebellExperience
}
function smartBodyweightStrength(seed:number,count:number,recent:Set<string>,stabiOnly:boolean){
 const result:Array<{exerciseId:string;pattern:string}>=[]
 for(let i=0;i<count;i++){
  const p=stabiOnly?stabiPools[i%stabiPools.length]:MOVEMENT_PATTERNS[i%MOVEMENT_PATTERNS.length]
  const ids=('alternatives' in p?p.alternatives:p) as readonly string[]
  result.push({exerciseId:smartChoose(ids,seed,i,recent),pattern:stabiOnly?'stability':('id' in p?p.id:'stability')})
 }
 return result
}
function smartKettlebellStrength(seed:number,count:number,recent:Set<string>,equipment:MovementEquipment){
 const eligible=eligibleKettlebellIds(equipment)
 const allSafe=kettlebellPools.flatMap(x=>x.ids).filter(id=>eligible.has(id))
 const result:Array<{exerciseId:string;pattern:string}>=[]
 for(let i=0;i<count;i++){
  const p=kettlebellPools[i%kettlebellPools.length]
  const pool=p.ids.filter(id=>eligible.has(id))
  const safe=pool.length?pool:allSafe
  if(!safe.length)throw Error('Keine geeignete Kettlebell-Übung verfügbar')
  result.push({exerciseId:smartChoose(safe,seed,i,recent),pattern:p.pattern})
 }
 return result
}
function verifySmartPlan(plan:MovementPlan,expectedMinutes:number){
 const seconds=plan.steps.reduce((sum,step)=>sum+step.workSeconds+step.restSeconds,0)
 if(seconds!==expectedMinutes*60)throw Error('Ungültige Trainingsdauer')
 for(const step of plan.steps){
  const actual=movementFirstSideSeconds(step)+
   (step.sideSwitch?MOVEMENT_PREP_SECONDS+movementSecondSideSeconds(step):0)+
   movementRestSeconds(step)
  if(actual!==step.workSeconds+step.restSeconds)throw Error('Ungültige Seitenwechselzeit')
 }
}
/** Build a safe, deterministic session from confirmed per-session choices.
 * The include-Kettlebell choice never mutates the equipment profile. A loaded
 * exercise can only appear when the profile explicitly confirms current gear.
 */
export function buildSmartMovementPlan(config:SmartMovementConfig):SmartMovementPlan|null{
 if(!Number.isInteger(config.rotation)||config.rotation<0||config.rotation>9999)throw Error('Ungültige Trainingsvariation')
 if(!validSmartDuration(config.durationMinutes))throw Error('Ungültige Trainingsdauer')
 const seed=dateSeed(config.day)+config.rotation
 const recent=new Set((config.recentExerciseIds||[]).filter(id=>EI_EXERCISES.some(x=>x.id===id)))
 const needsKettlebell=config.focus==='kettlebell'||(config.focus==='combined'&&config.includeKettlebell)
 if(needsKettlebell&&!confirmedKettlebellEquipment(config.equipment))return null
 const equipment=config.equipment||null
 if(config.focus==='mobility'){
  const steps=smartMobilitySteps(config.day,config.rotation,config.durationMinutes)
  const plan:SmartMovementPlan={steps,exerciseIds:[...new Set(steps.map(x=>x.exerciseId))],minutes:config.durationMinutes,
   strengthIds:[],mobilityIds:[...new Set(steps.map(x=>x.exerciseId))],focus:config.focus,includeKettlebell:false,
   warmupMinutes:config.durationMinutes-1,strengthMinutes:0,cooldownMinutes:1,kettlebellWeightsKg:[],
   kettlebellExperience:null,recentExerciseIds:[...recent]}
  verifySmartPlan(plan,config.durationMinutes);return plan
 }
 const layout=smartLayouts[config.durationMinutes]
 const uniqueStrength=layout.strength/3
 let selected:Array<{exerciseId:string;pattern:string}>
 if(config.focus==='kettlebell'){
  selected=smartKettlebellStrength(seed,uniqueStrength,recent,equipment!)
 }else if(config.focus==='stabi'){
  selected=smartBodyweightStrength(seed,uniqueStrength,recent,true)
 }else if(config.includeKettlebell){
  const body=smartBodyweightStrength(seed,Math.ceil(uniqueStrength/2),recent,false)
  const bells=smartKettlebellStrength(seed+3,Math.floor(uniqueStrength/2),recent,equipment!)
  selected=Array.from({length:uniqueStrength},(_,i)=>i%2===0?body[Math.floor(i/2)]:bells[Math.floor(i/2)])
 }else{
  selected=smartBodyweightStrength(seed,uniqueStrength,recent,false)
 }
 const warm=Array.from({length:layout.warm},(_,i)=>smartChoose(warmPool,seed,i,recent))
 const cooldown=Array.from({length:layout.cool},(_,i)=>smartChoose(coolPool,seed+1,i,recent))
 const steps:MovementStep[]=[
  ...warm.map(exerciseId=>({exerciseId,part:'warmup' as const,round:0,workSeconds:55,restSeconds:5,pattern:'mobility',sideSwitch:unilateralIds.has(exerciseId)})),
  ...Array.from({length:3},(_,round)=>selected.map(item=>({exerciseId:item.exerciseId,part:'strength' as const,round:round+1,
   workSeconds:40,restSeconds:20,pattern:item.pattern,sideSwitch:unilateralIds.has(item.exerciseId)}))).flat(),
  ...cooldown.map((exerciseId,i)=>({exerciseId,part:'cooldown' as const,round:0,
   workSeconds:i===cooldown.length-1?60:55,restSeconds:i===cooldown.length-1?0:5,pattern:'mobility',sideSwitch:unilateralIds.has(exerciseId)}))
 ]
 const exerciseIds=[...new Set(steps.map(x=>x.exerciseId))]
 const plan:SmartMovementPlan={steps,exerciseIds,minutes:config.durationMinutes,
  strengthIds:[...new Set(selected.map(x=>x.exerciseId))],
  mobilityIds:[...new Set([...warm,...cooldown])],
  focus:config.focus,includeKettlebell:needsKettlebell,
  warmupMinutes:layout.warm,strengthMinutes:layout.strength,cooldownMinutes:layout.cool,
  kettlebellWeightsKg:needsKettlebell?[...(equipment?.kettlebellWeightsKg||[])]:[],
  kettlebellExperience:needsKettlebell?(equipment?.kettlebellExperience||null):null,
  recentExerciseIds:[...recent]}
 if(!needsKettlebell&&plan.exerciseIds.some(id=>kettlebellIdSet.has(id)))throw Error('Gewichtete Übung ohne Kettlebell-Freigabe')
 if(needsKettlebell&&!plan.exerciseIds.some(id=>kettlebellIdSet.has(id)))throw Error('Kettlebell-Mix ohne Kettlebell-Übung')
 verifySmartPlan(plan,config.durationMinutes)
 return plan
}


/** The selected preview is the session's single source of truth once started.
 * Background profile/history refreshes may update future previews, never the running
 * exercise sequence, timing, confirmed start weights or completion identity.
 */
export type StartedMovementSession={plan:SmartMovementPlan;player:MovementPlayer}
export function startPlannedMovementSession(plan:SmartMovementPlan):StartedMovementSession{
 return {plan,player:startMovementPlayer()}
}
export function tickPlannedMovementSession(session:StartedMovementSession):StartedMovementSession{
 const player=tickMovementPlayer(session.player,session.plan)
 return player===session.player?session:{...session,player}
}
export function advancePlannedMovementSession(session:StartedMovementSession):StartedMovementSession{
 return {...session,player:advanceMovementPlayer(session.player,session.plan)}
}
