import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blankRacePassage,parseRacePassageDrafts,racePassageDrafts,passageOpeningStatus} from '../src/lib/racePassageDetails.mjs'
const draft=(id,km,patch={})=>({...blankRacePassage(id),name:'Synthetic station',distanceKm:String(km),pauseMinutes:'5',...patch})

test('same location can have separate outbound and inbound passages, sorted by cumulative km',()=>{
 const result=parseRacePassageDrafts([draft('return',40,{direction:'return'}),draft('out',10,{direction:'outbound',distanceKm:'10,250'})],50)
 assert.equal(result.ok,true)
 assert.deepEqual(result.passages.map(p=>[p.id,p.distanceKm,p.direction]),[['out',10.25,'outbound'],['return',40,'return']])
 assert.deepEqual(parseRacePassageDrafts(racePassageDrafts(result.passages,50),50),result)
})

test('legacy rows without the new property remain empty and invalid persisted rows fail visibly',()=>{
 assert.deepEqual(racePassageDrafts(undefined,50),[])
 assert.throws(()=>racePassageDrafts(null,50))
 assert.throws(()=>racePassageDrafts([{...draft('a',1),pauseMinutes:5}],50))
 assert.deepEqual(parseRacePassageDrafts([],50),{ok:true,passages:[]})
})

test('rejects unknown stop time, duplicate identity/distance, finish and missing confirmation source',()=>{
 for(const rows of [[draft('a',5,{pauseMinutes:''})],[draft('a',5),draft('a',10)],
  [draft('a',5),draft('b',5)],[draft('a',50)],[draft('a',5,{availability:'confirmed'})],
  [draft('a',5,{opensAt:'2026-02-30T12:00+01:00',closesAt:'2026-03-03T12:00+01:00'})],
  [draft('a',5,{opensAt:'2026-01-01T10:00',closesAt:'2026-01-01T12:00'})]]){
  assert.equal(parseRacePassageDrafts(rows,50).ok,false)
 }
 assert.equal(parseRacePassageDrafts([draft('a',5,{pauseMinutes:'0',availability:'confirmed',source:'Checked by runner'})],50).ok,true)
})

test('dated window with explicit offset across midnight, no invented opening status',()=>{
 const r=parseRacePassageDrafts([draft('a',5,{opensAt:'2026-01-01T23:00+01:00',closesAt:'2026-01-02T02:00+01:00'})],50)
 assert.equal(r.ok,true)
 const p=r.passages[0],start='2026-01-01T22:00+01:00'
 assert.equal(passageOpeningStatus(p,start,120,125),'within-window')
 assert.equal(passageOpeningStatus(p,start,10,15),'outside-window')
 assert.equal(passageOpeningStatus(p,start,235,245),'outside-window')
 assert.equal(passageOpeningStatus(p,null,120,125),'unknown')
 assert.equal(passageOpeningStatus({...p,availability:'unavailable'},start,120,125),'unavailable')
})
