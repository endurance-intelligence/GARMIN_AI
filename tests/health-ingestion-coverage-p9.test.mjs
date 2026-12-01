import test from 'node:test'
import assert from 'node:assert/strict'
import {healthMeasurementDate,healthSleepDate,healthSourceRecords,berlinHealthWindow,healthIngestionCoverage} from '../src/lib/healthIngestionCoverage.mjs'
const today='2026-12-01'
test('source dates are explicit, real calendar dates; conflicting dates never guessed',()=>{
 assert.equal(healthMeasurementDate({date:today}),today)
 assert.equal(healthMeasurementDate({day:today}),today)
 assert.equal(healthMeasurementDate({calendarDate:'2026-02-31'}),null)
 assert.equal(healthMeasurementDate({calendarDate:today,date:'2026-11-30'}),null)
 assert.equal(healthSleepDate({calendarDate:today},{sleepTimeSeconds:26000}),today)
 assert.equal(healthSleepDate({calendarDate:today},{calendarDate:'2026-11-30'}),null)
 assert.equal(healthSleepDate({},{}),null)
})
test('recognizes known envelopes and explicit singleton source dates',()=>{
 const row={date:today,lastNightAvg:40}
 assert.deepEqual(healthSourceRecords({data:[row]},['data']),[row])
 assert.deepEqual(healthSourceRecords(row,['data']),[row])
 const sleep={dailySleepDTO:{calendarDate:today}}
 assert.deepEqual(healthSourceRecords(sleep,['data']),[sleep])
 assert.deepEqual(healthSourceRecords({unknown:[row]},['data']),[])
})
test('Berlin calendar boundary differs from UTC; no shifted source day',()=>{
 assert.deepEqual(berlinHealthWindow(new Date('2026-11-30T23:30:00Z'),15),{start:'2026-11-16',end:today})
 assert.deepEqual(berlinHealthWindow(new Date('2026-07-14T22:30:00Z'),1),{start:'2026-07-14',end:'2026-07-15'})
})
test('successful historical response differs from current coverage; never reports metric values',()=>{
 const old={metric_date:'2026-11-30',hrv_ms:47}
 const r=healthIngestionCoverage({today,sourceRecords:{hrv:{records:[{calendarDate:'2026-11-30',lastNightAvg:47}],normalized:[old]},sleep:{records:[{calendarDate:today,dailySleepDTO:{}}],normalized:[]}},normalized:[old],saved:[old]})
 assert.deepEqual(r,{morningIncoming:0,morningSaved:0,sourceCoverage:'hrv:1/0/0,sleep:1/1/0'})
 const saved={metric_date:today,hrv_ms:47,resting_heart_rate:41,sleep_seconds:27000}
 assert.equal(healthIngestionCoverage({today,normalized:[{metric_date:today,hrv_ms:47}],saved:[saved]}).morningIncoming,1)
 assert.equal(healthIngestionCoverage({today,normalized:[],saved:[saved]}).morningSaved,3)
})
