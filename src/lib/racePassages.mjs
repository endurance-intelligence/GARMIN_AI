/**
 * Explicit route-passage schedule. A passage is an athlete-confirmed position
 * in cumulative race distance, not a physical POI identity. Repeated visits
 * to one place therefore have distinct passage IDs and distances.
 *
 * This pure model does not discover locations or assert that supplies are
 * available. It models constant average moving pace, never a forecast of
 * actual arrival. Legacy lap stops must be reconciled by the caller before
 * using this as the complete explicit stop schedule (no double counting).
 */
const valid=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max
const round1=x=>Math.round(x*10)/10
const invalid=reason=>({status:'invalid',reason,passages:[],finish:null,planOnly:true})
export function planRacePassages({distanceKm,movingMinutes,passages=[]}={}){
 if(!valid(distanceKm,0.01,500)||!valid(movingMinutes,0.1,14400))
  return {status:'missing',reason:'distance-or-moving-time',passages:[],finish:null,planOnly:true}
 if(!Array.isArray(passages)||passages.length>100)return invalid('passages')
 const ids=new Set(),distances=new Set(),ordered=[]
 for(const p of passages){
  if(!p||typeof p.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(p.id)||
   typeof p.name!=='string'||!p.name.trim()||p.name.length>100||
   !valid(p.distanceKm,0.001,distanceKm)||p.distanceKm>=distanceKm||
   !valid(p.pauseMinutes,0,1440))return invalid('passage-fields')
  if(ids.has(p.id))return invalid('duplicate-id')
  if(distances.has(p.distanceKm))return invalid('duplicate-distance')
  ids.add(p.id);distances.add(p.distanceKm)
  ordered.push({id:p.id,name:p.name.trim(),distanceKm:p.distanceKm,pauseMinutes:p.pauseMinutes})
 }
 ordered.sort((a,b)=>a.distanceKm-b.distanceKm)
 let pauses=0,previousKm=0
 const schedule=ordered.map(p=>{
  const arrival=p.distanceKm/distanceKm*movingMinutes+pauses
  pauses+=p.pauseMinutes
  const result={...p,legDistanceKm:round1(p.distanceKm-previousKm),
   arrivalMinutes:round1(arrival),departureMinutes:round1(arrival+p.pauseMinutes)}
  previousKm=p.distanceKm
  return result
 })
 return {status:'ready',method:'uniform-moving-pace',passages:schedule,
  finish:{distanceKm,legDistanceKm:round1(distanceKm-previousKm),
   arrivalMinutes:round1(movingMinutes+pauses)},
  movingMinutes:round1(movingMinutes),pauseMinutes:round1(pauses),
  totalMinutes:round1(movingMinutes+pauses),planOnly:true}
}

/**
 * Combine explicit route passages with existing lap boundaries. A passage
 * exactly at a lap boundary REPLACES that boundary's regular/long pause,
 * not adds to it. Interior passages add their own stop. Lap identity and
 * round count stay unchanged for consumers that expect actual round indices.
 */
export function reconcileRacePassages({distanceKm,movingMinutes,passages=[],lapStops=[]}={}){
 const explicit=planRacePassages({distanceKm,movingMinutes,passages})
 if(explicit.status!=='ready')return explicit
 if(!Array.isArray(lapStops)||lapStops.length>50000)return invalid('lap-stops')
 const explicitEvents=explicit.passages.map(p=>({distanceKm:p.distanceKm,pauseMinutes:p.pauseMinutes,passage:p,lap:null}))
 const events=[...explicitEvents]
 const used=new Set(),lapDistances=new Set()
 for(const lap of lapStops){
  if(!lap||!Number.isInteger(lap.index)||lap.index<1||used.has(lap.index)||
   !valid(lap.distanceKm,0.001,distanceKm)||lap.distanceKm>=distanceKm||
   !valid(lap.pauseMinutes,0,240)||!valid(lap.longBreakMinutes,0,120)||
   lap.longBreakMinutes>lap.pauseMinutes||lapDistances.has(lap.distanceKm))return invalid('lap-stops')
  used.add(lap.index);lapDistances.add(lap.distanceKm)
  const matching=explicitEvents.find(e=>Math.abs(e.distanceKm-lap.distanceKm)<1e-6)
  if(matching){
   if(matching.lap)return invalid('lap-stops')
   matching.lap=lap
  }else events.push({distanceKm:lap.distanceKm,pauseMinutes:lap.pauseMinutes,passage:null,lap})
 }
 events.sort((a,b)=>a.distanceKm-b.distanceKm)
 let pauses=0,previousKm=0
 const schedule=[],laps=[]
 for(const event of events){
  const arrival=event.distanceKm/distanceKm*movingMinutes+pauses
  const departure=arrival+event.pauseMinutes
  const timing={arrivalMinutes:round1(arrival),departureMinutes:round1(departure),pauseMinutes:event.pauseMinutes}
  if(event.passage)schedule.push({...event.passage,...timing,
   legDistanceKm:round1(event.distanceKm-previousKm),
   replacesLapIndex:event.lap?.index??null})
  if(event.lap)laps.push({index:event.lap.index,...timing,
   longBreakMinutes:event.passage?0:event.lap.longBreakMinutes})
  if(event.passage)previousKm=event.distanceKm
  pauses+=event.pauseMinutes
 }
 return {...explicit,passages:schedule,laps,
  finish:{distanceKm,legDistanceKm:round1(distanceKm-previousKm),arrivalMinutes:round1(movingMinutes+pauses)},
  pauseMinutes:round1(pauses),totalMinutes:round1(movingMinutes+pauses)}
}
