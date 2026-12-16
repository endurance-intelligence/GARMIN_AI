/** Durable dated plan snapshots; actuals are read from the existing Garmin archive. */
import {projectLogicalActivityRows} from './logicalTraining.mjs'
const DAY=86400000
const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*DAY).toISOString().slice(0,10)
const monday=d=>shift(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const num=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0
export const SPORTS=['running','rowing','strength','cycling','football','hiking','other']
export function sportGroup(s,title=''){
 const v=String(s||'').toLowerCase(),t=String(title||'').toLowerCase()
 if(/run|jog|trail_running|treadmill_running/.test(v))return 'running'
 if(/row/.test(v))return 'rowing'
 if(/strength|weight|mobility|yoga|pilates/.test(v))return 'strength'
 if(/cycl|bik|virtual_ride/.test(v))return 'cycling'
 if(/soccer|football/.test(v))return 'football'
 if(/hik|walk/.test(v))return 'hiking'
 if(v==='other'||!v){
  if(/rudern|rowing/.test(t))return 'rowing'
  if(/stabi|mobility|kraft/.test(t))return 'strength'
  if(/radfahren|rollentrainer|cycling/.test(t))return 'cycling'
  if(/fußball|football/.test(t))return 'football'
  if(/hik|walk|spaziergang/.test(t))return 'hiking'
 }
 return 'other'
}
export function monthBounds(month){
 const start=month+'-01'
 if(!valid(start))return null
 const next=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),1,12)).toISOString().slice(0,10)
 const end=shift(next,-1),weeks=[]
 for(let d=monday(start);d<=end;d=shift(d,7))weeks.push(d)
 return {start,end,weeks,rangeStart:weeks[0],rangeEnd:shift(weeks.at(-1),6)}
}
export function makePlanSnapshot({budget,days=[],plans=[],options=[],choices=[],today,goalName=null}){
 const start=budget?.start
 if(!valid(start)||monday(start)!==start||!valid(today))return null
 const end=shift(start,6),inWeek=d=>valid(d)&&d>=start&&d<=end
 const entries=[],occupied=new Set()
 for(const p of plans){
  if(!inWeek(p.training_date)||!['draft','pending','confirmed'].includes(p.state))continue
  const kind=sportGroup(p.sport,p.title)
  
  const snap=p.archive_snapshot,steps=snap?.group?.steps
  const sec=snap?.sourceKind==='coach'&&Array.isArray(steps)&&steps.length&&steps.every(x=>x.endMode==='time'&&num(x.durationSeconds))&&num(snap.warmup?.durationSeconds)&&num(snap.cooldown?.durationSeconds)?snap.warmup.durationSeconds+snap.cooldown.durationSeconds+steps.reduce((n,x)=>n+x.durationSeconds,0):null
  // Only explicit durations in our generated event metadata; never guess from title alone.
  const stated=/^(?:Coach Intelligence|Coach-Alternative|Eigener Vorschlag) · (\d{1,3}) Min\./.exec(String(p.notes||''))
  const minutes=sec!==null?Math.round(sec/60):stated&&Number(stated[1])>0?Number(stated[1]):null
  entries.push({date:p.training_date,kind,title:String(p.title||kind).slice(0,160),minutes,km:snap?.qualitySource==='archive'&&Array.isArray(snap.group?.steps)&&[snap.warmup,...snap.group.steps,snap.cooldown].every(x=>num(x?.distanceMeters)&&x.endMode==='distance')?Math.round([snap.warmup,...snap.group.steps,snap.cooldown].reduce((n,x)=>n+x.distanceMeters,0)/100)/10:kind==='running'&&snap?.coachKind!=='intervals'&&minutes!==null&&budget.paceSeconds?Math.floor(minutes*60/budget.paceSeconds*10)/10:null,source:p.state==='draft'?'draft':'approved'})
  occupied.add(p.training_date)
 }
 for(const c of Array.isArray(choices)?choices:[]){
  if(c.choice!=='selected'||!inWeek(c.training_date)||occupied.has(c.training_date))continue
  const o=(Array.isArray(options)?options:[]).find(x=>x.code===c.option_code)
  if(!o)continue
  const kind=sportGroup(o.sport,o.title)
  entries.push({date:c.training_date,kind,title:String(o.title||kind).slice(0,160),minutes:null,km:null,source:'selected'})
  occupied.add(c.training_date)
 }
 for(const d of days){
  if(!inWeek(d.date)||d.date<today||occupied.has(d.date)||d.decision==='declined'||d.selectedGroup||(!d.approvable&&d.kind!=='race'))continue
  if(!['easy','long','return_easy','mobility','gym','rowing','cycling','walking','race','intervals'].includes(d.kind))continue
  const kind=d.kind==='race'?'running':sportGroup(d.sport,d.title)
  entries.push({date:d.date,kind,title:String(d.title||kind).slice(0,160),minutes:num(d.minutes)?d.minutes:null,km:kind==='running'?budget.proposedParts.find(p=>p.date===d.date)?.km??null:null,source:'coach'})
  occupied.add(d.date)
 }
 return {schema:1,weekStart:start,phase:String(budget.phaseLabel||'').slice(0,100),goalName:typeof goalName==='string'?goalName.slice(0,160):null,target:budget.target,entries:entries.sort((a,b)=>a.date.localeCompare(b.date)),partial:today>start}
}
export function reconcileActualRows(activities=[],manual=[],today){
 const actual=[],logs=[],seen=new Set(),matched=new Set(),matchedManual=new Map()
 for(const a of activities){
  const date=String(a.start_time_local||'').slice(0,10),id=a.activity_id==null?'':String(a.activity_id)
  if(!id||seen.has(id)||!valid(date)||date>today)continue
  seen.add(id)
  actual.push(a)
 }
 const manualSeen=new Set()
 for(const a of manual){
  const date=a.session_date,id=a.id==null?'':String(a.id),kind=sportGroup(a.kind)
  if(!id||manualSeen.has(id)||!valid(date)||date>today)continue
  manualSeen.add(id)
  const linked=typeof a.garmin_activity_id==='string'&&a.garmin_activity_id?actual.find(r=>!matched.has(String(r.activity_id))&&String(r.activity_id)===a.garmin_activity_id&&String(r.start_time_local).slice(0,10)===date):null
  if(linked){const key=String(linked.activity_id);matched.add(key);matchedManual.set(key,a);continue}
  // Legacy/manual rows without an explicit link still use the conservative
  // same-kind + same-day + close-duration reconciliation.
  const candidates=actual.filter(r=>!matched.has(String(r.activity_id))&&String(r.start_time_local).slice(0,10)===date&&sportGroup(r.sport_type)===kind&&num(r.duration_s)&&num(a.duration_minutes)&&Math.abs(r.duration_s/60-a.duration_minutes)<=5)
  // Ambiguous candidates stay visible rather than silently deleting a real log.
  if(candidates.length===1){const key=String(candidates[0].activity_id);matched.add(key);matchedManual.set(key,a);continue}
  logs.push(a)
 }
 return {activities:actual,manual:logs,matched,matchedManual}
}
export function collectActual(activities=[],manual=[],today,logicalGroups=[],withIdentity=false){
 const rows=reconcileActualRows(activities,manual,today)
 return [...projectLogicalActivityRows(rows.activities,logicalGroups).map(a=>{const kind=sportGroup(a.sport_type);return {date:String(a.start_time_local).slice(0,10),kind,title:String(a.activity_name||kind),minutes:num(a.duration_s)?a.duration_s/60:null,km:kind==='running'&&num(a.distance_m)?a.distance_m/1000:null,source:'Garmin',...(withIdentity?{activityId:String(a.activity_id),logicalMemberIds:a.logical_member_ids||[]}:{}),...(rows.matched.has(String(a.activity_id))||a.logical_member_ids?.some(id=>rows.matched.has(id))?{manualMatched:true}:{})}}),...rows.manual.map(a=>{const kind=sportGroup(a.kind);return {date:a.session_date,kind,title:kind,minutes:num(a.duration_minutes)?a.duration_minutes:null,km:null,source:'manual',...(withIdentity?{manualId:String(a.id)}:{})}})]
}
export function summarizeEntries(entries,start,end){
 const subset=entries.filter(e=>e.date>=start&&e.date<=end)
 const rows=SPORTS.map(kind=>{
  const a=subset.filter(e=>e.kind===kind)
  return {kind,count:a.length,minutes:a.every(x=>num(x.minutes))?Math.round(a.reduce((n,x)=>n+x.minutes,0)):null,km:kind==='running'&&a.every(x=>num(x.km))?Math.round(a.reduce((n,x)=>n+x.km,0)*10)/10:null}
 })
 return {rows,total:subset.length,minutes:subset.every(x=>num(x.minutes))?Math.round(subset.reduce((n,x)=>n+x.minutes,0)):null,runKm:rows[0].km}
}
export function historyModel({month,activities=[],manual=[],revisions=[],today,logicalGroups=[]}){
 const bounds=monthBounds(month)
 if(!bounds)return null
 const actual=collectActual(activities,manual,today,logicalGroups)
 const weeks=bounds.weeks.map(start=>{
  const end=shift(start,6)
  const versions=revisions.filter(x=>x.week_start===start).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||String(a.id).localeCompare(String(b.id)))
  const first=versions[0]||null,last=versions.at(-1)||null
  return {start,end,first,last,versions:versions.length,actual:summarizeEntries(actual,start,end),original:first?summarizeEntries(first.snapshot.entries,start,end):null,planned:last?summarizeEntries(last.snapshot.entries,start,end):null}
 })
 const firstEntries=weeks.flatMap(w=>w.first?.snapshot.entries||[]),lastEntries=weeks.flatMap(w=>w.last?.snapshot.entries||[])
 return {bounds,weeks,actual:summarizeEntries(actual,bounds.start,bounds.end),original:summarizeEntries(firstEntries,bounds.start,bounds.end),planned:summarizeEntries(lastEntries,bounds.start,bounds.end),savedWeeks:weeks.filter(w=>w.last).length}
}
