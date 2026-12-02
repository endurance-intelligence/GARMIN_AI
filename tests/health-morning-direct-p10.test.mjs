import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {missingMorningDirectRequests,directMorningMeasurement} from '../src/lib/healthIngestionCoverage.mjs'
const today='2026-12-02'
test('only missing morning metrics are requested, including prior stored current values and endpoint availability',()=>{
 const incoming=[{metric_date:today,hrv_ms:47}],saved=[{metric_date:today,resting_heart_rate:42}]
 assert.deepEqual(missingMorningDirectRequests(today,incoming,saved,['hrv','daily','sleep']),[{name:'sleep',field:'sleep_seconds',path:'/sleep-service/sleep/dailySleep?date='+today}])
 assert.deepEqual(missingMorningDirectRequests(today,incoming,saved,['hrv','daily']),[])
 const requests=missingMorningDirectRequests(today,[],[{metric_date:'2026-12-01',hrv_ms:50}],['hrv','daily','sleep'])
 assert.deepEqual(requests.map(r=>r.path),['/hrv-service/hrv/'+today,'/wellness-service/wellness/dailyHeartRate?date='+today,'/sleep-service/sleep/dailySleep?date='+today])
 assert.equal(missingMorningDirectRequests(today,[],[{metric_date:today,hrv_ms:'50'}],['hrv']).length,1)
})
test('actual returned date and valid numeric value required, never relabel an older measurement',()=>{
 assert.deepEqual(directMorningMeasurement('hrv',{hrvSummary:{calendarDate:today,lastNightAvg:47}},today),{metric_date:today,hrv_ms:47})
 assert.deepEqual(directMorningMeasurement('heart',{calendarDate:today,restingHeartRate:43,heartRateValues:[[0,99]]},today),{metric_date:today,resting_heart_rate:43})
 const sleep={calendarDate:today,sleepTimeSeconds:27000,deepSleepSeconds:3600}
 assert.deepEqual(directMorningMeasurement('sleep',{dailySleepDTO:sleep},today),{metric_date:today,sleep_seconds:27000,sleepRecord:sleep})
 for(const raw of [{hrvSummary:{lastNightAvg:47}},{calendarDate:'2026-12-01',hrvSummary:{calendarDate:today,lastNightAvg:47}},{calendarDate:today,lastNightAvg:'47'},{calendarDate:today,lastNightAvg:0},{calendarDate:today,day:'invalid',lastNightAvg:47}])assert.equal(directMorningMeasurement('hrv',raw,today),null)
 assert.equal(directMorningMeasurement('heart',{calendarDate:today,restingHeartRate:null},today),null)
 assert.equal(directMorningMeasurement('sleep',{calendarDate:'2026-12-01',sleepTimeSeconds:30000},today),null)
})
test('worker uses same guarded API client and reports only availability',()=>{
 const s=readFileSync(new URL('../supabase/functions/sync-garmin-health/index.ts',import.meta.url),'utf8')
 assert.match(s,/missingMorningDirectRequests\(end,incoming,arr\(saved\)/)
 assert.match(s,/garmin\(api.fetch,request.path,'Bearer',token/)
 assert.match(s,/if\(error instanceof GarminPersonalDeferred\|\|status==='HTTP 429'\)break/)
 assert.match(s,/morningDirect=\$\{directStatus.join/)
 assert.match(s,/directMorningMeasurement\(request.name/)
 assert.equal((s.match(/api.getToken\(/g)||[]).length,1)
})
