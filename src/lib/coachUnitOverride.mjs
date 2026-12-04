/** Unit-specific athlete decisions are independent of Coach advice, day choices
 * and training export. A saved plan is versioned; a changed proposal is a new
 * target. All callers (browser + owner-only server) use this same resolver. */
import {resolveTrackPlanLink} from './trackPlanLink.mjs'
export const UNIT_CHOICES={planned:'Wie geplant durchführen',reduce:'Belastung reduzieren',pause:'Heute pausieren'}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const codeOK=c=>typeof c==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(c)
const label=s=>typeof s==='string'?s.trim().slice(0,150):''
const list=x=>Array.isArray(x)?x:[]
const safeChoice=x=>Object.hasOwn(UNIT_CHOICES,x)
export function resolveOverrideTargets({plan,snapshot,date}={}){
 if(!dateOK(date)||!dateOK(plan?.today)||date<plan.today||date>new Date(Date.parse(plan.today+'T12:00:00Z')+13*86400000).toISOString().slice(0,10))return []
 const day=list(plan.days).find(d=>d.date===date)
 if(!day)return []
 const targets=new Map()
 const add=(key,title,reason,kind)=>{if(key.length<=500&&title&&!targets.has(key))targets.set(key,{date,key,title,reason,kind})}
 // Multiple entries on the same day must never inherit each other's choice.
 for(const entry of list(snapshot?.plans?.entries)){
  if(entry.training_date!==date||!uuid.test(String(entry.id))||!Number.isSafeInteger(entry.revision)||entry.revision<1||!['draft','pending','confirmed'].includes(entry.state)||entry.sport==='rest')continue
  add('plan:'+entry.id+':'+entry.revision,label(entry.title),day.reason,'plan')
 }
 const options=list(snapshot?.options?.options),choices=list(snapshot?.options?.choices)
 const linked=resolveTrackPlanLink({date,plans:snapshot?.plans?.entries,options,choices,archive:snapshot?.life?.workoutArchive})
 for(const option of options){
  if(option.code===linked?.code||option.enabled!==true||!codeOK(option.code)||option.weekday!==(new Date(date+'T12:00:00Z').getUTCDay()||7)||!choices.some(c=>c.training_date===date&&c.option_code===option.code&&c.choice==='selected'))continue
  add('group:'+option.code,label(option.title),day.selectedGroup?.code===option.code?day.selectedGroup.reason:day.reason,'group')
 }
 // Only genuine proposed training (not a recovery or illness title) or an
 // explicitly configured complementary preference is eligible.
 if(!day.selectedGroup&&!day.decision&&day.approvable&&['easy','long','return_easy','intervals','mobility','rowing','gym','cycling','walking'].includes(day.kind)&&Number.isInteger(day.minutes)&&day.minutes>0){
  const key='proposal:'+JSON.stringify([day.kind,day.title,day.minutes,day.qualityArchive?.templateId||null,day.qualityArchive?.group||null])
  add(key,label(day.title),day.reason,'proposal')
 }
 for(const rhythm of list(day.rhythm)){
  if(rhythm.status!=='paused'||!['rowing','strength'].includes(rhythm.kind)||!Number.isInteger(rhythm.minutes)||rhythm.minutes<=0)continue
  add('rhythm:'+JSON.stringify([rhythm.kind,rhythm.title,rhythm.minutes]),label(rhythm.title)+' · '+rhythm.minutes+' Min.',rhythm.reason,'rhythm')
 }
 return [...targets.values()].map(target=>{
  const saved=list(snapshot?.life?.context?.unit_overrides).find(x=>x.training_date===date&&x.unit_key===target.key&&safeChoice(x.choice))
  return {...target,choice:saved?.choice||null,updatedAt:saved?.updated_at||null}
 })
}
export function overrideChoiceValid(choice){return safeChoice(choice)||choice==='open'}
