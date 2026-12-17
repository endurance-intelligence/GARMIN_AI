/**
 * GARMIN_AI race fuel road map — read-only plan, never actual consumption.
 * One row per explicitly entered race checkpoint; never invent aid stations
 * or count unconfirmed on-course food, drink or caffeine.
 *
 * This is guidance on when to favor small snacks or use a scheduled longer
 * stop for tolerated solids, not a physiological prescription.
 */
import {buildRunnerFocus} from './raceRunnerFocus.mjs'

const finite=x=>typeof x==='number'&&Number.isFinite(x)
const one=x=>Math.round(x*10)/10

export function buildRaceFuelRoadmap({
 checkpoints=[],gelEvents=null,aidEvents=null,eventMenu=null,
 targetCarbsGPerHour=null,ownDrinkCarbsGPerHour=0,manualPortions=[]
}={}){
 if(!Array.isArray(checkpoints)||!checkpoints.length||
    checkpoints.length>100||checkpoints.some((r,i)=>
     !Number.isInteger(r?.index)||r.index!==i+1||
     !finite(r.arrivalMinutes)||!finite(r.departureMinutes)||
     r.arrivalMinutes<0||r.departureMinutes<r.arrivalMinutes))
  return {status:'missing',rounds:[],planOnly:true}

 const manualByIndex=new Map()
 for(const portion of Array.isArray(manualPortions)?manualPortions:[]){
  if(!portion||portion.planOnly!==true||!finite(portion.minute)||!portion.nutrients)continue
  const explicit=checkpoints.findIndex(c=>c.passageId&&c.passageId===portion.passageId)
  const index=explicit>=0?explicit:checkpoints.findIndex(c=>portion.minute<=c.departureMinutes)
  if(index<0)continue
  const list=manualByIndex.get(index)||[];list.push(portion);manualByIndex.set(index,list)
 }
 const rounds=checkpoints.map((c,i)=>{
  const focus=buildRunnerFocus({checkpoints,completed:i,
   gelEvents,aidEvents,elapsedMinutes:null,eventMenu})
  const meal=focus.meal
  const phase=c.arrivalMinutes<240?'early':c.arrivalMinutes<600?'middle':'late'
  const breakType=c.finish?'finish':
   Number(c.longBreakMinutes)>0?'long':'short'
  const phaseName=phase==='early'?'Frühe Phase':
   phase==='middle'?'Mittlere Phase':'Späte Phase'
  const pauseName=breakType==='finish'?'Ziel':
   breakType==='long'?'Lange Pause':'Kurze Pause'
  const coachHint=breakType==='finish'?
    'Zielrunde: Verpflegung danach nach Bedarf, keine zusätzliche Station angenommen.':
   breakType==='long'?
    phase==='late'?
     eventMenu?
      'Lange Pause: Schuhe/Kleidung prüfen; nur verträgliche kleine Portionen, z. B. Kartoffeln oder Brühe.':
      'Lange Pause: Schuhe/Kleidung prüfen; nur leichte verträgliche Portionen, nichts erzwingen.':
     eventMenu?
      'Lange Pause: Schuhe/Kleidung prüfen; falls an diesem Stopp verfügbar, kleine Portion Nudeln oder Kartoffeln.':
      'Lange Pause: Schuhe/Kleidung prüfen und etwas mehr feste Nahrung (z. B. Nudeln), falls erprobt und angeboten.':
   phase==='late'?
    'Kleine, gut verträgliche Portion wählen; nichts Neues ausprobieren.':
    'Kleiner Snack oder Getränk; geplante Gels bleiben im Plan.'
  const gelCaffeine=Array.isArray(gelEvents)&&meal?.plannedGelCount?
   gelEvents.filter(g=>{
    const from=i===0?0:checkpoints[i-1].departureMinutes
    const to=c.finish?c.arrivalMinutes+1:c.departureMinutes
    return g&&finite(g.minute)&&g.minute>=from&&g.minute<to&&
      finite(g.caffeineMg)&&g.caffeineMg>0
   }).reduce((sum,g)=>sum+g.caffeineMg,0):0
  const gelCarbsG=meal?.plannedGelCarbsG||0
  const foodCarbsG=meal?.plannedFoodCarbsG||0
  const drinkCarbsG=meal?.plannedDrinkCarbsG||0
  const manual=manualByIndex.get(i)||[]
  const manualCarbsG=one(manual.reduce((sum,p)=>sum+(finite(p.nutrients.carbsG)?p.nutrients.carbsG:0),0))
  const manualCarbsComplete=manual.every(p=>finite(p.nutrients.carbsG))
  const manualCaffeine=one(manual.reduce((sum,p)=>sum+(finite(p.nutrients.caffeineMg)?p.nutrients.caffeineMg:0),0))
  const knownCarbsG=one(gelCarbsG+foodCarbsG+drinkCarbsG+manualCarbsG)
  // One lap spans previous checkpoint DEPARTURE to this checkpoint DEPARTURE.
  // The finishing lap ends on arrival. No time or distance is inferred from GPS.
  const previousDeparture=i===0?0:checkpoints[i-1].departureMinutes
  const lapEnd=c.finish?c.arrivalMinutes:c.departureMinutes
  const lapMinutes=Math.max(0,lapEnd-previousDeparture)
  const validTarget=finite(targetCarbsGPerHour)&&
   targetCarbsGPerHour>=20&&targetCarbsGPerHour<=150
  const ownDrinkRate=finite(ownDrinkCarbsGPerHour)&&
   ownDrinkCarbsGPerHour>=0&&ownDrinkCarbsGPerHour<=150?
   ownDrinkCarbsGPerHour:0
  // This hourly rate is already deducted from the GEL plan. Include it
  // precisely once for a per-lap balance, never again in knownCarbsG.
  const ownDrinkCarbsG=one(ownDrinkRate*lapMinutes/60)
  const plannedTotalCarbsG=one(knownCarbsG+ownDrinkCarbsG)
  const targetCarbsG=validTarget?one(targetCarbsGPerHour*lapMinutes/60):null
  // A partial/unsaved gel schedule must not pretend to be a complete budget.
  const budgetReady=targetCarbsG!==null&&Array.isArray(gelEvents)&&
   Array.isArray(aidEvents)&&manualCarbsComplete
  const openCarbsG=budgetReady?
   one(Math.max(0,targetCarbsG-plannedTotalCarbsG)):null
  const sourceStatus=gelEvents===null&&aidEvents===null?'loading':
    meal?.foodConfirmed||meal?.drinkConfirmed||meal?.gelScheduled||manual.length?'partial':'unconfirmed'
  return {
   round:c.index,finish:Boolean(c.finish),phase,phaseName,
   breakType,pauseName,coachHint,arrivalMinutes:c.arrivalMinutes,
   pauseMinutes:Number(c.pauseMinutes)||0,
   primary:meal?.primary||null,primaryKind:meal?.primaryKind||null,
   alternative:meal?.alternative||null,
   foodConfirmed:Boolean(meal?.foodConfirmed),
   menuAvailable:Boolean(meal?.foodAvailableAtEvent),
   foodIsAdditional:Boolean(meal?.foodIsAdditional),
   gelNames:meal?.gelScheduled?
    [meal.primary,...meal.additionalGelNames]:[],
   gelCount:meal?.plannedGelCount||0,
   gelCarbsG:one(gelCarbsG),foodCarbsG:one(foodCarbsG),
   drinkCarbsG:one(drinkCarbsG),knownCarbsG,manualCarbsG,manualCarbsComplete,
   lapMinutes,ownDrinkCarbsG,plannedTotalCarbsG,targetCarbsG,openCarbsG,
   caffeineMg:gelCaffeine+manualCaffeine,drink:meal?.drink||null,
   sourceStatus,planOnly:true
  }
 })
 return {
  status:'ready',rounds,
  totals:{
   rounds:rounds.length,
   longStops:rounds.filter(r=>r.breakType==='long').length,
   gelCount:rounds.reduce((sum,r)=>sum+r.gelCount,0),
   gelCarbsG:one(rounds.reduce((sum,r)=>sum+r.gelCarbsG,0)),
   foodCarbsG:one(rounds.reduce((sum,r)=>sum+r.foodCarbsG,0)),
   drinkCarbsG:one(rounds.reduce((sum,r)=>sum+r.drinkCarbsG,0)),
   manualCarbsG:one(rounds.reduce((sum,r)=>sum+r.manualCarbsG,0)),
   ownDrinkCarbsG:one(rounds.reduce((sum,r)=>sum+r.ownDrinkCarbsG,0)),
   plannedTotalCarbsG:one(rounds.reduce((sum,r)=>sum+r.plannedTotalCarbsG,0)),
   targetCarbsG:rounds.every(r=>r.targetCarbsG!==null)?
    one(rounds.reduce((sum,r)=>sum+r.targetCarbsG,0)):null,
   openCarbsG:rounds.every(r=>r.openCarbsG!==null)?
    one(Math.max(0,rounds.reduce((sum,r)=>sum+r.targetCarbsG,0)-
     rounds.reduce((sum,r)=>sum+r.plannedTotalCarbsG,0))):null,
   caffeineMg:one(rounds.reduce((sum,r)=>sum+r.caffeineMg,0))
  },
  note:'Nur Planung: Keine Portion als konsumiert verbucht. Jede Runde ist ein Richtwert, kein Zwang oder tatsächlicher Verbrauch. KH aus unbestätigten Essensportionen zählen nicht. Über mehrere Runden ausgleichen, nicht hektisch nachholen.',
  planOnly:true
 }
}
