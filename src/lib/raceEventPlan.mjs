/** Event-specific planning from canonical Goals, reviewed course and saved GPX.
 * EI raceWeatherStrategy/raceFuelStrategy/raceRoute: explicit duration provenance,
 * direction-aware wind projection and round-aware fueling. No provider writes. */
import {haversine,bearing} from './gpxRaceRoute.mjs'
const positive=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x))&&Number(x)>0?Number(x):null
const round1=n=>Math.round(n*10)/10
const minute=x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d/.test(x)?Number(x.slice(0,2))*60+Number(x.slice(3,5)):null
const clock=n=>Math.floor(n/60)+'h '+String(Math.round(n)%60).padStart(2,'0')+'m'
const paceLabel=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
export function buildEventRacePlan({goal,details,points,forecast}={}){
 const km=positive(goal?.distance_km),loop=positive(details?.officialLoopKm)
 const targetHours=positive(goal?.target_hours),start=minute(goal?.race_start_time),end=minute(details?.endTime)
 const windowMinutes=start!==null&&end!==null&&end>start?end-start:null
 const durationMinutes=targetHours!==null?Math.round(targetHours*60):windowMinutes
 const durationSource=targetHours!==null?'target':windowMinutes!==null?'window':'missing'
 const paceSeconds=km&&targetHours?Math.round(targetHours*3600/km):null
 const laps=km&&loop?Math.ceil(km/loop-1e-8):null
 const lastLapKm=laps&&loop&&km?round1(km-(laps-1)*loop):null
 const lapMinutes=paceSeconds&&loop?round1(paceSeconds*loop/60):null
 const checkpoints=[]
 if(km&&loop&&laps&&laps<=500&&durationSource==='target'&&durationMinutes){
  for(let i=1;i<=laps;i++){
   const distanceKm=Math.min(km,i*loop),before=Math.min(km,(i-1)*loop)
   const arrivalMinutes=Math.round(distanceKm/km*durationMinutes)
   checkpoints.push({index:i,distanceKm:round1(distanceKm),legDistanceKm:round1(distanceKm-before),
    moveMinutes:round1((distanceKm-before)/km*durationMinutes),arrivalMinutes,arrivalText:clock(arrivalMinutes),
    pauseMinutes:0,longBreakMinutes:0,departureMinutes:arrivalMinutes,departureText:clock(arrivalMinutes),finish:i===laps})
  }
 }
 const first=Array.isArray(forecast?.hours)&&start!==null?forecast.hours.find(x=>x.date===goal?.race_date&&x.hour===Math.floor(start/60)):null
 const expectedHours=durationMinutes&&start!==null?Math.ceil((start%60+durationMinutes)/60):1
 const weatherHours=first?Array.from({length:Math.min(expectedHours,240)},(_,i)=>forecast.hours.find(h=>h.epoch===first.epoch+i*3600)).filter(Boolean):[]
 const completeWeather=!!first&&weatherHours.length===expectedHours
 const feels=weatherHours.map(h=>h.feelsLike).filter(Number.isFinite)
 const hot=feels.some(v=>v>=25),cold=feels.some(v=>v<=5)
 const fuelRange=durationMinutes===null?null:durationMinutes<=60?[0,30]:durationMinutes<=150?[30,60]:[60,90]
 // For <=60 min no forced gels. Longer proposals start at the lower end; athlete
 // can adjust after training tolerance. The event cutoff is not a prediction.
 const suggestedCarbsPerHour=fuelRange?fuelRange[0]:null
 const totalCarbs=fuelRange&&durationMinutes!==null?fuelRange.map(n=>Math.round(n*durationMinutes/60)):null
 const fuelAdvice=durationMinutes===null?'Keine persönliche Zielzeit oder belegtes Veranstaltungszeitfenster. Konkrete Mengen erst danach berechnen.':
  durationMinutes<=60?'Bei einer Belastung bis ungefähr einer Stunde sind Gels in der Regel nicht nötig. Bei hoher Intensität sind kleine Mengen Kohlenhydrate optional. Vertraute Vorstartmahlzeit und nach Durst trinken.':
  durationMinutes<=150?'Verträgliche Kohlenhydrate früh und regelmäßig einplanen; Getränke und Nahrung mitrechnen.':
  'Regelmäßig versorgen; höhere Mengen nur bei erprobter Magen-Darm-Verträglichkeit. Getränke, Gels und Nahrung gemeinsam rechnen.'
 const hydrationAdvice=hot?'Warme Prognose: Trinkmöglichkeiten und Kühlung prüfen, Menge an Durst und bekannten Schweißverlust anpassen; nicht zwanghaft trinken.':
  cold?'Kühle Prognose: Durst kann schwächer sein, warme/trockene Ausrüstung und erreichbare Getränke einplanen; nicht zwanghaft trinken.':
  'Trinkmenge und Natrium an erprobten Bedarf, Durst, Schweißverlust und verfügbare Stationen anpassen.'
 const validPoints=Array.isArray(points)&&points.length>=3&&points.length<=1800&&points.every(p=>Array.isArray(p)&&(p.length===2||p.length===3)&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180)
 const elevationKnown=validPoints&&points.every(p=>p.length===3)
 let distanceM=0,ascentM=0
 const segments=[]
 if(validPoints)for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],length=haversine(a,b)
  if(length<=0)continue
  const dz=elevationKnown?b[2]-a[2]:null
  segments.push({from:distanceM,to:distanceM+length,heading:bearing(a,b),dz,length})
  distanceM+=length;if(dz!==null&&dz>0)ascentM+=dz
 }
 const routeKm=distanceM>0?round1(distanceM/1000):null
 const matches=n=>n!==null&&Math.abs(distanceM/1000-n)<=Math.max(.15,n*.08)
 const scope=routeKm!==null?(matches(km)?'full':matches(loop)?'lap':'track'):null
 const routeScope=scope==='full'?'Gesamtdistanz':scope==='lap'?'eine Runde':'GPX-Bezugsstrecke'
 const sections=[]
 const size=distanceM>50000?2000:distanceM>10000?1000:500
 for(let from=0;from<distanceM&&sections.length<500;from+=size){
  const to=Math.min(from+size,distanceM)
  if(to-from<120)continue
  const elapsed=durationSource==='target'&&km&&(scope==='full'||scope==='lap')?((from+to)/2/1000)/km*durationMinutes:null
  const expectedEpoch=first&&elapsed!==null?first.epoch+Math.floor((start%60+elapsed)/60)*3600:null
  const h=first&&(expectedEpoch===null?first:forecast.hours.find(x=>x.epoch===expectedEpoch))
  let weight=0,wind=0,net=0
  for(const s of segments){
   const overlap=Math.max(0,Math.min(to,s.to)-Math.max(from,s.from));if(!overlap)continue
   if(h&&Number.isFinite(h.windDirection)&&Number.isFinite(h.wind)&&h.wind>=0)wind+=h.wind*Math.cos((s.heading-h.windDirection)*Math.PI/180)*overlap
   if(s.dz!==null)net+=s.dz*overlap/s.length
   weight+=overlap
  }
  if(!weight)continue
  const windComponent=h&&Number.isFinite(h.windDirection)&&Number.isFinite(h.wind)?round1(wind/weight):null
  const grade=elevationKnown?round1(net/weight*100):null
  const advice=[]
  if(windComponent!==null&&windComponent>=8)advice.push('Gegenwind: HF und Belastungsgefühl steuern, Pace nicht erzwingen.')
  if(windComponent!==null&&windComponent<=-8)advice.push('Rückenwind: Rhythmus nutzen, nicht überziehen.')
  if(grade!==null&&grade>=3)advice.push('Anstieg: Schritt kürzen, Belastung konstant halten; steil bei Bedarf gehen.')
  if(grade!==null&&grade<=-3)advice.push('Abstieg: kontrollierter Schritt, muskuläre Belastung beachten.')
  if(advice.length)sections.push({fromKm:round1(from/1000),toKm:round1(to/1000),windComponent,grade,advice})
 }
 return {km,loop,laps,lastLapKm,lapMinutes,durationMinutes,durationSource,windowMinutes,paceSeconds,
  paceLabel:paceSeconds!==null?paceLabel(paceSeconds):null,cutoffConflict:!!targetHours&&windowMinutes!==null&&durationMinutes>windowMinutes,
  checkpoints,routeKm,scope,routeScope,ascentM:elevationKnown?Math.round(ascentM):null,
  manualAscent:details?.ascentM!==null&&details?.ascentM!==undefined&&Number.isFinite(Number(details.ascentM))&&Number(details.ascentM)>=0?Number(details.ascentM):null,
  elevationKnown:!!elevationKnown,windKnown:!!first&&Number.isFinite(first.windDirection)&&Number.isFinite(first.wind),
  completeWeather,weatherPlace:forecast?.place?.name||null,weatherWindow:durationSource==='target'&&scope!=='track'?'Durchgangszeit geschätzt aus gleichmäßiger Zielpace':'Wind der Startstunde',sections,
  fuelRange,totalCarbs,suggestedCarbsPerHour,fuelAdvice,hydrationAdvice}
}
