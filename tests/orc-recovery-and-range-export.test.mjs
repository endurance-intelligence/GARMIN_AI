import test from 'node:test'
import assert from 'node:assert/strict'
import {orcRecoveryVariants,orcTerrainReview,individualOrcTerrainGroup} from '../src/lib/orcRecoveryVariants.mjs'
import {individualOrcFloatRangeGroup} from '../src/lib/orcFloatPace.mjs'
import {buildIntervalsWorkout,buildIntervalsEvent,validateStoredIntervalsWorkout} from '../supabase/functions/_shared/intervals-workout.mjs'
const run=(distanceMeters,paceSecondsPerKm,notes='')=>({kind:'run',distanceMeters,paceSecondsPerKm,notes,durationSeconds:null,endMode:'lap'})
const rest=(notes='Locker traben',distanceMeters=200)=>({kind:'recovery',distanceMeters,paceSecondsPerKm:null,notes,durationSeconds:null,endMode:'lap'})
const drink=()=>rest('Trinkpause',null)
const group=(steps,name='Wolf',notes='')=>({name,notes,steps})
const hill=(number)=>({number,reviewRequired:true,sourceNotes:number===3?'Bergzeit getrennt; nicht aus flacher Schwelle erzwingen.':'Original nur vier Gruppen; angegebene Schwellenpace bei Profil/Vorermüdung ca. +5 s/km anpassen.',individualRule:{hill:'effort_not_flat_pace',anchor:'threshold',offsetSecondsPerKm:0,...(number===27?{terrainAdjustment:5}:{})}})
const hillSteps=number=>group([...Array.from({length:9},()=>[run(200,220,'Bergauf, Zielzeit 44 s'),rest('Locker bergab zum Start')]).flat(),...(number===3?[drink()]:[]),run(number===3?2000:2500,260,'Schwelle')])
test('hill return choice keeps all uphill efforts, changes only the final optional route, and preserves original',()=>{
 const e=hill(3),g=hillSteps(3),before=structuredClone(g)
 const options=orcRecoveryVariants(e,g)
 assert.deepEqual(options.map(x=>x.id),['hill-return','hill-direct'])
 assert.equal(options[1].group.steps.length,g.steps.length-1)
 assert.equal(options[1].group.steps.at(-2).notes,'Trinkpause')
 assert.equal(options[1].group.steps.filter(s=>s.kind==='run').length,10)
 const preview=individualOrcTerrainGroup(e,options[1].group,320,0)
 assert.equal(preview.error,null)
 assert.equal(preview.group.steps.at(-1).paceSecondsPerKm,320)
 assert.ok(preview.group.steps.filter(s=>s.notes.startsWith('Bergauf')).every(s=>s.paceSecondsPerKm===null&&s.notes.includes('44 s')))
 assert.deepEqual(g,before)
})
test('terrain correction applies only to threshold, requires a deliberate 0 or +5, does not extrapolate uphill pace',()=>{
 const e=hill(27),g=hillSteps(27)
 assert.equal(orcTerrainReview(e,g).hillCount,9)
 for(const x of [null,1,6,-5])assert.equal(individualOrcTerrainGroup(e,g,300,x).group,null)
 const v=individualOrcTerrainGroup(e,g,300,5).group
 assert.equal(v.steps.at(-1).paceSecondsPerKm,305)
 assert.ok(v.steps.slice(0,-1).every(s=>s.paceSecondsPerKm===null))
 assert.equal(orcTerrainReview(e,{...g,steps:g.steps.slice(1)}),null)
 const w=buildIntervalsWorkout({group:v,warmup:{},cooldown:{}},'Hill')
 assert.equal(w.steps[1].paceBounds,null)
 assert.match(w.steps.at(-2).line,/4:55-5:15\/km Pace/)
})
const jogEntry={number:9,reviewRequired:true,sourceNotes:'',individualRule:{anchor:'vo2max_pace',offsetSecondsPerKm:0,secondWorkOffset:-25}}
const jogGroup=group(Array.from({length:6},(_,i)=>[run(600,265),rest(),run(200,240),...(i===2?[drink()]:i===5?[]:[rest()])]).flat())
test('ambiguous middle and final jog each need an explicit interpretation',()=>{
 const v=orcRecoveryVariants(jogEntry,jogGroup)
 assert.equal(v.length,4)
 assert.deepEqual(v.map(x=>x.group.steps.length-jogGroup.steps.length),[0,1,1,2])
 assert.ok(v.every(x=>x.group.steps.filter(s=>s.notes==='Trinkpause').length===1))
 assert.deepEqual(orcRecoveryVariants(jogEntry,{...jogGroup,steps:jogGroup.steps.slice(1)}),[])
 assert.deepEqual(orcRecoveryVariants({...jogEntry,reviewRequired:false},jogGroup),[])
})
const setEntry={number:24,reviewRequired:true,sourceNotes:'Text nennt 200 m Trab nach jedem Intervall und 200 m Satzpause; ob zusätzlich oder ersetzend nicht eindeutig. Hier ersetzend; vor Export prüfen.',individualRule:{anchor:'threshold',offsetSecondsPerKm:-10,fastOffsetFromThreshold:-40}}
const setGroup=group(Array.from({length:4},(_,i)=>[run(400,250),rest(),run(400,250),rest(),run(400,250),rest(),run(200,220),rest(),run(200,220),...(i===3?[]:[rest('Satzpause: sehr langsam traben oder gehen')])]).flat())
test('set breaks are separate from regular recovery and only added at verified boundaries',()=>{
 const before=structuredClone(setGroup),v=orcRecoveryVariants(setEntry,setGroup)
 assert.equal(v.length,2)
 assert.equal(v[1].group.steps.length,v[0].group.steps.length+3)
 assert.equal(v[1].group.steps.filter(x=>x.notes.startsWith('Satzpause')).length,3)
 assert.equal(v[1].group.steps.at(-1).kind,'run')
 assert.deepEqual(setGroup,before)
})
test('race version retains exactly four long and four short efforts and explicitly resolves final jog',()=>{
 const e={number:26,reviewRequired:true,sourceNotes:'Originalgruppen Geparden, Fuchs, Wolf, Tiger, Bären; Capybara nicht vorhanden. Je zwei Varianten.',individualRule:{anchor:'threshold',offsetSecondsPerKm:0,fastOffsetFromThreshold:-40}}
 const g=group(Array.from({length:8},(_,i)=>[run(i<4?800:200,i<4?260:220),...(i===7?[]:[rest()])]).flat(),'Wolf – Wettkampf','4 × 800 + 4 × 200')
 const v=orcRecoveryVariants(e,g)
 assert.equal(v.length,2)
 assert.equal(v[1].group.steps.length,16)
 assert.equal(v[1].group.steps.at(-1).kind,'recovery')
 assert.deepEqual(v[1].group.steps.filter(s=>s.kind==='run').map(s=>s.distanceMeters),[800,800,800,800,200,200,200,200])
})
test('explicit float export uses exact lower/upper targets, rejects malformed or widened targets, retains legacy tolerance',()=>{
 const e={number:8,sourceNotes:'Je Paar 400 m schnell + 400 m Float. Trinkpause nach Hälfte zusätzlich, nicht Ersatz der Float-Strecke; Grafik zeigt Paare. Vor Export prüfen.',individualRule:{anchor:'work_pace',offsetSecondsPerKm:0,recoveryOffsetFromWork:[20,25]}}
 const g=group(Array.from({length:12},(_,i)=>[run(400,270),{...rest('Zügige Pause: 4:50–4:55 min/km',400),paceSecondsPerKm:290},...(i===5?[{...drink(),durationSeconds:60}]:[])]).flat())
 const v=individualOrcFloatRangeGroup(e,g,330,23)
 assert.equal(v.error,null)
 const snapshot={group:v.group,warmup:{},cooldown:{}}
 snapshot.group.steps[1].notes='T1: 2:21 · '+snapshot.group.steps[1].notes
 const transfer=buildIntervalsWorkout(snapshot,'Test')
 assert.deepEqual(transfer.steps[2].paceBounds,{fast:350,slow:355,explicit:true})
 assert.match(transfer.steps[2].line,/5:50-5:55\/km Pace/)
 assert.match(transfer.steps[2].line,/\(T1: 2:21\)/)
 const event=buildIntervalsEvent({id:'01234567-89ab-4cde-8abc-1234567890ab',title:'Test',training_date:'2026-11-30',archive_snapshot:snapshot})
 const remote={...event,moving_time:3600,distance:9600,workout_doc:{steps:transfer.steps.map(s=>({until_lap_press:s.mode==='lap',text:s.prompt, ...(s.paceBounds?{pace:{start:s.paceBounds.fast,end:s.paceBounds.slow,units:'secs/km'}}:{})}))}}
 assert.equal(validateStoredIntervalsWorkout(remote,snapshot,event).ok,true)
 remote.workout_doc.steps[2].pace.end=356
 assert.match(validateStoredIntervalsWorkout(remote,snapshot,event).reason,/Pace target/)
 const invalid=structuredClone(snapshot);invalid.group.steps[0].paceSecondsPerKm=331
 assert.throws(()=>buildIntervalsWorkout(invalid,'Test'),/preceding effort/)
 const legacy=structuredClone(snapshot)
 for(const s of legacy.group.steps)s.notes=s.notes.replace(' Exportbereich.','')
 assert.deepEqual(buildIntervalsWorkout(legacy,'Test').steps[2].paceBounds,{fast:343,slow:363,explicit:false})
})

test('hill source 27 accepts its own Tiger and Bären counts, not source 3 counts',()=>{
 for(const [name,count,effort,distance,threshold] of [['Fuchs',10,200,3000,240],['Wolf',9,220,2500,260],['Tiger',9,240,2500,280],['Bären',8,260,2000,300]]){
  const g=group([...Array.from({length:count},()=>[run(200,effort,'Bergauf, Zielzeit '+effort/5+' s'),rest('Locker bergab zum Start')]).flat(),run(distance,threshold,'Schwelle')],name)
  const before=structuredClone(g)
  assert.equal(orcTerrainReview(hill(27),g)?.hillCount,count)
  const adapted=individualOrcTerrainGroup(hill(27),g,threshold,5)
  assert.equal(adapted.error,null)
  assert.equal(adapted.group.steps.at(-1).paceSecondsPerKm,threshold+5)
  assert.ok(adapted.group.steps.slice(0,-1).every(s=>s.paceSecondsPerKm===null))
  assert.deepEqual(g,before)
  assert.equal(orcTerrainReview(hill(27),{...g,steps:g.steps.slice(2)}),null)
 }
 const nonexistent=group([...Array.from({length:6},()=>[run(200,300,'Bergauf, Zielzeit 60 s'),rest('Locker bergab zum Start')]).flat(),run(2000,320,'Schwelle')],'Capybara')
 assert.equal(orcTerrainReview(hill(27),nonexistent),null)
 for(const [name,count,effort,threshold] of [['Tiger',8,240,280],['Bären',7,260,300]]){
  const g=group([...Array.from({length:count},()=>[run(200,effort,'Bergauf, Zielzeit '+effort/5+' s'),rest('Locker bergab zum Start')]).flat(),drink(),run(2000,threshold,'Schwelle')],name)
  assert.equal(orcTerrainReview(hill(3),g)?.hillCount,count)
 }
})
