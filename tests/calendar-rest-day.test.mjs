import test from 'node:test'
import assert from 'node:assert/strict'
import {isRecordedRestDay,calendarMonthDays} from '../src/lib/calendarMonth.mjs'
test('past empty day is rest only with recorded activity and plan coverage',()=>{
 const today='2026-03-05',d='2026-03-02',from='2026-02-01'
 assert.equal(isRecordedRestDay(d,today,true,from,0,0),true)
 for(const args of [[today,today,true,from,0,0],['2026-03-06',today,true,from,0,0],[d,today,false,from,0,0],[d,today,true,null,0,0],[d,today,true,'2026-03-03',0,0],[d,today,true,from,1,0],[d,today,true,from,0,1]])assert.equal(isRecordedRestDay(...args),false)
 assert.equal(calendarMonthDays('2026-03',{today,actualAvailable:true,planHistoryFrom:from}).find(c=>c.date===d).rest,true)
 assert.equal(calendarMonthDays('2026-03',{today,actualAvailable:false,planHistoryFrom:from}).find(c=>c.date===d).rest,false)
})
