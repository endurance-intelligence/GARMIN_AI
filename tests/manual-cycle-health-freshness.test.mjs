import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {normalizeCycleStarts,manualCycleContext} from '../src/lib/manualCycle.mjs'
import {healthFreshness} from '../src/lib/healthOverview.mjs'
const today='2026-11-30',starts=['2026-08-03','2026-08-31','2026-09-28','2026-10-26','2026-11-23']
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+86400000*n).toISOString().slice(0,10)
test('manual dates are unique real dates, never future, and explicit empty list is valid',()=>{
 assert.deepEqual(normalizeCycleStarts([...starts].reverse(),today),starts)
 assert.deepEqual(normalizeCycleStarts([],today),[])
 for(const invalid of [[today,today],['2026-02-30'],['2026-12-01'],[null],{},Array.from({length:25},(_,i)=>shift(today,-i))])assert.equal(normalizeCycleStarts(invalid,today),null)
})
test('at least three completed cycles required; variable or outdated cycles are not given a current phase',()=>{
 assert.equal(manualCycleContext({today,starts:starts.slice(0,3)}).typical,null)
 const ctx=manualCycleContext({today,starts})
 assert.equal(ctx.status,'observed')
 assert.deepEqual(ctx.typical,{low:28,high:28,median:28})
 assert.equal(ctx.daysSince,7)
 assert.equal(manualCycleContext({today,starts:starts.slice(0,4)}).status,'observed')
 assert.equal(manualCycleContext({today:'2026-12-20',starts:starts.slice(0,4)}).status,'stale')
 assert.equal(manualCycleContext({today,starts:['2026-07-01','2026-07-24','2026-09-04','2026-10-01']}).status,'variable')
})
test('only repeated within-person observed differences with enough samples are reported',()=>{
 const health=[],weights=[]
 for(const start of starts.slice(0,-1)){
  for(const n of [0,1,6,7,8]){
   health.push({metric_date:shift(start,n),hrv_ms:n<3?42:50,resting_heart_rate:n<3?47:44,stress_avg:n<3?27:20})
   weights.push({weigh_date:shift(start,n),weight_kg:n<3?61:60.4})
  }
 }
 const c=manualCycleContext({today,starts,health,weights})
 assert.deepEqual(c.observations.map(o=>[o.key,o.delta,o.count]),[['hrv_ms',-8,4],['resting_heart_rate',3,4],['stress_avg',7,4],['weight_kg',.6,4]])
 assert.equal(manualCycleContext({today,starts,health:health.slice(0,10),weights:[]}).observations.length,0)
 const duplicate=health.concat(health)
 assert.equal(manualCycleContext({today,starts,health:duplicate}).observations.length,0)
 // Current cycle is excluded from historical completed-cycle comparisons.
 assert.deepEqual(manualCycleContext({today,starts,health:[...health,...[0,1,6].map(n=>({metric_date:shift(starts.at(-1),n),hrv_ms:100}))],weights}).observations,c.observations)
})
test('successful row sync is not the same as all current measurement fields',()=>{
 const rows=[{metric_date:today,hrv_ms:null,resting_heart_rate:43,sleep_seconds:null,stress_avg:12,body_battery_max:100,synced_at:'2026-11-30T06:25:00Z'},{metric_date:shift(today,-1),hrv_ms:50,sleep_seconds:27000,resting_heart_rate:42,stress_avg:0,body_battery_max:88,synced_at:'2026-11-30T06:25:00Z'}]
 const v=healthFreshness(rows,today)
 assert.equal(v.available,3)
 assert.equal(v.total,5)
 assert.equal(v.lastRowSync,'2026-11-30T06:25:00Z')
 assert.equal(v.details.find(m=>m.key==='hrv_ms').status,'older')
 assert.equal(v.details.find(m=>m.key==='sleep_seconds').latestDate,'2026-11-29')
 assert.equal(v.details.find(m=>m.key==='stress_avg').status,'current')
 assert.equal(healthFreshness([],today).available,0)
 const dup=healthFreshness([...rows,rows[0]],today)
 assert.equal(dup.details.find(m=>m.key==='resting_heart_rate').status,'ambiguous')
})
test('manual cycle is separate owner-only consent, no implicit Garmin query, no direct data grants or upsert after revocation',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const api=read('supabase/functions/garmin-athlete-profile/index.ts')
 const section=api.split("searchParams.get('cycle')==='1'")[1].split('const readHealth=')[0]
 assert.match(api,/auth\.auth\.getUser/)
 assert.match(api,/user\.email_confirmed_at/)
 assert.match(section,/input\.consent!==true/)
 assert.match(section,/\.eq\('user_id',user\.id\)\.eq\('revision',input\.revision\)/)
 assert.match(section,/delete\(\)\.eq\('user_id',user\.id\)/)
 assert.doesNotMatch(section,/createGarminPersonalClient|\.upsert\(|console\.log/)
 const migration=read('supabase/migrations/20261130150000_garmin_manual_cycle.sql')
 assert.match(migration,/enable row level security/)
 assert.match(migration,/revoke all .* from public, anon, authenticated/)
 assert.match(migration,/grant select, insert, update, delete .* to service_role/)
 const ui=read('src/components/ManualCycleCard.tsx')
 assert.match(ui,/disabled=\{!consent\|\|busy\}/)
 assert.match(ui,/Deaktivieren und Daten löschen/)
 assert.doesNotMatch(ui,/localStorage|sessionStorage/)
})
