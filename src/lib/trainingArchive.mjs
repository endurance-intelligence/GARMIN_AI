/** P15.5: read-only projection of existing owner month responses. No separate
 * persistence, estimated days, or second activity reconciliation algorithm. */
import {monthBounds,collectActual,summarizeEntries} from './trainingHistory.mjs'
const dayMs=86400000
const stamp=d=>Date.parse(d+'T12:00:00Z')
const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(stamp(d))&&new Date(stamp(d)).toISOString().slice(0,10)===d
const add=(d,n)=>new Date(stamp(d)+n*dayMs).toISOString().slice(0,10)
const max=(a,b)=>a>b?a:b,min=(a,b)=>a<b?a:b
const monday=d=>add(d,-((new Date(stamp(d)).getUTCDay()+6)%7))
const days=(a,b)=>(stamp(b)-stamp(a))/dayMs+1
export function archiveMonths(start,end,today){
 if(!valid(start)||!valid(end)||!valid(today)||start<'2000-01-01'||start>end||end>today||days(start,end)>366)return []
 const result=[]
 for(let d=start.slice(0,7);d<=end.slice(0,7);){
  result.push(d);d=add(monthBounds(d).end,1).slice(0,7)
 }
 return result
}
function priorYear(d){
 const year=String(Number(d.slice(0,4))-1)
 const month=year+d.slice(4,7)
 return min(year+d.slice(4),monthBounds(month).end)
}
export function archiveComparison(start,end,today,mode){
 if(!archiveMonths(start,end,today).length)return null
 const previousEnd=add(start,-1)
 const range=mode==='year'?{start:priorYear(start),end:priorYear(end)}:{start:add(previousEnd,1-days(start,end)),end:previousEnd}
 return archiveMonths(range.start,range.end,today).length?range:null
}
const key=(r,field)=>r?.[field]==null?'':String(r[field])
function unique(rows,field){
 const seen=new Map()
 for(const r of rows){
  const k=key(r,field)
  if(k&&!seen.has(k))seen.set(k,r)
 }
 return [...seen.values()]
}
const only=(rows,a,b)=>rows.filter(r=>r.date>=a&&r.date<=b)
const measured=(rows,a,b)=>only(rows,a,b).length?summarizeEntries(rows,a,b):null
const monthLabel=month=>month
export function archiveModel({start,end,today,responses=[]}){
 const months=archiveMonths(start,end,today)
 if(!months.length)return null
 const complete=[]
 for(const m of months){
  const matches=responses.filter(r=>r?.month===m&&r.today===today&&Array.isArray(r.activities)&&Array.isArray(r.manual)&&Array.isArray(r.revisions))
  if(matches.length===1)complete.push(matches[0])
 }
 const successful=new Set(complete.map(r=>r.month))
 const activities=unique(complete.flatMap(r=>r.activities),'activity_id')
 const manual=unique(complete.flatMap(r=>r.manual),'id')
 const revisions=unique(complete.flatMap(r=>r.revisions),'id')
 const logicalGroups=unique(complete.flatMap(r=>Array.isArray(r.logicalGroups)?r.logicalGroups:[]),'groupId')
 const actual=collectActual(activities,manual,today,logicalGroups,true).sort((a,b)=>a.date.localeCompare(b.date))
 const inRange=only(actual,start,end)
 const readWeeks=new Set(complete.flatMap(r=>monthBounds(r.month).weeks))
 const weeks=[]
 for(let d=monday(start);d<=end;d=add(d,7)){
  const e=add(d,6),versions=revisions.filter(r=>r.week_start===d).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||String(a.id).localeCompare(String(b.id)))
  const first=versions[0]??null,last=versions.at(-1)??null
  const received=readWeeks.has(d)
  const fullyInRange=d>=start&&e<=end
  const observed=received?measured(actual,d,e):null
  weeks.push({start:d,end:e,received,fullyInRange,actual:observed,first,last,
   original:first?summarizeEntries(first.snapshot.entries,d,e):null,
   planned:last?summarizeEntries(last.snapshot.entries,d,e):null})
 }
 const cards=months.map(month=>{
  const b=monthBounds(month),from=max(start,b.start),through=min(end,b.end)
  const monthEntries=only(inRange,from,through)
  const saved=weeks.filter(w=>w.start<=through&&w.end>=from&&w.last)
  const plan=saved.flatMap(w=>w.last.snapshot.entries)
  return {month:monthLabel(month),start:from,end:through,received:successful.has(month),partial:from!==b.start||through!==b.end,
   actual:measured(monthEntries,from,through),planned:saved.length?summarizeEntries(plan,from,through):null,
   savedWeeks:saved.length,overlapWeeks:weeks.filter(w=>w.start<=through&&w.end>=from).length,entries:monthEntries}
 })
 const known=cards.filter(c=>c.received&&c.actual)
 const planRows=weeks.flatMap(w=>w.last?.snapshot.entries||[])
 const originalRows=weeks.flatMap(w=>w.first?.snapshot.entries||[])
 const savedWeeks=weeks.filter(w=>w.last).length
 const peak=[...weeks].filter(w=>w.fullyInRange&&w.received&&w.actual?.runKm!=null&&w.actual.runKm>0).sort((a,b)=>b.actual.runKm-a.actual.runKm||a.start.localeCompare(b.start))[0]??null
 const longest=[...inRange].filter(x=>x.minutes!==null).sort((a,b)=>b.minutes-a.minutes||a.date.localeCompare(b.date))[0]??null
 const longestRun=[...inRange].filter(x=>x.kind==='running'&&x.km!==null).sort((a,b)=>b.km-a.km||a.date.localeCompare(b.date))[0]??null
 // Even a successful empty archive query does not prove that no training took
 // place; show missing/empty coverage instead of a fabricated zero month.
 return {start,end,today,cards,weeks,actual:measured(inRange,start,end),original:savedWeeks?summarizeEntries(originalRows,start,end):null,planned:savedWeeks?summarizeEntries(planRows,start,end):null,
  savedWeeks,requestedMonths:months.length,receivedMonths:successful.size,observedMonths:known.length,
  coverageComplete:known.length===months.length,peak,longest,longestRun,entries:inRange}
}
export function archiveDelta(current,previous){
 if(!current?.coverageComplete||!previous?.coverageComplete||current.actual?.runKm==null||previous.actual?.runKm==null)return null
 return Math.round((current.actual.runKm-previous.actual.runKm)*10)/10
}
