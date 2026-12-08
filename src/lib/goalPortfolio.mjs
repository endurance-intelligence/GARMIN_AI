/** One goal portfolio for display and calendar, independent from Coach readiness.
 * Stable owner-provided secondary IDs; primary is an explicit role, not chronology.
 * Adapted from EI goalTimeline / goalPlanning without copying personal data. */
export function goalIdentity(goal){
 return JSON.stringify([goal?.race_date||'',goal?.race_name||''])
}
export function normalizeRacePortfolio(portfolio){
 const valid=x=>x&&typeof x.race_name==='string'&&x.race_name.trim()&&typeof x.race_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.race_date)&&Number.isFinite(Date.parse(x.race_date+'T12:00:00Z'))&&new Date(x.race_date+'T12:00:00Z').toISOString().slice(0,10)===x.race_date&&Number.isFinite(Number(x.distance_km))&&Number(x.distance_km)>0
 const rows=[]
 if(valid(portfolio?.primary))rows.push({...portfolio.primary,id:'primary',primary:true})
 if(Array.isArray(portfolio?.others))for(const item of portfolio.others){
  if(valid(item)&&typeof item.id==='string'&&item.id&&item.id!=='primary')rows.push({...item,primary:false})
 }
 const identities=new Set(),ids=new Set()
 return rows.filter(x=>{
  const key=goalIdentity(x)
  if(identities.has(key)||ids.has(x.id))return false
  identities.add(key);ids.add(x.id);return true
 }).sort((a,b)=>a.race_date.localeCompare(b.race_date)||
  (a.race_start_time||'99:99').localeCompare(b.race_start_time||'99:99')||
  a.race_name.localeCompare(b.race_name,'de')||a.id.localeCompare(b.id))
}
export function upcomingRaceGoals(goals,today){return goals.filter(g=>g.race_date>=today)}
export function chooseRaceGoal(goals,today,selectedId){
 const upcoming=upcomingRaceGoals(goals,today)
 return upcoming.find(g=>g.id===selectedId)||upcoming[0]||null
}
export function calendarRaceGoals(goals,date){return goals.filter(g=>g.race_date===date)}
export function racePreparationLabel(goal){
 const mode=goal?.preparation_mode??(goal?.primary?'classic':'participation')
 return mode==='classic'?'Klassische Vorbereitung':mode==='adapted'?'Gezielt entlasten':'Nebenbei mitlaufen'
}
export function raceGoalMeta(goal){
 return [Number(goal.distance_km).toLocaleString('de-DE',{maximumFractionDigits:2})+' km',goal.race_start_time?goal.race_start_time.slice(0,5)+' Uhr':'Startzeit offen',racePreparationLabel(goal)].join(' · ')
}
