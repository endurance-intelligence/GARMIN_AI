/** Persisted race passage metadata. No derived opening hours or availability.
 * A local opening window is entered with its date and explicit UTC offset.
 * Draft strings retain incomplete edits; only validated canonical rows are saved.
 */
const text=(value,max)=>typeof value==='string'&&value.length<=max
const instant=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(value))return null
 const date=value.slice(0,10)
 const day=Date.parse(date+'T00:00:00Z')
 const time=Date.parse(value)
 if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date||!Number.isFinite(time))return null
 if(/[+-]14:(?!00$)/.test(value))return null
 return time
}
const numeric=(s,min,max)=>typeof s==='string'&&/^\d+(?:[.,]\d{1,3})?$/.test(s.trim())&&Number(s.replace(',','.'))>=min&&Number(s.replace(',','.'))<=max?Number(s.replace(',','.')):null
const fail=reason=>({ok:false,reason,passages:[]})
export function blankRacePassage(id){
 return {id,name:'',distanceKm:'',pauseMinutes:'',direction:'',source:'',availability:'unknown',
  opensAt:'',closesAt:'',water:'',food:'',logistics:''}
}
export function parseRacePassageDrafts(drafts,distanceKm){
 if(!Array.isArray(drafts)||drafts.length>100)return fail('Maximal 100 Versorgungspunkte.')
 if(drafts.length&&(!Number.isFinite(distanceKm)||distanceKm<=0||distanceKm>500))return fail('Bitte die Renndistanz prüfen.')
 const ids=new Set(),positions=new Set(),passages=[]
 for(const row of drafts){
  if(!row||!text(row.id,64)||!/^[A-Za-z0-9_-]+$/.test(row.id)||ids.has(row.id))return fail('Versorgungspunkt-ID ist ungültig oder doppelt.')
  if(!text(row.name,100)||!row.name.trim())return fail('Bitte jedem Versorgungspunkt einen Namen geben.')
  const km=numeric(row.distanceKm,0.001,distanceKm),pause=numeric(row.pauseMinutes,0,1440)
  if(km===null||km>=distanceKm||positions.has(km)||pause===null)return fail('Bitte eindeutige Kilometer vor dem Ziel und eine Pausendauer (auch 0) eingeben.')
  if(!text(row.direction,100)||!text(row.source,250)||!text(row.water,150)||!text(row.food,250)||!text(row.logistics,250)||!['unknown','confirmed','unavailable'].includes(row.availability))return fail('Bitte Angaben und Textlängen prüfen.')
  if(row.availability==='confirmed'&&!row.source.trim())return fail('Bitte die Quelle der bestätigten Versorgung angeben.')
  if(!text(row.opensAt,32)||!text(row.closesAt,32))return fail('Bitte Öffnungszeit prüfen.')
  const start=row.opensAt.trim(),end=row.closesAt.trim()
  if(start||end){const a=instant(start),b=instant(end)
   if(a===null||b===null||b<=a)return fail('Öffnungszeit: Beginn und Ende mit Datum und UTC-Offset eintragen (Ende nach Beginn).')
  }
  ids.add(row.id);positions.add(km)
  passages.push({id:row.id,name:row.name.trim(),distanceKm:km,pauseMinutes:pause,
   direction:row.direction.trim(),source:row.source.trim(),availability:row.availability,
   opensAt:start,closesAt:end,water:row.water.trim(),food:row.food.trim(),logistics:row.logistics.trim()})
 }
 return {ok:true,passages:passages.sort((a,b)=>a.distanceKm-b.distanceKm)}
}
export function racePassageDrafts(value,distanceKm){
 if(value===undefined)return []
 if(!Array.isArray(value))throw Error('Gespeicherte Versorgungspunkte sind ungültig.')
 const drafts=value.map(row=>{
  if(!row||typeof row.distanceKm!=='number'||typeof row.pauseMinutes!=='number')throw Error('Gespeicherte Versorgungspunkte sind ungültig.')
  return {...blankRacePassage(row.id),...row,distanceKm:String(row.distanceKm),pauseMinutes:String(row.pauseMinutes)}
 })
 const result=parseRacePassageDrafts(drafts,distanceKm)
 if(!result.ok)throw Error(result.reason)
 return result.passages.map(row=>({...row,distanceKm:String(row.distanceKm),pauseMinutes:String(row.pauseMinutes)}))
}
/** Model arrival from an explicitly known start instant; never assume a timezone. */
export function passageOpeningStatus(passage,raceStart,arrivalMinutes,departureMinutes){
 const start=instant(raceStart),open=instant(passage?.opensAt),close=instant(passage?.closesAt)
 if(passage?.availability==='unavailable')return 'unavailable'
 if(start===null||open===null||close===null||close<=open||!Number.isFinite(arrivalMinutes)||!Number.isFinite(departureMinutes)||arrivalMinutes<0||departureMinutes<arrivalMinutes)return 'unknown'
 const a=start+arrivalMinutes*60000,d=start+departureMinutes*60000
 return a>=open&&a<close&&d<=close?'within-window':'outside-window'
}
