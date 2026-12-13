/** Ordered, original FIT lap evidence. Never infer pause length from GPS gaps,
 * or label observed drinking / actual slope from a planned instruction. */
import {workoutStepRole,proposedFitIntensity} from './workoutStructure.mjs'
import {paceBounds} from './workoutPaceBounds.mjs'
const finite=x=>typeof x==='number'&&Number.isFinite(x)
const val=(x,min,max)=>finite(x)&&x>=min&&x<=max?x:null
const intensity=x=>typeof x==='string'?x.toLowerCase().replace(/[\s-]/g,'_'):''
const validTime=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?Date.parse(x):null
const recovery=new Set(['recovery','rest'])
const work=new Set(['active','interval'])
const validPace=x=>finite(x)&&x>=120&&x<=1200
const distanceMatches=(a,b)=>Math.abs(a-b)<=Math.max(15,b*.05)
const closeTime=(a,b)=>Math.abs(a-b)<=Math.max(5,b*.05)
const strip=s=>String(s??'').replace(/^(?:[LT][1-9]\d?: [^·]+|Trinkpause: \d{1,3}:[0-5]\d) · /,'')
export function orderedFitLaps(details,{minLaps=3}={}){
 if(details?.fit_status!=='complete'||details?.fit_quality?.source!=='original-fit'||!Array.isArray(details.fit_laps)||details.fit_laps.length<minLaps||details.fit_laps.length>50)return null
 const rows=details.fit_laps.map((l,i)=>{
  if(l?.index!==i+1)return null
  const distanceM=val(l.distanceM,0,50000),elapsedS=val(l.elapsedS,1,21600),movingS=val(l.movingS,0,21600)
  const start=validTime(l.startTime),end=validTime(l.timestamp)
  if(distanceM===null||elapsedS===null||movingS===null||movingS>elapsedS+2||start===null||end===null||end<=start||Math.abs((end-start)/1000-elapsedS)>5)return null
  return {index:i+1,intensity:intensity(l.intensity),distanceM,elapsedS,movingS,start,end,
   avgHr:val(l.avgHr,35,220),avgSpeed:val(l.avgSpeed,0,25),ascentM:val(l.totalAscentM,0,50000),descentM:val(l.totalDescentM,0,50000)}
 })
 if(rows.some(x=>!x)||rows.some((x,i)=>i>0&&(x.start<rows[i-1].end-2000||x.start>rows[i-1].end+5000)))return null
 // Only a continuous, complete ordered lap sequence is accepted. No gap filling.
 return rows
}
const role=s=>{
 const note=strip(s.notes)
 if(s.kind==='run')return /bergauf.*(?:belastung|zielzeit)|bergauf nach/i.test(note)?'hill':'effort'
 if(s.kind==='warmup'||s.kind==='cooldown'||s.kind==='drill')return s.kind
 if(s.kind!=='recovery')return null
 if(s.pauseRole!==undefined){const p=workoutStepRole(s);return ['set-active','set-passive','set-unknown'].includes(p)?'set':p==='recovery-unknown'?'unknown-pause':p}
 if(/trinkpause/i.test(note))return 'drink'
 if(/satzpause|serienpause/i.test(note))return 'set'
 if(/float|zügige pause/i.test(note))return 'float'
 return 'jog'
}
const allowed=(r,l)=>r==='effort'||r==='hill'?work.has(l.intensity):r==='warmup'||r==='cooldown'?l.intensity===r:r==='drill'?l.intensity==='other':recovery.has(l.intensity)
const none=reason=>({status:'unavailable',reason,rows:[],workCount:0,judged:0,fast:0,slow:0,near:0,pauseCount:0})
/** Strict one-to-one ordered alignment. A missing/extra lap, different role
 * or implausible distance/time prevents a match instead of shifting steps.
 * Open LAP steps have no invented duration. A mapped drink/set label is the
 * planned role, not proof the athlete drank or actually jogged. */
export function compareOrderedSteps(snapshot,laps,activity){
 if(!Array.isArray(laps)||!Array.isArray(snapshot?.group?.steps))return none('Vollständige Original-FIT-Runden fehlen.')
 const steps=[{kind:'warmup',...snapshot.warmup},...snapshot.group.steps,{kind:'cooldown',...snapshot.cooldown}]
 if(steps.some(s=>!s||typeof s!=='object'||Array.isArray(s))||steps.length!==laps.length||steps.length>50)return none('FIT-Rundenanzahl passt nicht eindeutig zu allen Trainingsschritten (inkl. Ein-/Auslaufen). Keine Pausen automatisch zuordnen.')
 if(laps.some((l,i)=>!l||l.index!==i+1||!finite(l.distanceM)||l.distanceM<0||!finite(l.elapsedS)||l.elapsedS<=0||!finite(l.movingS)||l.movingS<0||l.movingS>l.elapsedS+2||!finite(l.start)||!finite(l.end)||l.end<=l.start||Math.abs((l.end-l.start)/1000-l.elapsedS)>5||i>0&&(l.start<laps[i-1].end-2000||l.start>laps[i-1].end+5000)))return none('FIT-Zeitfolge nicht eindeutig.')
 const total=laps.reduce((s,l)=>s+l.distanceM,0)
 if(!finite(activity?.distanceM)||activity.distanceM<=0||!distanceMatches(total,activity.distanceM))return none('FIT-Gesamtdistanz deckt die Aktivität nicht eindeutig ab.')
 const timer=laps.reduce((s,l)=>s+l.movingS,0),elapsed=laps.at(-1).end/1000-laps[0].start/1000
 if(!finite(activity.durationS)||activity.durationS<=0||!closeTime(timer,activity.durationS)&&!closeTime(elapsed,activity.durationS))return none('FIT-Zeitabdeckung passt nicht zur Aktivität.')
 const rows=[]
 let repeat=0
 for(let i=0;i<steps.length;i++){
  const s=steps[i],l=laps[i],r=role(s),mode=s.endMode??'lap'
  if(!r||!allowed(r,l)||(s.kind==='recovery'&&s.pauseRole!==undefined&&proposedFitIntensity(s)!==null&&l.intensity!==proposedFitIntensity(s))||!['lap','distance','time'].includes(mode))return none('FIT-Abschnitt '+(i+1)+' hat keine eindeutige Rolle in der Sollfolge.')
  const dist=val(s.distanceMeters,20,50000),seconds=val(s.durationSeconds,10,10800)
  if(mode==='distance'&&dist===null||mode==='time'&&seconds===null)return none('Unvollständige Sollvorgabe.')
  // Distance and time are independent anchors, not estimates of pauses.
  // Large mismatches are ambiguous, not proof a repetition was skipped.
  if(dist!==null&&mode!=='time'&&!distanceMatches(l.distanceM,dist)||mode==='time'&&!closeTime(l.movingS,seconds))return none('FIT-Abschnitt '+(i+1)+' passt nicht eindeutig zur Soll-Distanz bzw. Soll-Timerzeit.')
  let band=null
  try{band=paceBounds(s)}catch{return none('Ungültiger gespeicherter Tempobereich.')}
  if(band?.explicit){
   const prev=steps[i-1]
   if(prev?.kind!=='run'||prev.distanceMeters!==400||prev.durationSeconds!==null||band.fast!==prev.paceSecondsPerKm+20)return none('Float-Tempobereich passt nicht zur vorherigen Belastung.')
  }
  const pace=finite(l.avgSpeed)&&l.avgSpeed>0?1000/l.avgSpeed:null
  const timerPace=l.distanceM>0?l.movingS*1000/l.distanceM:null
  const measured=validPace(pace)&&validPace(timerPace)&&Math.abs(pace-timerPace)<=Math.max(8,timerPace*.08)?Math.round(pace):null
  const flex=/\d{1,2}:\d{2}\s*(?:[-–—]|bis|\/)\s*\d{1,2}:\d{2}|individuell|nach gefühl|frei(?:es|e)? tempo|steigerung|progressiv|alternativ/i.test(strip(s.notes)+' '+String(snapshot.group.notes??''))
  const target=(s.kind!=='recovery'||s.pauseRole===undefined||proposedFitIntensity(s)==='recovery')&&(r==='effort'||r==='float'||r==='jog'||r==='set')&&band&&(!flex||band.explicit)?band:null
  const judged=target&&measured!==null
  const status=judged?(measured<band.fast?'fast':measured>band.slow?'slow':'near'):'reference-only'
  const terrain=r==='hill'&&finite(l.ascentM)&&finite(l.descentM)?{ascentM:l.ascentM,descentM:l.descentM}:null
  rows.push({step:i+1,repeat:r==='effort'||r==='hill'?++repeat:null,role:r,plannedRole:s.kind==='recovery'&&s.pauseRole!==undefined?workoutStepRole(s):undefined,fitIntensity:l.intensity,timerStoppedS:Math.max(0,l.elapsedS-l.movingS),mode,targetDistance:dist,targetDuration:seconds,actualDistance:l.distanceM,elapsedS:l.elapsedS,movingS:l.movingS,actualPace:measured,avgHr:val(l.avgHr,35,220),targetLow:target?target.fast:null,targetHigh:target?target.slow:null,status,terrain,
   hillReferenceS:r==='hill'?val(Number(/zielzeit (\d+) s/i.exec(strip(s.notes))?.[1]),10,1800):null,
   timeStatus:seconds!==null&&mode==='lap'?(closeTime(l.movingS,seconds)?'near':l.movingS<seconds?'shorter':'longer'):mode==='time'?'near':'reference-only'})
 }
 const workRows=rows.filter(x=>x.role==='effort'||x.role==='hill'),judged=workRows.filter(x=>x.status!=='reference-only')
 return {status:'plausible',reason:'Alle FIT-Runden passen in Reihenfolge, Rolle, Distanz/Timerzeit und Gesamtumfang zur veröffentlichten Sollfolge. Kein direkter Workout-ID-Nachweis. Pausenrolle stammt aus dem Plan; Trinken selbst ist nicht messbar.',rows,workCount:workRows.length,judged:judged.length,fast:judged.filter(x=>x.status==='fast').length,slow:judged.filter(x=>x.status==='slow').length,near:judged.filter(x=>x.status==='near').length,pauseCount:rows.filter(x=>['jog','drink','set','float','standing','unknown-pause'].includes(x.role)).length}
}
