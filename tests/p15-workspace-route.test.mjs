import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeWorkspaceRoute,workspaceDate,homeRoute,verifiedWorkspaceScope,invalidateWorkspaceScope,readWorkspaceState,workspaceState,sameWorkspaceRoute} from '../src/lib/workspaceRoute.mjs'
const scope1='00000000-0000-4000-8000-000000000001',scope2='00000000-0000-4000-8000-000000000002',scope3='00000000-0000-4000-8000-000000000003'
const store=()=>{const values=new Map;return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}}
test('only allowlisted route and focus fields; exact ISO dates, identities and bounded blocks',()=>{
 assert.equal(workspaceDate('2024-02-29'),true);assert.equal(workspaceDate('2025-02-29'),false)
 const calendar={page:'calendar',date:'2026-11-17',view:'month',month:'2026-11',coach:true}
 const race={page:'race',goalId:'primary',goalKey:JSON.stringify(['2026-11-17','Synthetic Event'])}
 const session={page:'training',view:'session',activityId:'12340002'}
 const archive={page:'training',view:'history',history:{mode:'block',start:'2025-12-29',end:'2026-01-03',compare:true}}
 for(const route of [calendar,race,session,archive,{page:'strength',tab:'running',date:'2026-11-17'},{page:'training',view:'history',history:{mode:'weeks',month:'2026-11',week:'2026-11-09'}},homeRoute()])assert.deepEqual(normalizeWorkspaceRoute(route),route)
 for(const route of [null,[],{page:'admin'},{page:'calendar',date:'2026-02-31'},{page:'calendar',coach:true},{page:'race',goalId:'primary',goalKey:'not identity'},{page:'race',goalKey:race.goalKey},{page:'training',view:'history',activityId:'a'},{page:'training',view:'history',history:{mode:'weeks',month:'2026-11',week:'2026-11-10'}},{page:'training',view:'history',history:{mode:'block',start:'2024-01-01',end:'2025-01-02'}},{page:'home',token:'not-allowed'},{page:'training',view:'session',activityId:'https://example.invalid'},{page:'race',goalId:'a'.repeat(101)}])assert.equal(normalizeWorkspaceRoute(route),null)
})
test('ISO week crossing the month boundary stays tied to the visible month',()=>{
 const route={page:'training',view:'history',history:{mode:'weeks',month:'2026-12',week:'2026-11-30'}}
 assert.deepEqual(normalizeWorkspaceRoute(route),route)
 assert.equal(normalizeWorkspaceRoute({...route,history:{...route.history,month:'2027-01'}}),null)
})
test('browser entries round-trip focus, preserve unrelated replace state and reject foreign scopes',()=>{
 const route={page:'calendar',date:'2026-11-17',view:'week'}
 const state=workspaceState(scope1,route,'training',{other:7})
 assert.equal(state.other,7)
 assert.deepEqual(readWorkspaceState(state,scope1),{route,backPage:'training'})
 assert.equal(readWorkspaceState(state,scope2),null)
 assert.equal(readWorkspaceState({...state,garminAiNavigation:{...state.garminAiNavigation,v:2}},scope1),null)
 assert.equal(readWorkspaceState({...state,garminAiNavigation:{...state.garminAiNavigation,route:{page:'race',goalId:'bad/value'}}},scope1),null)
 assert.equal(sameWorkspaceRoute(route,{view:'week',page:'calendar',date:'2026-11-17'}),true)
 assert.equal(sameWorkspaceRoute(route,{page:'calendar',date:'2026-11-18',view:'week'}),false)
})
test('reload preserves only same verified project/owner scope; owner change, project change and logout invalidate prior entries',()=>{
 const storage=store()
 const first=verifiedWorkspaceScope(storage,'project-a','owner-a',()=>scope1)
 assert.equal(verifiedWorkspaceScope(storage,'project-a','owner-a',()=>scope2),first)
 const previous=workspaceState(first,{page:'training',view:'session',activityId:'fixture-a'})
 const changed=verifiedWorkspaceScope(storage,'project-a','owner-b',()=>scope2)
 assert.equal(changed,scope2);assert.equal(readWorkspaceState(previous,changed),null)
 const other=verifiedWorkspaceScope(storage,'project-b','owner-b',()=>scope3);assert.equal(other,scope3)
 const history={state:workspaceState(other,{page:'race',goalId:'primary'},null,{other:42}),replaceState(next){this.state=next}}
 invalidateWorkspaceScope(storage,history)
 assert.deepEqual(history.state,{other:42})
 const again=verifiedWorkspaceScope(storage,'project-b','owner-b',()=> '00000000-0000-4000-8000-000000000004')
 assert.notEqual(again,other);assert.equal(readWorkspaceState(previous,again),null)
})
test('storage unavailable or malformed falls back to fresh scope, never trusts malformed history',()=>{
 const broken={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}}
 assert.equal(verifiedWorkspaceScope(broken,'project-a','owner-a',()=>scope1),scope1)
 assert.equal(verifiedWorkspaceScope(broken,'project-a','owner-a',()=>scope2),scope2)
 assert.equal(readWorkspaceState({garminAiNavigation:{v:1,scope:scope1,route:{page:'home',unexpected:'token'}}},scope1),null)
})
