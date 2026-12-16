import {validFlexibleWeek,flexibleSessionFits,flexibleWeekAddDays as coachAddDays,flexibleWeekMonday as coachMonday} from '../../../src/lib/flexibleWeek.mjs'
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const validDate=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v
const fields='week_start,settings,revision'
const record=(r:any)=>{
 if(!r||!validDate(r.week_start)||coachMonday(r.week_start)!==r.week_start||!uuid(r.revision)||
   (r.settings!==null&&(!validFlexibleWeek(r.settings)||r.settings.weekStart!==r.week_start)))throw Error('Invalid flexible week readback')
 return {weekStart:r.week_start,week:r.settings,revision:r.revision}
}
const fingerprint=(w:any)=>w===null?'null':JSON.stringify([w.weekStart,w.targetKm,[...w.days].sort((a,b)=>a.date.localeCompare(b.date)).map(d=>[d.date,d.start,d.end,d.maxMinutes])])
export async function readFlexibleWeeks(db:any,userId:string,today:string){
 const first=coachMonday(today)
 if(!first)throw Error('Invalid current date')
 const {data,error}=await db.from('garmin_coach_flexible_weeks').select(fields).eq('user_id',userId)
  .gte('week_start',first).lte('week_start',coachMonday(coachAddDays(today,365))).order('week_start').limit(55)
 if(error||!Array.isArray(data)||data.length>=55)throw Error('Flexible availability unavailable')
 return data.map(record)
}
export async function flexibleWeekWrite(db:any,userId:string,today:string,input:any){
 const first=coachMonday(today)
 if(!first)throw Error('Invalid current date')
 if(!input||Object.keys(input).length!==5||input.action!=='set_flexible_week'||input.confirm!==true||!validDate(input.weekStart)||
  input.weekStart<first||input.weekStart>coachMonday(coachAddDays(today,365))!||coachMonday(input.weekStart)!==input.weekStart||
  !(input.expectedRevision===null||uuid(input.expectedRevision))||!(input.week===null||validFlexibleWeek(input.week)&&input.week.weekStart===input.weekStart))
  return {status:422,error:'Ungültige Wochenverfügbarkeit oder Bestätigung fehlt.'}
 // Restrict changes to present/future dates; past entries already recorded in
 // this week may be preserved verbatim but not newly introduced or altered.
 const before=()=>db.from('garmin_coach_flexible_weeks').select(fields).eq('user_id',userId).eq('week_start',input.weekStart).maybeSingle()
 const current=await before()
 if(current.error)throw Error('Availability read unavailable')
 const previous=current.data?record(current.data):null
 if(input.expectedRevision!==(previous?.revision??null))return {status:409,error:'Wochenvorgabe wurde inzwischen geändert. Bitte neu laden.'}
 const passed=(w:any)=>(w?.days||[]).filter((d:any)=>d.date<today).map((d:any)=>[d.date,d.start,d.end,d.maxMinutes]).sort((a:any,b:any)=>a[0].localeCompare(b[0]))
 if(input.week!==null&&JSON.stringify(passed(input.week))!==JSON.stringify(passed(previous?.week)))
  return {status:422,error:'Bereits vergangene Tage dieser Woche sind nicht mehr bearbeitbar.'}
 const revision=crypto.randomUUID(),value={settings:input.week,revision,updated_at:new Date().toISOString()}
 const write=previous?
  await db.from('garmin_coach_flexible_weeks').update(value).eq('user_id',userId).eq('week_start',input.weekStart).eq('revision',previous.revision).select('revision'):
  await db.from('garmin_coach_flexible_weeks').insert({...value,user_id:userId,week_start:input.weekStart}).select('revision')
 if(write.error||write.data?.length!==1||write.data[0]?.revision!==revision)return {status:409,error:'Wochenvorgabe konnte nicht eindeutig gespeichert werden. Bitte aktualisieren.'}
 const read=await before()
 if(read.error||!read.data||record(read.data).revision!==revision||fingerprint(read.data.settings)!==fingerprint(input.week))
  return {status:409,error:'Gespeicherte Wochenvorgabe nicht eindeutig bestätigt. Bitte aktualisieren.'}
 return {status:200,record:record(read.data)}
}
export async function checkFlexibleSession(db:any,userId:string,date:string,minutes:number|null,startTime:string|null){
 const {data,error}=await db.from('garmin_coach_flexible_weeks').select(fields).eq('user_id',userId).eq('week_start',coachMonday(date)).maybeSingle()
 if(error)throw Error('Availability unavailable')
 const current=data?record(data):null
 return flexibleSessionFits(current?.week?.days.find((d:any)=>d.date===date),minutes,startTime)
}
