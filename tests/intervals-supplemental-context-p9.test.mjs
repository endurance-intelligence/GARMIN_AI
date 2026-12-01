import test from 'node:test'
import assert from 'node:assert/strict'
import {activityEvidence,matchOneGarminActivity} from '../supabase/functions/garmin-intervals-insights/intervalsInsights.mjs'
const match={id:'i1',type:'Run',start_date_local:'2026-11-20T08:00:00',distance:10000}
test('supplemental historical data belongs only to uniquely matched activity',()=>{
 const garmin={start_time_local:'2026-11-20T08:01:00',distance_m:10000}
 assert.equal(matchOneGarminActivity(garmin,[match,{...match,id:'i2'}]),null)
 assert.equal(activityEvidence(null,{}),null)
 const value=activityEvidence(match,{total_elevation_gain:120,moving_time:3400,elapsed_time:3600,average_weather_temp:0,average_wind_speed:3,icu_training_load:80})
 assert.deepEqual(value.context,{activityDate:'2026-11-20',elevationGainM:120,movingSeconds:3400,elapsedSeconds:3600,weatherTemperatureC:0,weatherWindMps:3})
 assert.equal(value.load,80)
})
test('unavailable and implausible context remains unknown',()=>{
 const value=activityEvidence(match,{total_elevation_gain:-5,moving_time:false,elapsed_time:0,average_weather_temp:'12',average_wind_speed:1000})
 assert.deepEqual(value.context,{activityDate:'2026-11-20',elevationGainM:null,movingSeconds:null,elapsedSeconds:null,weatherTemperatureC:null,weatherWindMps:null})
})
