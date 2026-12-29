/** Owner-scoped, URL-free navigation. Only allowlisted view/focus data enters
 * browser history; authentication and API authorization remain independent. */
const PAGES=['home','goals','calendar','training','race','more','gear','settings','strength','health']
const ID=/^[A-Za-z0-9_-]{1,100}$/
const SCOPE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY='garmin-ai:navigation-scope:v1'
const STATE='garminAiNavigation'
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const keys=(v,allowed)=>object(v)&&Object.keys(v).every(k=>allowed.includes(k))
const id=v=>typeof v==='string'&&ID.test(v)
export function workspaceDate(v){
 return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='2000-01-01'&&v<='2099-12-31'&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v
}
const month=v=>typeof v==='string'&&/^\d{4}-\d{2}$/.test(v)&&workspaceDate(v+'-01')
const goalKey=v=>{
 if(typeof v!=='string'||v.length>512)return false
 try{const a=JSON.parse(v);return Array.isArray(a)&&a.length===2&&workspaceDate(a[0])&&typeof a[1]==='string'&&a[1].trim().length>0&&JSON.stringify(a)===v}catch{return false}
}
const optional=(v,k,check)=>!Object.hasOwn(v,k)||check(v[k])
const one=(...values)=>v=>values.includes(v)
const bool=v=>typeof v==='boolean'
const historyFocus=v=>{
 if(!keys(v,['mode','month','week','year','start','end','compare'])||!one('month','weeks','year','block')(v.mode))return null
 const mode=v.mode
 if(mode==='month'||mode==='weeks'){
  if(!keys(v,['mode','month','week'])||!optional(v,'month',month)||!optional(v,'week',workspaceDate)||Object.hasOwn(v,'week')&&(mode!=='weeks'||!month(v.month)||new Date(v.week+'T12:00:00Z').getUTCDay()!==1||v.week.slice(0,7)!==v.month&&new Date(Date.parse(v.week+'T12:00:00Z')+6*86400000).toISOString().slice(0,7)!==v.month))return null
 }else if(mode==='year'){
  if(!keys(v,['mode','year','compare'])||!optional(v,'year',y=>Number.isInteger(y)&&y>=2000&&y<=2099)||!optional(v,'compare',bool))return null
 }else if(!keys(v,['mode','start','end','compare'])||!optional(v,'start',workspaceDate)||!optional(v,'end',workspaceDate)||Object.hasOwn(v,'start')!==Object.hasOwn(v,'end')||v.start&&(v.start>v.end||(Date.parse(v.end)-Date.parse(v.start))/86400000>=366)||!optional(v,'compare',bool))return null
 return {...v}
}
export function normalizeWorkspaceRoute(v){
 if(!object(v)||!PAGES.includes(v.page))return null
 if(v.page==='calendar'){
  if(!keys(v,['page','date','view','month','coach'])||!optional(v,'date',workspaceDate)||!optional(v,'view',one('week','month'))||!optional(v,'month',month)||!optional(v,'coach',bool)||v.coach&&!v.date)return null
 }else if(v.page==='race'){
  if(!keys(v,['page','goalId','goalKey','weather'])||!optional(v,'goalId',id)||!optional(v,'goalKey',goalKey)||!optional(v,'weather',bool)||v.goalKey&&!v.goalId)return null
 }else if(v.page==='strength'){
  if(!keys(v,['page','tab','date'])||!optional(v,'tab',one('strength','running'))||!optional(v,'date',workspaceDate)||v.date&&v.tab!=='running')return null
 }else if(v.page==='training'){
  if(!keys(v,['page','view','activityId','history','development','sessionSection'])||!optional(v,'view',one('session','history','development'))||!optional(v,'activityId',id)||!optional(v,'sessionSection',one('overview','comparison','route','evidence'))||Object.hasOwn(v,'sessionSection')&&v.view!=='session'||!optional(v,'development',one('volume','performance','learning'))||Object.hasOwn(v,'development')&&v.view!=='development'||v.activityId&&v.view!=='session'||Object.hasOwn(v,'history')&&(v.view!=='history'||!historyFocus(v.history)))return null
  if(v.history)return {...v,history:historyFocus(v.history)}
 }else if(v.page==='goals'){
  if(!keys(v,['page','view'])||!optional(v,'view',one('events','roadmap')))return null
 }else if(v.page==='home'){
  if(!keys(v,['page','view'])||!optional(v,'view',one('today','morning','week')))return null
 }else if(v.page==='health'){
  if(!keys(v,['page','view'])||!optional(v,'view',one('overview','measurements','trends','patterns','weight')))return null
 }else if(v.page==='settings'){
  if(!keys(v,['page','section'])||!optional(v,'section',one('health','training','equipment','connections','account')))return null
 }else if(!keys(v,['page']))return null
 return {...v}
}
export const homeRoute=()=>({page:'home'})
/** A fresh opaque tab scope for a verified owner/project. No auth tokens or
 * private activity/goal records are written to Storage. */
export function verifiedWorkspaceScope(storage,project,owner,makeScope){
 const create=()=>{const value=makeScope();if(typeof value!=='string'||!SCOPE.test(value))throw Error('Invalid workspace scope');return value}
 try{
  const saved=JSON.parse(storage.getItem(KEY)||'null')
  if(keys(saved,['project','owner','scope'])&&saved.project===project&&saved.owner===owner&&typeof saved.scope==='string'&&SCOPE.test(saved.scope))return saved.scope
 }catch{/* Corrupt or unavailable storage cannot restore an earlier owner. */}
 const scope=create()
 try{storage.setItem(KEY,JSON.stringify({project,owner,scope}))}catch{/* Ephemeral scope; reload starts safely at home. */}
 return scope
}
export function invalidateWorkspaceScope(storage,history){
 try{storage.removeItem(KEY);storage.removeItem('garmin-ai:last-page:v1')}catch{}
 try{const current=history.state;if(object(current)&&Object.hasOwn(current,STATE)){
  const next={...current};delete next[STATE];history.replaceState(next,'')
 }}catch{}
}
export function readWorkspaceState(state,scope){
 const entry=object(state)?state[STATE]:null
 if(!keys(entry,['v','scope','route','backPage'])||entry.v!==1||typeof scope!=='string'||!SCOPE.test(scope)||entry.scope!==scope||!optional(entry,'backPage',p=>PAGES.includes(p)))return null
 const route=normalizeWorkspaceRoute(entry.route)
 return route?{route,backPage:entry.backPage??null}:null
}
export function workspaceState(scope,route,backPage=null,base=null){
 const clean=normalizeWorkspaceRoute(route)
 if(!clean||typeof scope!=='string'||!SCOPE.test(scope)||backPage!==null&&!PAGES.includes(backPage))throw Error('Invalid navigation entry')
 return {...(object(base)?base:{}),[STATE]:{v:1,scope,route:clean,...(backPage?{backPage}:{})}}
}
export function sameWorkspaceRoute(a,b){
 const sort=v=>JSON.stringify(v,(_key,value)=>object(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)
 return sort(a)===sort(b)
}
