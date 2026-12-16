import test from 'node:test'
import assert from 'node:assert/strict'
import {archiveMonths,archiveComparison,archiveModel,archiveDelta} from '../src/lib/trainingArchive.mjs'
const today='2026-03-15'
const act=(id,date,kind='running',distance=6000,duration=2100)=>({activity_id:id,start_time_local:date+'T09:00:00',sport_type:kind,activity_name:kind,distance_m:distance,duration_s:duration})
const response=(month,activities=[],manual=[],revisions=[],logicalGroups=[])=>({month,today,activities,manual,revisions,logicalGroups})
test('year boundaries, leap-year February, max range and comparison are explicit',()=>{
 assert.deepEqual(archiveMonths('2025-12-30','2026-01-03',today),['2025-12','2026-01'])
 assert.deepEqual(archiveMonths('2024-02-29','2024-03-01',today),['2024-02','2024-03'])
 assert.deepEqual(archiveMonths('2024-02-30','2024-03-01',today),[])
 assert.deepEqual(archiveMonths('2024-01-01','2025-01-01',today),[])
 assert.deepEqual(archiveComparison('2024-01-01','2024-02-29',today,'year'),{start:'2023-01-01',end:'2023-02-28'})
 assert.deepEqual(archiveComparison('2026-01-01','2026-01-05',today,'block'),{start:'2025-12-27',end:'2025-12-31'})
})
test('boundary weeks deduplicate original rows, confirmed split recordings and revisions',()=>{
 const a=act('10001','2025-12-31'),b=act('10002','2025-12-31','running',4000,1400),c=act('10003','2026-01-01','cycling',20000,3600)
 const group={status:'ready',groupId:'split',memberIds:['10001','10002'],day:'2025-12-31',distanceM:10000,timerS:3500}
 const rev={id:'p1',week_start:'2025-12-29',created_at:'2025-12-29T08:00:00Z',snapshot:{entries:[{date:'2025-12-31',kind:'running',title:'Plan',minutes:60,km:10,source:'plan'}]}}
 const model=archiveModel({start:'2025-12-30',end:'2026-01-03',today,responses:[response('2025-12',[a,b,c],[],[rev],[group]),response('2026-01',[a,b,c],[],[rev],[group])]})
 assert.equal(model.actual.total,2);assert.equal(model.actual.runKm,10);assert.equal(model.actual.minutes,118)
 assert.equal(model.cards[0].actual.runKm,10);assert.equal(model.cards[1].actual.rows.find(r=>r.kind==='cycling').count,1)
 assert.equal(model.planned.runKm,10);assert.equal(model.savedWeeks,1)
 assert.equal(model.weeks.length,1);assert.equal(model.weeks[0].fullyInRange,false);assert.equal(model.peak,null)
 assert.equal(model.longestRun.activityId,'10001');assert.deepEqual(model.longestRun.logicalMemberIds,['10001','10002'])
})
test('unknown empty or failed history is not fabricated as zero; partial months and comparison',()=>{
 const a=act('10003','2026-01-10')
 const model=archiveModel({start:'2026-01-05',end:'2026-03-15',today,responses:[response('2026-01',[a]),response('2026-02')]})
 assert.equal(model.cards[0].partial,true);assert.equal(model.cards[1].actual,null);assert.equal(model.cards[1].received,true)
 assert.equal(model.cards[2].received,false);assert.equal(model.cards[2].actual,null)
 assert.equal(model.actual.runKm,6);assert.equal(model.coverageComplete,false);assert.equal(model.planned,null)
 assert.equal(archiveDelta(model,model),null)
 const full=archiveModel({start:'2026-01-05',end:'2026-01-11',today,responses:[response('2026-01',[a])]})
 assert.equal(full.peak.start,'2026-01-05');assert.equal(archiveDelta(full,full),0)
})
