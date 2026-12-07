import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {preparationProfile,preparationForDay,recommendPreparation,routineParticipation} from '../src/lib/goalPreparation.mjs'
import {researchForGoal} from '../supabase/functions/_shared/race-event-archive.mjs'
const main={race_name:'Primary fixture',race_date:'2027-05-01',distance_km:50,preparation_mode:'adapted'}
const side={race_name:'Side fixture',race_date:'2027-04-10',distance_km:10,preparation_mode:'participation'}
test('short participation has no taper and only replaces its event day',()=>{
 assert.equal(preparationProfile(side).days,0)
 assert.equal(preparationForDay(main,[side],'2027-04-09'),null)
 assert.equal(preparationForDay(main,[side],'2027-04-10').goal.race_name,side.race_name)
 assert.equal(preparationForDay(main,[side],'2027-04-26').goal.race_name,main.race_name)
 assert.equal(preparationProfile(main).days,5)
 assert.equal(preparationProfile({...main,preparation_mode:'classic'}).days,10)
})
test('actual feedback preserves recovery caution',()=>{
 assert.equal(routineParticipation(side,[],[]),true)
 assert.equal(routineParticipation(side,[],[{raceDate:side.race_date,warning:true}]),false)
 assert.equal(routineParticipation(side,[{activities:[{sport_type:'running',start_time_local:side.race_date,distance_m:18000}]}],[]),false)
 assert.match(recommendPreparation(side,[],'2027-04-09'),/nicht belegt/)
})
test('goal association does not borrow another goal on the same date',()=>{
 const goal={race_name:'Primary fixture',race_date:'2027-05-01'}
 const rows=[{race_date:goal.race_date,event_title:'Other',details:{goalName:'Other'}},{race_date:goal.race_date,event_title:'Legacy unrelated',details:{}},{race_date:goal.race_date,event_title:'Primary fixture',details:{goalName:goal.race_name}}]
 assert.deepEqual(researchForGoal(rows,goal,true),[rows[2]])
})

test('independent Event Scout does not require or fabricate a primary goal',()=>{
 const api=readFileSync(new URL('../supabase/functions/garmin-race-research/index.ts',import.meta.url),'utf8')
 assert.match(api,/if\(!main&&!portfolio\)/)
 assert.match(api,/main\?\[\{\.\.\.main,id:'primary'\}\]:\[\]/)
 assert.match(api,/input\.action==='scan'&&input\.independent===true/)
 assert.match(api,/input\.action==='save'&&typeof input\.targetGoalId==='string'/)
 assert.doesNotMatch(api,/if\(!main\)return reply/)
})

test('browser smoke runner parses before the production build',()=>{
 const runner=fileURLToPath(new URL('../scripts/browser-smoke.mjs',import.meta.url))
 const result=spawnSync(process.execPath,['--check',runner],{encoding:'utf8'})
 assert.equal(result.error,undefined)
 assert.equal(result.status,0,result.stderr)
})
