import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {normalizeIntervalsWellness,normalizedHealthSources,intervalsRetrySeconds,intervalsExtendedCoverage} from '../src/lib/intervalsHealth.mjs'
const start='2025-02-01',end='2025-02-03'
test('wellness uses exact dates and numerical units only, no stress or Body Battery inference',()=>{
 assert.deepEqual(normalizeIntervalsWellness([{id:end,hrv:45,restingHR:50,sleepSecs:25200,sleepScore:83,stress:3,ctl:45,atl:70,bodyBattery:90}],start,end),[{metric_date:end,hrv_ms:45,resting_heart_rate:50,sleep_seconds:25200,sleepDetail:{score:83}}])
 assert.deepEqual(normalizeIntervalsWellness([{id:end,hrv:null,restingHR:'50',sleepSecs:0,sleepScore:101},{id:'2025-02-04',hrv:45},{id:'2025-02-30',hrv:45}],start,end),[])
 assert.deepEqual(normalizeIntervalsWellness([{id:end,hrv:45},{id:end,hrv:46}],start,end),[])
})
test('partial wellness works without fabricating missing fields',()=>{
 assert.deepEqual(normalizeIntervalsWellness([{id:end,hrv:45},{id:start,sleepScore:70}],start,end),[{metric_date:start,sleepDetail:{score:70}},{metric_date:end,hrv_ms:45}])
})
test('only allowlisted provenance is exposed, not raw payload or token',()=>{
 const meta={source:'intervals',measurementDate:end,importedAt:'2025-02-03T08:00:00Z',private:'synthetic'}
 assert.deepEqual(normalizedHealthSources({health_sources_v1:{hrv_ms:meta,stress_avg:meta,sleep_seconds:{...meta,measurementDate:start},secret:meta}},end),{hrv_ms:{source:'intervals',measurementDate:end,importedAt:meta.importedAt},stress_avg:{source:'intervals',measurementDate:end,importedAt:meta.importedAt}})
})
test('independent source worker is cron and confirmed owner scoped, no external writes or Garmin token dependency',()=>{
 const s=readFileSync(new URL('../supabase/functions/sync-intervals-health/index.ts',import.meta.url),'utf8')
 assert.match(s,/garmin_verify_cron_token/);assert.match(s,/email_confirmed_at/);assert.match(s,/garmin_intervals_key_get/);assert.match(s,/method:'GET'/);assert.doesNotMatch(s,/createGarminPersonalClient/)
 assert.ok(s.indexOf('auth.data!==true')<s.indexOf("fetch('https://intervals.icu"))
 const sql=readFileSync(new URL('../supabase/sql/hotfix_316_health_sources.sql',import.meta.url),'utf8')
 assert.match(sql,/pg_advisory_xact_lock/);assert.match(sql,/for update/);assert.match(sql,/existing_source is distinct from 'intervals'/);assert.match(sql,/from public,anon,authenticated/)
 const garmin=readFileSync(new URL('../supabase/functions/sync-garmin-health/index.ts',import.meta.url),'utf8')
 assert.match(garmin,/garmin_merge_health_sources/);assert.doesNotMatch(garmin,/\.upsert\(merged/)
})

test('provider Retry-After is respected with a one-hour minimum',()=>{
 assert.equal(intervalsRetrySeconds(null),3600)
 assert.equal(intervalsRetrySeconds('7200'),7200)
 assert.equal(intervalsRetrySeconds('300'),3600)
 assert.equal(intervalsRetrySeconds('Wed, 01 Jan 2025 03:00:00 GMT',Date.parse('2025-01-01T00:00:00Z')),10800)
})

test('extended wellness uses explicit source field codes, minutes to seconds, completed day only',()=>{
 const rows=normalizeIntervalsWellness([{id:start,GarminStressAvg:23,BodyBatteryMax:85,stress:4},{id:end,GarminStressAvg:99,BodyBatteryMax:91,GarminSleepDeepMinutes:60,GarminSleepLightMinutes:200,GarminSleepREMMinutes:90,GarminSleepAwakeMinutes:0,GarminSleepStressAvg:12,sleepScore:83}],start,end)
 assert.deepEqual(rows,[{metric_date:start,stress_avg:23,body_battery_max:85},{metric_date:end,sleepDetail:{score:83,deepSeconds:3600,lightSeconds:12000,remSeconds:5400,awakeSeconds:0,sleepStress:12}}])
 assert.deepEqual(normalizeIntervalsWellness([{id:end,GarminSleepDeepMinutes:0,GarminSleepLightMinutes:0,GarminSleepREMMinutes:0,GarminSleepAwakeMinutes:0},{id:start,GarminStressAvg:'12',BodyBatteryMax:101}],start,end),[])
 assert.deepEqual(normalizeIntervalsWellness([{id:end,GarminSleepDeepMinutes:20,GarminSleepREMMinutes:null}],start,end),[{metric_date:end,sleepDetail:{deepSeconds:1200}}])
 assert.deepEqual(normalizeIntervalsWellness([{id:end,GarminSleepDeepMinutes:1000,GarminSleepLightMinutes:1000}],start,end),[])
 const previous='2025-02-02'
 assert.deepEqual(intervalsExtendedCoverage([...rows,{metric_date:previous,body_battery_max:80}],end),{deepSeconds:true,lightSeconds:true,remSeconds:true,awakeSeconds:true,sleepStress:true,stress_avg:false,body_battery_max:true})
})
test('direct Garmin health checks private mode before provider access',()=>{
 const s=readFileSync(new URL('../supabase/functions/sync-garmin-health/index.ts',import.meta.url),'utf8')
 assert.ok(s.indexOf('if (policy.data.intervals_only_from && !special)')<s.indexOf('await createGarminPersonalClient'))
 const i=readFileSync(new URL('../supabase/functions/sync-intervals-health/index.ts',import.meta.url),'utf8')
 assert.match(i,/wellness-read; extended-v1;/)
 assert.match(i,/intervalsExtendedCoverage/)
})

test('special fallback cannot request core health or bypass the gate',()=>{const s=readFileSync(new URL('../supabase/functions/sync-garmin-health/index.ts',import.meta.url),'utf8');assert.ok(s.indexOf('garmin_special_health_claim')<s.indexOf('await createGarminPersonalClient'));assert.match(s,/cachedOnly:special/);assert.match(s,/delete row\.hrv_ms/);assert.match(s,/delete row\.sleepDetail\.score/);assert.match(s,/special\?\[\]:missingMorningDirectRequests/);})
