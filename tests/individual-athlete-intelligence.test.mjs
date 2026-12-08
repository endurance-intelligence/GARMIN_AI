import test from 'node:test'
import assert from 'node:assert/strict'
import {planningAthleteProfile,athleteRunDays,athleteQualityAllowed,applyAthleteLimits,applyAthleteCrossPreferences} from '../src/lib/athleteProfile.mjs'
import {analyzeAdaptiveVolume,applyAdaptiveVolume} from '../src/lib/coachAdaptiveVolume.mjs'
import {buildLongTermCoachPlan} from '../src/lib/coachLongTermPlan.mjs'
import {plannedSupplementDays} from '../src/lib/trainingIntent.mjs'
const today='2026-11-30'
const p=planningAthleteProfile({sports:['running','rowing'],daysPerWeek:2,sessionMinutes:25,preferredDays:[2,4],level:'beginner',goal:'endurance',cycleEnabled:true})
const q=planningAthleteProfile({sports:['running'],daysPerWeek:4,sessionMinutes:90,preferredDays:[1,3,5,7],level:'regular',goal:'race'})
const day=(date,kind='easy',minutes=40)=>({date,kind,minutes,sport:'running',title:'Vorschlag',reason:'Basis.',approvable:true})
const free=date=>({...day(date,'recovery',null),title:'Erholung / freier Tag',sport:'rest',approvable:false})
test('P5 planning projection retains preferences, not cycle consent or unrelated data',()=>{
 assert.ok(p); assert.equal(Object.hasOwn(p,'cycleEnabled'),false)
 assert.equal(planningAthleteProfile(null),null)
 assert.equal(planningAthleteProfile({...p,daysPerWeek:0}),null)
 assert.deepEqual(athleteRunDays(p,today),[2,4])
 assert.notDeepEqual(athleteRunDays(p,today),athleteRunDays(q,today))
 assert.equal(athleteQualityAllowed(p),false);assert.equal(athleteQualityAllowed(q),true)
})
test('P5 weekly limits include actual training and preserve commitments independently',()=>{
 const existing={...day('2026-11-30','existing'),approvable:false}
 const days=[existing,day('2026-12-01','long',65),day('2026-12-03'),day('2026-12-08')]
 const output=applyAthleteLimits(days,p,{today,boards:[{activities:[{start_time_local:today+'T10:00:00'}]}]})
 assert.equal(output[0],existing);assert.equal(output[1].minutes,25);assert.equal(output[1].kind,'easy')
 assert.equal(output[2].kind,'recovery');assert.equal(output[3].minutes,25)
 assert.equal(applyAthleteLimits(days,null,{today}),days)
 const race={...day('2026-12-04','race'),approvable:false}
 const selected={...day('2026-12-05','chosen'),selectedGroup:{code:'track'}}
 assert.deepEqual(applyAthleteLimits([race,selected],p,{today}),[race,selected])
})
test('P5 cross sport proposals require selected sport, equipment, an open day and no protected phase',()=>{
 const r=planningAthleteProfile({...p,sports:['rowing'],preferredDays:[2,4]})
 const days=[free('2026-12-01'),free('2026-12-03')]
 assert.equal(applyAthleteCrossPreferences(days,r,{today,equipment:{available:[]}}),days)
 assert.equal(applyAthleteCrossPreferences(days,r,{today,equipment:{available:['rowing']},protectedPhase:true}),days)
 const output=applyAthleteCrossPreferences(days,r,{today,equipment:{available:['rowing']}})
 assert.equal(output[0].kind,'rowing');assert.equal(output[0].minutes,25)
 const blocked=applyAthleteCrossPreferences([days[0],{...day('2026-12-02','option'),title:'Fußball'}],r,{today,equipment:{available:['rowing']}})
 assert.equal(blocked[0].kind,'recovery')
})
test('P5 progression uses own stable lower-volume history and still honors caution',()=>{
 const history={weeks:Array.from({length:4},()=>({available:true,distanceKm:8,runs:2,longestRunMinutes:20})),totalRated:5}
 const result=analyzeAdaptiveVolume({today,history,athlete:p})
 assert.equal(result.status,'progress');assert.equal(result.personalMaxMinutes,25)
 assert.equal(analyzeAdaptiveVolume({today,history}).status,'insufficient')
 assert.equal(analyzeAdaptiveVolume({today,history,athlete:p,caution:true}).status,'protected')
 const days=[day('2026-12-01','easy',20),day('2026-12-03','easy',20)]
 const output=applyAdaptiveVolume(days,result,{today})
 assert.equal(output.days[0].minutes,25);assert.equal(output.days[1].minutes,20)
})
test('P5 non-race goal has personal roadmap without fabricated mileage',()=>{
 const plan=buildLongTermCoachPlan({today,goal:null,health:{metrics:[],training:{historyStatus:'complete',runKm7:0,previousRunKm7:0}},life:{athleteProfile:p,context:{illness_state:'well',blocked_periods:[]}},boards:[],plans:[]})
 assert.equal(plan.weeks.length,4);assert.equal(plan.weeks[0].phaseLabel,'Ausdauer aufbauen')
 assert.equal(plan.weeks[0].targetKm,null);assert.equal(plan.weeks[0].qualityOptions,0)
})
test('P5 gym contributes to strength target without double counting',()=>{
 assert.equal(plannedSupplementDays({today,start:today,end:'2026-12-06',days:[day('2026-12-01','gym',25)]}).strengthTarget,1)
})

test('FW2: personal session cap must not turn no taper-boundary long run into a zero-minute prescription',()=>{
 const plan=buildLongTermCoachPlan({today,goal:{goal:{race_date:'2026-12-18',race_name:'Synthetic future event',distance_km:30}},health:{metrics:[],training:{runKm7:20,previousRunKm7:22,historyStatus:'complete',truncated:false}},life:{athleteProfile:q,context:{illness_state:'well',blocked_periods:[]}},boards:[{start:'2026-11-23',manual:[],activities:[23,25,27].map(n=>({activity_id:'synthetic-run-'+n,sport_type:'running',start_time_local:'2026-11-'+n+'T12:00:00',distance_m:5000,duration_s:1800,rpe_raw:30}))}],plans:[]})
 const transition=plan.weeks.find(w=>w.start==='2026-12-07')
 assert.equal(transition.phaseLabel,'Übergang zum Tapering')
 assert.ok(transition.targetKm!==null,'fixture has a measured running basis')
 assert.equal(transition.longRunMinutes,null)
 assert.equal(transition.qualityOptions,0)
})
