// Requirement-level audit. Synthetic data only. This draft must never be merged
// while an unmet requirement remains. These assertions are not release approval.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {prepareOrcPhotoSource} from '../src/lib/orcPhotoSource.mjs'
import {orcRepeatVariants} from '../src/lib/orcRepeatVariants.mjs'
import {crossTrainingEvidence} from '../src/lib/goalTrainingFocus.mjs'
import {collectActual} from '../src/lib/trainingHistory.mjs'
import {calendarMonthDays} from '../src/lib/calendarMonth.mjs'
import {completedWeeklyOption} from '../src/lib/weeklyOptionCompletion.ts'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const date='2026-10-06'
test('AUDIT P1: an accepted photo size must also be supported by original storage',()=>{
 const ui=read('src/components/WorkoutArchivePanel.tsx')
 const backend=read('src/lib/orcPhotoSource.mjs')
 const photoFlow=ui.slice(ui.indexOf('async function imageSelected('),ui.indexOf('async function saveOriginal('))
 const selection=Number(photoFlow.match(/file\.size>([\d_]+)/)[1].replaceAll('_',''))
 const storage=Number(backend.match(/photo\.size>([\d_]+)/)[1].replaceAll('_',''))
 assert.ok(selection<=storage,'Photo chooser accepts '+selection+' bytes, original storage only '+storage)
 const localFlow=ui.slice(ui.indexOf('async function localImageSelected('),ui.indexOf('function loadReviewedOrcGroups('))
 const localLimit=Number(localFlow.match(/file\.size>([\d_]+)/)[1].replaceAll('_',''))
 assert.ok(localLimit<=storage,'Local OCR chooser must support unchanged original storage')
})
test('AUDIT P1: a new photo must retain equivalent repeat choice capabilities',async()=>{
 const effort={kind:'run',distanceMeters:800,durationSeconds:null,paceSecondsPerKm:300,notes:'',endMode:'lap'}
 const recovery={kind:'recovery',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:330,notes:'Aktive Pause',endMode:'lap'}
 const group={name:'Wolf',notes:'5–6 Wiederholungen laut Vorlage; obere Grenze als Beispiel.',steps:Array.from({length:6},(_,i)=>i===5?[effort]:[effort,recovery]).flat()}
 const workout={version:1,title:'Synthetic repeat choice',trainer:'',sourceLabel:'',warmup:{distanceMeters:2000,durationSeconds:null,notes:''},cooldown:{distanceMeters:2000,durationSeconds:null,notes:''},groups:[group]}
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64')
 const source=await prepareOrcPhotoSource({id:'00000000-0000-4000-8000-000000000801',workout,photo:new Blob([bytes],{type:'image/png'}),expectedHash:createHash('sha256').update(bytes).digest('hex')})
 const choices=(entry,g)=>orcRepeatVariants(entry,g).map(v=>v.group.steps.filter(s=>s.kind==='run').length)
 assert.deepEqual(choices({number:22},group),[5,6],'existing reference fixture')
 assert.deepEqual(choices(source.entry,source.entry.workout.groups[0]),[5,6],'new original with same structure')
})
test('AUDIT P2/P6: coach and history must agree about two distinct cross-sport sessions',()=>{
 const recorded={activity_id:'synthetic-1',sport_type:'rowing',start_time_local:date+'T08:00:00',duration_s:1800}
 const manual={id:'synthetic-2',kind:'rowing',session_date:date,duration_minutes:50,rpe:8}
 const boards=[{start:'2026-09-28',activities:[],manual:[]},{start:'2026-10-05',activities:[recorded],manual:[manual]}]
 const actual=collectActual([recorded],[manual],date)
 const evidence=crossTrainingEvidence({today:date,boards})
 assert.equal(actual.length,2)
 assert.equal(evidence.rows.length,actual.length,'Coach silently drops a separate manual session')
 assert.equal(evidence.recentHard,true,'Hard cross-sport session must affect guard')
})
test('AUDIT P5: profile editor must be reachable for primary as well as secondary athlete',()=>{
 const gate=read('src/components/OnlineAccessGate.tsx'),settings=read('src/pages/SettingsPage.tsx')
 assert.ok(!gate.includes("VITE_GARMIN_INSTANCE==='secondary'&&authorizedUserId.current?<SecondaryOnboarding")||!settings.includes("VITE_GARMIN_INSTANCE==='secondary'&&<button"),'Both current entry points are secondary-only')
})
test('AUDIT P6: confirmed recurring group must remain visible in month view',()=>{
 const group={code:'synthetic-group',title:'Synthetic group',advice:'go'}
 const cells=calendarMonthDays('2026-10',{today:date,actualAvailable:true,coachDays:[{date,kind:'chosen',title:group.title,selectedGroup:group,approvable:false}]})
 const cell=cells.find(c=>c.date===date)
 assert.ok(cell.saved.some(p=>p.title===group.title)||cell.suggestion?.title===group.title,'Confirmed group is missing from month cell')
})
test('AUDIT P6: one activity cannot complete two overlapping recurring options',()=>{
 const activity={start_time_local:date+'T19:00:00',sport_type:'running',duration_s:3600}
 const options=[{code:'synthetic-a',weekday:2,start_time:'18:30',sport:'running'},{code:'synthetic-b',weekday:2,start_time:'19:30',sport:'running'}]
 const completed=options.filter(o=>completedWeeklyOption(o,date,[activity],options))
 assert.ok(completed.length<=1,'Same activity claims two different commitments')
})

test('AUDIT P4: effort fallback must use exported pace bounds rather than grading inside-band pace as slow',async()=>{
 const {compareIntervalTargets}=await import('../src/lib/intervalTargetComparison.mjs')
 const {paceBounds}=await import('../src/lib/workoutPaceBounds.mjs')
 const effort={kind:'run',distanceMeters:400,durationSeconds:null,paceSecondsPerKm:275,notes:'',endMode:'distance'}
 const activity={id:'synthetic-fit',sport:'running',date:date+'T19:00:00',distanceM:2000,durationS:800}
 const plan={id:'synthetic-plan',training_date:date,sport:'running',state:'confirmed',revision:1,intervals_sync_status:'confirmed',intervals_published_revision:1,intervals_event_id:1,archive_snapshot:{startTime:'19:00',group:{name:'Synthetic',notes:'',steps:[effort,{kind:'recovery',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:null,notes:''},effort]}}}
 const review={activityId:activity.id,type:'intervals',quality:'fit-intervals',intervals:[1,2].map(repeat=>({repeat,distanceM:400,paceSeconds:284,durationS:113.6,avgHr:150}))}
 const band=paceBounds(effort)
 assert.ok(284>=band.fast&&284<=band.slow)
 const result=compareIntervalTargets({activity,activities:[activity],plans:[plan],review})
 assert.equal(result.status,'plausible')
 assert.equal(result.near,2,'Within approved export band must not be graded as too slow')
})


test('AUDIT cross-page: shared objective recovery restriction prevents conflicting quality advice',async()=>{
 const {recoveryRisk}=await import('../src/lib/recoveryRisk.mjs')
 const {coachRecoveryAdvice}=await import('../src/lib/coachRecoveryAdvice.mjs')
 const {buildSevenDayCoach,coachAddDays}=await import('../src/lib/coachSevenDay.mjs')
 const history=Array.from({length:15},(_,i)=>({metric_date:coachAddDays(date,i-14),hrv_ms:i===14?41:50,resting_heart_rate:i===14?49:44,sleep_seconds:28800}))
 const health={metrics:history,training:{historyStatus:'complete',truncated:false,runKm7:30,previousRunKm7:30}}
 const snapshot={health,boards:[],options:{options:[{code:'orc-track-tue',weekday:2,start_time:'19:00',sport:'running',title:'Synthetic track',enabled:true}],choices:[{option_code:'orc-track-tue',training_date:date,choice:'selected'}]},plans:{entries:[]},life:{context:{illness_state:'well',blocked_periods:[],run_reviews:[]},runs:[]}}
 const plan=buildSevenDayCoach({today:date,...snapshot})
 assert.equal(recoveryRisk({today:date,history,training:health.training}).restrict,true)
 assert.equal(plan.attention,true)
 assert.notEqual(plan.days[0].selectedGroup?.advice,'review')
 assert.notEqual(coachRecoveryAdvice({today:date,history,plan,training:health.training,context:snapshot.life.context}).level,'balanced')
 const healthPage=read('src/pages/HealthPage.tsx'),glance=read('src/components/CoachGlance.tsx')
 // Preserve all behavioral safety checks above; Health no longer renders a competing recommendation.
 assert.doesNotMatch(healthPage,/recoveryAdviceForSnapshot|CoachUnitOverride|CoachRecoverySummary/)
 assert.match(healthPage,/useCurrentCoachSnapshot\(\)/)
 assert.match(read('src/pages/CalendarPage.tsx'),/<CoachUnitOverride/)
 assert.match(glance,/recoveryAdviceForSnapshot\(sharedSnapshot\?\?null,dailyPlan,date\)/)
 assert.match(read('src/components/CurrentCoachSnapshot.tsx'),/buildSevenDayCoach\(/)
})
