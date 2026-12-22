import {calendarRaceGoals} from './goalPortfolio.mjs'
import {coachDayPresentation} from './coachDayPresentation.mjs'
import {calendarPlanCompletion,calendarLogicalProjection} from './calendarPlanCompletion.mjs'
import {monthBounds,collectActual,sportGroup} from './trainingHistory.mjs'
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
export function calendarMonthDays(month,{today,activities=[],manual=[],plans=[],coachDays=[],options=[],choices=[],actualAvailable=false,logicalGroups=[],planHistoryFrom=null,trackLinks=[],completionSnapshot,raceGoals=[]}={}){
 const b=monthBounds(month)
 if(!b)return []
 // Reconcile manual logs against original IDs before projecting confirmed groups.
 return Array.from({length:Math.round((Date.parse(b.rangeEnd)-Date.parse(b.rangeStart))/86400000)+1},(_,i)=>{
  const date=shift(b.rangeStart,i)
  const races=calendarRaceGoals(raceGoals,date)
  const allSaved=plans.filter(p=>p.training_date===date&&p.state!=='cancelled')
  const completion=actualAvailable?calendarPlanCompletion({date,today,plans,activities,snapshot:completionSnapshot,trackLinks}):null
  const saved=allSaved.filter(p=>!completion?.byPlan.has(p.id))
  const dayActivities=activities.filter(a=>String(a?.start_time_local||'').slice(0,10)===date)
  const dayManual=manual.filter(a=>a?.session_date===date)
  const projected=calendarLogicalProjection(dayActivities,logicalGroups,completion)
  const done=actualAvailable?collectActual(dayActivities,dayManual,today,projected.groups):[]
  const linked=trackLinks.find(l=>l.date===date&&allSaved.some(p=>p.id===l.planId))
  // Confirmed or completed dates suppress unaccepted Coach proposals.
  const coach=coachDays.find(d=>d.date===date&&(d.kind==='race'||d.selectedGroup||d.approvable&&!d.decision||coachDayPresentation(d).taperRecovery))
  const groups=choices.filter(c=>c.training_date===date&&c.choice==='selected'&&c.option_code!==linked?.code).flatMap(c=>{const option=options.find(o=>o.code===c.option_code&&o.enabled);return option?[{code:option.code,title:option.title}]:[]})
  const suggestion=coach&&!races.length&&date>=today&&(coach.kind==='race'||coach.selectedGroup&&coach.selectedGroup.code!==linked?.code||(!saved.length&&!done.length))?coach:null
  return {date,groups,races,matchedTitle:completion?.byActivity.values().next().value?.title??null,rest:!races.length&&!groups.length&&isRecordedRestDay(date,today,actualAvailable,planHistoryFrom,done.length,saved.length),inMonth:date>=b.start&&date<=b.end,actual:actualAvailable?done:null,saved:saved.map(p=>({id:p.id,title:p.title,kind:sportGroup(p.sport,p.title),state:p.state})),suggestion}
 })
}
export function shiftCalendarMonth(month,delta){
 if(!monthBounds(month)||!Number.isInteger(delta))return null
 const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta)
 return d.toISOString().slice(0,7)
}
export function calendarWeekOffset(day,today){
 if(!monthBounds(day?.slice(0,7))||!monthBounds(today?.slice(0,7)))return null
 const a=Date.parse(day+'T12:00:00Z'),b=Date.parse(today+'T12:00:00Z')
 if(!Number.isFinite(a)||!Number.isFinite(b)||new Date(a).toISOString().slice(0,10)!==day||new Date(b).toISOString().slice(0,10)!==today)return null
 const mon=n=>n-((new Date(n).getUTCDay()+6)%7)*86400000
 return Math.round((mon(a)-mon(b))/(7*86400000))
}

/** Empty is not evidence of rest until both data sources cover the past day. */
export function isRecordedRestDay(date,today,actualAvailable,planHistoryFrom,actualCount,savedCount){
 return !!actualAvailable&&typeof planHistoryFrom==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(planHistoryFrom)&&date>=planHistoryFrom&&date<today&&actualCount===0&&savedCount===0
}
