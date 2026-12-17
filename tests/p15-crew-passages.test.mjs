import test from 'node:test'
import assert from 'node:assert/strict'
import {buildRaceCrewBackup} from '../src/lib/raceCrewBackup.mjs'
import {buildRaceExecution} from '../src/lib/raceExecution.mjs'
import {blankRacePassage,parseRacePassageDrafts} from '../src/lib/racePassageDetails.mjs'

const points=parseRacePassageDrafts([
 {...blankRacePassage('out'),name:'Teststation',direction:'Hinweg',distanceKm:'5',pauseMinutes:'3',
  availability:'confirmed',source:'Synthetische Testquelle',opensAt:'2026-01-01T08:00+01:00',
  closesAt:'2026-01-01T09:00+01:00',water:'Wasser',logistics:'Tasche'},
 {...blankRacePassage('back'),name:'Teststation',direction:'Rückweg',distanceKm:'15',pauseMinutes:'5',
  availability:'unknown',opensAt:'2026-01-01T08:00+01:00',closesAt:'2026-01-01T09:00+01:00'}
],20).passages
const pointExecution=buildRaceExecution({distanceKm:20,courseMode:'point_to_point',paceSeconds:360,passages:points})
const roadmap=execution=>({rounds:execution.checkpoints.map(c=>({round:c.index,arrivalMinutes:c.arrivalMinutes,pauseMinutes:c.pauseMinutes,finish:c.finish,gelCount:0,breakType:c.finish?'finish':'short'}))})
const input={raceName:'Synthetischer Lauf',raceDate:'2026-01-01',startTime:'08:00',raceStart:'2026-01-01T08:00+01:00',
  courseMode:'point_to_point',roadmap:roadmap(pointExecution),passages:points,passagePlan:pointExecution.passagePlan,
  planSaved:true,strategySaved:true,gelScheduleReady:true,aidScheduleReady:true}

test('crew uses distinct outbound and return passages, actual model times, and no false laps',()=>{
 const crew=buildRaceCrewBackup(input)
 assert.equal(crew.status,'ready')
 assert.equal(crew.roundCount,0)
 assert.match(crew.text,/km 5 · Teststation · Hinweg/)
 assert.match(crew.text,/km 15 · Teststation · Rückweg/)
 assert.match(crew.text,/Ankunft 08:30 Uhr · Pause 3 Min\. · Weiter 08:33 Uhr/)
 assert.match(crew.text,/Ankunft 09:33 Uhr · Pause 5 Min\. · Weiter 09:38 Uhr/)
 assert.match(crew.text,/Außerhalb des eingetragenen Öffnungsfensters/)
 assert.match(crew.text,/Crew\/Logistik: Tasche/)
 assert.doesNotMatch(crew.text,/RUNDE \d|1 Runden/)
})
test('crew fails closed for unsaved or unmatched passage times',()=>{
 for(const patch of [{strategySaved:false},{passagePlan:null},{passages:[{...points[0],id:'wrong'}]}]){
  const crew=buildRaceCrewBackup({...input,...patch})
  assert.equal(crew.status,'missing')
  assert.equal(crew.text,'')
 }
})
test('lap export preserves original lap count and explicitly replaces the regular stop',()=>{
 const laps=buildRaceExecution({distanceKm:20,courseMode:'laps',loopKm:5,movingMinutes:30,
  regularPauseMinutes:2,passages:points})
 const crew=buildRaceCrewBackup({...input,courseMode:'laps',roadmap:roadmap(laps),passagePlan:laps.passagePlan})
 assert.equal(crew.roundCount,4)
 assert.match(crew.text,/RUNDE 01\/4/)
 assert.match(crew.text,/Ersetzt den Standardstopp bei Runde 1/)
 assert.match(crew.text,/Ersetzt den Standardstopp bei Runde 3/)
 assert.equal(laps.estimate.totalMinutes,130)
})
