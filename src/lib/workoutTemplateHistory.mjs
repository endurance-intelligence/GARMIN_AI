/** P13.4 – read-only projection of the canonical assignment and original FIT
 * records. No title/date/pace-only association, no second training store. */
import {orderedFitLaps,compareOrderedSteps} from './orderedFitSteps.mjs'
import {logicalRecordingFromFit,resolveLogicalTrainings,logicalFitSections,logicalPlanAlignment} from './logicalTraining.mjs'
import {normalizeGarminRpe,normalizeGarminFeeling} from './garminPerception.mjs'
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)
const aid=x=>/^\d{5,20}$/.test(String(x??''))
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x
const day=x=>String(x??'').slice(0,10)
const runs=new Set(['running','track_running','trail_running','treadmill_running','ultra_run'])
const number=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max?x:null
const list=x=>Array.isArray(x)?x:[]
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x
const key=x=>JSON.stringify(canon(x))
const snapshotOK=s=>!!s?.warmup&&!!s?.cooldown&&typeof s.group?.name==='string'&&Array.isArray(s.group.steps)&&s.group.steps.length>0&&s.group.steps.length<=160
export function templatePlanIdentity(plan,t){
 if(!plan||plan.sport!=='running'||!snapshotOK(plan.archive_snapshot)||!uuid(plan.id))return false
 const origin=plan.archive_snapshot.libraryOrigin
 const fk=t.kind==='source'?plan.library_source_id:plan.archive_workout_id
 if(fk!==t.id)return false
 return !origin||origin.kind===t.kind&&origin.id===t.id&&origin.hash===t.hash
}
export function templateAssignmentIdentity(a,t,plans=[]){
 if(!a||!aid(a.activity_id)||!validDate(a.training_date)||!snapshotOK(a.target_snapshot))return null
 const s=a.target_snapshot
 if(a.source_kind===(t.kind==='source'?'library':'archive')&&a.source_id===t.id)return {baseGroup:s.group.name,planId:null}
 if(a.source_kind!=='plan'||!uuid(a.source_id)||!Number.isSafeInteger(a.source_revision)||a.source_revision<1)return null
 const o=s.libraryOrigin
 if(o)return o.kind===t.kind&&o.id===t.id&&o.hash===t.hash&&typeof o.baseGroup==='string'?{baseGroup:o.baseGroup,planId:a.source_id}:null
 // Legacy assignments only if the exact original plan revision is still present.
 const p=plans.find(p=>p.id===a.source_id&&p.revision===a.source_revision&&p.training_date===a.training_date)
 return templatePlanIdentity(p,t)?{baseGroup:p.archive_group||s.group.name,planId:p.id}:null
}
const expected=s=>s.group.steps.filter(x=>x?.kind==='run').length
const isWork=l=>['active','interval'].includes(l.intensity)
const close=(a,b,tol)=>Math.abs(a-b)<=Math.max(tol,b*.05)
function completeLaps(detail,a){
 const laps=orderedFitLaps(detail)
 if(!laps||number(a.distance_m,1,500000)===null||number(a.duration_s,1,86400)===null)return null
 if(!close(laps.reduce((n,l)=>n+l.distanceM,0),a.distance_m,15))return null
 if(!close(laps.reduce((n,l)=>n+l.movingS,0),a.duration_s,5)&&!close((laps.at(-1).end-laps[0].start)/1000,a.duration_s,5))return null
 return laps
}
function singleEvidence(s,a,d){
 const laps=completeLaps(d,a)
 if(!laps)return {status:'unverified',observed:null,pace:null,comparison:null}
 const c=compareOrderedSteps(s,laps,{distanceM:a.distance_m,durationS:a.duration_s})
 const observed=laps.filter(isWork).length
 if(c.status!=='plausible'||c.workCount!==expected(s)||!observed)return {status:observed!==expected(s)?'deviation':'unverified',observed,pace:null,comparison:null}
 const work=c.rows.filter(r=>r.role==='effort'||r.role==='hill')
 const pace=work.every(r=>number(r.actualPace,120,1200)!==null&&number(r.actualDistance,1,50000)!==null)?Math.round(work.reduce((n,r)=>n+r.actualPace*r.actualDistance,0)/work.reduce((n,r)=>n+r.actualDistance,0)):null
 return {status:'completed',observed,pace,comparison:{status:'plausible',judged:c.judged,near:c.near,rows:work.map(r=>({actualPace:r.actualPace,targetPace:r.targetLow===null?null:Math.round((r.targetLow+r.targetHigh)/2),status:r.status})),fade:work.length>=3&&work[0].status==='fast'&&work.at(-1).status==='slow'}}
}
export function templateHistory({template:t,plans=[],assignments=[],activities=[],details=[],members=[],today}={}){
 if(!t||!['source','archive'].includes(t.kind)||!uuid(t.id)||!validDate(today))throw Error('invalid history identity')
 const relevant=assignments.filter(a=>templateAssignmentIdentity(a,t,plans))
 // Duplicated input is not a second session or a reliable replacement row.
 const uniqueRows=rows=>{const out=new Map(),duplicate=new Set();for(const row of rows){const id=String(row.activity_id);if(out.has(id))duplicate.add(id);out.set(id,row)}for(const id of duplicate)out.delete(id);return out}
 const byActivity=uniqueRows(activities),byDetail=uniqueRows(details)
 const byGroup=new Map(),claimed=new Map()
 for(const m of members){
  const id=String(m.activity_id)
  if(!aid(id)||!uuid(m.group_id))continue
  if(!byGroup.has(m.group_id))byGroup.set(m.group_id,[])
  byGroup.get(m.group_id).push(id)
  if(!claimed.has(id))claimed.set(id,new Set())
  claimed.get(id).add(m.group_id)
 }
 const recordings=[...byActivity.values()].flatMap(a=>{const rec=logicalRecordingFromFit(a,byDetail.get(String(a.activity_id)));return rec?[rec]:[]})
 const logical=resolveLogicalTrainings(recordings,[...byGroup].map(([id,memberIds])=>({id,memberIds})))
 const used=new Set(),rows=[],coachEvidence=[],usedPlans=new Set(),variants=new Map()
 const akey=a=>key([a.source_kind,a.source_id,a.source_revision??null,a.target_snapshot])
 for(const a of [...relevant].sort((a,b)=>a.training_date.localeCompare(b.training_date)||String(a.activity_id).localeCompare(String(b.activity_id)))){
  const id=String(a.activity_id),identity=templateAssignmentIdentity(a,t,plans),s=a.target_snapshot
  if(used.has(id))continue
  const actual=byActivity.get(id),groups=claimed.get(id)
  // Never count a group twice, or fall back to counting its individual recordings
  // if its persisted membership or target evidence cannot be verified.
  const partSet=new Set([id]),groupSet=new Set(groups??[])
  // Walk the complete connected membership component, including corrupt overlaps.
  for(const g of groupSet)for(const member of byGroup.get(g)??[]){
   partSet.add(member);for(const other of claimed.get(member)??[])groupSet.add(other)
  }
  const partIds=[...partSet]
  partIds.forEach(x=>used.add(x))
  const dayAssignments=assignments.filter(x=>partIds.includes(String(x.activity_id)))
  const matching=dayAssignments.filter(x=>templateAssignmentIdentity(x,t,plans))
  const conflicting=dayAssignments.some(x=>x.training_date!==a.training_date||akey(x)!==akey(a))||new Set(dayAssignments.map(x=>String(x.activity_id))).size!==dayAssignments.length
  const group=groupSet.size===1?logical.groups.find(g=>g.groupId===[...groupSet][0]):null
  const base={id:groups?[...groupSet].sort()[0]:id,date:a.training_date,group:s.group.name,baseGroup:identity.baseGroup,expected:expected(s),observed:null,pace:null,avgHr:null,rpe:null,parts:partIds.length,status:'ambiguous',previous:null}
  const bad=!actual||!runs.has(actual.sport_type)||day(actual.start_time_local)!==a.training_date||a.training_date>today||conflicting||!!groups&&!group
  if(bad){rows.push(base);continue}
  for(const x of matching){const p=templateAssignmentIdentity(x,t,plans)?.planId;if(p)usedPlans.add(p)}
  let evidence,hr,rpe
  if(group){
   const fit=logicalFitSections(group,details),alignment=logicalPlanAlignment(group,fit,dayAssignments)
   // A contiguous, exact one-to-one multi-file sequence proves execution,
   // not performance. Unrecorded time, open/ambiguous steps, or missing laps
   // remain unverified; never derive a pace grade or coach advice from a split.
   const exact=alignment.status==='partial'&&group.unrecordedS===0&&alignment.matched===alignment.plannedSteps&&alignment.matched===alignment.observedLaps&&alignment.observedEfforts===expected(s)&&expected(s)>0
   evidence={status:exact?'completed':alignment.status==='partial'&&alignment.observedEfforts!==alignment.plannedEfforts?'deviation':'unverified',observed:alignment.status==='partial'?alignment.observedEfforts:null,pace:null,comparison:null}
   hr=number(group.weightedAvgHr,35,220);rpe=null
  }else{
   evidence=singleEvidence(s,actual,byDetail.get(id))
   hr=number(actual.average_heart_rate,35,220);rpe=normalizeGarminRpe(actual.rpe_raw)
  }
  const row={...base,status:evidence.status,observed:evidence.observed,pace:evidence.pace,avgHr:hr,rpe}
  if(row.status==='completed'){
   // Exact same variant and target structure; not just a shared workout name.
   const signature=key([identity.baseGroup,actual.sport_type,s.warmup,s.group,s.cooldown])
   const prior=variants.get(signature)
   if(!group&&prior&&prior.date<row.date)row.previous={date:prior.date,pace:prior.pace,avgHr:prior.avgHr,rpe:prior.rpe}
   // A split with no comparable performance evidence must not displace a
   // measured single-recording baseline for the next pace comparison.
   if(!group)variants.set(signature,row)
   if(!group&&['running','track_running'].includes(actual.sport_type)&&evidence.comparison&&rpe!==null&&rpe<=7&&normalizeGarminFeeling(actual.feeling_raw)!==null&&normalizeGarminFeeling(actual.feeling_raw)>=50&&a.training_date<today&&Date.parse(today+'T12:00:00Z')-Date.parse(a.training_date+'T12:00:00Z')<=28*86400000)coachEvidence.push({id,date:a.training_date,sport:actual.sport_type,rpe,feeling:normalizeGarminFeeling(actual.feeling_raw),group:s.group,comparison:evidence.comparison})
  }
  rows.push(row)
 }
 const planned=plans.filter(p=>templatePlanIdentity(p,t)&&!usedPlans.has(p.id)&&validDate(p.training_date)).map(p=>({id:p.id,date:p.training_date,group:p.archive_snapshot.group.name,baseGroup:p.archive_snapshot.libraryOrigin?.baseGroup||p.archive_group||p.archive_snapshot.group.name,expected:expected(p.archive_snapshot),status:p.state==='cancelled'?'cancelled':p.training_date>=today?'planned':'unassigned'})).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))
 rows.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))
 const completed=rows.filter(r=>r.status==='completed')
 return {templateId:t.id,kind:t.kind,completed:completed.length,recorded:rows.filter(r=>r.status!=='ambiguous').length,lastCompleted:completed[0]?.date??null,rows,planned,coachEvidence}
}
