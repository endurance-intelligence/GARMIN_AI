/** Assign one recorded activity to at most one recurring option. Ambiguity
 * stays open rather than falsely marking a commitment as completed. */
import {sportGroup} from './trainingHistory.mjs'
export type EvidenceActivity={activity_id?:string;start_time_local:string;sport_type:string;duration_s:number|null}
export type WeeklySlot={code:string;weekday:number;start_time:string;sport?:string;enabled?:boolean}
function clockMinutes(value:string):number|null{
 const match=/^(\d\d):(\d\d)/.exec(value)
 if(!match)return null
 const h=Number(match[1]),m=Number(match[2])
 return h<24&&m<60?h*60+m:null
}
function matchDistance(option:WeeklySlot,date:string,a:EvidenceActivity):number|null{
 if(option.enabled===false||a.start_time_local.slice(0,10)!==date||Number(a.duration_s||0)<1200)return null
 const weekday=new Date(date+'T12:00:00Z').getUTCDay()
 if((weekday||7)!==option.weekday)return null
 const expected=option.code==='football-mon'?'football':option.sport?sportGroup(option.sport):/^orc-/.test(option.code)?'running':null
 if(!expected||expected==='other'||sportGroup(a.sport_type)!==expected)return null
 const planned=clockMinutes(option.start_time),actual=clockMinutes(a.start_time_local.slice(11).trim())
 if(planned===null||actual===null||Math.abs(actual-planned)>105)return null
 return Math.abs(actual-planned)
}
export function completedWeeklyOptions(options:WeeklySlot[],date:string,activities:EvidenceActivity[]):Map<string,EvidenceActivity>{
 const result=new Map<string,EvidenceActivity>()
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(activities)||!Array.isArray(options))return result
 const byOption=new Map<string,EvidenceActivity[]>(),seen=new Set<string>()
 for(const a of activities){
  const key=a.activity_id||JSON.stringify([a.start_time_local,a.sport_type,a.duration_s])
  if(seen.has(key))continue
  seen.add(key)
  const candidates=options.flatMap(o=>{const distance=matchDistance(o,date,a);return distance===null?[]:[{o,distance}]})
  candidates.sort((a,b)=>a.distance-b.distance)
  // Tied or multiple activities per option are not proof of attendance.
  if(!candidates.length||candidates.length>1&&candidates[0].distance===candidates[1].distance)continue
  const code=candidates[0].o.code
  byOption.set(code,[...(byOption.get(code)||[]),a])
 }
 for(const [code,matches] of byOption)if(matches.length===1)result.set(code,matches[0])
 return result
}
export function completedWeeklyOption(option:WeeklySlot,date:string,activities:EvidenceActivity[],allOptions:WeeklySlot[]=[option]):EvidenceActivity|null{
 return completedWeeklyOptions(allOptions,date,activities).get(option.code)??null
}
