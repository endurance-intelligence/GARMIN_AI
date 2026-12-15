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
