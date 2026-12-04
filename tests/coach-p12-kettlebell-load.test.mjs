import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {complementarySessionLoad,crossTrainingEvidence,recentCrossSportLoad} from '../src/lib/goalTrainingFocus.mjs'
import {buildSevenDayCoach,coachAddDays,recentRaceStillProtects} from '../src/lib/coachSevenDay.mjs'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const today='2026-11-28',d=n=>coachAddDays(today,n)
const healthy=()=>({metrics:Array.from({length:30},(_,i)=>({metric_date:d(i-29),hrv_ms:50,resting_heart_rate:45,sleep_seconds:27000,stress_avg:20,body_battery_max:85})),training:{runKm7:40,previousRunKm7:40,historyStatus:'complete',truncated:false}})
const fixture=manual=>({today,health:healthy(),boards:[{start:d(-5),activities:[],manual:manual?[manual]:[]}],options:{options:[],choices:[]},plans:{entries:[]},goal:{goal:{race_date:'2027-04-25',race_name:'Testziel'}},symptoms:false})

test('P12.4 classifies Mobility, Stabi and Kettlebell without inventing intensity',()=>{
 const mobility=complementarySessionLoad({kind:'mobility',minutes:20,rpe:null})
 assert.equal(mobility.profile,'mobility');assert.equal(mobility.intensity,'recovery')
 assert.equal(mobility.qualityCaution,false);assert.equal(mobility.blocksQuality,false)
 assert.match(mobility.description,/RPE nicht erfasst/)

 const stabi=complementarySessionLoad({kind:'strength',minutes:20,rpe:4,exerciseIds:['glute-bridge']})
 assert.equal(stabi.profile,'stability');assert.equal(stabi.intensity,'light')
 assert.equal(stabi.qualityCaution,false);assert.equal(stabi.blocksQuality,false)

 const moderate=complementarySessionLoad({kind:'strength',minutes:30,rpe:6,exerciseIds:['goblet-squat']})
 assert.equal(moderate.profile,'kettlebell');assert.equal(moderate.loadFamily,'muscular')
 assert.equal(moderate.intensity,'moderate');assert.equal(moderate.qualityCaution,true);assert.equal(moderate.blocksQuality,false)
 assert.match(moderate.description,/Kettlebell.*RPE 6\/10.*muskulär moderat/)

 const hard=complementarySessionLoad({kind:'strength',minutes:35,rpe:8,exerciseIds:['kettlebell-deadlift']})
 assert.equal(hard.intensity,'high');assert.equal(hard.blocksQuality,true)

 const unknown=complementarySessionLoad({kind:'strength',minutes:30,rpe:null,exerciseIds:['kettlebell-single-arm-row']})
 assert.equal(unknown.intensity,'unknown');assert.equal(unknown.qualityCaution,false);assert.equal(unknown.blocksQuality,false)
 assert.match(unknown.description,/RPE nicht erfasst/)
})

test('P12.4 preserves Kettlebell exercise IDs as Coach evidence and scopes moderate preload',()=>{
 const manual={id:'kb-1',kind:'strength',session_date:d(-1),duration_minutes:30,rowing_distance_m:null,rpe:6,exercise_ids:['goblet-squat']}
 const input=fixture(manual),evidence=crossTrainingEvidence(input)
 assert.equal(evidence.rows.length,1)
 assert.equal(evidence.rows[0].profile,'kettlebell')
 assert.deepEqual(evidence.rows[0].exerciseIds,['goblet-squat'])
 assert.equal(evidence.kettlebellDays,null,'incomplete week coverage stays explicitly unknown')
 const load=recentCrossSportLoad({today,evidence})
 assert.equal(load.blocksQuality,false);assert.equal(load.qualityCaution,true)
 const plan=buildSevenDayCoach(input)
 assert.notEqual(plan.days[0].title,'Erholung nach Ergänzungstraining')
 assert.equal(plan.days[0].complementaryLoad.profile,'kettlebell')
 assert.match(plan.days[0].complementaryLoad.description,/RPE 6\/10/)
 assert.match(plan.flags.join(' '),/keine automatische Trainingssperre/)
})

test('P12.4 high Kettlebell load protects the immediate quality window only',()=>{
 const manual={id:'kb-2',kind:'strength',session_date:d(-1),duration_minutes:35,rowing_distance_m:null,rpe:8,exercise_ids:['kettlebell-deadlift']}
 const plan=buildSevenDayCoach(fixture(manual))
 assert.equal(plan.days[0].kind,'recovery')
 assert.equal(plan.days[0].complementaryLoad.blocksQuality,true)
 assert.match(plan.days[0].reason,/Kettlebell/)
 assert.notEqual(plan.trainingMethod.status,'protected')
 assert.ok(plan.days.slice(2).some(x=>x.kind!=='recovery'),'later days are not blanket-blocked by muscular load')
})

test('P12.4 a past race no longer creates a generic lock after the existing return logic reaches routine',()=>{
 assert.equal(recentRaceStillProtects(-5,{status:'observe'}),true)
 assert.equal(recentRaceStillProtects(-5,{status:'rebuild'}),true)
 assert.equal(recentRaceStillProtects(-5,{status:'routine'}),false)
 assert.equal(recentRaceStillProtects(-15,{status:'observe'}),false)
 assert.equal(recentRaceStillProtects(2,{status:'observe'}),false)
 const source=read('src/lib/coachSevenDay.mjs')
 assert.match(source,/postRaceProtected=recentRaceStillProtects/)
 assert.doesNotMatch(source,/raceOffset!==null&&raceOffset>=-14/)
 assert.doesNotMatch(source,/recentRaceOffset!==null&&recentRaceOffset>=-14/)
})

test('P12.4 owner-only readers carry exercise IDs into Coach and Calendar without a new write path',()=>{
 const archive=read('supabase/functions/_shared/coach-archive-reader.ts')
 const week=read('supabase/functions/garmin-week-board/index.ts')
 const calendar=read('src/components/CalendarWeekBoard.tsx')
 const coach=read('src/components/CoachDecisionLive.tsx')
 const coachPage=read('src/pages/CoachPage.tsx')
 const rhythm=read('src/lib/trainingRhythm.mjs')
 assert.match(archive,/rowing_distance_m,rpe,exercise_ids/)
 assert.match(week,/rowing_distance_m,rpe,exercise_ids/)
 assert.match(week,/exercise_ids:Array\.isArray/)
 assert.match(week,/if\(req\.method!=='GET'\).*Read only/)
 assert.match(calendar,/complementarySessionLoad/)
 assert.match(calendar,/RPE nicht erfasst · Belastung nicht erfunden/)
 assert.match(read('src/styles/calendar-week-board.css'),/\.hwb-card\.is-manual>small\{display:block/)
 assert.match(coach,/MUSKULÄRE VORBELASTUNG/)
 assert.match(coachPage,/co-load-context/)
 assert.match(coachPage,/MUSKULÄRE VORBELASTUNG/)
 assert.match(rhythm,/r\.blocksQuality===true/)
 assert.doesNotMatch(week,/\.insert\(|\.update\(|\.delete\(/)
})
