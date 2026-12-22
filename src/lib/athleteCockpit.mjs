import {normalizeRacePortfolio,upcomingRaceGoals,goalIdentity} from './goalPortfolio.mjs'
import {workspaceDate,normalizeWorkspaceRoute} from './workspaceRoute.mjs'

// A read-only view of the existing authenticated snapshot. Never infer a
// completed session from the plan or replace a missing measure with zero.
const dayMs=86400000
const number=(value)=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null
const validId=value=>typeof value==='string'||typeof value==='number'?String(value).trim():''
export function athleteCockpit(snapshot,today){
 if(!snapshot||!workspaceDate(today))return null
 const portfolio=snapshot.racePortfolio
 const portfolioKnown=!!portfolio&&Object.hasOwn(portfolio,'primary')&&Array.isArray(portfolio.others)
 const goal=portfolioKnown?upcomingRaceGoals(normalizeRacePortfolio(portfolio),today)[0]??null:null
 const route=goal&&normalizeWorkspaceRoute({page:'race',goalId:goal.id,goalKey:goalIdentity(goal)})
 const nextRace=goal?{goal,route:route??null,days:Math.round((Date.parse(goal.race_date+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/dayMs)}:null
 const rows=new Map(),conflicts=new Set()
 for(const board of Array.isArray(snapshot.boards)?snapshot.boards:[]){
  for(const a of Array.isArray(board?.activities)?board.activities:[]){
   if(!a||!/run|jog|trail|treadmill/i.test(String(a.sport_type??'')))continue
   const id=validId(a.activity_id),start=typeof a.start_time_local==='string'?a.start_time_local:''
   const date=start.slice(0,10)
   if(!/^[A-Za-z0-9_-]{1,100}$/.test(id)||!workspaceDate(date)||date>today)continue
   const time=/^\d{4}-\d{2}-\d{2}[T ]([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?/.exec(start)?.[0].slice(11)??''
   const item={id,date,time,name:typeof a.activity_name==='string'&&a.activity_name.trim()?a.activity_name.trim():'Laufaufzeichnung',distanceM:number(a.distance_m),durationS:number(a.duration_s)}
   const old=rows.get(id)
   if(old&&JSON.stringify(old)!==JSON.stringify(item))conflicts.add(id)
   else rows.set(id,item)
  }
 }
 const recent=[...rows.values()].filter(r=>!conflicts.has(r.id)).sort((a,b)=>b.date.localeCompare(a.date)||b.time.localeCompare(a.time)||a.id.localeCompare(b.id))
 const todayCount=recent.filter(r=>r.date===today).length
 return {portfolioKnown,nextRace,recent:recent.slice(0,Math.max(2,todayCount)),conflictingRecordings:conflicts.size}
}
