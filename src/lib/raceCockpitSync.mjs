import {sanitizeRaceMarks} from './raceDayCockpit.mjs'
import {validateRunnerSnapshot} from './raceRunnerSafety.mjs'

const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k))
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v
const validName=v=>typeof v==='string'&&v.trim().length>0&&v.length<=100
const clock=v=>typeof v==='string'&&(v===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
const marksKey=m=>JSON.stringify(Object.entries(m).sort((a,b)=>Number(a[0])-Number(b[0])).map(([k,v])=>[k,v.arrivalMinutes??null,v.departureMinutes??null]))
const fuelKey=m=>JSON.stringify(Object.entries(m).sort((a,b)=>Number(a[0])-Number(b[0])))
export function cockpitPlanSignature(checkpoints){
 if(!Array.isArray(checkpoints)||!checkpoints.length||checkpoints.length>500)return null
 const shape=checkpoints.map(c=>[c.index,Math.round(c.distanceKm*1000)/1000,c.passageId??null,Boolean(c.finish)])
 return validShape(shape)?JSON.stringify(shape):null
}
function validShape(shape){
 return Array.isArray(shape)&&shape.length>0&&shape.length<=500&&shape.every((v,i)=>
  Array.isArray(v)&&v.length===4&&v[0]===i+1&&typeof v[1]==='number'&&Number.isFinite(v[1])&&v[1]>0&&v[1]<=500&&
  (i===0||v[1]>shape[i-1][1])&&(v[2]===null||typeof v[2]==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v[2]))&&v[3]===(i===shape.length-1))
}
function shapeFrom(signature){
 if(typeof signature!=='string'||signature.length>60000)return null
 try{const parsed=JSON.parse(signature);return validShape(parsed)&&JSON.stringify(parsed)===signature?parsed:null}catch{return null}
}
export function validCockpitScope(s){
 return Boolean(exact(s,['project','owner','raceDate','raceName'])&&typeof s.project==='string'&&/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(s.project)&&uuid(s.owner)&&validDate(s.raceDate)&&validName(s.raceName))
}
export function cockpitLocalKey(scope){
 return validCockpitScope(scope)?'garmin-ai:race-day:v2:'+encodeURIComponent(JSON.stringify([scope.project,scope.owner,scope.raceDate,scope.raceName])):null
}
export function validCockpitSnapshot(s,scope,signature){
 if(!exact(s,['version','raceDate','raceName','planSignature','total','startTime','marks','runnerCompleted','runnerTapAt','fuelMarks'])||
  s.version!==1||!validDate(s.raceDate)||!validName(s.raceName)||!clock(s.startTime)||
  (scope&&(s.raceDate!==scope.raceDate||s.raceName!==scope.raceName))||
  (signature!==undefined&&s.planSignature!==signature))return false
 const shape=shapeFrom(s.planSignature)
 if(!shape||s.total!==shape.length||!Number.isInteger(s.runnerCompleted)||
  !(s.runnerTapAt===null||Number.isSafeInteger(s.runnerTapAt)&&s.runnerTapAt>=0))return false
 const check=validateRunnerSnapshot(s,{raceDate:s.raceDate,raceName:s.raceName,total:s.total})
 if(!check.ok)return false
 if(Object.entries(s.marks).some(([k,v])=>!(/^[1-9]\d*$/.test(k))||!v||typeof v!=='object'||Array.isArray(v)||
  !Object.hasOwn(v,'arrivalMinutes')||Object.keys(v).some(x=>!['arrivalMinutes','departureMinutes'].includes(x))||
  Object.values(v).some(n=>!Number.isInteger(n)||n<0||n>2880)))return false
 const synthetic=shape.map(v=>({index:v[0],finish:v[3]}))
 return marksKey(s.marks)===marksKey(sanitizeRaceMarks(s.marks,synthetic))
}
export function cockpitFingerprint(s){
 if(!validCockpitSnapshot(s))return null
 return JSON.stringify([s.raceDate,s.raceName,s.planSignature,s.total,s.startTime,marksKey(s.marks),s.runnerCompleted,s.runnerTapAt,fuelKey(s.fuelMarks)])
}
export function validCockpitEnvelope(value,scope,signature){
 return Boolean(exact(value,['version','scope','revision','pending','snapshot'])&&value.version===2&&validCockpitScope(value.scope)&&
  cockpitLocalKey(value.scope)===cockpitLocalKey(scope)&&(value.revision===null||uuid(value.revision))&&typeof value.pending==='boolean'&&
  validCockpitSnapshot(value.snapshot,scope,signature))
}
export function validCockpitRemote(remote,scope){
 return Boolean(exact(remote,['revision','snapshot'])&&((remote.revision===null&&remote.snapshot===null)||(uuid(remote.revision)&&validCockpitSnapshot(remote.snapshot,scope))))
}
/** An identical acknowledged payload can resolve a lost response. Divergent
 * edits never silently overwrite one another or a different checkpoint plan. */
export function decideCockpitSync(local,remote,scope,signature){
 if(!validCockpitRemote(remote,scope))return {action:'invalid',reason:'invalid-remote'}
 if(local!==null&&!validCockpitEnvelope(local,scope,signature))return {action:'conflict',reason:'local-plan-or-scope'}
 if(remote.snapshot&&remote.snapshot.planSignature!==signature)return {action:'conflict',reason:'remote-plan'}
 if(!local)return {action:remote.snapshot?'adopt':'empty'}
 if(remote.snapshot&&cockpitFingerprint(remote.snapshot)===cockpitFingerprint(local.snapshot))return {action:'adopt'}
 if(local.pending){
  if(local.revision===remote.revision)return {action:'push'}
  return {action:'conflict',reason:'concurrent-edit'}
 }
 if(remote.snapshot)return {action:'adopt'}
 if(local.revision!==null)return {action:'conflict',reason:'missing-remote'}
 return {action:'keep'}
}
export function validCockpitRequest(input){
 const shared=['action','targetGoalId','raceDate','raceName']
 if(!input||!validDate(input.raceDate)||!validName(input.raceName)||!(input.targetGoalId==='primary'||uuid(input.targetGoalId)))return false
 if(input.action==='cockpit_read')return Boolean(exact(input,shared))
 return Boolean(input.action==='cockpit_save'&&exact(input,[...shared,'confirm','expectedRevision','snapshot'])&&input.confirm===true&&
  (input.expectedRevision===null||uuid(input.expectedRevision))&&validCockpitSnapshot(input.snapshot,input))
}
