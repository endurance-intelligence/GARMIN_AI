import test from 'node:test'
import assert from 'node:assert/strict'
import {crossTrainingEvidence,recentCrossSportLoad} from '../src/lib/goalTrainingFocus.mjs'
import {coachAddDays,buildSevenDayCoach} from '../src/lib/coachSevenDay.mjs'
const today='2026-11-28',d=n=>coachAddDays(today,n)
const activity=(sport,rpe,offset=-1)=>({activity_id:'a',sport_type:sport,rpe_raw:rpe,duration_s:3600,start_time_local:d(offset)+'T16:00:00'})
const fixture=(a)=>({today,health:{metrics:Array.from({length:30},(_,i)=>({metric_date:d(i-29),hrv_ms:50,resting_heart_rate:45,sleep_seconds:27000})),training:{runKm7:40,previousRunKm7:40,historyStatus:'complete',truncated:false}},boards:[{start:d(-5),activities:a?[a]:[],manual:[]}],options:{options:[],choices:[]},plans:{entries:[]},goal:{goal:{race_date:'2027-04-25',race_name:'Testziel'}},symptoms:false})
test('recorded hard aerobic or football exertion keeps the existing strong protection',()=>{
 for(const sport of ['cycling','rowing','soccer']){
  const f=fixture(activity(sport,70)),p=buildSevenDayCoach(f)
  assert.equal(p.days[0].kind,'recovery')
  assert.equal(p.attention,true)
  assert.equal(p.adaptiveVolume.status,'protected')
  assert.equal(p.alternatives.length,0)
  assert.match(p.attentionText,/RPE 7\/10/)
 }
})
test('strength uses recorded intensity instead of treating every RPE 7 as a blanket hard block',()=>{
 const moderate=fixture(activity('strength_training',70))
 const mLoad=recentCrossSportLoad({today,evidence:crossTrainingEvidence(moderate)})
 assert.equal(mLoad.profile,'strength')
 assert.equal(mLoad.intensity,'moderate')
 assert.equal(mLoad.qualityCaution,true)
 assert.equal(mLoad.blocksQuality,false)
 const mPlan=buildSevenDayCoach(moderate)
 assert.notEqual(mPlan.days[0].title,'Erholung nach Ergänzungstraining')
 assert.equal(mPlan.days[0].complementaryLoad?.qualityCaution,true)
 assert.equal(mPlan.days[0].complementaryLoad?.blocksQuality,false)
 assert.match(mPlan.flags.join(' '),/Muskuläre Vorbelastung/)
 const hard=fixture(activity('strength_training',80))
 const hLoad=recentCrossSportLoad({today,evidence:crossTrainingEvidence(hard)})
 assert.equal(hLoad.intensity,'high')
 assert.equal(hLoad.blocksQuality,true)
 const hPlan=buildSevenDayCoach(hard)
 assert.equal(hPlan.days[0].kind,'recovery')
 assert.equal(hPlan.days[0].title,'Erholung nach Ergänzungstraining')
 assert.equal(hPlan.days[0].complementaryLoad?.blocksQuality,true)
 assert.notEqual(hPlan.trainingMethod.status,'protected','muscular load protects its immediate window, not the whole preview')
})
test('easy cycling, unknown rowing exertion, old and invalid ratings do not invent a hard cross-sport load',()=>{
 for(const a of [activity('cycling',30),activity('rowing',null),activity('strength_training',700),activity('cycling',90,-3),activity('cycling',90,1)]){
  const evidence=crossTrainingEvidence(fixture(a))
  assert.equal(recentCrossSportLoad({today,evidence}),null)
 }
})
test('unrated football is a potential hard session, not an invented rating; preserve saved plan',()=>{
 const f=fixture(activity('soccer',null))
 const c=recentCrossSportLoad({today,evidence:crossTrainingEvidence(f)})
 assert.equal(c.rpe,null);assert.match(c.description,/RPE nicht erfasst/)
 f.plans.entries=[{training_date:today,state:'confirmed',title:'Bestehender Lauf',sport:'running'}]
 const p=buildSevenDayCoach(f)
 assert.equal(p.days[0].kind,'existing')
 assert.match(p.days[0].reason,/Fußball/)
 assert.equal(p.days[0].approvable,false)
})
test('manual exertion is validated, duplicate same-sport Garmin/manual date is not double-counted',()=>{
 const f=fixture(activity('rowing',70))
 f.boards[0].manual=[{id:'m',kind:'rowing',session_date:d(-1),duration_minutes:60,rpe:9}]
 assert.equal(crossTrainingEvidence(f).rows.length,1)
 f.boards[0].activities=[]
 assert.equal(recentCrossSportLoad({today,evidence:crossTrainingEvidence(f)}).rpe,9)
 f.boards[0].manual[0].rpe=99
 assert.equal(recentCrossSportLoad({today,evidence:crossTrainingEvidence(f)}),null)
})
