import assert from 'node:assert/strict'
import {releaseDisplayVersion} from '../src/lib/releaseVersion.mjs'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {validateTrainerWorkout} from '../supabase/functions/_shared/workout-archive-schema.mjs'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {instanceStoragePrefix,PRIMARY_URL} from './validate-public-config.mjs'
import {buildCoachStructuredSnapshot,coachWorkoutAllowed} from '../supabase/functions/_shared/coach-structured-workout.mjs'
import {buildSevenDayCoach,coachAddDays,coachMonday} from '../src/lib/coachSevenDay.mjs'
import {recoveryAdviceForSnapshot} from '../src/lib/coachRecoveryAdvice.mjs'
import {quickCoachAction} from '../src/lib/calendarQuickAccept.mjs'
import {validFlexibleWeek} from '../src/lib/flexibleWeek.mjs'
import {buildIntervalsEvent,buildIntervalsWorkout,validateStoredIntervalsWorkout} from '../supabase/functions/_shared/intervals-workout.mjs'
import {assessPlanActual} from '../src/lib/planActual.mjs'
import {relativeActivityRoute,geographicActivityRoute} from '../supabase/functions/garmin-intervals-insights/intervalsInsights.mjs'
const require=createRequire(join(process.env.SMOKE_TOOLS_DIR,'package.json'))
const {chromium}=require('playwright')
const canonicalVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version
const expectedVersion=releaseDisplayVersion(canonicalVersion)
const expectedBuild=/^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA||'')?process.env.GITHUB_SHA:'lokal'
const origin='http://127.0.0.1:'+(process.env.SMOKE_PORT||'4173')
const secondary=process.env.VITE_GARMIN_INSTANCE==='secondary'
const url=origin+(secondary?'/GARMIN_AI/athlete/':'/GARMIN_AI/')
const supabase=new URL(process.env.VITE_GARMIN_SUPABASE_URL)
const storageKey='sb-'+supabase.hostname.split('.')[0]+'-auth-token'
const prefix=instanceStoragePrefix(supabase.origin,secondary?'secondary':'primary')
const primaryStorageKey='sb-'+new URL(PRIMARY_URL).hostname.split('.')[0]+'-auth-token'
const uid='00000000-0000-4000-8000-000000000004'
const expires=Math.floor(Date.now()/1000)+3600
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,aud:'authenticated',role:'authenticated',exp:expires,iat:expires-3600})+'.'+Buffer.from('fixture-not-a-real-token').toString('base64url')
const user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{provider:'email'},user_metadata:{},created_at:'2025-01-01T00:00:00Z'}
const session={access_token:token,refresh_token:'fixture-not-a-real-refresh-token',expires_at:expires,expires_in:3600,token_type:'bearer',user}
const activities=['fixture-a','fixture-b'].map((id,i)=>({id,name:'Fixture Run '+(i+1),date:'2026-11-25',sport:'running',distanceM:5000,durationS:1800,avgHr:135,rpeRaw:2,detailStatus:'partial',hrSamples:0,laps:0}))
const librarySource={id:'00000000-0000-4000-8000-000000000031',number:1,sourceImage:'images/fixture.png',sourceImageSha256:'a'.repeat(64),sourceKind:'orc_reference',category:'Fixture',reviewRequired:true,sourceNotes:'Original prüfen',individualRule:{},workout:{version:1,title:'Bibliothek Fixture 1000 m',trainer:'Fixture',sourceLabel:'Fixture',warmup:{distanceMeters:2000,durationSeconds:null,notes:'Einlaufen'},cooldown:{distanceMeters:null,durationSeconds:null,notes:'Auslaufen'},groups:['Wolf','Tiger'].map((name,i)=>({name,notes:'Fixture',steps:[{kind:'run',distanceMeters:1000,durationSeconds:null,paceSecondsPerKm:275+i*20,notes:''},{kind:'recovery',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:300+i*20,notes:''}]}))}}
const fixtureArchiveId='00000000-0000-4000-8000-000000000032'
const browser=await chromium.launch({headless:true})
// Only isolated synthetic browser fixtures are captured; never real accounts or data.
const visualDir=process.env.SMOKE_VISUAL_DIR
// Verify labels, accessible signals and absence of trainer artwork.
async function assertAssessmentMarks(page,name,required=false){
 assert.equal(await page.locator('.coach-avatar:visible,[data-portrait-cell]:visible').count(),0,name+' has no trainer portraits')
 const rows=await page.locator('[data-assessment-tone]:visible').evaluateAll(nodes=>nodes.map(el=>({tone:el.dataset.assessmentTone,label:el.textContent.trim(),width:el.getBoundingClientRect().width,scroll:el.scrollWidth,client:el.clientWidth,icon:!!el.querySelector('svg')})))
 if(required)assert.ok(rows.length>0,name+' has a rendered assessment')
 for(const r of rows){
  assert.ok(['positive','caution','negative','neutral'].includes(r.tone)&&r.label&&r.icon,name+' labeled semantic assessment')
  assert.ok(r.width>0&&r.scroll<=r.client+2,name+' bounded assessment '+JSON.stringify(r))
 }
 return rows
}
const chooseCoach=(page,label)=>page.getByRole('navigation',{name:'Coach-Bereich'}).getByRole('button',{name:label,exact:true}).click()
const chooseHealth=(page,label)=>page.getByRole('navigation',{name:'Health-Bereich'}).getByRole('button',{name:label,exact:true}).click()
const chooseGoals=(page,label)=>page.getByRole('navigation',{name:'Zielbereich'}).getByRole('button',{name:label,exact:true}).click()
const chooseSession=(page,label)=>page.getByRole('navigation',{name:'Einzelanalyse-Bereich'}).getByRole('button',{name:label,exact:true}).click()
const chooseDevelopment=(page,label)=>page.getByRole('navigation',{name:'Entwicklungsbereich'}).getByRole('button',{name:label,exact:true}).click()
const chooseSettings=(page,label)=>page.getByRole('navigation',{name:'Einstellungsbereich'}).getByRole('button',{name:label,exact:true}).click()
async function visualWorkspace(page,name){
 const initial=page.viewportSize()
 try{
  for(const width of [320,390,820,1440]){
   await page.setViewportSize({width,height:900})
   await page.locator('.main-in > .page.active').waitFor({state:'visible'})
   await page.evaluate(()=>document.fonts.ready)
   const colors=await page.evaluate(()=>{
    const visible=el=>!!(el.offsetWidth||el.offsetHeight||el.getClientRects().length)
    const root=getComputedStyle(document.documentElement)
    return {brand:root.getPropertyValue('--ds-accent').trim(),actual:root.getPropertyValue('--ds-actual').trim(),logos:[...document.querySelectorAll('.brand-logo')].filter(visible).map(el=>getComputedStyle(el).backgroundColor),nav:[...document.querySelectorAll('.nav button[aria-current=page] .ic,.footmobile button[aria-current=page] .ic')].filter(visible).map(el=>getComputedStyle(el).stroke),marks:[...document.querySelectorAll('[data-assessment-tone]')].filter(visible).map(el=>({tone:el.dataset.assessmentTone,color:getComputedStyle(el).color}))}
   })
   assert.equal(colors.brand,'#ff805f','Coral Orange design token '+name+' '+width)
   assert.equal(colors.actual,'#a8e6c0','actual green stays independent '+name+' '+width)
   assert.ok(colors.logos.length>0&&colors.logos.every(c=>c==='rgb(255, 128, 95)'),'Coral Orange brand mark '+name+' '+width)
   assert.ok(colors.nav.length>0&&colors.nav.every(c=>c==='rgb(255, 128, 95)'),'Coral Orange active navigation '+name+' '+width)
   for(const mark of colors.marks){
    const tones={positive:'rgb(142, 228, 175)',caution:'rgb(255, 193, 125)',negative:'rgb(255, 161, 158)',neutral:'rgb(179, 194, 221)'}
    assert.equal(mark.color,tones[mark.tone],'assessment stays semantic '+name+' '+width)
   }
   // Day selection can schedule a delayed smooth scroll. Evaluate the entire
   // bounded retry in the page: waitForFunction treats an async predicate's
   // Promise as truthy even when it eventually resolves false.
   // Keep normal navigation untouched and require a settled top before capture.
   const settled=await page.evaluate(async()=>{
    const until=performance.now()+8000
    const position=()=>({y:window.scrollY,top:document.querySelector('.main-in > .page.active')?.getBoundingClientRect().top??null})
    let stableSince=null
    window.scrollTo({top:0,left:0,behavior:'instant'})
    while(performance.now()<until){
     await new Promise(resolve=>requestAnimationFrame(resolve))
     const p=position()
     if(p.y<=1&&p.top!==null&&p.top>=-1){
      stableSince??=performance.now()
      if(performance.now()-stableSince>=250)return {ok:true,...p}
     }else{
      stableSince=null
      window.scrollTo({top:0,left:0,behavior:'instant'})
     }
    }
    return {ok:false,...position()}
   })
   assert.ok(settled.ok,'P21 stable top '+name+' '+width+' '+JSON.stringify(settled))
   assert.ok(await page.evaluate(()=>window.scrollY<=1&&document.querySelector('.main-in > .page.active')?.getBoundingClientRect().top>=-1),'P21 capture starts at the active page top '+name+' '+width)
   if(name==='coach-week'&&width>=1200){
    const tracks=await page.locator('.co-home.active .co-performance-grid .wti-preview-days').evaluateAll(elements=>elements.map(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length))
    assert.ok(tracks.length>0&&tracks.every(n=>n===1),'P21 narrow desktop week cards keep a single day column')
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P21 workspace overflow '+name+' '+width)
   const clippedTabs=await page.locator('.page.active .workspace-sections>button').evaluateAll(nodes=>nodes.filter(el=>{const box=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].some(r=>r.right>box.right+1||r.left<box.left-1)}).map(el=>el.textContent))
   assert.deepEqual(clippedTabs,[],'P22 section labels fit '+name+' '+width)
   if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true});await page.screenshot({path:join(dir,'p22-'+name+'-'+width+'.png'),animations:'disabled'})}
   assert.ok(await page.evaluate(()=>window.scrollY<=1),'P21 overview remained at the top '+name+' '+width)
  }
 }finally{if(initial)await page.setViewportSize(initial)}
}
async function visual(page,name){
 if(!visualDir)return
 const dir=join(visualDir,secondary?'secondary':'primary')
 mkdirSync(dir,{recursive:true})
 const initial=page.viewportSize()
 try{
  for(const size of [{width:390,height:844},{width:1440,height:1000}]){
   await page.setViewportSize(size)
   await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(img=>img.complete).map(img=>img.decode().catch(()=>{})))})
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'visual acceptance overflow '+name+' '+size.width)
   await assertAssessmentMarks(page,name+' '+size.width)
   await page.screenshot({path:join(dir,name+'-'+size.width+'.png'),fullPage:true,animations:'disabled'})
  }
 }finally{if(initial)await page.setViewportSize(initial)}
}
async function context(mode,width,height,flow=null,deviceScaleFactor=1,equipmentFixture=undefined){
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor,serviceWorkers:'block'})
 // No authenticated network request ever leaves this browser: all non-local
 // traffic is intercepted, including Garmin, Supabase, weather and Intervals.
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url())
  if(u.origin===origin)return route.continue()
  if(u.origin==='https://www.komoot.com'&&u.pathname==='/tour/123456789/embed'&&flow?.primaryRouteFixture){
   assert.equal(req.method(),'GET')
   assert.equal(u.searchParams.get('profile'),'1')
   return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html lang="de"><title>Komoot-Testfixture</title><body>Isolierte Komoot-Einbettung (Testfixture, keine GPS-Daten)</body></html>'})
  }
  if(u.origin==='https://tile.openstreetmap.org'&&flow?.sessionFixture){
   assert.equal(flow.geographicRequested,true,'external map tiles require an explicit geographic request')
   flow.mapTiles=(flow.mapTiles||0)+1
   return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#d9e3e7"/><path d="M0 128H256M128 0V256" stroke="#fff" stroke-width="6"/></svg>'})
  }
  if(u.origin!==supabase.origin)return route.abort()
  const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,PATCH,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,x-supabase-api-version,prefer,accept,range,range-unit','content-type':'application/json'}
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
  const send=(status,body)=>route.fulfill({status,headers,body:JSON.stringify(body)})
  if(u.pathname==='/functions/v1/garmin-app-access')return send(mode==='owner'||mode==='onboarding'?200:403,{authorized:mode==='owner'||mode==='onboarding'})
  if(u.pathname==='/auth/v1/user'&&req.method()==='GET')return send(200,user)
  if(u.pathname==='/auth/v1/logout'&&req.method()==='POST')return route.fulfill({status:204,headers})
  if(equipmentFixture!==undefined&&u.pathname==='/functions/v1/garmin-equipment-profile'&&req.method()==='GET'){
   if(flow?.failEquipmentReload)return send(503,{error:'Synthetic equipment refresh unavailable'})
   return send(200,{profile:equipmentFixture})
  }
  if(mode==='onboarding'&&u.pathname==='/functions/v1/garmin-athlete-profile'){
   if(req.method()==='GET')return send(200,{profile:null,garminKeyConfigured:false})
   const b=req.postDataJSON()
   assert.equal(b.action,'save');assert.equal(b.confirm,true);assert.equal(b.profile.cycleEnabled,false)
   assert.deepEqual(b.profile.sports,['running']);assert.equal(b.profile.daysPerWeek,3)
   return send(200,{saved:true,profile:b.profile})
  }
  if(mode==='onboarding'&&u.pathname==='/functions/v1/garmin-training-history'&&u.searchParams.get('rhythm')==='1')return send(200,{rhythm:{rowing:{days:[],minutes:30},strength:{days:[],minutes:30}}})
  if(flow){
   const name=u.pathname.split('/').at(-1)
   const body=req.method()==='POST'?req.postDataJSON():null
   if(flow.healthProfile&&name==='garmin-athlete-profile'&&u.searchParams.get('health')==='1'){
    if(req.method()==='GET')return send(200,{preferences:flow.healthProfile,date:flow.snapshot.today,reminderDue:false})
    assert.equal(body.confirm,true)
    assert.equal(body.action,'save_health')
    assert.equal(body.preferences.birthDate,'1984-05-17')
    assert.equal(body.preferences.birthYear,1984)
    flow.writes.push('health-profile-save')
    flow.healthProfile=body.preferences
    return send(200,{saved:true,preferences:flow.healthProfile,date:flow.snapshot.today,reminderDue:false})
   }
   if(name==='garmin-athlete-profile'&&u.searchParams.get('cycle')==='1'){
    const empty={enabled:false,date:flow.snapshot.today,starts:[],revision:null,context:null,contextAvailable:true}
    if(req.method()==='GET')return send(200,flow.cycle??empty)
    assert.equal(body.confirm,true)
    if(body.action==='enable_manual_cycle'){
     assert.equal(body.consent,true)
     flow.writes.push('cycle-enable')
     flow.cycle={...empty,enabled:true,revision:'00000000-0000-4000-8000-000000000100',context:{status:'empty',lastStart:null,daysSince:null,intervalCount:0,typical:null,observations:[]}}
    }else if(body.action==='save_manual_cycle'){
     assert.equal(body.revision,flow.cycle.revision)
     assert.equal(flow.cycle.enabled,true)
     flow.writes.push('cycle-save')
     flow.cycle={...flow.cycle,starts:body.starts,revision:'00000000-0000-4000-8000-000000000101',context:{status:'learning',lastStart:body.starts.at(-1),daysSince:0,intervalCount:0,typical:null,observations:[]}}
    }else if(body.action==='delete_manual_cycle'){
     flow.writes.push('cycle-delete');flow.cycle=empty
    }else throw Error('unexpected cycle action')
    return send(200,{...flow.cycle,saved:true})
   }
   if(flow.designFixture&&flow.cockpitFixture&&name==='garmin-race-goals'&&req.method()==='POST'&&['cockpit_read','cockpit_save'].includes(body?.action)){
    const f=flow.cockpitFixture
    assert.equal(body.targetGoalId,flow.sideGoal?.id)
    assert.equal(body.raceDate,flow.sideGoal?.race_date)
    assert.equal(body.raceName,flow.sideGoal?.race_name)
    const result=()=>({raceDate:body.raceDate,raceName:body.raceName,revision:f.revision,snapshot:f.snapshot})
    if(body.action==='cockpit_read')return send(200,result())
    assert.equal(body.confirm,true)
    if(f.failNextWrite){f.failNextWrite=false;return send(503,{error:'Synthetischer Rennstand-Speicherfehler'})}
    if(body.expectedRevision!==f.revision)return send(409,{error:'Rennstand auf einem anderen Gerät geändert.'})
    assert.equal(body.snapshot.raceDate,body.raceDate)
    assert.equal(body.snapshot.raceName,body.raceName)
    f.snapshot=structuredClone(body.snapshot);f.revision=crypto.randomUUID();f.writes++
    return send(200,{...result(),saved:true})
   }
   if(flow.designFixture&&name==='garmin-race-goals'&&req.method()==='POST'){
    assert.equal(body.confirm,true);assert.equal(body.id,flow.sideGoal?.id)
    if(body.action==='update'){flow.sideGoal={...flow.sideGoal,race_name:body.raceName,race_date:body.raceDate,distance_km:body.distanceKm,preparation_mode:body.preparationMode,race_start_time:body.raceStartTime,race_location:body.raceLocation,coach_note:body.coachNote};return send(200,{saved:true,goal:flow.sideGoal,primaryUnchanged:true})}
    if(body.action==='remove'){flow.sideGoal=null;return send(200,{removed:true,primaryUnchanged:true})}
    throw Error('unexpected goal mutation')
   }
   if(flow.designFixture&&name==='garmin-race-research'&&req.method()==='POST'){
    if(body.action==='scan'){
     assert.equal(body.independent,true)
     assert.equal(body.raceDate,'')
     const details={eventName:'Synthetic side event',eventDate:coachAddDays(flow.snapshot.today,2),startTime:'10:00',endTime:null,venue:'Fixture park',venueAddress:null,city:'Fixture City',courseType:'loop',finishVenue:null,finishCity:null,finishAddress:null,officialLoopKm:null,maximumDistanceKm:50,routeNotes:null,routeUrl:null,gpxUrl:null,logoUrl:null}
     return send(200,{sourceUrl:'https://example.com/synthetic-race',details,sources:[],missing:[],discoveredPages:['https://example.com/synthetic-race'],warnings:[],needsReview:true,saved:false,routeMetadataStatus:'not_found',addressResolution:'not_found'})
    }
    if(body.action==='suggest_venues'){
     if(body.query==='Fixture avenue')return send(200,{suggestions:[{name:'Fixture avenue',city:'Fixture City',address:'Fixture avenue, 12345 Fixture City',subtitle:'12345 Fixture City',source:'https://www.openstreetmap.org/way/2',hasFullAddress:false,kind:'street'}]})
     assert.equal(body.query,'Fixture street')
     return send(200,{suggestions:[{name:'Fixture street',city:'Fixture City',address:'Fixture street 1, Fixture City',subtitle:'Fixture City',source:'https://www.openstreetmap.org/way/1',hasFullAddress:true,kind:'address'}]})
    }
    if(body.action==='save_course'){
     assert.equal(body.confirm,true);assert.equal(body.targetGoalId,flow.sideGoal.id);assert.equal(body.recordId,flow.sideRecord.id);assert.equal(body.reviewedAt,flow.sideRecord.reviewed_at)
     assert.equal(body.details.officialLoopKm,2.5)
     flow.sideRecord={...flow.sideRecord,details:{...flow.sideRecord.details,officialLoopKm:body.details.officialLoopKm,routeUrl:body.details.routeUrl,ascentM:body.details.ascentM},reviewed_at:flow.snapshot.today+'T12:00:00Z'}
     return send(200,{saved:true,record:flow.sideRecord})
    }
    if(body.action==='save_new_goal'){
     assert.equal(body.confirm,true);assert.equal(body.distanceKm,10);assert.equal(body.preparationMode,'participation')
     assert.equal(body.raceDate,'');assert.equal(body.details.eventDate,coachAddDays(flow.snapshot.today,2))
     assert.equal(body.details.venueAddress,'Fixture street 1, Fixture City');assert.equal(body.details.maximumDistanceKm,50)
     flow.syntheticEventSaved=true
     flow.sideGoal={id:'00000000-0000-4000-8000-000000000230',race_name:body.details.eventName,race_date:body.details.eventDate,distance_km:10,race_location:body.details.city,race_start_time:body.details.startTime,target_hours:null,preparation_mode:'participation',coach_note:'',updated_at:flow.snapshot.today+'T11:00:00Z'}
     flow.sideRecord={id:'synthetic-event',race_date:body.details.eventDate,event_url:body.sourceUrl,event_title:body.details.eventName,details:{...body.details,goalName:body.details.eventName},evidence:body.sources,reviewed_at:flow.snapshot.today+'T11:00:00Z'}
     return send(200,{saved:true,goalCreated:true,archiveSaved:true,record:flow.sideRecord})
    }
   }
   if(flow.designFixture&&name==='garmin-race-route'&&req.method()==='POST'){
    assert.equal(body.action,'save');assert.equal(body.confirm,true);assert.equal(u.searchParams.get('targetGoalId'),flow.sideGoal.id);assert.equal(body.raceName,flow.sideGoal.race_name);assert.equal(body.raceDate,flow.sideGoal.race_date);assert.equal(body.routeUrl,'https://endurance-intelligence.github.io/GARMIN_AI/track/synthetic-event')
    assert.ok(body.coordinates.length>=3)
    flow.sideTrack={race_date:body.raceDate,route_url:body.routeUrl,coordinates:body.coordinates,distance_m:2500,ascent_m:50,descent_m:50,saved_at:flow.snapshot.today+'T12:05:00Z'}
    return send(200,{saved:true,route:flow.sideTrack})
   }
   if(flow.designFixture&&flow.fuelFixture&&name==='garmin_gel_inventory'){
    assert.equal(req.method(),'GET','portion plan must not write stock')
    assert.equal(u.searchParams.get('user_id'),'eq.'+uid)
    return send(200,flow.fuelFixture.inventory)
   }
   if(flow.designFixture&&flow.fuelFixture&&name==='garmin_gel_plan_settings'){
    const f=flow.fuelFixture
    if(req.method()==='GET'){
     assert.equal(u.searchParams.get('user_id'),'eq.'+uid)
     const matches=f.prefs&&u.searchParams.get('race_name')==='eq.'+f.prefs.race_name&&u.searchParams.get('race_date')==='eq.'+f.prefs.race_date
     return send(200,matches?[f.prefs]:[])
    }
    const row=req.postDataJSON()
    assert.equal(row.user_id,uid);assert.equal(row.race_name,flow.sideGoal?.race_name);assert.equal(row.race_date,flow.sideGoal?.race_date)
    if(req.method()==='PATCH'){
     if(u.searchParams.get('updated_at')!=='eq.'+f.prefs?.updated_at)return send(200,null)
    }else{assert.equal(req.method(),'POST');assert.equal(f.prefs,undefined)}
    assert.ok(Array.isArray(row.passage_portions))
    f.prefs={...row};f.writes=(f.writes||0)+1
    return send(200,f.prefs)
   }
   if(flow.designFixture&&flow.routeStrategyRows&&name==='garmin_race_strategy'){
    const key=(name,date)=>date+'|'+name
    if(req.method()==='GET'){
     assert.equal(u.searchParams.get('user_id'),'eq.'+uid)
     const row=flow.routeStrategyRows[key(u.searchParams.get('race_name')?.slice(3),u.searchParams.get('race_date')?.slice(3))]
     return send(200,row?[row]:[])
    }
    assert.ok(['POST','PATCH'].includes(req.method()))
    const row=req.postDataJSON()
    assert.equal(row.user_id,uid)
    assert.equal(row.race_name,flow.sideGoal?.race_name)
    assert.equal(row.race_date,flow.sideGoal?.race_date)
    const k=key(row.race_name,row.race_date),before=flow.routeStrategyRows[k]
    if(req.method()==='PATCH'){
     assert.equal(u.searchParams.get('user_id'),'eq.'+uid)
     assert.equal(u.searchParams.get('race_name'),'eq.'+row.race_name)
     assert.equal(u.searchParams.get('race_date'),'eq.'+row.race_date)
     if(!before||u.searchParams.get('updated_at')!=='eq.'+before.updated_at)return send(200,null)
    }else assert.equal(before,undefined,'insert must not replace an existing strategy')
    assert.ok(Array.isArray(row.route_passages))
    flow.routeStrategyRows[k]={...row}
    flow.routeStrategyWrites=(flow.routeStrategyWrites||0)+1
    return send(200,flow.routeStrategyRows[k])
   }
   if(flow.designFixture&&req.method()==='GET'){
    const goal={...flow.snapshot.goal.goal,target_hours:8,race_location:'Fixture City',race_start_time:'09:00',coach_note:'Synthetische Designprüfung',updated_at:flow.snapshot.today+'T10:00:00Z'}
    if(name==='garmin-coach-goal')return send(200,{goal})
    if(name==='garmin-race-goals')return send(200,{primary:goal,others:flow.sideGoal?[flow.sideGoal]:[]})
    if(name==='garmin-race-research'){
     if(flow.scoutWithoutMain&&u.searchParams.get('portfolio')==='1')return send(200,{goal:{raceName:'',raceDate:'',raceLocation:'',raceStartTime:null},saved:[],archive:[{id:'old-fixture',canonical_url:'https://example.com/old-fixture',event_name:'Synthetic archived event',last_race_date:'2025-01-01',template_details:{eventName:'Synthetic archived event',eventDate:'2025-01-01',startTime:'08:00',endTime:'09:00',venue:'Old venue',city:'Old city',venueAddress:'Old road 1',courseType:'loop',officialLoopKm:2,maximumDistanceKm:10,routeNotes:null,routeUrl:null,gpxUrl:null,logoUrl:null,finishVenue:null,finishCity:null,finishAddress:null},evidence:[]}],targets:[]})
     const id=u.searchParams.get('targetGoalId'),selected=id&&id!=='primary'?flow.sideGoal:goal
     if(!selected||id&&id!=='primary'&&selected.id!==id)return send(409,{error:'Goal missing'})
     return send(200,{goal:{raceName:selected.race_name,raceDate:selected.race_date,raceLocation:selected.race_location,raceStartTime:selected.race_start_time},saved:id&&id!=='primary'&&flow.sideRecord?.race_date===selected.race_date?[flow.sideRecord]:[]})
    }
    if(name==='garmin-race-route'){
     const id=u.searchParams.get('targetGoalId'),selected=id&&id!=='primary'?flow.sideGoal:goal
     if(!selected||id&&id!=='primary'&&selected.id!==id)return send(409,{error:'Goal missing'})
     const hasRecord=id&&id!=='primary'&&flow.sideRecord?.race_date===selected.race_date
     if(id==='primary'&&flow.primaryRouteError)return send(503,{error:'Synthetischer Streckenfehler'})
     const primaryLink=id==='primary'&&flow.primaryRouteFixture?'https://www.komoot.com/tour/123456789':null
     return send(200,{raceName:selected.race_name,raceDate:selected.race_date,raceStartTime:selected.race_start_time,route:hasRecord?flow.sideTrack??null:null,...(hasRecord?{trackKey:'https://endurance-intelligence.github.io/GARMIN_AI/track/synthetic-event'}:primaryLink?{routeUrl:primaryLink,trackKey:primaryLink}:{reason:'no_saved_route_link'}),reusedFrom:null})
    }
    if(name==='garmin_race_strategy'||name==='garmin_gel_plan_settings'){assert.ok(u.searchParams.get('race_name')?.startsWith('eq.Synthetic '));return send(200,[])}
    if(['garmin_weight_outbox','garmin_gel_catalog','garmin_gel_inventory'].includes(name))return send(200,[])
    if(name==='garmin-connect-snapshot')return send(200,{snapshot:{gear:[{id:'fixture-shoe',name:'Fixture Laufschuh',brand:'Fixture',model:'Road',type:'shoes',status:'active'}],schedule:[],activity_gear:[],activity_gear_scope:'complete',checked_at:goal.updated_at,synced_at:goal.updated_at},usage:[{gearId:'fixture-shoe',linkedActivities:2,missingActivities:0,knownDistanceKm:42}]})
   }
   if(flow.syncFixture&&name==='garmin-sync-center'&&req.method()==='GET')return send(200,flow.syncFixture)
   if(name==='garmin-race-goals'&&req.method()==='GET')return send(200,{primary:flow.snapshot.goal?.goal??null,others:flow.snapshot.racePortfolio?.others??[]})
   if(name==='garmin-coach-context'&&req.method()==='GET'){
    flow.contextReads=(flow.contextReads||0)+1
    return send(200,{context:flow.snapshot.life.context,runs:flow.snapshot.life.runs,flexibleWeeks:flow.snapshot.life.flexibleWeeks??[],ownerOnly:true,garminWritesActive:false})
   }
   if(name==='garmin-coach-context'&&req.method()==='POST'&&body?.action==='set_flexible_week'){
    assert.equal(body.confirm,true)
    assert.equal(coachMonday(body.weekStart),body.weekStart)
    assert.ok(body.week===null||validFlexibleWeek(body.week))
    const records=flow.snapshot.life.flexibleWeeks||(flow.snapshot.life.flexibleWeeks=[])
    const previous=records.find(r=>r.weekStart===body.weekStart)
    if((previous?.revision??null)!==body.expectedRevision){
     flow.flexConflicts=(flow.flexConflicts||0)+1
     return send(409,{error:'Wochenvorgabe wurde inzwischen geändert. Bitte neu laden.'})
    }
    const record={weekStart:body.weekStart,week:body.week,revision:crypto.randomUUID()}
    flow.snapshot.life.flexibleWeeks=[...records.filter(r=>r.weekStart!==body.weekStart),record]
    flow.writes.push('flexible-week')
    return send(200,{saved:true,context:flow.snapshot.life.context,runs:flow.snapshot.life.runs,flexibleWeeks:flow.snapshot.life.flexibleWeeks})
   }
   if(name==='garmin-coach-context'&&req.method()==='POST'&&body?.action==='set_health_gap_reason'){
    assert.equal(body.confirm,true);assert.equal(body.date,flow.snapshot.today)
    assert.ok([null,'not_worn','sync_pending','other'].includes(body.reason))
    if(flow.gapSaveFailure){flow.gapSaveFailure=false;return send(503,{error:'Synthetischer Speicherfehler'})}
    flow.snapshot.health.gapReport=body.reason===null?null:{metric_date:body.date,reason:body.reason,reported_at:body.date+'T10:00:00Z'}
    flow.writes.push('gap-report')
    return send(200,{saved:true,gapReport:flow.snapshot.health.gapReport,garminChanged:false,intervalsChanged:false})
   }
   if(name==='read-garmin-health'&&req.method()==='GET')return flow.p16HealthUnavailable?send(503,{error:'Synthetic health read unavailable'}):send(200,flow.snapshot.health)
   if(flow.actualFuelFixture&&name==='garmin_gel_inventory'){
    assert.equal(req.method(),'GET','actual review never changes stock')
    assert.equal(u.searchParams.get('user_id'),'eq.'+uid)
    return send(200,flow.actualFuelFixture.inventory)
   }
   if(flow.actualFuelFixture&&name==='garmin_gel_catalog')return send(200,[])
   if(flow.actualFuelFixture&&name==='read-garmin-session'&&u.searchParams.get('fuel_review')==='1'){
    const f=flow.actualFuelFixture
    assert.equal(u.searchParams.get('id'),flow.sessionFixture.activity.id)
    const result=()=>({activityId:flow.sessionFixture.activity.id,revision:f.revision,entries:f.entries,recordingCount:2,actualOnly:true})
    if(req.method()==='GET')return send(200,result())
    assert.equal(req.method(),'POST');assert.equal(body.action,'replace');assert.equal(body.confirm,true)
    if(body.expectedRevision!==f.revision)return send(409,{error:'Verpflegungsangabe inzwischen geändert. Bitte neu laden.'})
    assert.ok(Array.isArray(body.entries))
    f.entries=body.entries;f.revision=crypto.randomUUID();f.writes++
    return send(200,{...result(),saved:true})
   }
   if(flow.logicalFixture&&name==='read-garmin-session'&&u.searchParams.get('logical')==='1'){
    const f=flow.logicalFixture
    assert.ok(f.activities.some(a=>a.id===u.searchParams.get('id')))
    if(req.method()==='GET'){
     const confirmed=f.members? [f.members]:[]
     const groups=f.members?[{...f.aggregate,groupId:f.members.id,memberIds:f.members.memberIds}]:[]
     return send(200,{day:f.day,activities:f.activities,confirmed,groups,conflicts:[],suggestions:f.members?[]:[{memberIds:f.activities.slice(0,2).map(a=>a.id),reason:'warmup-main'}],readOnly:true})
    }
    assert.equal(req.method(),'POST');assert.equal(body.action,'replace');assert.equal(body.confirm,true)
    assert.match(body.groupId,/^[0-9a-f-]{36}$/)
    if(f.conflict){f.conflict=false;return send(409,{error:'Zuordnung inzwischen geändert. Bitte neu laden.'})}
    assert.deepEqual([...body.expectedMembers].sort(),[...(f.members?.memberIds||[])].sort())
    assert.ok(body.memberIds.every(id=>f.activities.some(a=>a.id===id&&a.fitVerified)))
    assert.ok(body.memberIds.length===0||body.memberIds.length===2)
    if(f.members)assert.equal(body.groupId,f.members.id)
    f.members=body.memberIds.length?{id:body.groupId,memberIds:body.memberIds}:null
    f.writes.push(body.memberIds.length?'link':'undo')
    return send(200,{saved:true,groupId:body.groupId,memberIds:body.memberIds,garminChanged:false,intervalsChanged:false})
   }
   if(flow.pauseFixture&&name==='read-garmin-session'&&u.searchParams.get('pause_review')==='1'){
    const f=flow.pauseFixture
    assert.equal(u.searchParams.get('id'),flow.sessionFixture.activity.id)
    if(req.method()==='GET')return send(200,{status:'ready',rows:f.rows,orphaned:[]})
    assert.equal(req.method(),'POST');assert.equal(body.confirm,true)
    const row=f.rows.find(e=>e.lap===body.lap&&e.scope===body.scope)
    assert.ok(row);assert.equal(body.expectedRevision,row.note?.revision??null)
    if(body.action==='save'){assert.equal(body.fingerprint,row.fingerprint);assert.ok(['standing','drink','device-stop'].includes(body.role));row.note={role:body.role,revision:crypto.randomUUID(),stale:false}}
    else{assert.equal(body.action,'remove');row.note=null}
    flow.writes.push('pause-'+body.action)
    return send(200,{status:'ready',rows:f.rows,orphaned:[],saved:true})
   }
   if(flow.sessionFixture&&name==='read-garmin-session'&&req.method()==='GET'&&u.searchParams.get('assignment')==='1')return send(200,{assignments:[],options:flow.plan?[{source:'plan',id:flow.plan.id,title:flow.plan.title,revision:flow.plan.revision,groups:[flow.plan.archive_snapshot.group],warmup:flow.plan.archive_snapshot.warmup,cooldown:flow.plan.archive_snapshot.cooldown}]:[],activity:flow.sessionFixture.activity})
   if(flow.sessionFixture&&name==='read-garmin-session'&&req.method()==='GET')return send(200,u.searchParams.has('id')?flow.sessionFixture.detail:{activities:[flow.sessionFixture.activity]})
   if(flow.developmentFixture&&name==='garmin-intervals-insights'&&req.method()==='GET'&&u.searchParams.get('development')==='1'){
    flow.developmentReads=(flow.developmentReads||0)+1
    return send(200,flow.developmentFixture)
   }
   if(flow.projectionFixture&&name==='garmin-intervals-insights'&&req.method()==='GET'&&u.searchParams.get('projection')==='1'){
    flow.projectionReads=(flow.projectionReads||0)+1
    return send(200,flow.projectionFixture)
   }
   if(flow.weekEvidenceFixture&&name==='garmin-coach-review'&&req.method()==='GET'&&u.searchParams.get('start')===flow.weekEvidenceFixture.start)return send(200,flow.weekEvidenceFixture.review)
   if(flow.weekEvidenceFixture&&name==='garmin-intervals-insights'&&req.method()==='GET'&&u.searchParams.get('start')===flow.weekEvidenceFixture.start){
    flow.weekEvidenceReads=(flow.weekEvidenceReads||0)+1
    return send(200,flow.weekEvidenceFixture.insights)
   }
   if(flow.sessionFixture&&name==='garmin-intervals-insights'&&req.method()==='GET'){
    const streams=[{type:'latlng',data:[10,10.002,10.003,10.001,10],data2:[20,20.002,20.003,20.004,20]}]
    const geographic=u.searchParams.get('geographic')==='1'
    if(geographic)flow.geographicRequested=true
    return send(200,{connected:true,zones:null,activity:{matched:true,context:{activityDate:flow.sessionFixture.activity.date.slice(0,10),elevationGainM:18,weatherTemperatureC:3,weatherWindMps:2}},routePreview:relativeActivityRoute(streams),...(geographic?{geographicRoute:geographicActivityRoute(streams)}:{})})
   }
   if(flow.sessionFixture&&name==='garmin-coach-review'&&req.method()==='GET')return send(200,{source:'fixture',week:{},reviews:flow.sessionFixture.review?[flow.sessionFixture.review]:[]})

   // Calendar → Workouts navigation reads private library metadata. The
   // existing ORC list API uses POST for a read-only action; keep all other
   // POST actions subject to the unexpected-write assertion below.
   if(flow.navigationLibraryProbe&&name==='garmin-workout-archive'){
    if(req.method()==='GET')return send(200,{entries:[],hasMore:false,nextPage:null,visionConfigured:false,garminWritesActive:false})
    if(req.method()==='POST'&&body?.action==='orc_sources'){
     assert.deepEqual(body,{action:'orc_sources'})
     flow.navigationLibraryReads=(flow.navigationLibraryReads||0)+1
     return send(200,{sources:[]})
    }
   }
   if(flow.photoFixture&&name==='garmin-workout-archive'){
    const photo=flow.photoFixture
    if(req.method()==='GET')return photo.refreshFails?send(503,{error:'Synthetic refresh failure'}):send(200,{entries:photo.saved?[photo.saved]:[],hasMore:false,nextPage:null,visionConfigured:true})
    if(body?.action==='orc_sources')return send(200,{sources:[]})
    if(body?.action==='parse_photo')return send(200,{code:'parsed',workout:validateTrainerWorkout(photo.workout),sourceImageSha256:photo.hash})
    if(body?.action==='orc_import'){
     assert.equal(body.entry.shareScope,'both_orc_libraries');assert.equal(body.entry.sourceImageSha256,photo.hash)
     assert.equal(createHash('sha256').update(Buffer.from(body.image,'base64')).digest('hex'),photo.hash)
     photo.original=body.entry;flow.writes.push('original');return send(201,{saved:true,id:body.entry.id})
    }
    if(body?.action==='save'){
     assert.equal(body.reviewed,true);assert.equal(body.sourceKind,'trainer_photo');assert.equal(body.clientRequestId,photo.original.id)
     const verified=validateTrainerWorkout(body.workout)
     assert.ok(verified,'archive request passes real schema')
     assert.deepEqual(verified,photo.original.workout,'normalized save matches original exactly')
     flow.writes.push('archive-save')
     if(photo.saved){assert.equal(body.clientRequestId,photo.request);assert.deepEqual(verified,photo.saved.workout);photo.refreshFails=true;return send(200,{saved:true,id:photo.saved.id})}
     photo.request=body.clientRequestId;photo.saved={id:fixtureArchiveId,title:verified.title,workout:verified,coach_name:'Fixture',source_label:'Fixture',source_kind:'trainer_photo',source_image_sha256:photo.hash,created_at:'2026-11-17T11:00:00Z'}
     return route.abort('failed') // mutation committed, acknowledgement lost
    }
   }
   if(flow.library&&name==='garmin-workout-archive'){
    if(req.method()==='GET')return send(200,{entries:[...(flow.savedArchive?[flow.savedArchive]:[]),...(flow.newVersions||[])],hasMore:false,nextPage:null,visionConfigured:false})
    if(body?.action==='orc_sources'){const source=flow.librarySource??librarySource;return send(200,{sources:[{id:source.id,title:source.workout.title,source_number:source.number,source_sha256:source.sourceImageSha256,review_required:flow.reviewRequired!==false}]})}
    if(body?.action==='orc_source_detail'){const source=flow.librarySource??librarySource;assert.equal(body.id,source.id);return send(200,{entry:{...source,reviewRequired:flow.reviewRequired!==false},image_base64:flow.originalPhotoFixture||'iVBORw0KGgo=',image_content_type:'image/png'})}
    if(body?.action==='template_history'){
     assert.ok(['source','archive'].includes(body.kind))
     const source=flow.librarySource??librarySource
     const selected=body.kind==='source'?source.id:body.id
     assert.equal(body.id,selected)
     if(body.kind==='archive')assert.ok([flow.savedArchive?.id,...(flow.newVersions||[]).map(row=>row.id)].includes(body.id),'only the selected archive ID is requested')
     flow.historyReads=(flow.historyReads||0)+1
     const empty={templateId:body.id,kind:body.kind,completed:0,recorded:0,lastCompleted:null,rows:[],planned:[],coachEvidence:[]}
     if(!flow.templateHistoryFixture)return send(200,empty)
     if(body.kind==='archive'&&flow.historyStatus==='error')return send(503,{error:'Synthetic history unavailable'})
     if(body.kind==='archive'&&body.id!==flow.savedArchive?.id)return send(200,empty)
     const base={group:body.kind==='source'?'Wolf':'Eigene Pace · 5:30',baseGroup:'Wolf',expected:2,parts:1,observed:2,status:'completed',pace:300,avgHr:145,rpe:4,previous:null}
     const rows=[{...base,id:'111111111',date:'2026-11-27',previous:{date:'2026-11-20',pace:305,avgHr:150,rpe:5}},
      {...base,id:'111111112',date:'2026-11-23',observed:1,status:'deviation',pace:null,avgHr:null,rpe:null},
      {...base,id:'111111113',date:'2026-11-20',pace:305,avgHr:150,rpe:5},
      {...base,id:'111111114',date:'2026-11-19',status:'ambiguous',observed:null,pace:null,avgHr:null,rpe:null,parts:2}]
     if(flow.historySplitFixture&&body.kind==='source'){
      const split={...base,id:'111111115',date:'2026-11-28',parts:2,pace:null,rpe:null,previous:null,status:flow.historySplitFixture==='complete'?'completed':'unverified',observed:2}
      rows.unshift(split)
     }
     return send(200,{...empty,completed:2+Number(flow.historySplitFixture==='complete'&&body.kind==='source'),recorded:3+Number(!!flow.historySplitFixture&&body.kind==='source'),lastCompleted:flow.historySplitFixture==='complete'&&body.kind==='source'?'2026-11-28':'2026-11-27',rows,planned:[{id:'00000000-0000-4000-8000-000000000091',date:'2026-12-02',group:'Wolf',baseGroup:'Wolf',expected:2,status:'planned'},{id:'00000000-0000-4000-8000-000000000092',date:'2026-11-22',group:'Wolf',baseGroup:'Wolf',expected:2,status:'unassigned'},{id:'00000000-0000-4000-8000-000000000093',date:'2026-11-21',group:'Wolf',baseGroup:'Wolf',expected:2,status:'cancelled'}]})
    }
    if(body?.action==='archive_original_photo'&&flow.originalPhotoFixture){
     assert.ok([flow.savedArchive?.id,...(flow.newVersions||[]).map(row=>row.id)].includes(body.id),'only the selected fixture archive ID is requested')
     flow.photoReads=(flow.photoReads||0)+1
     if(flow.originalPhotoStatus==='error')return send(503,{error:'Synthetic original unavailable'})
     if(flow.originalPhotoStatus==='missing')return send(200,{available:false})
     return send(200,{available:true,image_base64:flow.originalPhotoFixture,image_content_type:'image/png'})
    }
    if(body?.action==='save'&&flow.newVersions){
     assert.equal(body.versionOf,flow.savedArchive.id);assert.equal(body.reviewed,true);assert.equal(body.sourceKind,'manual');assert.equal(body.sourceImageSha256,null);assert.equal(body.workout.title,'Fixture bewusst geändert');assert.equal(flow.newVersions.length,0)
     flow.writes.push('new-version');const row={id:'00000000-0000-4000-8000-000000000088',title:body.workout.title,client_request_id:body.clientRequestId,workout:body.workout,coach_name:body.workout.trainer,source_label:body.workout.sourceLabel,source_kind:'manual',source_image_sha256:null,version_of_archive_id:body.versionOf,created_at:'2026-11-18T11:00:00Z'};flow.newVersions.push(row);return send(201,{saved:true,created:true,id:row.id})
    }
    if(body?.action==='plan_library_use'){
     flow.writes.push('library-use')
     assert.equal(body.reviewed,true);assert.equal(body.kind,'source');assert.equal(body.templateId,librarySource.id);assert.equal(body.sourceHash,librarySource.sourceImageSha256);assert.equal(body.baseGroup,'Tiger')
     assert.equal(body.workout.groups.length,1);assert.equal(body.date,flow.snapshot.today)
     assert.deepEqual(body.appointment,{mode:'custom',startTime:'17:35',location:'Synthetic track'})
     if(flow.expectedOwn){
      assert.match(body.workout.groups[0].name,/Eigene Pace/)
      assert.equal(body.workout.groups[0].steps[0].paceSecondsPerKm,330)
      assert.equal(body.workout.groups[0].steps[1].paceSecondsPerKm,360)
     }else{
      assert.equal(body.workout.groups[0].name,'Tiger')
      assert.match(body.workout.groups[0].steps[0].notes,/^L1: 0:59/)
     }
     assert.ok(!flow.plan,'fixture receives one explicit private plan')
     flow.plan={id:'00000000-0000-4000-8000-000000000033',training_date:body.date,title:body.workout.title+' · '+body.workout.groups[0].name,state:'draft',session_type:'event',sport:'running',revision:1,archive_workout_id:null,archive_group:body.baseGroup,archive_snapshot:{schemaVersion:1,title:body.workout.title,group:body.workout.groups[0],warmup:body.workout.warmup,cooldown:body.workout.cooldown,trainingAppointment:body.appointment,libraryOrigin:{kind:'source',id:body.templateId,hash:body.sourceHash,baseGroup:body.baseGroup,sourceKind:'orc_reference'}},garmin_workout_id:null,notes:'Fixture',intervals_event_id:null,intervals_published_revision:null,intervals_sync_status:'not_published',intervals_export_version:null}
     return send(200,{saved:true,created:true,id:flow.plan.id,archiveChanged:false})
    }
   }
   if(name==='garmin-training-history'&&req.method()==='GET'&&u.searchParams.has('month')){const month=u.searchParams.get('month');if(flow.monthUnavailable)return send(503,{error:'Fixture history unavailable'});if(flow.archiveFixture){if(flow.archiveFixture.fail===month)return send(503,{error:'Synthetic missing month'});return send(200,{month,today:flow.snapshot.today,activities:flow.archiveFixture.rows[month]||[],manual:[],revisions:[]})}return send(200,{month,today:flow.snapshot.today,activities:flow.snapshot.boards.flatMap(b=>b.activities||[]),manual:flow.snapshot.boards.flatMap(b=>b.manual||[]),revisions:[]})}
   if(name==='garmin-training-history'&&req.method()==='GET')return send(200,{rhythm:flow.snapshot.life.trainingRhythm})
   if(name==='garmin-training-history'&&req.method()==='POST'&&body?.snapshot&&body?.requestId){
    // Automatic immutable evidence archiving is not a training-plan mutation.
    flow.archivePosts=(flow.archivePosts||0)+1
    assert.ok(Array.isArray(body.snapshot.entries))
    assert.ok(body.snapshot.weekStart)
    return send(200,{revision:{id:body.requestId,week_start:body.snapshot.weekStart,created_at:flow.snapshot.today+'T11:00:00Z',snapshot:body.snapshot}})
   }
   if(name==='garmin-coach-archive'&&req.method()==='GET'){if(flow.p16SnapshotUnavailable)return send(503,{error:'Synthetic shared snapshot unavailable'});flow.snapshotReads=(flow.snapshotReads||0)+1;const fuel=flow.actualFuelFixture,activity=flow.sessionFixture?.activity;const tolerances=['good','watch','bad'].filter(t=>fuel?.entries.some(e=>e.tolerance===t));const recentFuelEvidence=activity&&tolerances.length?{activityId:activity.id,date:activity.date.slice(0,10),tolerances}:null;return send(200,{...flow.snapshot,recentFuelEvidence,life:{...flow.snapshot.life,flexibleWeeks:flow.snapshot.life.flexibleWeeks??[]},plans:{entries:flow.plan?[flow.plan]:[]}})}
   if(name==='garmin-cross-training'&&req.method()==='GET'&&flow.crossTraining)return send(200,flow.crossTraining)
   if(name==='garmin-cross-training'&&req.method()==='POST'&&flow.crossTraining){
    flow.writes.push('cross-player-completion');flow.lastCrossTrainingBody=body
    assert.equal(body.action,'log');assert.equal(body.recordingSource,'movement_player');assert.equal(body.rpe,6)
    assert.ok(Array.isArray(body.exercisePerformance)&&body.exercisePerformance.length>0)
    assert.ok(body.exercisePerformance.every(x=>x.weightKg===8&&(Number.isInteger(x.reps)||Number.isInteger(x.seconds))))
    const session={id:'p125-player',session_date:body.date,kind:body.kind,duration_minutes:body.durationMinutes,
     rowing_distance_m:null,rpe:body.rpe,exercise_ids:body.exerciseIds,note:body.note,created_at:body.date+'T20:00:00Z',
     exercise_performance:body.exercisePerformance,recording_source:'movement_player',garmin_activity_id:null}
    flow.crossTraining.manual=[session,...(flow.crossTraining.manual||[])]
    if(flow.weekBoard)flow.weekBoard.manual=[session,...(flow.weekBoard.manual||[])]
    return send(200,{saved:true,session,garminChanged:false,intervalsChanged:false})
   }
   if(name==='garmin-week-board'&&req.method()==='GET'){
    const fixture=flow.weekBoard||{}
    return send(200,{start:u.searchParams.get('start'),endExclusive:coachAddDays(u.searchParams.get('start'),7),
     activities:fixture.activities||[],manual:fixture.manual||[],health:fixture.health||[]})
   }
   if(name==='garmin-weekly-options'&&req.method()==='GET')return send(200,flow.snapshot.options)
   if(name==='garmin-training-plan'&&req.method()==='GET')return send(200,{entries:flow.plan?[flow.plan]:[],...(flow.completionFixture?{historyFrom:coachAddDays(flow.snapshot.today,-45)}:{})})
   if(name==='garmin-intervals'&&req.method()==='GET')return send(200,{configured:true,eligiblePlanIds:flow.plan?[flow.plan.id]:[],publications:flow.plan?[flow.plan]:[]})
   if(name==='garmin-training-plan'&&body?.action==='create_coach_workout'){
    flow.writes.push('create')
    assert.equal(flow.plan,null,'one draft only')
    assert.ok(coachWorkoutAllowed(flow.snapshot.life.context,body.kind,body.date))
    const snap=buildCoachStructuredSnapshot(body)
    assert.ok(snap,'real server snapshot builder accepts UI payload')
    flow.plan={id:'00000000-0000-4000-8000-000000000005',training_date:body.date,title:body.title,state:'draft',session_type:'event',sport:'running',revision:1,archive_snapshot:snap,garmin_workout_id:null,notes:'Fixture',intervals_event_id:null,intervals_published_revision:null,intervals_sync_status:'not_published',intervals_export_version:null}
    return send(201,{saved:true,id:flow.plan.id,state:'draft',revision:1})
   }
   if(name==='garmin-training-plan'&&body?.action==='move'){
    flow.writes.push('move')
    assert.equal(body.id,flow.plan?.id)
    assert.equal(body.revision,flow.plan?.revision)
    assert.equal(flow.plan?.intervals_sync_status,'not_published')
    assert.notEqual(body.date,flow.plan.training_date)
    flow.plan={...flow.plan,training_date:body.date,state:'draft',revision:flow.plan.revision+1,approved_at:null}
    return send(200,{saved:true,id:flow.plan.id,state:'draft',revision:flow.plan.revision,training_date:flow.plan.training_date})
   }
   if(name==='garmin-training-plan'&&body?.action==='approve'){
    flow.writes.push('approve')
    assert.equal(flow.plan?.state,'draft')
    assert.equal(body.id,flow.plan.id)
    assert.equal(body.revision,flow.plan.revision)
    flow.plan={...flow.plan,state:'pending',revision:flow.plan.revision+1,approved_at:'2026-11-17T12:00:00Z'}
    return send(200,{saved:true,id:flow.plan.id,state:'pending',revision:flow.plan.revision})
   }
   if(name==='garmin-intervals'&&body?.action==='publish'){
    flow.writes.push('publish')
    assert.equal(flow.plan?.state,'pending')
    assert.equal(body.planId,flow.plan.id)
    const event=buildIntervalsEvent(flow.plan)
    const workout=buildIntervalsWorkout(flow.plan.archive_snapshot,flow.plan.title)
    const remote={...event,id:12345,moving_time:workout.steps.reduce((n,s)=>n+s.durationSeconds,0),distance:0,workout_doc:{steps:workout.steps.map(s=>({duration:s.durationSeconds,until_lap_press:false}))}}
    assert.equal(validateStoredIntervalsWorkout(remote,flow.plan.archive_snapshot,event).ok,true)
    flow.plan={...flow.plan,intervals_event_id:remote.id,intervals_published_revision:flow.plan.revision,intervals_sync_status:'confirmed',intervals_export_version:2}
    // Legacy already-published reply omits the ID; a lost response must be
    // reconciled from the owner read rather than requiring another write.
    return send(200,{published:true,alreadyPublished:true,intervalsConfirmed:true,garminConfirmed:false})
   }
   if(req.method()==='POST'){flow.writes.push('unexpected:'+name+':'+body?.action);return send(409,{error:'Unexpected fixture write'})}
  }
  if(u.pathname==='/functions/v1/read-garmin-session'&&req.method()==='GET'&&!u.searchParams.has('id'))return send(200,{source:'fixture',activities})
  if(u.pathname==='/functions/v1/garmin-training-plan'&&req.method()==='GET')return send(200,{entries:[]})
  return send(503,{error:'Fixture intentionally unavailable'})
 })
 await ctx.addInitScript(({storageKey,session,prefix,primaryStorageKey,secondary,mode,origin})=>{
  // Playwright init scripts also execute in child frames. Never seed even
  // synthetic credentials into external documents or opaque error origins.
  if(window.top!==window||location.origin!==origin)return
  if(secondary){
   // A valid primary session must never authorize the other project.
   localStorage.setItem(primaryStorageKey,JSON.stringify(session))
   sessionStorage.setItem('garmin-ai:last-page:v1','race')
  }
  if(mode!=='anonymous'){
   if(secondary&&mode!=='onboarding')localStorage.setItem(prefix+'garmin-ai-onboarding-v1:'+session.user.id,'done')
   localStorage.setItem(storageKey,JSON.stringify(session))
   sessionStorage.setItem(prefix+'garmin-ai:last-page:v1','training')
  }
 },{storageKey,session,prefix,primaryStorageKey,secondary,mode,origin})
 const page=await ctx.newPage()
 const errors=[]
 page.on('pageerror',err=>errors.push(err.message))
 if(flow)await page.clock.setFixedTime(new Date(flow.snapshot.today+'T11:00:00Z'))
 await page.goto(url,{waitUntil:'domcontentloaded'})
 return {ctx,page,errors}
}
try{
 if(secondary){
  const setup=await context('onboarding',390,844)
  await setup.page.getByRole('heading',{name:'Willkommen bei GARMIN_AI.'}).waitFor()
  assert.equal(await setup.page.locator('.app').count(),0)
  await setup.page.getByRole('button',{name:'Weiter / später ergänzen'}).click()
  await setup.page.getByRole('heading',{name:'Trainings auf deine Uhr übertragen'}).waitFor()
  await setup.page.getByRole('button',{name:'Weiter / später ergänzen'}).click()
  await setup.page.getByRole('heading',{name:'Welche Sportarten möchtest du machen?'}).waitFor()
  await setup.page.getByRole('checkbox',{name:'Laufen',exact:true}).check()
  await setup.page.getByRole('button',{name:'Weiter / später ergänzen'}).click()
  await setup.page.getByRole('heading',{name:'Wann möchtest du trainieren?'}).waitFor()
  await setup.page.getByLabel('Trainingstage pro Woche').selectOption('3')
  await setup.page.getByLabel('Zeit pro Einheit').selectOption('30')
  await setup.page.getByRole('button',{name:'Weiter / später ergänzen'}).click()
  await setup.page.getByRole('heading',{name:'Was möchtest du erreichen?'}).waitFor()
  await setup.page.getByRole('radio',{name:'Allgemeine Fitness'}).check()
  await setup.page.getByRole('radio',{name:'Einsteigerin / Einsteiger'}).check()
  await setup.page.getByRole('button',{name:'Weiter / später ergänzen'}).click()
  await setup.page.getByRole('heading',{name:'Women\'s Health – freiwillig'}).waitFor()
  assert.equal(await setup.page.getByRole('checkbox',{name:/Ich möchte die Zyklusabfrage/}).isChecked(),false)
  await setup.page.getByRole('button',{name:'Weiter / später ergänzen'}).click()
  await setup.page.getByRole('button',{name:'Profil speichern & Dashboard'}).click()
  await setup.page.locator('.footmobile').waitFor()
  assert.equal(await setup.page.evaluate(key=>localStorage.getItem(key),prefix+'garmin-ai-onboarding-v1:'+uid),'done')
  assert.equal(await setup.page.evaluate(key=>localStorage.getItem(key),'garmin-ai-onboarding-v1:'+uid),null)
  assert.deepEqual(setup.errors,[])
  await setup.ctx.close()
 }
 const anon=await context('anonymous',390,844)
 await anon.page.getByRole('button',{name:'Login-Link senden'}).waitFor()
 assert.equal(await anon.page.locator('.app').count(),0,'anonymous must not mount private app')
 assert.deepEqual(anon.errors,[])
 await anon.ctx.close()
 const denied=await context('denied',390,844)
 await denied.page.getByText('Dieses Konto ist nicht für den privaten GARMIN_AI-Bereich freigegeben.').waitFor()
 assert.equal(await denied.page.locator('.app').count(),0,'denied must not mount private app')
 assert.deepEqual(denied.errors,[])
 await denied.ctx.close()
 for(const [width,height] of [[320,740],[390,844],[820,1180],[1440,900]]){
  const {ctx,page,errors}=await context('owner',width,height)
  const nav=page.locator(width<=1024?'.footmobile':'.sidebar .nav')
  await nav.waitFor()
  assert.equal(await nav.getByRole('button').count(),7)
  const names=await nav.getByRole('button').allTextContents()
  assert.deepEqual(names.map(n=>n.trim()),['Coach','Health','Goals','Kalender','Analyse','Workouts','Mehr'])
  assert.equal(await nav.getByRole('button').evaluateAll(nodes=>new Set(nodes.map(n=>n.querySelector('svg')?.innerHTML)).size),7,'seven meaningful distinct navigation symbols')
  const version=page.locator('.topbar .app-version')
  await version.waitFor({state:'visible'})
  assert.equal((await version.innerText()).replace(/\s/g,''),'v'+expectedVersion+'·'+expectedBuild.slice(0,7))
  assert.equal(await version.getAttribute('title'),'GARMIN_AI v'+expectedVersion+' · Build '+expectedBuild+' · '+(secondary?'Athlet 2':'Athlet 1'))
  const versionRect=await version.boundingBox()
  assert.ok(versionRect&&versionRect.x>=0&&versionRect.x+versionRect.width<=width+1,'release stamp fits '+width)
  for(const button of await nav.getByRole('button').all()){
   assert.ok(await button.isVisible(),'visible navigation button')
   const rect=await button.boundingBox()
   assert.ok(rect&&rect.height>=44&&rect.x>=-1&&rect.x+rect.width<=width+1,'reachable navigation at '+width)
  }
  const labelsFit=await nav.locator('button span').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().width<=el.parentElement.getBoundingClientRect().width+1))
  assert.ok(labelsFit,'navigation labels fit without breaking at '+width)
  await nav.getByRole('button',{name:'Health',exact:true}).click()
  await page.getByRole('heading',{name:'Health',exact:true}).waitFor()
  assert.equal(await nav.getByRole('button',{name:'Health',exact:true}).getAttribute('aria-current'),'page')
  assert.equal(await nav.locator('[aria-current="page"]').count(),1)
  assert.equal(await page.locator('.workspace-back:visible').count(),0,'Health is a main destination, not a subpage')
  await nav.getByRole('button',{name:'Analyse',exact:true}).click()
  const picker=page.locator('.lsa-picker select')
  await picker.locator('option[value="fixture-b"]').waitFor({state:'attached'})
  await picker.selectOption('fixture-b')
  await page.locator('.lsa-head').getByRole('button',{name:'Aktualisieren'}).click()
  await page.waitForFunction(()=>document.querySelector('.lsa-picker select')?.value==='fixture-b')
  await page.getByRole('button',{name:'Historie Wochen, Monate & Jahre'}).click()
  await page.getByRole('heading',{name:'Meine Trainingshistorie'}).waitFor()
  assert.equal(await page.locator('.lsa-picker').count(),0)
  if(width===390){
   const initialUrl=page.url()
   await page.goBack()
   await picker.waitFor()
   await page.waitForFunction(()=>document.querySelector('.lsa-picker select')?.value==='fixture-b')
   await page.goForward()
   await page.getByRole('heading',{name:'Meine Trainingshistorie'}).waitFor()
   await page.reload()
   await page.getByRole('heading',{name:'Meine Trainingshistorie'}).waitFor()
   assert.equal(page.url(),initialUrl,'owner-scoped browser history contains no private URL data')
   await page.goBack()
   await picker.waitFor()
   await page.waitForFunction(()=>document.querySelector('.lsa-picker select')?.value==='fixture-b')
   await page.goForward()
   await page.getByRole('heading',{name:'Meine Trainingshistorie'}).waitFor()
  }
  await page.getByRole('button',{name:'Entwicklung Fortschritt & Trends'}).click()
  await page.getByRole('heading',{name:'Meine Entwicklung'}).waitFor()
  assert.equal(await page.locator('#training-history').count(),0)
  await page.getByRole('button',{name:'Einzelanalyse Lauf & Coach-Fazit'}).click()
  await picker.waitFor()
  await page.waitForFunction(()=>document.querySelector('.lsa-picker select')?.value==='fixture-b')
  await nav.getByRole('button',{name:'Mehr',exact:true}).click()
  await page.getByRole('button',{name:/Equipment/}).click()
  await page.getByRole('button',{name:'Zurück zu Mehr'}).click()
  const morePage=page.locator('.page.active')
  assert.equal(await morePage.getByRole('button',{name:/Stabi Studio|Health|Race Prep/}).count(),0,'no duplicate or misplaced destinations in More')
  await nav.getByRole('button',{name:'Workouts',exact:true}).click()
  await page.getByRole('button',{name:'Stabi & Mobility',exact:true}).click()
  const focusGrid=page.getByRole('group',{name:'Trainingsschwerpunkt auswählen'})
  await focusGrid.waitFor()
  assert.equal(await focusGrid.getByRole('button').count(),4)
  assert.equal(await focusGrid.getByRole('button',{name:/Kombiniert/}).getAttribute('aria-pressed'),'true')
  assert.equal(await page.locator('.ss-library .ss-exercise').count(),0,'exercise library is collapsed by default')
  assert.equal(await page.getByRole('button',{name:'Übungen anzeigen'}).getAttribute('aria-expanded'),'false')
  assert.equal(await page.getByRole('heading',{name:'Einheit dokumentieren'}).count(),0,'redundant manual completion form removed')
  await focusGrid.getByRole('button',{name:/Mobility/}).click()
  await page.locator('.ms-session').getByRole('heading',{name:'Mobility',exact:true}).waitFor()
  await page.getByRole('button',{name:'30-Minuten-Einheit starten'}).click()
  await page.locator('.ss-player .ss-player-art img').waitFor()
  await page.locator('.ss-player').getByRole('button',{name:'Schließen',exact:true}).click()
  await focusGrid.getByRole('button',{name:/Kettlebell/}).click()
  assert.equal(await page.getByRole('button',{name:'Übungen einklappen'}).getAttribute('aria-expanded'),'true')
  const kbCards=page.locator('.ss-library .ss-exercise')
  assert.equal(await kbCards.count(),11,'eleven distinct one-kettlebell exercises')
  const approvedKettlebell=new Set(['Goblet Squat','Kettlebell Deadlift','Kettlebell Swing',
   'Single Leg Romanian Deadlift','Suitcase Carry','Reverse Lunge','Split Squat',
   'Single Arm Row','Kettlebell Halo','Half Kneeling Press','Around the World'])
  const pendingKettlebell=new Set()
  let approvedCount=0,pendingCount=0
  if(visualDir&&width===390)await visual(page,'p122-kettlebell-library')
  for(const card of await kbCards.all()){
   const name=await card.locator('h3').innerText()
   await card.scrollIntoViewIfNeeded()
   if(approvedKettlebell.has(name)){
    approvedCount++
    assert.equal(await card.locator('.ec-missing').count(),0,'approved premium card is present '+name)
    await card.locator('img').evaluate(async img=>{await img.decode();if(!img.naturalWidth)throw Error('missing comic')})
   }else{
    assert.ok(pendingKettlebell.has(name),'only explicitly pending Kettlebell cards may lack art: '+name)
    pendingCount++
    assert.equal(await card.locator('img').count(),0,'pending card has no legacy image '+name)
    await card.locator('.ec-missing').getByText('Illustration noch nicht verfügbar.',{exact:false}).waitFor()
   }
   await card.getByRole('button',{name:'Anleitung öffnen'}).click()
   const guide=page.getByRole('dialog',{name:'Anleitung '+name})
   await guide.waitFor()
   if(approvedKettlebell.has(name)){
    await guide.locator('img').evaluate(async img=>{await img.decode();if(!img.naturalWidth)throw Error('missing detailed comic')})
   }else{
    assert.equal(await guide.locator('img').count(),0,'pending guide has no legacy image '+name)
    await guide.locator('.ec-missing').getByText('Illustration noch nicht verfügbar.',{exact:false}).waitFor()
   }
   assert.ok((await guide.locator('.ss-detail-meta').innerText()).includes('Kettlebell'))
   assert.ok((await guide.locator('.ss-detail-meta').innerText()).includes('×'))
   assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'detail fits '+name+' '+width)
   if(visualDir&&name==='Goblet Squat'&&width===390)await visual(page,'p122-goblet-detail')
   await guide.getByRole('button',{name:'Schließen',exact:true}).click()
  }
  assert.equal(approvedCount,11,'eleven approved premium Kettlebell cards render')
  assert.equal(pendingCount,0,'no pending Kettlebell card remains')
  assert.equal(await page.getByRole('button',{name:'30-Minuten-Einheit starten'}).count(),0)
  assert.equal(await page.getByRole('button',{name:'Absolvierte Einheit speichern'}).count(),0)
  await focusGrid.getByRole('button',{name:/Stabi/}).click()
  await page.locator('.ms-session').getByRole('heading',{name:'Stabi',exact:true}).waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'studio fits at '+width)
  await focusGrid.getByRole('button',{name:/Kombiniert/}).click()
  await nav.getByRole('button',{name:'Mehr',exact:true}).click()
  await page.getByRole('button',{name:/Equipment/}).waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'no full-page horizontal overflow at '+width)
  if(secondary){
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('garmin-ai:last-page:v1')),'race','primary navigation is untouched')
   assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),prefix+'garmin-ai:last-page:v1'),'more','secondary navigation stays in its own namespace')
  }
  if(width===390){
   const before=await page.evaluate(()=>window.history.state.garminAiNavigation.scope)
   await page.evaluate(()=>{
    const foreign={...window.history.state,garminAiNavigation:{...window.history.state.garminAiNavigation,scope:crypto.randomUUID(),route:{page:'training',view:'session',activityId:'foreign-fixture'}}}
    window.history.pushState(foreign,'');window.dispatchEvent(new PopStateEvent('popstate',{state:foreign}))
   })
   await nav.getByRole('button',{name:'Coach',exact:true}).waitFor()
   await page.waitForFunction(()=>document.querySelector('.footmobile [aria-current=page]')?.textContent?.trim()==='Coach')
   assert.equal(await page.locator('.lsa-picker').count(),0,'foreign history cannot mount an activity')
   assert.equal(await page.evaluate(()=>window.history.state.garminAiNavigation.scope),before,'invalid history reset to the verified owner scope')
   await nav.getByRole('button',{name:'Mehr',exact:true}).click()
   await page.getByRole('button',{name:/Einstellungen/}).click()
   await chooseSettings(page,'Konto')
   await page.getByRole('button',{name:'Abmelden',exact:true}).click()
   await page.getByRole('button',{name:'Login-Link senden'}).waitFor()
   assert.equal(await page.locator('.app').count(),0,'logout unmounts the verified workspace')
   assert.equal(await page.evaluate(()=>Object.hasOwn(window.history.state||{},'garminAiNavigation')),false,'current owner history is invalidated on logout')
   assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),prefix+'garmin-ai:navigation-scope:v1'),null)
   await page.goBack()
   assert.equal(await page.locator('.app').count(),0,'old browser history cannot reveal a signed-out workspace')
   if(secondary)assert.equal(await page.evaluate(()=>sessionStorage.getItem('garmin-ai:last-page:v1')),'race','secondary logout does not erase primary page state')
  }
  assert.deepEqual(errors,[],'no uncaught browser errors at '+width)
  await ctx.close()
 }

 // P12.3 positive equipment path: no production request leaves this isolated browser.
 {
  const equipmentFixture={available:['bodyweight','kettlebell'],treadmillMaxInclinePct:null,kettlebellWeightsKg:[8,12],kettlebellCount:1,kettlebellExperience:'beginner',kettlebellSwingConfirmed:true}
  const smart=await context('owner',390,844,null,1,equipmentFixture)
  const page=smart.page
  await page.locator('.footmobile').getByRole('button',{name:'Workouts',exact:true}).click()
  await page.getByRole('button',{name:'Stabi & Mobility',exact:true}).click()
  const focusGrid=page.getByRole('group',{name:'Trainingsschwerpunkt auswählen'})
  await focusGrid.getByRole('button',{name:/Kettlebell/}).click()
  await page.getByRole('button',{name:'15 Min.',exact:true}).click()
  await page.getByRole('button',{name:'15-Minuten-Einheit starten',exact:true}).waitFor()
  assert.match(await page.locator('.ms-load-note').innerText(),/8 \/ 12 kg/)
  assert.equal(await page.locator('.ms-plan-preview').getByRole('button',{name:/Kettlebell Swing/}).count(),0,'beginner profile never receives Swing automatically')
  await focusGrid.getByRole('button',{name:/Kombiniert/}).click()
  assert.equal(await page.getByRole('button',{name:'Ohne Kettlebell',exact:true}).getAttribute('aria-pressed'),'true')
  const withKb=page.getByRole('button',{name:'Mit Kettlebell',exact:true})
  assert.equal(await withKb.isEnabled(),true)
  await withKb.click()
  assert.equal(await withKb.getAttribute('aria-pressed'),'true')
  await page.locator('.ms-load-note').waitFor()
  await page.getByRole('button',{name:'45 Min.',exact:true}).click()
  await page.getByRole('button',{name:'45-Minuten-Einheit starten',exact:true}).waitFor()
  if(visualDir)await visual(page,'p123-smart-movement')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P12.3 smart planner fits mobile')
  assert.deepEqual(smart.errors,[],'P12.3 smart planner has no browser errors')
  await smart.ctx.close()
 }

// P12.5: completion remains inside the existing Player; actuals are explicit and isolated.
 {
  const equipmentFixture={available:['bodyweight','kettlebell'],treadmillMaxInclinePct:null,kettlebellWeightsKg:[8,12],kettlebellCount:1,kettlebellExperience:'experienced',kettlebellSwingConfirmed:true}
  const today='2026-12-04',start='2026-11-30'
  const snapshot={today,health:{metrics:[],training:{runKm7:0,previousRunKm7:0,truncated:false,historyStatus:'complete'}},
   boards:[{start,activities:[],manual:[]}],options:{options:[],choices:[]},plans:{entries:[]},goal:{goal:null},
   life:{context:{illness_state:'well',blocked_periods:[],run_reviews:[],day_decisions:[],race_recovery_checks:[],post_workout_feedback:[]},runs:[],trainingRhythm:{rowing:{days:[],minutes:30},strength:{days:[],minutes:30}}}}
  for(const [width,height] of [[390,844],[1440,1000]]){
   const flow={snapshot,plan:null,writes:[],weekBoard:{activities:[],manual:[],health:[]},
    crossTraining:{manual:[],garmin:[],source:'fixture',automaticTrainingChanges:false}}
   const view=await context('owner',width,height,flow,1,equipmentFixture)
   const page=view.page,nav=width>1366?page.locator('.sidebar .nav'):page.locator('.footmobile')
   await nav.getByRole('button',{name:'Workouts',exact:true}).click()
   await page.getByRole('heading',{name:'Deine Workouts.'}).waitFor()
   await page.getByRole('button',{name:'Stabi & Mobility',exact:true}).click()
   const focus=page.getByRole('group',{name:'Trainingsschwerpunkt auswählen'})
   await focus.getByRole('button',{name:/Kettlebell/}).click()
   const minutes=width===390?30:15
   await page.getByRole('button',{name:minutes+' Min.',exact:true}).click()
   await page.getByRole('button',{name:minutes+'-Minuten-Einheit starten',exact:true}).waitFor()
   const strengthPreview=page.locator('.ms-plan-preview .ms-plan-section').nth(1).locator('.ms-plan-exercises button span')
   const expectedStrength=await strengthPreview.allTextContents()
   assert.equal(expectedStrength.length,minutes===30?8:4,'weighted preview contains all planned movement slots')
   assert.equal(expectedStrength[0],'Goblet Squat')
   await page.getByRole('button',{name:minutes+'-Minuten-Einheit starten',exact:true}).click()
   if(minutes===30){
    // Reproduce a live profile refresh failure after starting a weighted preview.
    flow.failEquipmentReload=true
    const failed=page.waitForResponse(response=>response.url().includes('/functions/v1/garmin-equipment-profile')&&response.status()===503)
    await page.evaluate(()=>window.dispatchEvent(new Event('garmin-ai-equipment-changed')))
    await failed
    await page.locator('.ms-equipment-state').getByText('Ausrüstung fehlt',{exact:true}).waitFor({state:'attached'})
    assert.deepEqual(await strengthPreview.allTextContents(),expectedStrength,'running preview cannot change on profile refresh failure')
   }
   const observed=new Map()
   const dialog=page.locator('.ss-player')
   for(let guard=0;guard<160;guard++){
    if(await page.getByText('EINHEIT GESCHAFFT',{exact:true}).count())break
    if(await dialog.locator('.ss-kicker').textContent()==='WORKOUT PLAYER / KRAFT & STABILITÄT'&&
      (await dialog.getAttribute('class')).includes('ms-phase-work')){
     const match=(await dialog.locator('p').first().innerText()).match(/Schritt (\d+) von (\d+)/)
     assert.ok(match,'weighted player shows exact step')
     assert.equal(Number(match[2]),minutes)
     const step=Number(match[1]),name=await dialog.locator('h2').innerText()
     if(!observed.has(step)){
      observed.set(step,name)
      assert.ok(await dialog.locator('.ms-player-load').count(),'weighted exercise displays confirmed load guide')
      const comic=dialog.locator('.ss-player-art img')
      assert.equal(await comic.count(),1,'weighted exercise has the actual premium guide')
      assert.ok((await comic.getAttribute('alt')).includes('Original-Übungscomic für '+name),'comic matches current weighted exercise')
      if(minutes===30&&observed.size===1&&visualDir){
       const initial=page.viewportSize()
       try{
        for(const size of [{width:320,height:844},{width:390,height:844},{width:820,height:1000},{width:1440,height:1000}]){
         await page.setViewportSize(size)
         await comic.evaluate(img=>img.decode())
         assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'weighted player fits '+size.width)
         await page.screenshot({path:join(visualDir,secondary?'secondary':'primary','hotfix-kettlebell-player-'+size.width+'.png'),animations:'disabled'})
        }
       }finally{await page.setViewportSize(initial)}
      }
     }
    }
    const next=dialog.locator('.ss-player-actions').getByRole('button',{name:'Nächster Abschnitt',exact:true})
    if(await next.count())await next.click()
    else await page.waitForTimeout(20)
   }
   await page.getByText('Ist-Daten speichern',{exact:true}).waitFor()
   assert.deepEqual([...observed.values()],Array.from({length:3},()=>expectedStrength).flat(),'all three weighted rounds exactly match the started preview')
   assert.equal(flow.writes.length,0,'no write before explicit user completion')
   const rows=page.locator('.ms-completion-row')
   assert.ok(await rows.count()>0,'weighted Player shows actual rows')
   for(const row of await rows.all()){
    await row.locator('select').selectOption('8')
    await row.locator('input').fill('10')
   }
   await page.getByRole('group',{name:'Empfundene Anstrengung RPE'}).getByRole('button',{name:'6',exact:true}).click()
   if(visualDir)await page.screenshot({path:join(visualDir,secondary?'secondary':'primary','p125-player-completion-'+width+'.png'),fullPage:true,animations:'disabled'})
   await page.getByRole('button',{name:'Einheit & Ist-Daten speichern',exact:true}).click()
   await page.getByText('Gespeichert. Kalender und Coach verwenden diese Ist-Daten.',{exact:false}).waitFor()
   assert.deepEqual(flow.writes,['cross-player-completion'])
   assert.equal(flow.lastCrossTrainingBody.rpe,6)
   assert.equal(flow.lastCrossTrainingBody.durationMinutes,minutes)
   assert.equal(flow.lastCrossTrainingBody.exercisePerformance.length,new Set(expectedStrength).size,'completion preserves all actually planned weighted exercise identities')
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P12.5 completion fits '+width)
   assert.deepEqual(view.errors,[],'P12.5 completion has no browser errors at '+width)
   await page.getByRole('button',{name:'Fertig',exact:true}).click()
   if(minutes===30)await page.getByRole('heading',{name:'Kettlebell-Mix noch gesperrt'}).waitFor()
   await nav.getByRole('button',{name:'Kalender',exact:true}).click()
   const card=page.locator('.hwb-card.is-manual').filter({hasText:'Kettlebell'})
   await card.waitFor()
   assert.match(await card.innerText(),/PLAYER/)
   assert.match(await card.innerText(),/RPE 6\/10/)
   assert.match(await card.innerText(),/Ist: .*8 kg/)
   await view.ctx.close()
  }
 }

// P12.4: rendered Coach + Calendar acceptance for a recorded moderate Kettlebell preload.
 // All requests remain isolated fixtures; no training-plan or production write leaves the browser.
 {
  const p124Today='2026-11-27',p124Start='2026-11-23'
  const p124Manual={id:'p124-kb',session_date:'2026-11-26',kind:'strength',duration_minutes:30,
   rowing_distance_m:null,rpe:6,exercise_ids:['goblet-squat'],note:'',created_at:'2026-11-26T19:00:00Z'}
  const p124Metrics=Array.from({length:30},(_,i)=>({metric_date:coachAddDays(p124Today,i-29),hrv_ms:51,
   resting_heart_rate:43,sleep_seconds:8*3600,stress_avg:22,body_battery_max:86}))
  const p124Snapshot={today:p124Today,
   health:{metrics:p124Metrics,longRecoveryMetrics:p124Metrics,training:{runKm7:40,previousRunKm7:40,truncated:false,historyStatus:'complete'}},
   boards:[{start:p124Start,activities:[],manual:[p124Manual]}],options:{options:[],choices:[]},plans:{entries:[]},
   goal:{goal:{race_date:'2027-04-25',race_name:'Synthetic goal',distance_km:42.195}},
   life:{context:{illness_state:'well',return_started_on:null,blocked_periods:[],run_reviews:[],day_decisions:[],race_recovery_checks:[],post_workout_feedback:[]},
    runs:[],trainingRhythm:{rowing:{days:[],minutes:30},strength:{days:[],minutes:30}}}}
  const p124Flow={snapshot:p124Snapshot,plan:null,writes:[],
   weekBoard:{activities:[],manual:[p124Manual],health:[]},
   crossTraining:{manual:[p124Manual],garmin:[],source:'fixture',automaticTrainingChanges:false}}
  const canonical=buildSevenDayCoach({today:p124Today,health:p124Snapshot.health,boards:p124Snapshot.boards,
   options:p124Snapshot.options,plans:p124Snapshot.plans,goal:p124Snapshot.goal,life:p124Snapshot.life})
  assert.equal(canonical.days[0].complementaryLoad?.profile,'kettlebell')
  assert.equal(canonical.days[0].complementaryLoad?.intensity,'moderate')
  assert.equal(canonical.days[0].complementaryLoad?.blocksQuality,false)
  for(const [width,height] of [[390,844],[1440,1000]]){
   const view=await context('owner',width,height,p124Flow)
   const page=view.page
   const nav=width>1366?page.locator('.sidebar .nav'):page.locator('.footmobile')
   await nav.getByRole('button',{name:'Coach',exact:true}).click()
   const preload=page.locator('.co-load-context').filter({hasText:'MUSKULÄRE VORBELASTUNG'})
   await preload.waitFor()
   assert.match(await preload.innerText(),/Kettlebell · 30 Min\. · RPE 6\/10 · muskulär moderat/)
   assert.match(await preload.innerText(),/Keine automatische Sperre/i)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P12.4 Coach fits '+width)
   if(visualDir)await page.screenshot({path:join(visualDir,secondary?'secondary':'primary','p124-coach-load-'+width+'.png'),fullPage:true,animations:'disabled'})
   await nav.getByRole('button',{name:'Kalender',exact:true}).click()
   const manualCard=page.locator('.hwb-card.is-manual').filter({hasText:'Kettlebell'})
   await manualCard.waitFor()
   assert.match(await manualCard.innerText(),/RPE 6\/10 · moderat/)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P12.4 Calendar fits '+width)
   if(visualDir)await page.screenshot({path:join(visualDir,secondary?'secondary':'primary','p124-calendar-load-'+width+'.png'),fullPage:true,animations:'disabled'})
   assert.deepEqual(p124Flow.writes,[],'P12.4 visual acceptance performs no training write')
   assert.deepEqual(view.errors,[],'P12.4 has no browser errors at '+width)
   await view.ctx.close()
  }
 }

// Full browser path against isolated, stateful transport fixtures. The actual
// planner, server workout constructor, serializer and matcher are exercised.
 const today='2026-11-17',start='2026-11-16'
 const rhythm={rowing:{days:[],minutes:30},strength:{days:[],minutes:30}}
 const snapshot={today,health:{metrics:Array.from({length:18},(_,i)=>({metric_date:coachAddDays(today,i-17),hrv_ms:51,resting_heart_rate:43,sleep_seconds:8*3600})),training:{runKm7:42,previousRunKm7:39,truncated:false,historyStatus:'complete'}},boards:[{start,activities:[],manual:[]}],options:{options:[],choices:[]},plans:{entries:[]},goal:{goal:{race_date:coachAddDays(today,4),race_name:'Synthetic race',distance_km:50}},life:{context:{illness_state:'well',return_started_on:null,blocked_periods:[],run_reviews:[]},runs:[],trainingRhythm:rhythm}}
 // Exercise the morning panel with real-shaped but entirely synthetic measured rows.
 snapshot.health.metrics=snapshot.health.metrics.map(r=>({...r,stress_avg:24,body_battery_max:87}))
 snapshot.health.longRecoveryMetrics=snapshot.health.metrics.map(r=>({...r,sleepDetail:{score:81,deepSeconds:3600,lightSeconds:18000,remSeconds:7200,awakeSeconds:600,sleepStress:20},healthSources:{sleep_score:{source:'garmin',measurementDate:r.metric_date,importedAt:r.metric_date+'T06:00:00Z'}}}))
 // Source-aware fallback: Garmin down, independent Intervals morning values
 // complete, Garmin-only previous-day indicators unavailable. Pure fixtures.
 const fallbackSnapshot=structuredClone(snapshot)
 const prior=coachAddDays(today,-1)
 fallbackSnapshot.health.training.intervalsModel={source:'Intervals.icu',asOf:prior,ctl:40,atl:50,form:-10,fresh:true,baseline:45,sampleCount:10,elevated:false}
 const source={source:'intervals',measurementDate:today,importedAt:today+'T07:00:00Z'}
 fallbackSnapshot.health.metrics=fallbackSnapshot.health.metrics.map(row=>row.metric_date===today?{...row,stress_avg:null,body_battery_max:null,synced_at:source.importedAt,healthSources:{hrv_ms:source,resting_heart_rate:source,sleep_seconds:source,sleep_score:source},sleepDetail:{score:82}}:row.metric_date===prior?{...row,stress_avg:null,body_battery_max:null}:row)
 fallbackSnapshot.health.longRecoveryMetrics=fallbackSnapshot.health.longRecoveryMetrics.map(row=>row.metric_date===today?{...fallbackSnapshot.health.metrics.at(-1),sleepDetail:{score:82}}:row.metric_date===prior?{...row,stress_avg:null,body_battery_max:null}:row)
 const stale={state:'failed',lastSuccessAt:prior+'T06:00:00Z'}
 const fallbackFlow={snapshot:fallbackSnapshot,plan:null,writes:[],syncFixture:{sources:{activities:stale,health:{...stale,latestDate:today},intervalsHealth:{state:'ok',lastSuccessAt:source.importedAt,latestDate:today},equipment:{state:'manual'},calendar:{state:'manual'},fit:{state:'idle',pending:0,counts:{}}},weightEntries:[],weightTransferAvailable:false}}
 fallbackFlow.projectionFixture={connected:true,asOf:today,projection:{start:coachAddDays(today,1),end:coachAddDays(today,14),localPlans:1,uncovered:1,conflicting:1,orphaned:1,invalidEvents:0,points:[{date:coachAddDays(today,1),workouts:1,load:65,ctl:43,atl:49,form:-6}]}}
 fallbackFlow.developmentFixture={connected:true,intelligence:{coverage:{asOf:today,start:coachAddDays(today,-55),wellnessAvailable:true,activityAvailable:true,profileAvailable:true,capped:false,days:10,activities:2,fields:{hrv:8,restingHR:8,sleepSecs:8,sleepScore:8,ctl:10,atl:10,load:2,decoupling:1,lthr:1,thresholdSpeed:1,ftp:0}},sports:[],reconciliation:null,projection:null,projectionRequested:false,powerRequested:true,power:[{sport:'Run',comparison:{sport:'Run',start:coachAddDays(today,-55),asOf:today,recentCount:1,previousCount:1,points:[{seconds:300,recent:260,previous:240}]}}]}}
 fallbackFlow.developmentFixture.intelligence.paceRequested=true
 fallbackFlow.developmentFixture.intelligence.pace={start:coachAddDays(today,-55),asOf:today,points:[{meters:400,recent:95,previous:100},{meters:5000,recent:1250,previous:1300},{meters:10000,recent:null,previous:2700},{meters:21097.5,recent:5700,previous:null},{meters:42195,recent:null,previous:null}]}
 fallbackFlow.developmentFixture.intelligence.reconciliation={start:coachAddDays(today,-55),end:today,matched:2,garminOnly:1,unmatched:1,ambiguous:1,duplicates:1,restricted:1,unsupported:1,conflictingIds:1,replacement:{enabled:false,reason:'canonical-garmin-identity-not-verified'}}
 const completedWeekStart=coachAddDays(coachMonday(today),-7),completedWeekEnd=coachAddDays(completedWeekStart,6)
 fallbackFlow.weekEvidenceFixture={start:completedWeekStart,review:{source:'synthetic',updatedAt:today+'T08:00:00Z',week:{weekStart:completedWeekStart,endExclusive:coachAddDays(completedWeekStart,7),runCount:2,distanceKm:20,previousKm:18,intervalCount:0,footballCount:0,observation:'Zwei erfasste Läufe.',effort:'Belastung nachvollziehbar.',next:'Plan im Kalender prüfen.'},reviews:[]},insights:{connected:true,trend:{asOf:completedWeekEnd,ctl:40,atl:50,form:-10,ctlChange:2,atlChange:3,daysBetween:6},availability:{profile:true,wellness:true,activity:true},intelligence:{...fallbackFlow.developmentFixture.intelligence,coverage:{...fallbackFlow.developmentFixture.intelligence.coverage,start:coachAddDays(completedWeekEnd,-55),asOf:completedWeekEnd},sports:[{sport:'Run',recent:{count:2,load:110,minutes:120,lthr:170,thresholdSpeed:3,ftp:null,decoupling:4.2},previous:{count:2,load:100,minutes:110,lthr:168,thresholdSpeed:2.9,ftp:null,decoupling:null}}],powerRequested:false,power:[],paceRequested:false,pace:null,projectionRequested:false,projection:null}}}
 const fallbackView=await context('owner',390,844,fallbackFlow)
 const fallbackPage=fallbackView.page
 const fallbackNav=fallbackPage.locator('.footmobile')
 async function sourceVisual(name){
  const dir=visualDir?join(visualDir,secondary?'secondary':'primary'):null
  if(dir)mkdirSync(dir,{recursive:true})
  for(const size of [{width:320,height:740},{width:390,height:844},{width:820,height:1000},{width:1440,height:1000}]){
   await fallbackPage.setViewportSize(size)
   await fallbackPage.evaluate(async()=>{await document.fonts.ready})
   assert.ok(await fallbackPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'source fallback overflow '+name+' '+size.width)
   if(dir)await fallbackPage.screenshot({path:join(dir,'p0-'+name+'-'+size.width+'.png'),fullPage:true,animations:'disabled'})
  }
  await fallbackPage.setViewportSize({width:390,height:844})
 }
 await fallbackNav.getByRole('button',{name:'Coach',exact:true}).click()
 await chooseCoach(fallbackPage,'Morgencheck')
 const fallbackPanel=fallbackPage.getByRole('region',{name:'Garmin Erholung mit grafischen Trends'})
 await fallbackPanel.locator('.co-sleep-score').getByText(/Intervals\.icu/).waitFor()
 assert.equal(await fallbackPanel.locator('.co-sleep-bar').count(),0,'no fabricated sleep stages')
 await sourceVisual('coach-intervals')
 await fallbackNav.getByRole('button',{name:'Health',exact:true}).click()
 await chooseHealth(fallbackPage,'Messwerte')
 const fallbackHealth=fallbackPage.locator('.page.active.health-dashboard')
 await fallbackHealth.locator('.co-sleep-score').getByText(/Intervals\.icu/).waitFor()
 assert.equal(await fallbackHealth.locator('.co-sleep-bar').count(),0,'same source and no fabricated phases in Health')
 const modelHealth=fallbackHealth.getByRole('region',{name:'Modellierte Trainingsbelastung'})
 await modelHealth.getByText('Letzter abgeschlossener Tag',{exact:false}).waitFor()
 assert.equal(await modelHealth.locator('.ii-tile').count(),3)
 assert.equal(await modelHealth.locator('.ii-tile').filter({hasText:'Form'}).locator('strong').innerText(),'-10')
 await modelHealth.getByText('Gleiche Datengrundlage wie im Coach',{exact:false}).waitFor()
 const fallbackFresh=fallbackHealth.locator('.health-freshness')
 await fallbackFresh.getByText('3/5 erwartete Messwerte vorhanden · Datenlücken',{exact:false}).waitFor()
 await fallbackFresh.locator('summary').click()
 assert.equal(await fallbackFresh.locator('li').filter({hasText:'Intervals.icu'}).count(),3)
 assert.equal(await fallbackFresh.locator('li').filter({hasText:'Fehlt am erwarteten Tag'}).count(),2)
 await sourceVisual('health-intervals')
 await fallbackNav.getByRole('button',{name:'Kalender',exact:true}).click()
 const calendarForecast=fallbackPage.locator('.page.active').locator('.ii-details').filter({hasText:'Trainingsprognose · Intervals.icu'})
 await calendarForecast.locator('summary').waitFor()
 assert.equal(fallbackFlow.projectionReads||0,0,'no automatic forecast GET before opening')
 await calendarForecast.locator('summary').click()
 await calendarForecast.getByText('Prognose unvollständig.',{exact:false}).waitFor()
 assert.equal(await calendarForecast.locator('.ii-tile').filter({hasText:'Form modelliert'}).locator('strong').innerText(),'-6')
 await sourceVisual('p14-calendar-projection')
 await calendarForecast.locator('summary').click()
 await calendarForecast.locator('.ii-forecast').waitFor({state:'detached'})
 await fallbackNav.getByRole('button',{name:'Analyse',exact:true}).click()
 await fallbackPage.getByRole('button',{name:'Entwicklung Fortschritt & Trends'}).click()
 const development=fallbackPage.locator('.page.active .ii-details').filter({hasText:'Intervals.icu · Belastungs- & Leistungsentwicklung'})
 await development.locator('summary').waitFor()
 assert.equal(fallbackFlow.developmentReads||0,0,'no development GET before opening')
 await development.locator('summary').click()
 await development.getByText('260 W / 240 W',{exact:true}).waitFor()
 await development.getByText('20:50 / 21:40',{exact:true}).waitFor()
 assert.equal(await development.locator('.ii-tile').filter({hasText:'10 km'}).locator('strong').innerText(),'– / 45:00')
 assert.equal(await development.locator('.ii-tile').filter({hasText:'Halbmarathon'}).locator('strong').innerText(),'1:35:00 / –')
 await development.getByText('Widersprüchliche Identität',{exact:true}).waitFor()
 await development.getByText(/kein automatischer Ersatzimport/).waitFor()
 assert.equal(await development.getByText('Prognose · nächste 14 Tage',{exact:true}).count(),0,'forecast belongs to plan/coach surfaces')
 await sourceVisual('p14-analysis-development')
 await development.locator('summary').click()
 await development.locator('.ii-body').waitFor({state:'detached'})
 fallbackFlow.developmentFixture.intelligence.pace=null
 await development.locator('summary').click()
 await development.getByText('Keine verifizierbaren Pace-Bestwerte verfügbar.',{exact:true}).waitFor()
 assert.equal(await development.getByText('20:50 / 21:40',{exact:true}).count(),0,'previous evidence not retained when provider unavailable')
 await sourceVisual('p14-analysis-pace-unavailable')
 await development.locator('summary').click()
 await development.locator('.ii-body').waitFor({state:'detached'})
 assert.equal(fallbackFlow.weekEvidenceReads||0,0,'completed week supplement is not loaded until requested')
 await chooseDevelopment(fallbackPage,'Lernsignale')
 const weekEvidence=fallbackPage.locator('.page.active .cr-week')
 await weekEvidence.getByRole('heading',{name:'2 Läufe · 20 km'}).waitFor()
 await visualWorkspace(fallbackPage,'analysis-learning')
 const weekDetails=weekEvidence.locator('.ii-details')
 await weekDetails.locator('summary').click()
 await weekDetails.getByText('110 / 100',{exact:true}).waitFor()
 assert.equal(await weekDetails.getByText('Laufbestzeiten · 28 / 28 Tage',{exact:true}).count(),0,'completed week does not present current best efforts')
 assert.equal(await weekDetails.getByText('Prognose · nächste 14 Tage',{exact:true}).count(),0,'historical week does not present current prediction')
 await sourceVisual('p14-coach-week-evidence')
 await chooseDevelopment(fallbackPage,'Umfang & Konstanz')
 await weekEvidence.waitFor({state:'detached'})
 await fallbackNav.getByRole('button',{name:'Mehr',exact:true}).click()
 await fallbackPage.getByRole('button',{name:/Einstellungen/}).click()
 await chooseSettings(fallbackPage,'Verbindungen')
 const fallbackSync=fallbackPage.getByRole('region',{name:'Synchronisierungsstatus'})
 const intervalsRow=fallbackSync.locator('.sync-source').filter({hasText:'Health · Intervals.icu'})
 await intervalsRow.getByText('Aktuell',{exact:true}).waitFor()
 await fallbackSync.locator('.sync-source').filter({hasText:'Health · Garmin Personal API'}).getByText('Fehlgeschlagen',{exact:true}).waitFor()
 await fallbackSync.scrollIntoViewIfNeeded()
 await sourceVisual('sync-intervals')
 // #316: the same status endpoint may confirm a request but not today's
 // observations. Exercise the visible transitions and refresh without writes.
 const refreshSync=()=>fallbackSync.getByRole('button',{name:'Prüfen',exact:true}).click()
 fallbackFlow.syncFixture.sources.intervalsHealth={state:'partial',reason:'morning-incomplete',lastSuccessAt:source.importedAt,latestDate:prior}
 fallbackFlow.syncFixture.cloudConnect={connected:true,status:'configured',lastResult:'auth_failed'}
 fallbackFlow.syncFixture.cloudBackoff={available:true,active:false,authRejected:true,retryAfter:null,attempts:0}
 await refreshSync()
 await intervalsRow.getByText('Teilweise erfolgreich',{exact:true}).waitFor()
 await intervalsRow.getByText(/ein erfolgreicher Abruf allein bestätigt keine Messdaten/).waitFor()
 await fallbackSync.getByText('Garmin-Cloud-Sitzung abgelehnt',{exact:true}).waitFor()
 await sourceVisual('316-incomplete-rejected')
 fallbackFlow.syncFixture.sources.intervalsHealth={state:'partial',reason:'morning-settled-with-gap',lastSuccessAt:source.importedAt,latestDate:today}
 fallbackFlow.syncFixture.cloudBackoff={available:true,active:false,authRejected:false,retryAfter:null,attempts:0}
 await refreshSync()
 await intervalsRow.getByText(/Messlücke berücksichtigt/).waitFor()
 assert.equal(await fallbackSync.getByText('Garmin-Cloud-Sitzung abgelehnt',{exact:true}).count(),0)
 await sourceVisual('316-settled')
 fallbackFlow.syncFixture.sources.intervalsHealth={state:'ok',reason:'morning-complete',lastSuccessAt:source.importedAt,latestDate:today}
 await refreshSync()
 await intervalsRow.getByText('Aktuell',{exact:true}).waitFor()
 await intervalsRow.getByText(/Heutige vier Morgenwerte vollständig gespeichert/).waitFor()
 await sourceVisual('316-complete')
 fallbackFlow.syncFixture.sources.intervalsHealth={state:'unknown',reason:'morning-unverified',lastSuccessAt:source.importedAt,latestDate:today}
 await refreshSync()
 await intervalsRow.getByText('Nicht verifiziert',{exact:true}).waitFor()
 await intervalsRow.getByText(/Vollständigkeit der heutigen Morgenwerte nicht prüfbar/).waitFor()
 assert.deepEqual(fallbackFlow.writes,[],'fallback visual checks do not modify training or providers')
 assert.deepEqual(fallbackView.errors,[])
 await fallbackView.ctx.close()
 const morningFlow={snapshot,plan:null,writes:[]}
 const morning=await context('owner',390,844,morningFlow)
 await morning.page.locator('.footmobile').getByRole('button',{name:'Coach',exact:true}).click()
 await chooseCoach(morning.page,'Morgencheck')
 const panel=morning.page.getByRole('region',{name:'Garmin Erholung mit grafischen Trends'})
 await panel.getByText('Garmin Sleep Score',{exact:false}).waitFor()
 await panel.getByText('87 / 100',{exact:true}).waitFor()
 await panel.getByText('24 / 100',{exact:true}).waitFor()
 await visualWorkspace(morning.page,'coach-morning')
 assert.equal(await panel.locator('.co-sleep-bar .co-sleep-stage').count(),4)
 assert.equal(await panel.locator('.co-metric-status').count(),6)
 assert.equal(await panel.locator('.co-metric-reference').count(),1,'one shared personal comparison below the tiles')
 assert.ok(await panel.getByText('Smileys: Vergleich mit deinen eigenen Werten der vorherigen 14 Tage. Kein allgemeiner Gesundheitswert.',{exact:true}).isVisible(),'personal 14-day reference is visible')
 assert.equal(await morning.page.locator('.cav-root').count(),0,'no premature weekly learning card')
 assert.ok(await morning.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'morning mobile layout has no horizontal overflow')
 assert.equal(await panel.locator('.co-recovery-insight').count(),0,'no duplicate Coach verdict in metrics')
 await chooseCoach(morning.page,'Heute')
 await morning.page.locator('.cdb-root [data-assessment-tone]').waitFor()
 await assertAssessmentMarks(morning.page,'Coach today',true)
 assert.equal(await morning.page.locator('.cdb-reason').getAttribute('open'),null)
 await morning.page.locator('.cdb-reason summary').click()
 assert.notEqual(await morning.page.locator('.cdb-reason').getAttribute('open'),null,'full decision evidence remains available')
 await morning.page.locator('.cdb-reason summary').click()
 // Keep the Coach open through a completed auto-archive and several potential
 // reload cycles. A derived archive notification must not invalidate its input.
 await morning.page.waitForFunction(()=>!!document.querySelector('.co-home.active .cdb-root'))
 for(let i=0;i<60&&!morningFlow.archivePosts;i++)await morning.page.waitForTimeout(100)
 assert.ok(morningFlow.archivePosts>=1,'real automatic archive save executed')
 const readsBeforeIdle=morningFlow.snapshotReads
 const writesBeforeIdle=morningFlow.archivePosts
 for(let i=0;i<20;i++){
  await morning.page.waitForTimeout(250)
  assert.ok(await morning.page.locator('.co-home.active .cdb-root').isVisible(),'Coach stays visible after archive confirmation')
 }
 assert.equal(morningFlow.snapshotReads,readsBeforeIdle,'no reload loop after automatic archive')
 assert.equal(morningFlow.archivePosts,writesBeforeIdle,'no repeated automatic archive writes')
 await morning.page.evaluate(()=>window.dispatchEvent(new Event('garmin-ai-coach-changed')))
 for(let i=0;i<60&&morningFlow.snapshotReads===readsBeforeIdle;i++)await morning.page.waitForTimeout(100)
 assert.equal(morningFlow.snapshotReads,readsBeforeIdle+1,'real Coach change still reloads')
 await morning.page.locator('.co-home.active .cdb-root').waitFor()
 const canonicalPlan=buildSevenDayCoach({today,health:snapshot.health,boards:snapshot.boards,options:snapshot.options,plans:snapshot.plans,goal:snapshot.goal,life:snapshot.life,racePortfolio:snapshot.racePortfolio,goalRoute:snapshot.goalRoute})
 const canonical=recoveryAdviceForSnapshot(snapshot,canonicalPlan,today)
 assert.ok(canonical)
 await morning.page.locator('.footmobile').getByRole('button',{name:'Health',exact:true}).click()
 await chooseHealth(morning.page,'Messwerte')
 await morning.page.locator('.page.active .health-measurements').waitFor()
 assert.equal(await morning.page.locator('.page.active .health-recovery-evidence,.page.active .health-coach-evidence,.page.active .co-recovery-insight,.page.active .health-profile-settings').count(),0,'Health has no duplicate coaching or profile editor')
 assert.equal(await morning.page.getByText('Du entscheidest.',{exact:true}).count(),0,'no training decision in Health')
 assert.ok(await morning.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'Health is responsive on mobile')
 await morning.page.locator('.health-sleep-summary').getByText('Garmin Sleep Score',{exact:false}).waitFor()
 const metricIcons=morning.page.locator('.health-metric-grid .p10-metric-label > svg')
 assert.equal(await metricIcons.count(),5,'all five health metrics have icons')
 const distinctHealthIcons=await metricIcons.evaluateAll(nodes=>new Set(nodes.map(n=>n.innerHTML)).size)
 assert.equal(distinctHealthIcons,5,'health icons represent different metrics')
 await visual(morning.page,'health-complete')
 await visualWorkspace(morning.page,'health-measurements')
 await chooseHealth(morning.page,'Gewicht')
 assert.equal(await morning.page.locator('.p10-weight-entry').getAttribute('open'),null,'weight entry is secondary')
 await morning.page.locator('.footmobile').getByRole('button',{name:'Coach',exact:true}).click()
 await morning.page.getByRole('button',{name:'Coach fragen',exact:true}).click()
 const askDialog=morning.page.getByRole('dialog',{name:'Coach fragen'})
 await askDialog.waitFor()
 assert.equal(await morning.page.locator('.ask-coach').count(),1)
 await askDialog.locator('.ask-questions button').first().click()
 await askDialog.locator('.ask-reply-title').waitFor()
 await assertAssessmentMarks(morning.page,'Coach questions and answer')
 await morning.page.keyboard.press('Escape')
 assert.equal(await askDialog.count(),0,'Escape dismisses the coach modal')
 assert.ok(await morning.page.getByRole('button',{name:'Coach fragen',exact:true}).evaluate(el=>document.activeElement===el),'focus returns to the opener')
 const tomorrowCard=morning.page.getByRole('region',{name:'Ausblick auf morgen'})
 await tomorrowCard.waitFor()
 assert.equal(await morning.page.locator('.co-home.active .co-recovery-glance').count(),0,'recovery occupies a separate view')
 assert.ok(await tomorrowCard.isVisible())
 assert.equal(await tomorrowCard.locator('p').count(),0,'tomorrow is a compact agenda, not a planner essay')
 await visual(morning.page,'coach')
 if(visualDir)await tomorrowCard.screenshot({path:join(visualDir,secondary?'secondary':'primary','coach-tomorrow.png'),animations:'disabled'})
 await morning.page.getByRole('button',{name:'Woche besprechen'}).click()
 const weekDialog=morning.page.getByRole('dialog',{name:'Dein Wochenstart'})
 await weekDialog.getByText('Was haben wir gemacht?').waitFor()
 await weekDialog.getByRole('region',{name:'Regelmäßige Trainingsoptionen'}).waitFor()
 await weekDialog.getByRole('button',{name:'Wochenplanung schließen'}).click()
 assert.equal(await weekDialog.count(),0)
 assert.deepEqual(morning.errors,[])
 await morning.ctx.close()
 // P15.4: through the real calendar Coach dialog; stateful owner transport,
 // explicit revisioned save, cross-device readback, remove without plan mutation.
 const flexFlow={snapshot:structuredClone(snapshot),plan:null,writes:[]}
 flexFlow.snapshot.life.flexibleWeeks=[]
 const flexView=await context('owner',390,844,flexFlow)
 const flexPage=flexView.page
 async function openFlexible(page){
  await page.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
  await page.getByRole('button',{name:'Coach-Einstellungen · Wochenverfügbarkeit',exact:true}).click()
  const modal=page.getByRole('dialog',{name:'Coach-Tagesentscheidung'})
  await modal.locator('#c7-life-settings > summary').click()
  await modal.locator('.fw-card > summary').click()
  return {modal,card:modal.locator('.fw-card')}
 }
 const flex=await openFlexible(flexPage)
 await flex.card.getByLabel('Optionaler Laufumfangswunsch (km/Woche)').fill('35')
 const slot=flex.card.locator('.fw-day').nth(2)
 await slot.locator('summary').click()
 await slot.getByLabel('Von',{exact:false}).fill('09:00')
 await slot.getByLabel('Bis',{exact:false}).fill('09:45')
 await slot.getByLabel('Max. Minuten',{exact:false}).fill('30')
 for(const width of [320,390,820,1440]){
  await flexPage.setViewportSize({width,height:844})
  await slot.scrollIntoViewIfNeeded()
  assert.ok(await slot.isVisible(),'flexible day editor visible '+width)
  assert.ok(await flexPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'flexible week fits '+width)
  if(visualDir)await flexPage.screenshot({path:join(visualDir,secondary?'secondary':'primary','p154-flex-week-'+width+'.png'),animations:'disabled'})
 }
 await flexPage.setViewportSize({width:390,height:844})
 await flex.card.getByRole('button',{name:'Wochenvorgabe speichern',exact:true}).click()
 await flex.card.getByText('Wochenvorgabe gespeichert.',{exact:true}).waitFor()
 const confirmedWeek=flexFlow.snapshot.life.flexibleWeeks[0]
 assert.equal(confirmedWeek.week.targetKm,35)
 assert.deepEqual(confirmedWeek.week.days,[{date:coachAddDays(start,2),start:'09:00',end:'09:45',maxMinutes:30}])
 assert.deepEqual(flexFlow.writes,['flexible-week'])
 assert.equal(flexFlow.plan,null)
 await flex.modal.getByRole('button',{name:'Schließen',exact:true}).click()
 await flexPage.getByRole('region',{name:'Vorschau flexible Trainingswoche'}).waitFor()
 const flexFresh=await context('owner',390,844,flexFlow)
 const freshFlex=await openFlexible(flexFresh.page)
 assert.equal(await freshFlex.card.getByLabel('Optionaler Laufumfangswunsch (km/Woche)').inputValue(),'35')
 await freshFlex.card.locator('.fw-day').nth(2).locator('summary').click()
 assert.equal(await freshFlex.card.locator('.fw-day').nth(2).getByLabel('Max. Minuten',{exact:false}).inputValue(),'30')
 // A concurrent edit must not be overwritten. Reread the authoritative revision,
 // retain the user's unconfirmed draft, then let them explicitly start from it.
 const remoteWeek={...confirmedWeek,revision:crypto.randomUUID(),week:{...confirmedWeek.week,targetKm:40}}
 flexFlow.snapshot.life.flexibleWeeks=[remoteWeek]
 const contextReadsBeforeConflict=flexFlow.contextReads||0
 const flexTarget=freshFlex.card.getByLabel('Optionaler Laufumfangswunsch (km/Woche)')
 await flexTarget.fill('36')
 await freshFlex.card.getByRole('button',{name:'Wochenvorgabe speichern',exact:true}).click()
 await freshFlex.card.getByText(/Die Wochenvorgabe wurde zwischenzeitlich geändert/).waitFor()
 assert.equal(flexFlow.flexConflicts,1,'authoritative revision rejects stale write')
 assert.equal(flexFlow.contextReads,contextReadsBeforeConflict+1,'conflict reads actual current revision exactly once')
 assert.equal(await flexTarget.inputValue(),'36','unconfirmed draft retained on conflict')
 assert.equal(flexFlow.snapshot.life.flexibleWeeks[0].week.targetKm,40,'other device was not overwritten')
 assert.deepEqual(flexFlow.writes,['flexible-week'])
 await freshFlex.card.getByRole('button',{name:'Entwurf verwerfen und aktuellen Stand laden'}).click()
 assert.equal(await flexTarget.inputValue(),'40','explicit reset uses updated authoritative revision')
 await flexTarget.fill('37')
 await freshFlex.card.getByRole('button',{name:'Wochenvorgabe speichern',exact:true}).click()
 await freshFlex.card.getByText('Wochenvorgabe gespeichert.',{exact:true}).waitFor()
 assert.equal(flexFlow.snapshot.life.flexibleWeeks[0].week.targetKm,37)
 assert.notEqual(flexFlow.snapshot.life.flexibleWeeks[0].revision,remoteWeek.revision)
 const flexWeekSelect=freshFlex.card.getByLabel('ISO-Woche',{exact:true})
 await flexWeekSelect.selectOption(coachAddDays(start,7))
 assert.equal(await flexTarget.inputValue(),'','weekly preference does not carry into next week')
 await flexWeekSelect.selectOption(start)
 assert.equal(await flexTarget.inputValue(),'37')
 flexFresh.page.once('dialog',d=>d.accept())
 await freshFlex.card.getByRole('button',{name:'Wochenvorgabe entfernen',exact:true}).click()
 await freshFlex.card.getByText('Keine temporäre Wochenvorgabe gespeichert.',{exact:true}).waitFor()
 assert.equal(flexFlow.snapshot.life.flexibleWeeks[0].week,null)
 assert.notEqual(flexFlow.snapshot.life.flexibleWeeks[0].revision,confirmedWeek.revision)
 assert.deepEqual(flexFlow.writes,['flexible-week','flexible-week','flexible-week'])
 assert.equal(flexFlow.plan,null)
 assert.deepEqual(flexView.errors,[]);assert.deepEqual(flexFresh.errors,[])
 await flexView.ctx.close();await flexFresh.ctx.close()
 const fitDay=coachAddDays(today,-1)
 const fitParts=[['warmup',1000,360,360],['active',400,120,120],['recovery',400,130,130],['active',200,70,70],['recovery',200,90,90],['rest',0,40,90],['recovery',200,120,120],['active',1000,300,300],['cooldown',1000,420,420]]
 let fitClock=Date.parse(fitDay+'T18:00:00Z')
 const orderedLaps=fitParts.map(([intensity,distanceM,movingS,elapsedS],i)=>{
  const start=fitClock;fitClock+=elapsedS*1000
  return {index:i+1,intensity,distanceM,movingS,elapsedS,start,end:fitClock,avgSpeed:distanceM/movingS,avgHr:145,ascentM:i===3?18:null,descentM:i===3?0:null}
 })
 const fitActivity={id:'12345678901',date:fitDay+' 19:00:00',sport:'track_running',name:'Fixture Berg und Float',distanceM:fitParts.reduce((s,p)=>s+p[1],0),durationS:fitParts.reduce((s,p)=>s+p[2],0),avgHr:145,rpeRaw:40,detailStatus:'complete',hrSamples:0,laps:9}
 const runFit=(distanceMeters,paceSecondsPerKm,notes='')=>({kind:'run',endMode:'distance',distanceMeters,durationSeconds:null,paceSecondsPerKm,notes})
 const pauseFit=(distanceMeters,notes,extra={})=>({kind:'recovery',endMode:'lap',distanceMeters,durationSeconds:null,paceSecondsPerKm:null,notes,...extra})
 const fitPlan={id:'00000000-0000-4000-8000-000000000087',title:'Fixture Intervallplan',training_date:fitDay,sport:'running',state:'confirmed',revision:4,intervals_published_revision:4,intervals_sync_status:'confirmed',intervals_event_id:17,archive_snapshot:{startTime:'19:00',warmup:{},cooldown:{},group:{name:'Fixture',notes:'',steps:[
  runFit(400,300),pauseFit(400,'Float-Bereich 5:20–5:25 min/km; gewählt 5:23 min/km (+ 23 s/km). Exportbereich.',{paceSecondsPerKm:323}),runFit(200,null,'Bergauf, Zielzeit 60 s'),pauseFit(200,'Locker bergab zum Start'),pauseFit(null,'Trinkpause',{durationSeconds:60}),pauseFit(200,'Satzpause'),runFit(1000,300,'Schwelle')]}}}
 const fitFlow={snapshot,plan:fitPlan,writes:[],sessionFixture:{activity:fitActivity,detail:{activity:fitActivity,details:{status:'complete',hrSampleCount:0,lapCount:9,samples:[],fetchedAt:null}},review:{activityId:fitActivity.id,type:'intervals',quality:'fit-intervals',orderedLaps,intervals:[],positive:'Fixture',attention:'Fixture',goal:'Fixture'}}}
 const fitBrowser=await context('owner',390,844,fitFlow)
 const fitNav=fitBrowser.page.locator('.footmobile')
 await fitNav.getByRole('button',{name:'Coach',exact:true}).waitFor()
 assert.equal(await fitNav.getByRole('button',{name:'Coach',exact:true}).getAttribute('aria-current'),'page','legacy unscoped page hint must not restore a new owner workspace')
 await fitNav.getByRole('button',{name:'Analyse',exact:true}).click()
 await chooseSession(fitBrowser.page,'Messdaten')
 const advanced=fitBrowser.page.locator('.lsa-intensity-toggle')
 await advanced.waitFor()
 assert.equal(await advanced.getAttribute('aria-expanded'),'false','advanced analysis is opt-in')
 assert.equal(await fitBrowser.page.locator('.sv-wrap').count(),0)
 await chooseSession(fitBrowser.page,'Strecke')
 const privateMap=fitBrowser.page.getByRole('region',{name:'Geografische Streckenkarte'})
 await privateMap.waitFor()
 assert.equal(fitFlow.geographicRequested,undefined,'no geographic request before consent')
 assert.equal(fitFlow.mapTiles,undefined,'no external tiles before consent')
 await fitBrowser.page.getByText('Streckenform ohne Kartenhintergrund (privat)',{exact:true}).click()
 await fitBrowser.page.getByRole('figure',{name:'Streckenverlauf aus Intervals.icu'}).waitFor()
 await fitBrowser.page.getByText('Streckenform ohne Kartenhintergrund (privat)',{exact:true}).click()
 await privateMap.getByRole('button',{name:'Karte laden'}).click()
 await privateMap.getByRole('img',{name:'GPS-Strecke auf geografischer Karte mit Start und Ziel'}).waitFor()
 await fitBrowser.page.waitForFunction(()=>document.querySelector('.psm-card svg image')!==null)
 assert.equal(fitFlow.geographicRequested,true)
 assert.ok(await privateMap.locator('svg image').count()>0)
 await privateMap.getByText('© OpenStreetMap contributors',{exact:true}).waitFor()
 await visual(fitBrowser.page,'session-geographic-map-fixture')
 await privateMap.getByRole('button',{name:'Karte schließen'}).click()
 assert.equal(await privateMap.locator('svg image').count(),0)
 await fitBrowser.page.getByText('Historische Temperatur',{exact:true}).waitFor()
 await visualWorkspace(fitBrowser.page,'session-route')
 const flowLayout=fitBrowser.page.locator('.p113-analysis-flow')
 const sections=await flowLayout.locator(':scope > *').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label')))
 assert.deepEqual(sections,['Persönliches Coach-Fazit','Soll-Ist und Trainingszuweisung','Kompakte Laufkennzahlen','Strecke und Bedingungen','Erweiterte Analyse'],'primary analysis information hierarchy')
 await chooseSession(fitBrowser.page,'Soll-Ist')
 const workRows=fitBrowser.page.locator('.p10-target-details .lsa-target-row')
 await workRows.first().waitFor()
 assert.equal(await workRows.count(),3)
 assert.ok(await workRows.first().isVisible(),'actual efforts directly visible, not hidden in deep dive')
 await chooseSession(fitBrowser.page,'Fazit')
 const kpis=fitBrowser.page.getByRole('region',{name:'Kompakte Laufkennzahlen'})
 assert.equal(await kpis.locator('.p113-kpi-grid > div').count(),3)
 assert.match(await kpis.innerText(),/5:06/)
 assert.match(await kpis.innerText(),/145/)
 assert.match(await kpis.innerText(),/4/)
 for(const selector of ['.p10-evidence-details','.lsa-coach-evidence','.lsa-deep-dive','.lsa-ordered-steps'])assert.equal(await fitBrowser.page.locator(selector).getAttribute('open'),null,selector+' starts collapsed')
 await chooseSession(fitBrowser.page,'Soll-Ist')
 const assign=fitBrowser.page.getByRole('region',{name:'Manuelle Trainingszuweisung'})
 await assign.getByRole('button',{name:'Training zuweisen',exact:true}).click()
 await assign.locator('.sap-editor').waitFor()
 const targetSelect=assign.getByRole('combobox',{name:'Solltraining',exact:true})
 await targetSelect.waitFor()
 await targetSelect.selectOption(fitPlan.id)
 assert.equal(await targetSelect.inputValue(),fitPlan.id,'the intended training is selected')
 await assign.getByRole('combobox',{name:'Gruppe',exact:true}).waitFor()
 assert.equal(await assign.getByRole('button',{name:'Zuordnung bestätigen',exact:true}).isEnabled(),true,'valid plan can be confirmed')
 await assign.getByRole('button',{name:'Schließen',exact:true}).click()
 assert.deepEqual(fitFlow.writes,[],'opening/closing a selector does not write')
 await fitBrowser.page.setViewportSize({width:320,height:780})
 assert.ok(await fitBrowser.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'analysis fits narrow mobile')
 await fitBrowser.page.setViewportSize({width:390,height:844})
 await chooseSession(fitBrowser.page,'Fazit')
 await assertAssessmentMarks(fitBrowser.page,'Session analysis',true)
 await visualWorkspace(fitBrowser.page,'session-overview')
 await visual(fitBrowser.page,'session-analysis')
 await chooseSession(fitBrowser.page,'Soll-Ist')
 await visualWorkspace(fitBrowser.page,'session-comparison')
 const stepDetails=fitBrowser.page.locator('.lsa-ordered-steps')
 await stepDetails.locator('summary').waitFor()
 await stepDetails.locator('summary').click()
 for(const label of ['Float-Pause','Bergauf · nach Belastung','Trabpause','Trinkpause','Serienpause'])await stepDetails.getByText(label,{exact:false}).first().waitFor()
 assert.equal(await stepDetails.locator('.lsa-target-row').count(),9)
 await stepDetails.getByText('5:20–5:25 min/km',{exact:true}).waitFor()
 await stepDetails.getByText('0:40 / 1:30 Min.',{exact:true}).waitFor()
 await stepDetails.getByText('Aufstieg 18 m · Abstieg 0 m',{exact:true}).waitFor()
 await visual(fitBrowser.page,'session-fit-details')
 await stepDetails.locator('summary').click()
 await chooseSession(fitBrowser.page,'Messdaten')
 await visualWorkspace(fitBrowser.page,'session-evidence')
 await advanced.click()
 await fitBrowser.page.locator('.sv-wrap').waitFor()
 assert.equal(await fitBrowser.page.locator('.sv-wrap').getByText('Historische Temperatur',{exact:true}).count(),0,'already visible weather not repeated in advanced panel')
 await visual(fitBrowser.page,'session-advanced')
 await advanced.click()
 assert.deepEqual(fitFlow.writes,[])
 assert.deepEqual(fitBrowser.errors,[])
 assert.ok(await fitBrowser.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'full FIT detail is usable on mobile')
 await fitBrowser.ctx.close()
 // 13.5: remove a unique recovery lap, preserving measured source totals
 // and continuous FIT timestamps. Partial evidence must not become a grade.
 const missingIndex=4,missing=orderedLaps[missingIndex]
 const partialLaps=orderedLaps.filter((_,i)=>i!==missingIndex).map((l,i)=>({...l,index:i+1,start:l.start-(l.start>=missing.end?missing.elapsedS*1000:0),end:l.end-(l.end>missing.end?missing.elapsedS*1000:0)}))
 const partialActivity={...fitActivity,distanceM:fitActivity.distanceM-missing.distanceM,durationS:fitActivity.durationS-missing.movingS,laps:partialLaps.length}
 const partialPlan=structuredClone(fitPlan)
 partialPlan.archive_snapshot.group.steps[4].pauseRole='drink'
 const partialFlow={...fitFlow,plan:partialPlan,writes:[],sessionFixture:{activity:partialActivity,detail:{...fitFlow.sessionFixture.detail,activity:partialActivity},review:{...fitFlow.sessionFixture.review,orderedLaps:partialLaps}}}
 const partialBrowser=await context('owner',390,844,partialFlow),pp135=partialBrowser.page
 await pp135.locator('.footmobile').getByRole('button',{name:'Analyse',exact:true}).click()
 await chooseSession(pp135,'Soll-Ist')
 const partialPanel=pp135.locator('.lsa-ordered-steps').filter({hasText:'Teilzuordnung'})
 await partialPanel.locator('summary').click()
 assert.equal(await partialPanel.locator('.lsa-target-row').count(),partialLaps.length)
 await partialPanel.getByText(/Timer aus: 0:50 Min./).waitFor()
 await partialPanel.getByText(/Keine vollständige Soll-Ist-Benotung/).waitFor()
 for(const width of [320,390,820,1440]){
  await pp135.setViewportSize({width,height:844})
  await partialPanel.locator('summary').scrollIntoViewIfNeeded()
  assert.ok(await pp135.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'partial FIT fits '+width)
  if(visualDir)await pp135.screenshot({path:join(visualDir,secondary?'secondary':'primary','p135-partial-fit-'+width+'.png'),fullPage:false,animations:'disabled'})
 }
 assert.deepEqual(partialFlow.writes,[])
 // Manual actual annotations, separate from the plan and all original evidence.
 const pauseLap=partialLaps.find(l=>l.elapsedS-l.movingS>2)
 partialFlow.pauseFixture={rows:[{lap:pauseLap.index,scope:'timer-stop',fingerprint:'a'.repeat(64),intensity:pauseLap.intensity,distanceM:pauseLap.distanceM,timerS:pauseLap.movingS,elapsedS:pauseLap.elapsedS,timerStoppedS:pauseLap.elapsedS-pauseLap.movingS,note:null}]}
 const pauseReview=pp135.locator('.fit-pause-review')
 await pauseReview.locator('summary').click()
 const noteRow=pauseReview.locator('.fpr-row').first()
 await noteRow.getByRole('combobox').selectOption('drink')
 assert.deepEqual(partialFlow.writes,[],'selection alone never writes')
 await noteRow.getByRole('button',{name:'Angabe bestätigen'}).click()
 await noteRow.getByText('Von dir bestätigt: Trinkpause',{exact:true}).waitFor()
 await pauseReview.getByRole('button',{name:'Pausenangaben neu laden'}).click()
 await pauseReview.getByRole('button',{name:'Pausenangaben neu laden'}).waitFor({state:'visible'})
 await noteRow.getByRole('combobox').evaluate(el=>new Promise(resolve=>{if(!el.disabled){resolve(true);return}const observer=new MutationObserver(()=>{if(!el.disabled){observer.disconnect();resolve(true)}});observer.observe(el,{attributes:true,attributeFilter:['disabled']})}))
 await noteRow.getByText('Von dir bestätigt: Trinkpause',{exact:true}).waitFor()
 assert.deepEqual(partialFlow.writes,['pause-save'])
 for(const width of [320,390,820,1440]){
  await pp135.setViewportSize({width,height:844})
  await noteRow.getByText('Von dir bestätigt: Trinkpause',{exact:true}).waitFor()
  await noteRow.scrollIntoViewIfNeeded()
  assert.ok(await pp135.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'personal pause review fits '+width)
  if(visualDir)await pp135.screenshot({path:join(visualDir,secondary?'secondary':'primary','p135-pause-review-'+width+'.png'),fullPage:false,animations:'disabled'})
 }
 await pp135.setViewportSize({width:390,height:844})
 partialFlow.pauseFixture.rows[0].note.stale=true
 partialFlow.pauseFixture.rows[0].fingerprint='b'.repeat(64)
 await pauseReview.getByRole('button',{name:'Pausenangaben neu laden'}).click()
 await noteRow.getByText(/Originaldaten geändert/).waitFor()
 assert.equal(await noteRow.getByRole('combobox').inputValue(),'')
 assert.equal(await noteRow.getByText('Von dir bestätigt: Trinkpause',{exact:true}).count(),0)
 await noteRow.getByRole('combobox').selectOption('standing')
 await noteRow.getByRole('button',{name:'Angabe bestätigen'}).click()
 await noteRow.getByText('Von dir bestätigt: Stehpause',{exact:true}).waitFor()
 await noteRow.getByRole('button',{name:'Angabe entfernen'}).click()
 await pauseReview.getByText('Persönliche Pausenangabe entfernt.',{exact:true}).waitFor()
 assert.deepEqual(partialFlow.writes,['pause-save','pause-save','pause-remove'])
 assert.equal(partialFlow.pauseFixture.rows[0].note,null)
 // P15.2: shared private actual intake, independent of plan and original data.
 partialFlow.actualFuelFixture={revision:null,entries:[],writes:0,inventory:[
  {id:'00000000-0000-4000-8000-000000000051',user_id:uid,catalog_id:null,custom_brand:'Fixture',custom_name:'Drink',custom_kind:'drink',custom_serving_label:'500 ml',custom_carbs_g:40,custom_caffeine_mg:0,custom_sodium_mg:null,custom_fluid_ml:500,quantity:4,priority:1,flavor_note:''}
 ]}
 const actualFuel=pp135.locator('.far-root')
 await actualFuel.locator('summary').click()
 const actualAdd=actualFuel.getByRole('button',{name:'Aufnahme hinzufügen'})
 await actualAdd.click()
 await actualFuel.getByLabel('Tatsächliche Portionen',{exact:true}).fill('0.5')
 await actualFuel.getByLabel('Verträglichkeit',{exact:true}).selectOption('good')
 assert.equal(partialFlow.actualFuelFixture.writes,0,'draft is not actual saved intake')
 await actualFuel.getByRole('button',{name:'Tatsächliche Verpflegung speichern'}).click()
 await actualFuel.getByText('Tatsächliche Verpflegung gespeichert und bestätigt.').waitFor()
 assert.equal(partialFlow.actualFuelFixture.entries[0].quantity,0.5)
 assert.equal(partialFlow.actualFuelFixture.entries[0].product.sodiumMg,null)
 assert.equal(partialFlow.actualFuelFixture.inventory[0].quantity,4)
 await actualFuel.getByText('Gespeicherte Aufnahme · selbst berichtet').waitFor()
 await actualFuel.getByText(/Dieses Training besteht aus 2 verbundenen Originalaufzeichnungen/).waitFor()
 for(const width of [320,390,820,1440]){
  await pp135.setViewportSize({width,height:844})
  await actualFuel.locator('.far-saved').scrollIntoViewIfNeeded()
  assert.ok(await pp135.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'actual fuel fits '+width)
  if(visualDir)await pp135.screenshot({path:join(visualDir,secondary?'secondary':'primary','p152-actual-fuel-'+width+'.png'),fullPage:false,animations:'disabled'})
 }
 await pp135.setViewportSize({width:390,height:844})
 const coachFuelView=await context('owner',390,844,partialFlow)
 await chooseCoach(coachFuelView.page,'Trainingswoche')
 const coachFuel=coachFuelView.page.getByRole('region',{name:'Dokumentierte Verpflegungserfahrung'})
 await coachFuel.getByText(/Gut vertragen/).waitFor()
 await coachFuel.getByText(/Keine automatische Änderung deiner Trainingsempfehlung/).waitFor()
 for(const width of [320,390,820,1440]){
  await coachFuelView.page.setViewportSize({width,height:844});await coachFuel.scrollIntoViewIfNeeded()
  assert.ok(await coachFuelView.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Coach fuel experience fits '+width)
  if(visualDir)await coachFuelView.page.screenshot({path:join(visualDir,secondary?'secondary':'primary','p152-coach-fuel-'+width+'.png'),animations:'disabled'})
 }
 await coachFuelView.page.setViewportSize({width:390,height:844})
 await coachFuel.getByRole('button',{name:'Aufzeichnung ansehen'}).click()
 await coachFuelView.page.locator('.far-root summary').waitFor()
 await coachFuelView.page.goBack()
 await coachFuel.getByText(/Gut vertragen/).waitFor()
 await pp135.reload()
 await pp135.locator('.p113-comparison:visible').waitFor()
 await actualFuel.locator('summary').click()
 await actualFuel.getByText('Gespeicherte Aufnahme · selbst berichtet').waitFor()
 assert.equal(await actualFuel.getByLabel('Tatsächliche Portionen',{exact:true}).inputValue(),'0.5')
 assert.equal(await actualFuel.getByLabel('Verträglichkeit',{exact:true}).inputValue(),'good')
 partialFlow.actualFuelFixture.revision=crypto.randomUUID()
 await actualFuel.getByRole('button',{name:'Aufnahme entfernen'}).click()
 await actualFuel.getByRole('button',{name:'Verpflegungsangaben löschen'}).click()
 await actualFuel.getByText(/Verpflegungsangabe inzwischen geändert/).waitFor()
 assert.equal(partialFlow.actualFuelFixture.entries.length,1)
 await actualFuel.getByRole('button',{name:'Entwurf verwerfen und neu laden'}).click()
 await actualFuel.getByLabel('Tatsächliche Portionen',{exact:true}).waitFor()
 await actualFuel.getByRole('button',{name:'Aufnahme entfernen'}).click()
 await actualFuel.getByRole('button',{name:'Verpflegungsangaben löschen'}).click()
 await actualFuel.getByText('Verpflegungsangaben entfernt und bestätigt.').waitFor()
 assert.deepEqual(partialFlow.actualFuelFixture.entries,[])
 await coachFuelView.page.reload()
 await coachFuelView.page.getByRole('heading',{name:'Dein Coach',exact:true}).waitFor()
 await coachFuelView.page.getByRole('button',{name:'Coach fragen'}).waitFor({state:'visible'})
 await coachFuelView.page.waitForFunction(()=>!document.querySelector('.co-header .co-ask-action')?.disabled)
 assert.equal(await coachFuel.count(),0,'cleared evidence is no longer shown by Coach')
 assert.deepEqual(coachFuelView.errors,[]);await coachFuelView.ctx.close()
 assert.equal(partialFlow.actualFuelFixture.writes,2)
 assert.equal(partialFlow.actualFuelFixture.inventory[0].quantity,4)
 assert.deepEqual(partialFlow.plan,partialPlan,'no changes to immutable target')
 assert.deepEqual(partialFlow.sessionFixture.review.orderedLaps,partialLaps,'no changes to original FIT fixture')
 assert.deepEqual(partialBrowser.errors,[])
 await partialBrowser.ctx.close()
 // P13.1: same actual browser flow in both isolated builds, no provider writes.
 {
 const splitId='12345678902',missingId='12345678903'
 const logicalFixture={day:fitDay,writes:[],members:null,conflict:false,activities:[
  {id:fitActivity.id,name:'Fixture Einlaufen',date:fitDay+' 19:00:00',sport:'running',distanceM:2000,durationS:720,fitVerified:true},
  {id:splitId,name:'Fixture Hauptteil',date:fitDay+' 19:14:00',sport:'track_running',distanceM:4000,durationS:1200,fitVerified:true},
  {id:missingId,name:'Fixture ohne FIT',date:fitDay+' 20:00:00',sport:'running',distanceM:500,durationS:180,fitVerified:false}],
  aggregate:{distanceM:6000,timerS:1920,elapsedS:2040,unrecordedS:120,weightedAvgHr:143,
   fitSections:{status:'ready',reason:'Fixture',sections:[{activityId:fitActivity.id,lap:1,elapsedS:720,timerS:720,distanceM:2000,intensity:'warmup',avgHr:130},{activityId:splitId,lap:1,elapsedS:1200,timerS:1200,distanceM:4000,intensity:'active',avgHr:150}]},
   planAlignment:{status:'partial',reason:'Uneindeutige Abschnitte bleiben offen.',title:'Fixture Soll',matched:2,plannedSteps:3,rows:[{activityId:fitActivity.id,originalLap:1,step:1,plannedRole:'warmup',timerStoppedS:0},{activityId:splitId,originalLap:1,step:2,plannedRole:'effort',timerStoppedS:0}]}}}
 const logicalFlow={snapshot,plan:fitPlan,writes:[],sessionFixture:fitFlow.sessionFixture,logicalFixture}
 const logicalBrowser=await context('owner',390,844,logicalFlow),lp=logicalBrowser.page
 await lp.locator('.footmobile').getByRole('button',{name:'Analyse',exact:true}).click()
 const panel=lp.locator('.lsa-logical-training')
 const openPanel=async()=>{await panel.locator(':scope > summary').waitFor();if(await panel.getAttribute('open')===null)await panel.locator(':scope > summary').click();await panel.getByText('Aufzeichnungen dieses Trainingstags',{exact:true}).waitFor()}
 const captureLogical=async(name)=>{
  for(const width of [320,390,820,1440]){
   await lp.setViewportSize({width,height:844})
   assert.ok(await lp.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'logical training fits '+width)
   if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true});await lp.screenshot({path:join(dir,'p131-'+name+'-'+width+'.png'),fullPage:true,animations:'disabled'})}
  }
  await lp.setViewportSize({width:390,height:844})
 }
 await openPanel()
 const missing=panel.getByRole('checkbox',{name:/Fixture ohne FIT/})
 assert.ok(await missing.isDisabled(),'missing FIT cannot be selected')
 const connect=panel.getByRole('button',{name:'Als ein Training verbinden'})
 assert.ok(await connect.isDisabled(),'one activity alone is not a group')
 await panel.getByRole('button',{name:'Einlaufen und Hauptteil prüfen'}).click()
 assert.ok(await panel.getByRole('checkbox',{name:/Fixture Hauptteil/}).isChecked())
 assert.deepEqual(logicalFixture.writes,[],'suggestion alone does not write')
 await captureLogical('proposal')
 logicalFixture.conflict=true
 await connect.click()
 await panel.getByRole('alert').filter({hasText:'Zuordnung inzwischen geändert'}).waitFor()
 assert.deepEqual(logicalFixture.writes,[],'conflict does not write')
 await captureLogical('conflict')
 await panel.getByRole('button',{name:'Verknüpfungen neu laden'}).click()
 await panel.getByRole('button',{name:'Einlaufen und Hauptteil prüfen'}).waitFor()
 await panel.getByRole('button',{name:'Einlaufen und Hauptteil prüfen'}).click()
 await connect.click()
 await panel.getByText('Verbundenes Training · 2 Aufzeichnungen',{exact:true}).waitFor()
 assert.deepEqual(logicalFixture.writes,['link'])
 assert.match(await panel.innerText(),/6 km/)
 assert.match(await panel.innerText(),/2:00 min/)
 await panel.locator('.lsa-logical-sections summary').click()
 await panel.getByText('Soll 1 · Einlaufen',{exact:true}).waitFor()
 await panel.getByText('Soll 2 · Belastung',{exact:true}).waitFor()
 await captureLogical('combined')
 await lp.reload({waitUntil:'domcontentloaded'})
 await openPanel()
 await panel.getByText('Verbundenes Training · 2 Aufzeichnungen',{exact:true}).waitFor()
 assert.deepEqual(logicalFixture.writes,['link'],'reload must not write')
 await panel.getByRole('button',{name:'Verknüpfung aufheben'}).click()
 await panel.getByText('Verknüpfung aufgehoben.',{exact:true}).waitFor()
 await panel.getByRole('button',{name:'Als ein Training verbinden'}).waitFor()
 assert.equal(logicalFixture.members,null)
 assert.deepEqual(logicalFixture.writes,['link','undo'])
 assert.deepEqual(logicalFlow.writes,[],'no unrelated plan or external writes')
 assert.deepEqual(logicalBrowser.errors,[])
 await captureLogical('undo')
 await logicalBrowser.ctx.close()
 console.log('P13.1 isolated browser workflow passed: explicit proposal, missing evidence, conflict, link, FIT/plan display, reload and undo.')
 }

 // P16: real Health page, owner-scoped synthetic measurements and actual sessions.
 // Verify no implicit training/weight/cycle mutation, bounded personal evidence,
 // period selection, navigation/reload, partial and unavailable sources.
 {
  const hs=structuredClone(snapshot),date=hs.today
  const days=Array.from({length:90},(_,i)=>coachAddDays(date,i-89))
  hs.health.longRecoveryMetrics=days.map(d=>({metric_date:d,hrv_ms:60,resting_heart_rate:48,sleep_seconds:28800,stress_avg:35,body_battery_max:80}))
  for(const row of hs.health.longRecoveryMetrics.filter(r=>r.metric_date>=coachAddDays(date,-13)))Object.assign(row,{hrv_ms:49,resting_heart_rate:54,sleep_seconds:27000})
  for(const row of hs.health.longRecoveryMetrics.filter(r=>r.metric_date>=coachAddDays(date,-7)&&r.metric_date<date))row.stress_avg=20
  Object.assign(hs.health.longRecoveryMetrics.at(-1),{hrv_ms:45,resting_heart_rate:56,sleep_seconds:21600,stress_avg:100,body_battery_max:0,sleepDetail:{score:68}})
  hs.health.metrics=hs.health.longRecoveryMetrics.slice(-30)
  hs.health.training={runKm7:45,previousRunKm7:42,minutes7:300,previousMinutes7:275,historyStatus:'complete',truncated:false}
  const boardMap=new Map()
  for(let i=-28;i<=0;i++){const start=coachMonday(coachAddDays(date,i));boardMap.set(start,{start,activities:[],manual:[]})}
  for(const [offsets,hour,rpe] of [[[-27,-20,-13,-6],'09',30],[[-25,-18,-11,-4],'19',90]])for(const n of offsets){
   const d=coachAddDays(date,n)
   boardMap.get(coachMonday(d)).activities.push({activity_id:'p16-fixture-'+n,activity_name:'Fixture Run',sport_type:'running',start_time_local:d+'T'+hour+':00:00',duration_s:1800,distance_m:5000,rpe_raw:rpe})
  }
  for(const n of [-24,-17,-10,-3]){
   const d=coachAddDays(date,n)
   boardMap.get(coachMonday(d)).manual.push({id:'p16-kb-'+n,session_date:d,kind:'strength',duration_minutes:30,rpe:5,exercise_ids:['goblet-squat']})
  }
  hs.boards=[...boardMap.values()]
  const flow={snapshot:hs,plan:null,writes:[],healthProfile:{heightCm:172,birthYear:1984,adultConfirmed:true,weighReminder:'off'},
   syncFixture:{sources:{activities:{state:'ok'},health:{state:'ok',latestDate:date},equipment:{state:'manual'},calendar:{state:'manual'},fit:{state:'idle',pending:0,counts:{}}},
    weightEntries:days.slice(-28).map((d,i)=>({weigh_date:d,weight_kg:i<14?70:71.5,state:'confirmed',updated_at:d+'T08:00:00Z',confirmed_at:d+'T08:00:00Z'})),weightTransferAvailable:false}}
  if(secondary)flow.cycle={enabled:true,date,starts:[coachAddDays(date,-10)],revision:'00000000-0000-4000-8000-000000000100',contextAvailable:true,
   context:{status:'learning',lastStart:coachAddDays(date,-10),daysSince:10,intervalCount:0,typical:null,observations:[]}}
  const view=await context('owner',390,844,flow),page=view.page
  const nav=()=>page.locator(page.viewportSize().width>1366?'.sidebar .nav':'.footmobile')
  const goHealth=async()=>{await nav().getByRole('button',{name:'Health',exact:true}).click();await page.getByRole('region',{name:'Gesundheitskompass'}).waitFor()}
  await goHealth()
  const compass=page.getByRole('region',{name:'Gesundheitskompass'})
  await compass.getByText('Erholung im Blick behalten',{exact:true}).waitFor()
  await compass.getByText('45 ms',{exact:true}).waitFor()
  await compass.getByText('20 /100',{exact:true}).waitFor()
  assert.match(await compass.innerText(),/5\/5 erwartete Tagesmesswerte/)
  await compass.locator('.hi-daily-grid .hi-tile').filter({hasText:'Tagesstress'}).getByText('Weniger als sonst',{exact:true}).waitFor()
  assert.match(await compass.innerText(),/Schlaf Raum geben/)
  const development=page.getByRole('region',{name:'Gesundheitsentwicklung'})
  const patterns=page.getByRole('region',{name:'Persönliche Muster'})
  await chooseHealth(page,'Entwicklung')
  await development.getByRole('heading',{name:'Dein Wochenreport'}).waitFor()
  await chooseHealth(page,'Zusammenhänge')
  await patterns.getByText('Kettlebell',{exact:true}).waitFor()
  await patterns.getByText('Start ab 18 Uhr',{exact:true}).waitFor()
  await patterns.getByText('Locker · RPE 1–4',{exact:true}).waitFor()
  await patterns.getByText('Belastung und Erholung im Wochenvergleich',{exact:true}).waitFor()
  await chooseHealth(page,'Gewicht')
  const weightContext=page.locator('.hi-weight-context')
  await weightContext.getByText('Deine Entwicklung im Zusammenhang',{exact:true}).waitFor()
  assert.match(await weightContext.innerText(),/Gewichtsmedian ist gestiegen/)
  await chooseHealth(page,'Übersicht')
  if(secondary)await page.getByRole('region',{name:'Persönlicher Zykluskontext'}).getByText(/Der Coach lernt noch/).waitFor()
  else assert.equal(await page.locator('.hi-cycle').count(),0,'no cycle data on primary')
  if(visualDir){
   const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true})
   for(const width of [320,390,820,1440]){
    await page.setViewportSize({width,height:width>=820?1000:844})
    await chooseHealth(page,'Übersicht')
    await compass.waitFor()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P16 Health fits '+width)
    const checkFiveTileRows=async(grid,name)=>{
     const rows=await grid.evaluate(el=>{
      const rect=el.getBoundingClientRect(),tiles=Array.from(el.children).map(child=>child.getBoundingClientRect()),groups=[]
      for(const tile of tiles){
       const row=groups.find(group=>Math.abs(group.top-tile.top)<=1)
       if(row){row.count++;row.right=Math.max(row.right,tile.right)}
       else groups.push({top:tile.top,count:1,left:tile.left,right:tile.right})
      }
      return {counts:groups.map(row=>row.count),fills:groups.every(row=>Math.abs(row.left-rect.left)<=2&&Math.abs(row.right-rect.right)<=2)}
     })
     assert.deepEqual(rows.counts,width<=600?[2,2,1]:width<1200?[3,2]:[5],'P21 balanced Health '+name+' '+width)
     assert.equal(rows.fills,true,'P21 Health tiles fill each row '+name+' '+width)
    }
    await checkFiveTileRows(compass.locator('.hi-daily-grid'),'current')
    await compass.screenshot({path:join(dir,'p16-health-compass-'+width+'.png'),animations:'disabled'})
    if(secondary)await page.locator('.hi-cycle').screenshot({path:join(dir,'p16-health-cycle-'+width+'.png'),animations:'disabled'})
    await chooseHealth(page,'Entwicklung')
    await development.getByRole('button',{name:'7 Tage',exact:true}).click()
    await checkFiveTileRows(development.locator('.hi-trend-grid'),'7 days')
    await development.screenshot({path:join(dir,'p16-health-weekly-'+width+'.png'),animations:'disabled'})
    await development.getByRole('button',{name:'28 Tage',exact:true}).click()
    await development.getByRole('heading',{name:'Dein 28-Tage-Report'}).waitFor()
    await checkFiveTileRows(development.locator('.hi-trend-grid'),'28 days')
    await development.screenshot({path:join(dir,'p16-health-month-'+width+'.png'),animations:'disabled'})
    await chooseHealth(page,'Zusammenhänge')
    await patterns.screenshot({path:join(dir,'p16-health-patterns-'+width+'.png'),animations:'disabled'})
    if(width===390||width===1440){
     await chooseHealth(page,'Gewicht')
     await weightContext.screenshot({path:join(dir,'p16-health-weight-context-'+width+'.png'),animations:'disabled'})
    }
   }
   await page.setViewportSize({width:390,height:844})
  }
  for(const [label,name] of [['Entwicklung','health-trends'],['Zusammenhänge','health-patterns'],['Gewicht','health-weight']]){
   await chooseHealth(page,label)
   await visualWorkspace(page,name)
  }
  await chooseHealth(page,'Übersicht')
  await visualWorkspace(page,'health')
  await compass.getByRole('button',{name:'Training im Coach prüfen'}).click()
  await page.locator('.co-home.active').waitFor()
  await goHealth()
  await page.reload({waitUntil:'domcontentloaded'})
  await goHealth()
  await compass.getByText('45 ms',{exact:true}).waitFor()
  assert.deepEqual(flow.writes,[],'P16 insights do not write schedules, health values or preferences')
  // Replace today's observations with a real missing-data state and fail the
  // shared snapshot; the read-only health fallback still shows facts, not load.
  flow.snapshot.health.longRecoveryMetrics.at(-1).hrv_ms=null
  flow.snapshot.health.longRecoveryMetrics.at(-1).sleep_seconds=null
  flow.snapshot.health.metrics.at(-1).hrv_ms=null
  flow.snapshot.health.metrics.at(-1).sleep_seconds=null
  flow.snapshot.health.gapReport={metric_date:date,reason:'not_worn',reported_at:date+'T10:00:00Z'}
  flow.p16SnapshotUnavailable=true
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click()
  await compass.getByText(/3\/5 erwartete Tagesmesswerte/).waitFor()
  await compass.getByText('Trainingsbelastung derzeit nicht vollständig verfügbar.').waitFor()
  await page.locator('.health-dashboard').getByText(/Deine Angabe: Uhr geladen \/ nicht getragen/).waitFor()
  if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');await compass.screenshot({path:join(dir,'p16-health-data-gap-390.png'),animations:'disabled'})}
  flow.p16HealthUnavailable=true
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click()
  await page.getByRole('alert').filter({hasText:'Gesundheitsdaten konnten nicht geladen werden.'}).waitFor()
  assert.equal(await compass.count(),0,'failed reads cannot retain a current-looking health compass')
  flow.p16SnapshotUnavailable=false;flow.p16HealthUnavailable=false
  await page.getByRole('button',{name:'Aktualisieren',exact:true}).click()
  await compass.getByText(/3\/5 erwartete Tagesmesswerte/).waitFor()
  assert.deepEqual(flow.writes,[])
  assert.deepEqual(view.errors,[])
  await view.ctx.close()
  console.log('P16 isolated Health intelligence: compass, personal patterns, report periods, all widths, reload, fallback, missing measurements and no writes passed.')
 }

 // P17: same strategy with normal measurements and isolated daily caution.
 {
  const ps=structuredClone(snapshot),date=ps.today,monday=coachMonday(date)
  const race=coachAddDays(monday,45)
  ps.goal={goal:{race_date:race,race_name:'Synthetic Loop Ultra',distance_km:100,preparation_mode:'classic'}}
  ps.racePortfolio={primary:ps.goal.goal,others:[]}
  ps.life={context:{illness_state:'well',return_started_on:null,blocked_periods:[],run_reviews:[]},runs:[],trainingRhythm:rhythm}
  delete ps.goalRoute;delete ps.health.gapReport
  ps.life.goalStrategy={race_date:race,race_name:ps.goal.goal.race_name,course_mode:'laps',loop_km:6.7}
  ps.health.metrics=Array.from({length:30},(_,i)=>({metric_date:coachAddDays(date,i-29),hrv_ms:60,resting_heart_rate:48,sleep_seconds:28800}))
  ps.health.longRecoveryMetrics=ps.health.metrics
  ps.health.training={runKm7:44,previousRunKm7:44,historyStatus:'complete',truncated:false}
  ps.boards=[{start:monday,activities:[],manual:[]},...Array.from({length:8},(_,i)=>{
   const start=coachAddDays(monday,-7*(i+1))
   return {start,manual:[],activities:[[1,8,50],[3,8,50],[5,8,50],[6,20,120]].map(([offset,km,min])=>({activity_id:'p17-'+i+'-'+offset,activity_name:'Synthetic run',start_time_local:coachAddDays(start,offset)+'T09:00:00',sport_type:'running',distance_m:km*1000,duration_s:min*60,rpe_raw:40,feeling_raw:75}))}
  })]
  ps.plans={entries:[],historyFrom:coachAddDays(date,-45)}
  ps.options={options:[],choices:[]}
  const before=buildSevenDayCoach(ps)
  assert.ok(before.days.some(d=>d.kind==='long'&&d.minutes>=90),'P17 genuine longer run within established capacity')
  ps.health.metrics.at(-1).hrv_ms=45
  const after=buildSevenDayCoach(ps)
  assert.ok(after.days.every(d=>!['long','intervals','tempo'].includes(d.kind)),'P17 isolated daily caution blocks long and quality')
  const flow={snapshot:ps,plan:null,writes:[]},view=await context('owner',390,844,flow),page=view.page,nav=page.locator('.footmobile')
  async function captureP17(name,region){
   for(const width of [320,390,820,1440]){
    await page.setViewportSize({width,height:900})
    await page.evaluate(async()=>{await document.fonts.ready})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P17 overflow '+name+' '+width)
    if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true});await region.screenshot({path:join(dir,'p17-'+name+'-'+width+'.png'),animations:'disabled'})}
   }
   await page.setViewportSize({width:390,height:844})
  }
  await nav.getByRole('button',{name:'Goals',exact:true}).click()
  await chooseGoals(page,'Trainingsfahrplan')
  const roadmap=page.getByRole('region',{name:'Dein langfristiger Trainingsfahrplan'})
  await roadmap.waitFor()
  await roadmap.getByText(/Schlüsselreiz:/).waitFor()
  await visualWorkspace(page,'goals-roadmap')
  assert.match(await roadmap.innerText(),/Rundenrhythmus/)
  await roadmap.getByText('Wie dein Coach plant',{exact:true}).click()
  assert.match(await roadmap.innerText(),/8 gemessenen/)
  await roadmap.getByText('Wie dein Coach plant',{exact:true}).click()
  await captureP17('roadmap',roadmap)
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  const budget=page.getByRole('region',{name:'Dein Laufumfang und Wochenziele'})
  await budget.getByText('Diese Woche · Mo–So',{exact:true}).waitFor()
  await budget.getByText(/Strategischer Block:/).waitFor()
  assert.equal(await budget.getByLabel('Laufende Kalenderwoche').locator('.wti-preview-day').count(),7)
  assert.match(await budget.innerText(),/Strategischer Rahmen:/)
  await captureP17('week',budget)
  await page.getByRole('button',{name:'Trainingsentwicklung öffnen'}).click()
  const intelligence=page.getByRole('region',{name:'Trainingsentwicklung'})
  await intelligence.waitFor()
  assert.equal(await intelligence.locator('.ti-column').count(),12)
  await captureP17('intelligence',intelligence)
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  await budget.getByRole('button',{name:'Trainingsfahrplan'}).click()
  await roadmap.getByText(/Schlüsselreiz:/).waitFor()
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  await budget.getByText('Diese Woche · Mo–So',{exact:true}).waitFor()
  await page.reload({waitUntil:'domcontentloaded'})
  await nav.getByRole('button',{name:'Goals',exact:true}).click()
  await chooseGoals(page,'Trainingsfahrplan')
  await roadmap.getByText(/Schlüsselreiz:/).waitFor()
  assert.deepEqual(flow.writes,[],'P17 navigation never writes workouts or health')
  assert.deepEqual(view.errors,[])
  await view.ctx.close()
  console.log('P17 isolated browser workflow: strategy, longer supported session, daily caution, 4 widths and reload.')
 }
 // P19: short participation and a protected next taper are distinct.
 {
  const ps=structuredClone(snapshot),date=ps.today,monday=coachMonday(date),prior=coachAddDays(date,-1)
  const short={id:'00000000-0000-4000-8000-000000000190',race_date:coachAddDays(date,-10),race_name:'Synthetic shorter event',distance_km:8,preparation_mode:'participation'}
  const goal={id:'00000000-0000-4000-8000-000000000191',race_date:coachAddDays(date,6),race_name:'Synthetic taper race',distance_km:55,preparation_mode:'classic'}
  ps.goal={goal};ps.racePortfolio={primary:goal,others:[short]};delete ps.goalRoute;delete ps.health.gapReport
  ps.life={context:{illness_state:'well',return_started_on:null,blocked_periods:[],run_reviews:[]},runs:[],trainingRhythm:rhythm}
  ps.health.metrics=Array.from({length:31},(_,i)=>({metric_date:coachAddDays(date,i-30),hrv_ms:60,resting_heart_rate:48,sleep_seconds:28800}))
  ps.health.longRecoveryMetrics=ps.health.metrics
  ps.health.training={runKm7:32,previousRunKm7:32,historyStatus:'complete',truncated:false}
  const run=(d,id,km,rpe,feeling)=>({activity_id:id,sport_type:'running',start_time_local:d+'T09:00:00',distance_m:km*1000,duration_s:km*360,rpe_raw:rpe,feeling_raw:feeling})
  ps.boards=[{start:monday,activities:[{activity_id:'p19-ball',sport_type:'soccer',start_time_local:prior+'T18:00:00',duration_s:4200,rpe_raw:70}],manual:[]},...Array.from({length:8},(_,i)=>{
   const start=coachAddDays(monday,-7*(i+1))
   return {start,manual:[],activities:[1,3,5,6].map((n,j)=>run(coachAddDays(start,n),'p19-'+i+'-'+j,8,40,75))}
  })]
  const rb=ps.boards.find(b=>b.start===coachMonday(short.race_date))
  rb.activities=rb.activities.filter(a=>a.start_time_local.slice(0,10)!==short.race_date)
  rb.activities.push(run(short.race_date,'p19-short',8,80,75))
  ps.boards[1].activities.at(-1).feeling_raw=25
  const option=(weekday,title,sport)=>({weekday,title,sport,code:'p19-slot-'+weekday,enabled:true,start_time:'18:00'})
  ps.options={options:[option(1,'Football','football'),option(2,'ORC Track','running'),option(3,'ORC Run','running'),option(6,'ORC Track','running')],choices:[]}
  ps.plans={entries:[],historyFrom:coachAddDays(date,-45)}
  const plan=buildSevenDayCoach(ps)
  assert.ok(plan.raceReturn.active&&plan.days.some(d=>d.taperIntent?.conditional),'P19 guarded conditional preview')
  assert.ok(plan.days.filter(d=>d.taperIntent?.conditional).every(d=>!d.approvable&&d.kind==='recovery'))
  const flow={snapshot:ps,plan:null,writes:[]},view=await context('owner',390,844,flow),page=view.page
  await page.locator('.footmobile').getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  const budget=page.getByRole('region',{name:'Dein Laufumfang und Wochenziele'})
  try{
   await budget.getByRole('heading',{name:'Tapering',exact:true}).waitFor({timeout:15000})
  }catch(error){
   console.log('P19 rendered fixture:',(await page.locator('body').innerText()).slice(0,12000),'errors:',view.errors,'snapshot reads:',flow.snapshotReads)
   throw error
  }
  await budget.getByText('Fußball',{exact:true}).waitFor()
  await budget.getByText('Erledigt',{exact:true}).waitFor()
  await budget.getByText('ORC Run · locker',{exact:true}).waitFor()
  assert.match(await budget.innerText(),/Nur nach Neubewertung/)
  assert.match(await budget.innerText(),/Synthetic taper race/)
  for(const width of [320,390,820,1440]){
   await page.setViewportSize({width,height:900})
   await page.evaluate(async()=>{await document.fonts.ready})
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P19 overflow '+width)
   if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true});await budget.screenshot({path:join(dir,'p19-agenda-'+width+'.png'),animations:'disabled'})}
  }
  await page.setViewportSize({width:390,height:844})
  // Cross-surface contract: a future conditional session must be the same
  // on the agenda, decision dialog, calendar week, day detail and month.
  const conditional=plan.days.find(d=>d.date<=coachAddDays(monday,6)&&d.taperIntent?.conditional)
  assert.ok(conditional)
  const title=conditional.taperIntent.title,amount=conditional.taperIntent.minutes+' Min.'
  const label=conditional.date.slice(8,10)+'.'+conditional.date.slice(5,7)+'.'
  const agenda=budget.getByLabel('Laufende Kalenderwoche').locator('.wti-preview-day.is-conditional').filter({hasText:label})
  const captureHarmony=async(name,region)=>{
   for(const width of [320,390,820,1440]){
    await page.setViewportSize({width,height:900})
    await page.evaluate(async()=>{await document.fonts.ready})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'Coach/calendar overflow '+name+' '+width)
    assert.ok(await region.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Coach/calendar region overflow '+name+' '+width)
    if(name==='week'){
     const dateLabels=await region.locator('.hwb-day-header .hwb-day-hint').evaluateAll(labels=>labels.filter(el=>el.textContent.trim()).map(el=>{
      const range=document.createRange();range.selectNodeContents(el)
      const text=range.getBoundingClientRect(),header=el.closest('.hwb-day-header').getBoundingClientRect()
      return {text:el.textContent,fit:text.left>=header.left+2&&text.right<=header.right-2}
     }))
     assert.ok(dateLabels.some(label=>label.text==='Ausgewählt')&&dateLabels.every(label=>label.fit),'P21 calendar date labels fit '+width+' '+JSON.stringify(dateLabels))
    }
    if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true});await region.screenshot({path:join(dir,'p20a-'+name+'-'+width+'.png'),animations:'disabled'})}
   }
   await page.setViewportSize({width:390,height:844})
  }
  await chooseCoach(page,'Heute')
  const tomorrow=page.getByRole('region',{name:'Ausblick auf morgen'})
  await tomorrow.getByText(title,{exact:true}).waitFor()
  assert.ok((await tomorrow.innerText()).includes(amount+' · vorläufig'))
  assert.match(await tomorrow.innerText(),/Nur nach Neubewertung/)
  await captureHarmony('tomorrow',tomorrow)
  await chooseCoach(page,'Trainingswoche')
  await agenda.getByText(title,{exact:true}).waitFor()
  assert.ok((await agenda.innerText()).includes(amount))
  await agenda.click()
  const modal=page.getByRole('dialog',{name:'Coach-Tagesentscheidung'})
  await modal.waitFor()
  await modal.getByRole('heading',{name:title,exact:true}).waitFor()
  assert.match(await modal.innerText(),/Erholung|Wiedereinstieg/)
  assert.match(await modal.innerText(),/Nur nach Neubewertung/)
  assert.ok((await modal.innerText()).includes(amount))
  assert.equal(await modal.getByRole('button',{name:/Annehmen · Entwurf prüfen|Trainingsvariante auswählen/}).count(),0)
  const decisionCard=modal.locator('.cdl-choice')
  assert.ok((await decisionCard.innerText()).includes(amount+' · vorläufig, nicht freigegeben'))
  assert.match(await decisionCard.innerText(),/Erholungstag annehmen/)
  // The explicitly opened day should be visible before the long general race context.
  assert.ok(await decisionCard.evaluate(el=>{const box=el.getBoundingClientRect(),dialog=el.closest('dialog').getBoundingClientRect();return box.top<dialog.bottom-150}),'conditional daily decision is below the visible dialog')
  await captureHarmony('decision',modal)
  await captureHarmony('decision-card',decisionCard)
  await page.keyboard.press('Escape')
  await modal.waitFor({state:'hidden'})
  const week=page.getByRole('region',{name:'Wochenübersicht mit echten Garmin-Aktivitäten und Gesundheitsdaten'})
  const row=week.locator('[data-coach-day="'+conditional.date+'"]')
  await row.getByText(title,{exact:true}).waitFor()
  assert.ok((await row.innerText()).includes(amount+' · Nur nach Neubewertung'))
  assert.match(await row.innerText(),/nicht freigegeben/)
  assert.equal(await row.locator('.hwb-quick-segment').count(),0,'no ambiguous approval controls on conditional session')
  await captureHarmony('week',week)
  await row.getByRole('button').first().click()
  const detail=page.getByLabel('Coach-Hinweis für diesen Tag')
  await detail.getByText(title,{exact:true}).waitFor()
  assert.ok((await detail.innerText()).includes(amount+' · Nur nach Neubewertung'))
  assert.match(await detail.innerText(),/kein Workout/)
  await captureHarmony('day',detail)
  await page.getByRole('button',{name:'Monat',exact:true}).click()
  const month=page.getByRole('region',{name:'Monatsübersicht Trainingskalender'})
  const dateLabel=new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',dateStyle:'full'}).format(new Date(conditional.date+'T12:00:00Z'))
  const cell=month.getByRole('button',{name:new RegExp('^'+dateLabel)})
  await cell.getByText(title,{exact:true}).waitFor()
  await cell.getByText(amount,{exact:true}).waitFor()
  assert.match(await month.locator('.cmb-legend').innerText(),/Nur nach Neubewertung, nicht freigegeben/)
  assert.ok((await cell.getAttribute('aria-label')).includes(amount+' · Nur nach Neubewertung'))
  await captureHarmony('month',month)
  await page.getByRole('button',{name:'Woche',exact:true}).click()
  await row.getByText(title,{exact:true}).waitFor()
  await page.reload({waitUntil:'domcontentloaded'})
  await row.getByText(title,{exact:true}).waitFor()
  assert.equal(await row.locator('.hwb-quick-segment').count(),0)
  await page.locator('.footmobile').getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  await budget.getByText('ORC Run · locker',{exact:true}).waitFor()
  await page.reload({waitUntil:'domcontentloaded'})
  await budget.getByText('ORC Run · locker',{exact:true}).waitFor()
  assert.deepEqual(flow.writes,[],'P19 conditional structure never writes')
  assert.deepEqual(view.errors,[])
  await view.ctx.close()
  console.log('P19 taper agenda: guarded outlook, actual football, race, navigation, reload, four viewport widths, no writes.')
 }
 // P20: exercise the fully populated read-only intelligence and an actual plan correction.
 // The older boards deliberately arrive through the separate archive extension.
 {
  const ps=structuredClone(snapshot),date=ps.today,monday=coachMonday(date),race=coachAddDays(monday,45)
  ps.goal={goal:{race_date:race,race_name:'Synthetic future race',distance_km:50,preparation_mode:'classic'}}
  ps.racePortfolio={primary:ps.goal.goal,others:[]}
  ps.life={context:{illness_state:'well',return_started_on:null,blocked_periods:[],run_reviews:[]},runs:[],trainingRhythm:rhythm}
  delete ps.goalRoute;delete ps.health.gapReport
  ps.health.metrics=Array.from({length:31},(_,i)=>({metric_date:coachAddDays(date,i-30),hrv_ms:60,resting_heart_rate:48,sleep_seconds:28800}))
  ps.health.longRecoveryMetrics=ps.health.metrics
  ps.health.training={runKm7:15,previousRunKm7:20,historyStatus:'complete',truncated:false}
  ps.options={options:[],choices:[]};ps.plans={entries:[],historyFrom:coachAddDays(date,-45)}
  const run=(d,id,km,pace)=>({activity_id:id,sport_type:'running',activity_name:'Synthetic road run '+id,start_time_local:d+'T09:00:00',distance_m:km*1000,duration_s:km*pace,average_heart_rate:144,elevation_gain_m:'20',rpe_raw:40,feeling_raw:75})
  const history=Array.from({length:15},(_,i)=>{
   const start=coachAddDays(monday,-7*(i+1))
   return {start,manual:[],activities:[0,1,3,5].map(n=>run(coachAddDays(start,n),'p20-'+i+'-'+n,i<4?5:10,i<4?340:360))}
  })
  history[2].activities[0].sport_type='trail_running';history[2].activities[0].activity_name='Synthetic trail'
  history[2].activities[1].elevation_gain_m='1000';history[2].activities[2].elevation_gain_m=null
  ps.boards=[{start:monday,manual:[],activities:[run(monday,'p20-now',5,340),{activity_id:'p20-bike',sport_type:'cycling',start_time_local:monday+'T18:00:00',distance_m:100000,duration_s:14400}]},...history.slice(0,8)]
  ps.trendBoards=history.slice(8)
  const expected=buildSevenDayCoach(ps),changed=expected.days.filter(d=>d.weeklyAdjustment)
  assert.equal(changed.length,1,'P20 fixture has exactly one real weekly budget adjustment')
  assert.deepEqual(changed[0].weeklyAdjustment,{from:40,to:30})
  const flow={snapshot:ps,plan:null,writes:[]},view=await context('owner',390,844,flow),page=view.page,nav=page.locator('.footmobile')
  const intelligence=page.locator('.page.active').getByRole('region',{name:'Trainingsentwicklung'}),budget=page.getByRole('region',{name:'Dein Laufumfang und Wochenziele'})
  async function captureP20(name,region){
   for(const width of [320,390,820,1440]){
    await page.setViewportSize({width,height:900})
    await page.evaluate(async()=>{await document.fonts.ready})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P20 overflow '+name+' '+width)
    assert.ok(await region.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'P20 region overflow '+name+' '+width)
    assert.ok(await region.evaluate(el=>Array.from(el.querySelectorAll('.ti-evidence > div, .ti-metrics > div, .ti-evidence small, .ti-metrics small, .ti-metrics p')).every(card=>card.scrollWidth<=card.clientWidth+1)),'P20 inset overflow '+name+' '+width)
    if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true});await region.screenshot({path:join(dir,'p20-'+name+'-'+width+'.png'),animations:'disabled'})}
   }
   await page.setViewportSize({width:390,height:844})
  }
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  await page.locator('.workspace-summary').getByText(/Laufumfang ist deutlich zurückgegangen/).waitFor()
  assert.equal(await page.locator('.co-home.active .ti-column').count(),0,'no full duplicate chart on Coach')
  await page.getByRole('button',{name:'Trainingsentwicklung öffnen'}).click()
  await intelligence.getByRole('heading',{name:/Laufumfang ist deutlich zurückgegangen/}).waitFor()
  assert.equal(await intelligence.locator('.ti-column').count(),12)
  assert.equal(await intelligence.locator('.ti-column.is-alert').count(),4,'decline marks the four completed recent weeks')
  assert.match(await intelligence.locator('.ti-column.is-partial').getAttribute('aria-label'),/5 km · unvollständig/)
  assert.equal(await intelligence.locator('.ti-evidence > div').count(),3)
  assert.match(await intelligence.locator('.ti-evidence').innerText(),/40 km[\s\S]*20 km[\s\S]*-50\s*%/)
  assert.equal(await intelligence.locator('.ti-metrics > div').count(),4)
  assert.match(await intelligence.locator('.ti-metrics').innerText(),/6:00.*5:40/)
  assert.match(await intelligence.locator('.ti-metrics').innerText(),/11\/11/)
  await intelligence.getByText('Wochenwerte und auffällige Einheiten',{exact:true}).click()
  await intelligence.getByText(/3 Ausschlüsse aus dem Tempo-Vergleich/).click()
  assert.match(await intelligence.innerText(),/Synthetic trail[\s\S]*Mehr als 15 Hm\/km[\s\S]*Höhenmeter fehlen/)
  await captureP20('rich-expanded',intelligence)
  await intelligence.getByText('Wochenwerte und auffällige Einheiten',{exact:true}).click()
  await intelligence.getByText(/3 Ausschlüsse aus dem Tempo-Vergleich/).click()
  await captureP20('rich',intelligence)
  assert.equal(await intelligence.locator('.ti-scale').count(),1,'P21 chart scale is based on actual values')
  assert.match(await intelligence.locator('.ti-scale').innerText(),/40[\s\S]*20[\s\S]*0/)
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await page.locator('.cdb-root [data-assessment-tone]').waitFor()
  await assertAssessmentMarks(page,'Coach today',true)
  assert.ok(await page.locator('.co-home.active .cdb-primary').evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('.co-home.active .cdb-reason-detail')) & Node.DOCUMENT_POSITION_FOLLOWING)),'P21 primary action precedes optional evidence')
  await visualWorkspace(page,'coach')
  await chooseCoach(page,'Trainingswoche')
  await budget.getByText('Diese Woche · Mo–So',{exact:true}).waitFor()
  await visualWorkspace(page,'coach-week')
  assert.equal(await budget.getByLabel('Laufende Kalenderwoche').locator('.wti-preview-day').count(),7)
  assert.match(await budget.locator('.wti-past-day').innerText(),/Erledigt[\s\S]*5 km/)
  assert.equal(await budget.locator('.wti-current-day').count(),1)
  assert.equal(await budget.locator('.wti-adjusted-day').count(),1)
  assert.match(await budget.locator('.wti-adjusted-day').innerText(),/Geändert[\s\S]*40 Min\.[\s\S]*30 Min\./)
  await budget.getByText('Ich habe offene Vorschläge angepasst.',{exact:true}).waitFor()
  await captureP20('plan-adjusted',budget)
  assert.ok(await budget.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('.co-home.active .workspace-summary')) & Node.DOCUMENT_POSITION_FOLLOWING)),'weekly agenda before summary link')
  await nav.getByRole('button',{name:'Analyse',exact:true}).click()
  await page.getByRole('button',{name:'Entwicklung Fortschritt & Trends'}).click()
  await intelligence.getByRole('heading',{name:/Laufumfang ist deutlich zurückgegangen/}).waitFor()
  assert.equal(await intelligence.locator('.ti-column').count(),12)
  assert.equal(await intelligence.locator('.ti-column.is-alert').count(),4)
  assert.match(await intelligence.locator('.ti-evidence').innerText(),/40 km[\s\S]*20 km[\s\S]*-50\s*%/)
  assert.deepEqual(flow.writes,[],'P21 analysis uses existing read-only evidence')
  await visualWorkspace(page,'analysis')
  await captureP20('analysis-rich',intelligence)
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  await budget.locator('.wti-adjusted-day').waitFor()
  // Actual budget correction must follow the same dated proposal into Calendar.
  const adjustment=changed[0]
  await budget.locator('.wti-adjusted-day').click()
  const adjustmentDialog=page.getByRole('dialog',{name:'Coach-Tagesentscheidung'})
  await adjustmentDialog.getByRole('heading',{name:adjustment.title,exact:true}).waitFor()
  assert.match(await adjustmentDialog.innerText(),/40 Min\.[\s\S]*30 Min\./)
  await captureP20('adjustment-decision',adjustmentDialog)
  await page.keyboard.press('Escape')
  await adjustmentDialog.waitFor({state:'hidden'})
  const calendarAdjustment=page.locator('[data-coach-day="'+adjustment.date+'"]')
  await calendarAdjustment.getByText(adjustment.title,{exact:true}).waitFor()
  assert.match(await calendarAdjustment.innerText(),/40 Min\.[\s\S]*30 Min\./)
  await captureP20('adjustment-calendar',calendarAdjustment)
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  await budget.locator('.wti-adjusted-day').waitFor()
  await page.getByRole('button',{name:'Coach fragen',exact:true}).click()
  const ask=page.getByRole('dialog',{name:'Coach fragen'})
  await ask.waitFor()
  const questions=[
   ['Wie hat sich mein Umfang entwickelt?','Deine letzten vier Wochen im Vergleich.',/40 km\/Woche[\s\S]*20 km\/Woche/],
   ['Wie konstant laufe ich?','Deine Trainingsroutine.',/11 von 11/],
   ['Werde ich bei ähnlichem Puls schneller?','Tempo bei vergleichbarem Puls.',/6:00 → 5:40 min\/km bei 140–149 bpm/]
  ]
  for(const [question,title,evidence] of questions){
   await ask.getByRole('button',{name:question,exact:true}).click()
   const reply=ask.locator('.ask-turn').last()
   await reply.getByText(title,{exact:true}).waitFor()
   assert.match(await reply.innerText(),evidence)
   await captureP20('reply-'+(questions.findIndex(q=>q[0]===question)+1),reply)
  }
  await captureP20('ask',ask)
  await page.keyboard.press('Escape')
  await ask.waitFor({state:'hidden'})
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('.workspace-summary').getByText(/Laufumfang ist deutlich zurückgegangen/).waitFor()
  assert.equal(await budget.locator('.wti-adjusted-day').count(),1,'P20 derived correction survives reload without a write')
  // An incomplete snapshot must not retain an earlier comparison or offer unsupported questions.
  flow.snapshot.boards=flow.snapshot.boards.slice(0,3);flow.snapshot.trendBoards=[]
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('.workspace-summary').getByText('Noch kein eindeutiger Trainingsbefund.',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Trainingsentwicklung öffnen'}).click()
  await intelligence.getByRole('heading',{name:'Noch kein eindeutiger Trainingsbefund.'}).waitFor()
  assert.equal(await intelligence.locator('.ti-evidence').count(),0)
  assert.equal(await intelligence.locator('.ti-gap').count(),9)
  assert.equal(await intelligence.getByText('TEMPO BEI ÄHNLICHEM PULS',{exact:true}).count(),0)
  await captureP20('missing',intelligence)
  await nav.getByRole('button',{name:'Analyse',exact:true}).click()
  await page.getByRole('button',{name:'Entwicklung Fortschritt & Trends'}).click()
  await intelligence.getByRole('heading',{name:'Noch kein eindeutiger Trainingsbefund.'}).waitFor()
  assert.equal(await intelligence.locator('.ti-evidence').count(),0)
  assert.equal(await intelligence.locator('.ti-gap').count(),9)
  await visualWorkspace(page,'analysis-missing')
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(page,'Trainingswoche')
  await page.locator('.workspace-summary').getByText('Noch kein eindeutiger Trainingsbefund.',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Coach fragen',exact:true}).click()
  await ask.waitFor()
  for(const [question] of questions)assert.equal(await ask.getByRole('button',{name:question,exact:true}).count(),0)
  await page.keyboard.press('Escape')
  await ask.waitFor({state:'hidden'})
  assert.deepEqual(flow.writes,[],'P20 read-only evidence and planning proposals never write')
  assert.deepEqual(view.errors,[])
  await view.ctx.close()
  console.log('P20 Training Intelligence: 12 weeks, 4v4 decline, pulse exclusions, all metrics, actual current week, one visible plan correction, three data-grounded questions, missing-data fallback, reload, four viewport widths, no writes.')
 }
 // P18: the existing owner snapshot drives the real integrated Cockpit.
 {
  const cs=structuredClone(snapshot),date=cs.today,prior=coachAddDays(date,-1),raceDate=coachAddDays(date,2)
  const next={id:'00000000-0000-4000-8000-000000000088',race_date:raceDate,race_name:'Synthetic next race',distance_km:10,preparation_mode:'participation'}
  cs.racePortfolio={primary:cs.goal.goal,others:[next]}
  const activity={id:'12345678908',date:prior+' 09:00:00',sport:'running',name:'Synthetic Cockpit run',distanceM:6400,durationS:2400,avgHr:130,detailStatus:'complete',hrSamples:0,laps:0}
  const actual={activity_id:activity.id,activity_name:activity.name,start_time_local:activity.date,sport_type:activity.sport,distance_m:activity.distanceM,duration_s:activity.durationS}
  cs.boards=[{start:coachMonday(date),activities:[],manual:[]},{start:coachMonday(prior),activities:[actual,actual],manual:[]}]
  // A single board for each week, including a run recorded during this week.
  if(cs.boards[0].start===cs.boards[1].start)cs.boards=[cs.boards[1]]
  const flow={snapshot:cs,plan:null,writes:[],sessionFixture:{activity,detail:{activity,details:{status:'complete',hrSampleCount:0,lapCount:0,samples:[],fetchedAt:null}}}}
  const view=await context('owner',390,844,flow),page=view.page,nav=page.locator('.footmobile')
  const cockpit=page.locator('.page.active .athlete-cockpit')
  await cockpit.waitFor()
  const race=cockpit.getByRole('region',{name:'Nächster Wettkampf'})
  const runs=cockpit.getByRole('region',{name:'Letzte Laufaufzeichnungen'})
  await race.getByRole('heading',{name:next.race_name,exact:true}).waitFor()
  assert.match(await race.innerText(),/2\s*Tage/)
  assert.equal(await runs.locator('.athlete-run').count(),1)
  await runs.getByText('6,4 km · 40 min',{exact:true}).waitFor()
  for(const width of [320,390,820,1440]){
   await page.setViewportSize({width,height:900})
   await page.evaluate(async()=>{await document.fonts.ready})
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'P18 Cockpit overflow '+width)
   if(visualDir){const dir=join(visualDir,secondary?'secondary':'primary');mkdirSync(dir,{recursive:true});await cockpit.screenshot({path:join(dir,'p18-cockpit-'+width+'.png'),animations:'disabled'})}
  }
  await page.setViewportSize({width:390,height:844})
  await race.getByRole('button',{name:'Race Prep',exact:true}).click()
  await page.locator('.race-prep-page.active').waitFor()
  assert.deepEqual(await page.evaluate(()=>history.state.garminAiNavigation.route),{page:'race',goalId:next.id,goalKey:JSON.stringify([next.race_date,next.race_name])})
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await cockpit.waitFor()
  await runs.locator('.athlete-run').click()
  await page.locator('.page.active .training-view-nav').waitFor()
  assert.equal(await page.evaluate(()=>history.state.garminAiNavigation.route.activityId),activity.id)
  await page.locator('.page.active [aria-label="Persönliches Coach-Fazit"]').waitFor()
  assert.deepEqual(view.errors,[],'session analysis is rendered without errors')
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await cockpit.waitFor()
  await page.reload({waitUntil:'domcontentloaded'})
  await cockpit.waitFor()
  await race.getByRole('heading',{name:next.race_name,exact:true}).waitFor()
  // Explicit unavailable snapshot: no stale race or completed recording card.
  flow.p16SnapshotUnavailable=true
  await page.evaluate(()=>window.dispatchEvent(new Event('garmin-ai-coach-changed')))
  await cockpit.waitFor({state:'hidden'})
  assert.deepEqual(flow.writes,[],'P18 navigation makes no provider/plan/health write')
  assert.deepEqual(view.errors,[])
  await view.ctx.close()
  console.log('P18 isolated Cockpit: next event identity, recorded run, both routes, reload, unavailable snapshot and four widths.')
 }
 const cycleSnapshot=structuredClone(snapshot)
 cycleSnapshot.health.metrics.at(-1).hrv_ms=null
 cycleSnapshot.health.metrics.at(-1).synced_at=today+'T06:25:00Z'
 const cycleFlow={snapshot:cycleSnapshot,plan:null,writes:[]}
 const cycleBrowser=await context('owner',390,844,cycleFlow)
 const cycleNav=cycleBrowser.page.locator('.footmobile')
 await cycleNav.getByRole('button',{name:'Health',exact:true}).click()
 if(secondary){
  const manualCard=cycleBrowser.page.locator('.page.active .manual-cycle-card')
  const enable=manualCard.getByRole('button',{name:'Zykluserfassung aktivieren'})
  await enable.waitFor()
  assert.ok(await enable.isDisabled(),'separate consent required')
  assert.deepEqual(cycleFlow.writes,[])
  await manualCard.getByRole('checkbox').check()
  await enable.click()
  await manualCard.waitFor({state:'hidden'})
  await cycleNav.getByRole('button',{name:'Mehr',exact:true}).click()
  await cycleBrowser.page.getByRole('button',{name:/Einstellungen/}).click()
  const settingsCycle=cycleBrowser.page.locator('.page.active .manual-cycle-card')
  const saveStart=settingsCycle.getByRole('button',{name:'Beginn speichern'})
  await saveStart.waitFor()
  await settingsCycle.getByLabel('Erster Blutungstag',{exact:true}).fill(today)
  await saveStart.click()
  await settingsCycle.getByText('Gespeicherte Starttage (1/24)').waitFor()
  await settingsCycle.getByRole('button',{name:'Zykluserfassung deaktivieren'}).click()
  await settingsCycle.getByRole('button',{name:'Deaktivieren und Daten löschen'}).click()
  await settingsCycle.getByRole('button',{name:'Zykluserfassung aktivieren'}).waitFor()
  assert.deepEqual(cycleFlow.writes,['cycle-enable','cycle-save','cycle-delete'])
 }else{
  assert.equal(await cycleBrowser.page.locator('.page.active .manual-cycle-card').count(),0,'primary instance never renders cycle prompt')
  assert.deepEqual(cycleFlow.writes,[])
 }
 await cycleNav.getByRole('button',{name:'Health',exact:true}).click()
 const freshness=cycleBrowser.page.locator('.health-dashboard .health-freshness')
 await freshness.getByText('4/5 erwartete Messwerte vorhanden · Datenlücken').waitFor()
 await freshness.locator('summary').click()
 await freshness.getByText(/Letzter gespeicherter Datensatz aktualisiert/).waitFor()
 await freshness.getByText(/Fehlt am erwarteten Tag · letzter Wert/).waitFor()
 assert.deepEqual(cycleBrowser.errors,[])
 await cycleBrowser.ctx.close()
 const mondaySnapshot=structuredClone(snapshot)
 mondaySnapshot.today=start
 mondaySnapshot.health.metrics=mondaySnapshot.health.metrics.filter(x=>x.metric_date<=start)
 mondaySnapshot.options={options:[{code:'synthetic-football',weekday:1,start_time:'19:00:00',timezone:'Europe/Berlin',title:'Fixture Fußball',sport:'football',location_label:'Fixture',location_lat:50,location_lon:8,enabled:true,optional:true}],choices:[]}
 const mondayFlow={snapshot:mondaySnapshot,plan:null,writes:[]}
 const mondayCoach=await context('owner',390,844,mondayFlow)
 // Verified fresh owner workspace opens Coach by default. The Monday dialog
 // is already modal, so assert the selected page without clicking behind it.
 await mondayCoach.page.locator('.footmobile button[aria-current="page"]').getByText('Coach',{exact:true}).waitFor()
 const mondayDialog=mondayCoach.page.getByRole('dialog',{name:'Dein Wochenstart'})
 await mondayDialog.getByText('Fixture Fußball',{exact:true}).waitFor()
 await mondayDialog.getByRole('button',{name:'Wochenplanung schließen'}).click()
 assert.deepEqual(mondayFlow.writes,[])
 assert.deepEqual(mondayCoach.errors,[])
 await mondayCoach.ctx.close()
 const postRaceSnapshot=structuredClone(snapshot)
 const pastRace=coachAddDays(today,-9)
 postRaceSnapshot.goal={goal:{race_date:pastRace,race_name:'Fixture completed race',distance_km:50}}
 postRaceSnapshot.health.metrics=Array.from({length:30},(_,i)=>({metric_date:coachAddDays(today,i-29),hrv_ms:51,resting_heart_rate:43,sleep_seconds:28800}))
 postRaceSnapshot.health.training={runKm7:15,previousRunKm7:50,truncated:false,historyStatus:'complete'}
 postRaceSnapshot.boards=Array.from({length:5},(_,i)=>({start:coachAddDays(start,-7*i),activities:[],manual:[]}))
 postRaceSnapshot.boards.find(b=>b.start<=pastRace&&coachAddDays(b.start,6)>=pastRace).activities.push({activity_id:'fixture-completed-race',start_time_local:pastRace+'T10:00:00',sport_type:'running',distance_m:50000,duration_s:21600,rpe_raw:90,feeling_raw:25})
 const lastRun=coachAddDays(today,-1)
 postRaceSnapshot.boards.find(b=>b.start<=lastRun&&coachAddDays(b.start,6)>=lastRun).activities.push({activity_id:'fixture-return-run',start_time_local:lastRun+'T10:00:00',sport_type:'running',distance_m:3000,duration_s:1200,rpe_raw:30,feeling_raw:75})
 postRaceSnapshot.life.context.race_recovery_checks=[{raceDate:pastRace,raceName:'Fixture completed race',reportedOn:lastRun,fatigue:0,soreness:0,warning:false}]
 const returnFlow={snapshot:postRaceSnapshot,plan:null,writes:[]}
 const returnCoach=await context('owner',390,844,returnFlow)
 await returnCoach.page.locator('.footmobile').getByRole('button',{name:'Coach',exact:true}).click()
 await chooseCoach(returnCoach.page,'Morgencheck')
 await returnCoach.page.getByText('Wiedereinstieg am Folgetag prüfen.',{exact:false}).waitFor()
 await returnCoach.page.getByRole('button',{name:'Woche besprechen'}).click()
 const returnDialog=returnCoach.page.getByRole('dialog',{name:'Dein Wochenstart'})
 await returnDialog.getByText('Wie hast du den Wiedereinstieg am Folgetag vertragen?',{exact:false}).first().waitFor()
 await returnDialog.getByRole('button',{name:'Wochenplanung schließen'}).click()
 assert.deepEqual(returnFlow.writes,[],'postrace view never creates or publishes a workout')
 assert.deepEqual(returnCoach.errors,[])
 await returnCoach.ctx.close()

 // FW2: resumed routine must not look like a fresh race return when
 // today's watch observations are missing. Synthetic owner fixture only.
 {
  const d='2026-10-27',m='2026-10-26',race='2026-10-10'
  const late=structuredClone(postRaceSnapshot)
  late.today=d
  late.goal={goal:{race_date:'2026-11-16',race_name:'Next synthetic event',distance_km:50}}
  late.racePortfolio={others:[{race_date:race,race_name:'Synthetic previous event',distance_km:50}]}
  late.health.metrics=Array.from({length:30},(_,i)=>({metric_date:coachAddDays(d,i-29),hrv_ms:50,resting_heart_rate:43,sleep_seconds:27000}))
  Object.assign(late.health.metrics.at(-1),{hrv_ms:null,sleep_seconds:null})
  late.health.longRecoveryMetrics=late.health.metrics
  late.health.training={runKm7:20,previousRunKm7:30,truncated:false,historyStatus:'complete'}
  late.boards=Array.from({length:5},(_,i)=>({start:coachAddDays(m,-7*i),activities:[],manual:[]}))
  function addLate(date,id,fields){
   const board=late.boards.find(b=>b.start<=date&&coachAddDays(b.start,6)>=date)
   assert.ok(board,'synthetic activity must be in a supplied week')
   board.activities.push({activity_id:id,start_time_local:date+'T10:00:00',sport_type:'running',...fields})
  }
  addLate(race,'fixture-late-race',{duration_s:21600,distance_m:50000,rpe_raw:90,feeling_raw:25})
  for(const [date,id] of [['2026-10-21','fixture-late-a'],['2026-10-23','fixture-late-b'],['2026-10-25','fixture-late-c']])
   addLate(date,id,{duration_s:2700,distance_m:3000,rpe_raw:30,feeling_raw:75})
  late.life.context.race_recovery_checks=[{raceDate:race,raceName:'Synthetic previous event',reportedOn:'2026-10-21',fatigue:0,soreness:0,warning:false}]
  const latePlan=buildSevenDayCoach(late)
  assert.equal(latePlan.raceReturn.status,'routine')
  assert.ok(latePlan.recoveryEvidence.limited)
  assert.ok(!latePlan.days.some(day=>day.kind==='intervals'||/Wettkampf-Wiedereinstieg/.test(day.title)))
  const lateFlow={snapshot:late,plan:null,writes:[]}
  const lateBrowser=await context('owner',390,844,lateFlow)
  const p=lateBrowser.page
  const nav=p.locator('.footmobile')
  async function fw2Visual(name){
   const dir=visualDir?join(visualDir,secondary?'secondary':'primary'):null
   if(dir)mkdirSync(dir,{recursive:true})
   for(const width of [320,390,820,1440]){
    await p.setViewportSize({width,height:900})
    await p.evaluate(async()=>{await document.fonts.ready})
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'FW2 overflow '+name+' '+width)
    if(dir)await p.screenshot({path:join(dir,'fw2-'+name+'-'+width+'.png'),fullPage:true,animations:'disabled'})
   }
   await p.setViewportSize({width:390,height:844})
  }
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  const brief=p.getByRole('region',{name:'Dein Coach heute: Empfehlung, Begründung und nächster Schritt'})
  await brief.getByText('Datenbasis & Rennrückblick',{exact:true}).click()
  await brief.getByText(/Trainingsroutine wieder aufgenommen – heutige Erholung separat prüfen/).waitFor()
  await brief.getByText(/kein negatives Erholungssignal/).waitFor()
  assert.doesNotMatch(await brief.innerText(),/Wettkampf-Wiedereinstieg/)
  await fw2Visual('coach-missing-morning')
  await nav.getByRole('button',{name:'Goals',exact:true}).click()
  await chooseGoals(p,'Trainingsfahrplan')
  const roadmap=p.getByRole('region',{name:'Dein langfristiger Trainingsfahrplan'})
  await roadmap.waitFor()
  const transition=roadmap.getByRole('button',{name:/Übergang zum Tapering/})
  await transition.click()
  await roadmap.locator('.cltp-focus-copy').getByText(/ab 06\.11\./).waitFor()
  assert.match(await roadmap.locator('.cltp-focus').innerText(),/Keine zusätzliche harte Einheit/)
  await fw2Visual('taper-transition')
  await p.reload()
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await brief.getByText('Datenbasis & Rennrückblick',{exact:true}).waitFor()
  assert.deepEqual(lateFlow.writes,[],'FW2 navigation and reload never create or publish a workout')
  await chooseCoach(p,'Morgencheck')
  const gap=p.getByRole('region',{name:'Messlücke im Morgencheck'})
  await gap.getByLabel('Grund für heute').selectOption('not_worn')
  lateFlow.gapSaveFailure=true
  await gap.getByRole('button',{name:'Angabe speichern'}).click()
  await gap.getByText('Synthetischer Speicherfehler',{exact:true}).waitFor()
  assert.equal(lateFlow.snapshot.health.gapReport,undefined)
  assert.deepEqual(lateFlow.writes,[])
  await gap.getByRole('button',{name:'Angabe speichern'}).click()
  await gap.getByText(/Deine Angabe: Uhr geladen \/ nicht getragen/).waitFor()
  await fw2Visual('gap-saved-coach')
  await nav.getByRole('button',{name:'Health',exact:true}).click()
  await p.locator('.health-dashboard').getByText(/Deine Angabe: Uhr geladen \/ nicht getragen/).waitFor()
  await fw2Visual('gap-saved-health')
  await p.reload()
  await nav.getByRole('button',{name:'Coach',exact:true}).click()
  await chooseCoach(p,'Morgencheck')
  await gap.getByText(/Deine Angabe: Uhr geladen \/ nicht getragen/).waitFor()
  await gap.getByLabel('Grund für heute').selectOption('sync_pending')
  await gap.getByRole('button',{name:'Angabe speichern'}).click()
  await gap.getByText(/Deine Angabe: Synchronisierung steht noch aus/).waitFor()
  await gap.getByRole('button',{name:'Angabe entfernen'}).click()
  await gap.getByRole('button',{name:'Angabe entfernen'}).waitFor({state:'hidden'})
  await gap.getByLabel('Grund für heute').waitFor()
  assert.equal(lateFlow.snapshot.health.gapReport,null)
  assert.deepEqual(lateFlow.writes,['gap-report','gap-report','gap-report'],'only explicit reason writes')
  assert.deepEqual(lateBrowser.errors,[])
  await lateBrowser.ctx.close()
 }

 const recommendation=buildSevenDayCoach(snapshot)
 const candidate=recommendation.days.find(d=>d.date<=coachAddDays(start,6)&&d.sport==='running'&&quickCoachAction(recommendation,d.date,today)==='draft')
 assert.ok(candidate,'fixture must offer a real draftable running recommendation')
 const flow={snapshot,plan:null,writes:[],navigationLibraryProbe:true}
 const {ctx:flowCtx,page:flowPage,errors:flowErrors}=await context('owner',390,844,flow)
 await flowPage.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 const dayLabel=candidate.date.slice(8,10)+'.'+candidate.date.slice(5,7)+'.'
 // P8: the new integrated month grid must work on both isolated apps, preserve
 // the selected date, and never write training when navigating.
 await flowPage.getByRole('button',{name:'Monat',exact:true}).click()
 const monthPanel=flowPage.getByRole('region',{name:'Monatsübersicht Trainingskalender'})
 await monthPanel.waitFor()
 await monthPanel.getByRole('button',{name:new RegExp('^'+new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',dateStyle:'full'}).format(new Date(today+'T12:00:00Z')))}).waitFor()
 assert.ok(await monthPanel.locator('.cmb-day').count()>=28)
 await monthPanel.getByRole('button',{name:'Nächster Monat'}).click()
 await monthPanel.getByRole('button',{name:'Vorheriger Monat'}).click()
 await monthPanel.getByRole('button',{name:'Heute',exact:true}).click()
 for(const width of [320,390,820,1440]){await flowPage.setViewportSize({width,height:844});assert.ok(await flowPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'month grid fits '+width)}
 await flowPage.setViewportSize({width:390,height:844})
 await visualWorkspace(flowPage,'calendar-month')
 await visual(flowPage,'calendar-month')
 const focusDate=coachAddDays(today,1)
 const focusLabel=new Intl.DateTimeFormat('de-DE',{timeZone:'UTC',dateStyle:'full'}).format(new Date(focusDate+'T12:00:00Z'))
 const focusDay=monthPanel.getByRole('button',{name:new RegExp('^'+focusLabel)})
 await focusDay.click()
 await flowPage.waitForFunction(label=>document.querySelector('.cmb-day[aria-pressed=true]')?.getAttribute('aria-label')?.startsWith(label),focusLabel)
 const libraryRead=flowPage.waitForResponse(response=>response.url().endsWith('/functions/v1/garmin-workout-archive')&&response.request().method()==='POST'&&response.request().postDataJSON()?.action==='orc_sources')
 await flowPage.getByRole('button',{name:'Workout planen',exact:true}).click()
 assert.equal((await libraryRead).status(),200,'read-only library metadata actually loaded')
 const libraryDate=flowPage.getByLabel('Training für Kalendertag',{exact:true})
 await libraryDate.waitFor()
 assert.equal(await libraryDate.inputValue(),focusDate,'calendar opens workouts for the exact date')
 await flowPage.goBack()
 await monthPanel.waitFor()
 assert.equal(await focusDay.getAttribute('aria-pressed'),'true','back restores selected date and calendar month mode')
 await flowPage.goForward()
 await libraryDate.waitFor()
 assert.equal(await libraryDate.inputValue(),focusDate,'forward restores the workout date')
 await flowPage.goBack()
 await monthPanel.waitFor()
 await monthPanel.getByRole('button',{name:'Heute',exact:true}).click()
 await flowPage.getByRole('button',{name:'Woche',exact:true}).click()
 assert.ok(flow.navigationLibraryReads>=1,'calendar navigation performed only the expected ORC metadata read')
 assert.deepEqual(flow.writes,[],'month navigation never saves or publishes a workout')
 const accept=flowPage.getByRole('group',{name:'Entscheidung '+dayLabel,exact:true}).getByRole('button',{name:/^Annehmen/})
 await accept.waitFor()
 await visualWorkspace(flowPage,'calendar-week')
 await visual(flowPage,'calendar-week')
 assert.deepEqual(flow.writes,[],'no implicit draft, approval or publish')
 await accept.click()
 await flowPage.getByRole('button',{name:'Training freigeben',exact:true}).waitFor()
 assert.deepEqual(flow.writes,['create'])
 assert.equal(await flowPage.getByRole('button',{name:'An Intervals.icu senden',exact:true}).count(),0)
 assert.ok(await flowPage.locator('.hwb-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'phone agenda fits width')
 // Test the same calendar in portrait, landscape and large iPad dimensions,
 // then verify the wide desktop still has all seven columns.
 for(const [width,height] of [[390,844],[320,740],[820,1180],[1180,820],[1366,1024],[1440,900]]){
  await flowPage.setViewportSize({width,height})
  await flowPage.waitForFunction(expected=>getComputedStyle(document.querySelector('.hwb-days')).gridTemplateColumns.split(' ').length===expected,width<=1366?1:7)
  const rows=await flowPage.locator('.hwb-day').evaluateAll(days=>days.map(day=>({x:day.getBoundingClientRect().x,y:day.getBoundingClientRect().y})))
  assert.equal(rows.length,7)
  if(width<=1366){
   assert.ok(rows.every((row,i)=>i===0||row.y>rows[i-1].y&&Math.abs(row.x-rows[0].x)<2),'vertical tablet agenda at '+width)
   assert.ok(await flowPage.locator('.hwb-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'tablet agenda fits width at '+width)
   assert.equal(await flowPage.locator('.hwb-summary:visible').count(),0,'calendar has no duplicate weekly summary')
   const quick=flowPage.locator('.hwb-quick-segment button').first()
   if(await quick.count())assert.ok((await quick.boundingBox()).height>=44,'tablet touch targets')
  }else assert.ok(rows.every((row,i)=>i===0||row.x>rows[i-1].x&&Math.abs(row.y-rows[0].y)<2),'desktop week retains columns')
  assert.ok(await flowPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'calendar page fits width '+width)
 }
 await flowPage.setViewportSize({width:390,height:844})
 // Exercise the exact column-flex context that caused a 130px button height.
 const buttonSize=await flowPage.evaluate(()=>{
  const card=document.createElement('article');card.className='hc-coach-proposal';card.style.width='280px'
  const button=document.createElement('button');button.className='hc-coach-accept';button.textContent='Coach-Hinweise ansehen';card.append(button);document.body.append(card)
  const height=button.getBoundingClientRect().height,basis=getComputedStyle(button).flexBasis
  card.remove();return {height,basis}
 })
 assert.equal(buttonSize.basis,'auto')
 assert.ok(buttonSize.height>=44&&buttonSize.height<=64,'coach button must not stretch vertically: '+buttonSize.height)
 const savedId=flow.plan.id, savedWorkout=JSON.stringify(flow.plan.archive_snapshot)
 const target=candidate.date===today?coachAddDays(candidate.date,1):coachAddDays(candidate.date,-1)
 await flowPage.getByRole('button',{name:'Verschieben',exact:true}).click()
 await flowPage.getByLabel('Neues Trainingsdatum',{exact:true}).fill(target)
 assert.deepEqual(flow.writes,['create'],'selecting a date is not a write')
 await flowPage.getByRole('button',{name:'Verschieben bestätigen',exact:true}).click()
 await flowPage.getByText('Training verschoben:',{exact:false}).waitFor()
 assert.deepEqual(flow.writes,['create','move'])
 assert.equal(flow.plan.id,savedId)
 assert.equal(flow.plan.training_date,target)
 assert.equal(JSON.stringify(flow.plan.archive_snapshot),savedWorkout)
 await flowPage.getByRole('button',{name:'Training freigeben',exact:true}).waitFor()
 await flowPage.getByRole('button',{name:'Training freigeben',exact:true}).click()
 await flowPage.getByRole('button',{name:'An Intervals.icu senden',exact:true}).waitFor()
 assert.deepEqual(flow.writes,['create','move','approve'],'approval does not publish')
 await flowPage.getByRole('button',{name:'An Intervals.icu senden',exact:true}).click()
 await flowPage.getByText('Übertragung bestätigt – die Browserantwort war unterbrochen.',{exact:false}).waitFor()
 assert.equal(await flowPage.getByRole('button',{name:'An Intervals.icu senden',exact:true}).count(),0)
 assert.deepEqual(flow.writes,['create','move','approve','publish'],'missing remote ID is reconciled without duplicate publish')
 assert.equal(flow.plan.intervals_published_revision,flow.plan.revision)
 assert.equal(flow.plan.intervals_event_id,12345)
 assert.equal(await flowPage.getByRole('button',{name:'Verschieben',exact:true}).count(),0,'published workout cannot be locally moved')
 const actual={id:'synthetic-run',date:flow.plan.training_date+' '+flow.plan.archive_snapshot.startTime+':00',sport:'running',durationS:candidate.minutes*60+120,avgHr:135,distanceM:5000}
 const matched=assessPlanActual(actual,[actual],[flow.plan])
 assert.equal(matched.status,'matched')
 assert.equal(matched.plan.durationDeltaMinutes,2)
 assert.deepEqual(flowErrors,[])
 await flowCtx.close()
 console.log('Coach browser workflow passed: proposal, explicit draft, separate approval, publish reconciliation, no duplicate and measured plan-actual.')
 const completionSnapshot=structuredClone(snapshot)
 const completionActivity={activity_id:'123456789',activity_name:'Synthetic Garmin run',start_time_local:today+'T09:10:00',sport_type:'track_running',duration_s:3600,distance_m:10000,average_heart_rate:140,rpe_raw:50}
 completionSnapshot.boards=completionSnapshot.boards.map(b=>({...b,activities:b.start===start?[completionActivity]:[]}))
 completionSnapshot.life.sessionAssignments=[]
 const completionPlan={id:'00000000-0000-4000-8000-000000000033',training_date:today,title:'Synthetic Track Soll',sport:'running',state:'draft',session_type:'event',revision:2,archive_workout_id:'00000000-0000-4000-8000-000000000099',archive_snapshot:{group:{name:'Wolf',steps:[{kind:'run',distanceMeters:400}]},trainingAppointment:{mode:'custom',startTime:'09:00',location:'Synthetic track'}},intervals_sync_status:'not_published',notes:'Fixture'}
 const completionFlow={snapshot:completionSnapshot,plan:completionPlan,writes:[],weekBoard:{activities:[completionActivity]},completionFixture:true}
 const completionBrowser=await context('owner',390,844,completionFlow)
 const cp=completionBrowser.page
 await cp.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 const mergedCard=cp.locator('.hwb-card.is-actual').filter({hasText:'Synthetic Track Soll'})
 await mergedCard.waitFor()
 assert.equal(await cp.locator('.hwb-card.is-planned').filter({hasText:'Synthetic Track Soll'}).count(),0)
 await mergedCard.click()
 const detail=cp.locator('.hc-entry').filter({hasText:'Synthetic Track Soll'})
 await detail.getByText('Absolviert · Garmin',{exact:true}).waitFor()
 assert.equal(await cp.locator('.hc-entry').filter({hasText:'Synthetic Garmin run'}).count(),1)
 await detail.getByRole('button',{name:'Lauf analysieren'}).waitFor()
 assert.equal(await detail.getByRole('button',{name:'Training freigeben',exact:true}).count(),0,'saved plan actions collapsed')
 await detail.locator('summary').filter({hasText:'Gespeicherten Plan verwalten'}).click()
 await detail.getByRole('button',{name:'Training freigeben',exact:true}).waitFor()
 await detail.locator('summary').filter({hasText:'Gespeicherten Plan verwalten'}).click()
 for(const width of [320,390,820,1440]){
  await cp.setViewportSize({width,height:844})
  assert.ok(await cp.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'merged calendar fits '+width)
  const analysisButton=detail.getByRole('button',{name:'Lauf analysieren'})
  const size=await analysisButton.boundingBox()
  assert.ok(size&&size.height>=44&&size.height<=64,'compact accessible analysis action '+width)
  const manage=detail.locator('summary').filter({hasText:'Gespeicherten Plan verwalten'})
  assert.ok((await manage.boundingBox()).height>=44,'accessible plan disclosure '+width)
  if(visualDir)await cp.screenshot({path:join(visualDir,secondary?'secondary':'primary','calendar-completed-'+width+'.png'),fullPage:true,animations:'disabled'})
  await manage.click()
  assert.ok(await cp.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'expanded plan fits '+width)
  if(visualDir)await cp.screenshot({path:join(visualDir,secondary?'secondary':'primary','calendar-completed-management-'+width+'.png'),fullPage:true,animations:'disabled'})
  await manage.click()
 }
 await cp.setViewportSize({width:390,height:844})
 await cp.getByRole('button',{name:'Monat',exact:true}).click()
 const monthCell=cp.locator('.cmb-day').filter({hasText:'Synthetic Track Soll'})
 await monthCell.waitFor()
 assert.equal(await monthCell.locator('.cmb-actual').innerText(),'✓ 1')
 assert.equal(await monthCell.locator('.cmb-plan').count(),0)
 for(const width of [320,390,820,1440]){
  await cp.setViewportSize({width,height:844})
  assert.ok(await cp.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'merged month fits '+width)
  if(visualDir)await cp.screenshot({path:join(visualDir,secondary?'secondary':'primary','calendar-completed-month-'+width+'.png'),fullPage:true,animations:'disabled'})
 }
 assert.deepEqual(completionFlow.writes,[],'calendar reconciliation does not modify or export')
 assert.deepEqual(completionBrowser.errors,[])
 await completionBrowser.ctx.close()

 // P11.4: verify real computed tokens and take populated, isolated captures of
 // every remaining main workspace. These are fixture data, not owner data.
 const designFlow={snapshot,plan:null,writes:[],designFixture:true}
 const design=await context('owner',390,844,designFlow)
 const designNav=design.page.locator('.footmobile')
 async function designSurface(selector,name){
  const card=design.page.locator(selector).first()
  await card.waitFor()
  const styles=await card.evaluate(el=>{
   const style=getComputedStyle(el),root=getComputedStyle(document.documentElement)
   return {radius:style.borderTopLeftRadius,expected:root.getPropertyValue('--ds-radius-card').trim(),width:el.getBoundingClientRect().width}
  })
  assert.equal(styles.radius,styles.expected,name+' uses shared card radius')
  assert.ok(styles.width>0,name+' has a rendered surface')
  await visual(design.page,name)
 }
 await designNav.getByRole('button',{name:'Goals',exact:true}).click()
 await design.page.locator('.goals-page .cg-root').getByText('Synthetic race',{exact:false}).first().waitFor()
 await designSurface('.goals-page .cg-root','design-goals')
 await visualWorkspace(design.page,'goals')
 {
  // Capture the changed controls rather than only the closed Goals overview.
  async function goalVisual(locator,name){
   const previous=design.page.viewportSize()
   try{
    for(const width of [320,390,820,1440]){
     await design.page.setViewportSize({width,height:844})
     await locator.scrollIntoViewIfNeeded()
     assert.ok(await locator.isVisible(),name+' visible '+width)
     assert.ok(await design.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),name+' fits '+width)
     if(visualDir)await design.page.screenshot({path:join(visualDir,secondary?'secondary':'primary',name+'-'+width+'.png'),animations:'disabled'})
    }
   }finally{if(previous)await design.page.setViewportSize(previous)}
  }
  await design.page.getByRole('button',{name:'Weitere Ziele',exact:true}).click()
  const portfolio=design.page.locator('dialog.goals-portfolio-dialog')
  await portfolio.getByRole('button',{name:'+ Weiteres Ziel',exact:true}).click()
  const sideMode=portfolio.locator('.rgp-form select')
  await sideMode.selectOption('adapted')
  await goalVisual(sideMode,'goal-secondary-preparation')
  await portfolio.getByRole('button',{name:'Abbrechen',exact:true}).click()
  designFlow.scoutWithoutMain=true
  await portfolio.locator('.goals-event-scout > summary').click()
  const scout=portfolio.locator('.rer-root')
  await scout.getByText('Du kannst eine Veranstaltung auch ohne Hauptziel recherchieren und als weiteres Ziel speichern.').waitFor()
  assert.equal(await scout.locator('#rer-url').inputValue(),'','new event starts without old URL')
  assert.equal(await scout.locator('.rer-result').count(),0)
  await scout.locator('#rer-url').fill('https://example.com/unsaved-fixture')
  await design.page.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.includes('race-scout:explicit-draft:v2:')&&JSON.parse(sessionStorage.getItem(k)).url==='https://example.com/unsaved-fixture'))
  await portfolio.getByRole('button',{name:'Zielverwaltung schließen'}).click()
  await scout.waitFor({state:'detached'})
  await design.page.getByRole('button',{name:'Weitere Ziele',exact:true}).click()
  await portfolio.locator('.goals-event-scout > summary').click()
  await scout.getByRole('button',{name:'Ungespeicherten Entwurf fortsetzen'}).waitFor()
  assert.equal(await scout.locator('#rer-url').inputValue(),'','reopening never prepopulates the saved draft')
  await scout.getByRole('button',{name:'Ungespeicherten Entwurf fortsetzen'}).click()
  assert.equal(await scout.locator('#rer-url').inputValue(),'https://example.com/unsaved-fixture')
  await scout.getByRole('button',{name:'Neue Veranstaltung',exact:true}).click()
  assert.equal(await scout.locator('#rer-url').inputValue(),'')
  await scout.getByRole('button',{name:'Archivvorlage übernehmen'}).click()
  assert.equal(await scout.locator('input[type=date]').inputValue(),'','archive must not carry old or primary date')
  for(const field of await scout.locator('input[type=time]').all())assert.equal(await field.inputValue(),'')
  await scout.getByRole('button',{name:'Neue Veranstaltung',exact:true}).click()
  assert.equal(await scout.locator('#rer-url').inputValue(),'')
  assert.equal(await scout.locator('.rer-result').count(),0)
  await scout.locator('#rer-url').fill('https://example.com/synthetic-race')
  await scout.getByRole('button',{name:'Website analysieren'}).click()
  await scout.getByText('Gefunden und zur Prüfung vorbereitet').waitFor()
  const address=scout.getByRole('combobox',{name:'Adresse suchen oder eingeben'})
  await address.fill('Fixture avenue')
  await scout.getByRole('option',{name:/Fixture avenue/}).waitFor()
  await address.press('ArrowDown')
  await address.press('Enter')
  assert.equal(await address.inputValue(),'Fixture avenue, 12345 Fixture City','street without house number selectable with keyboard')
  await address.fill('Fixture street')
  const suggestion=scout.getByRole('option',{name:/Fixture street/})
  await suggestion.waitFor()
  await goalVisual(suggestion,'goal-event-address')
  await suggestion.click()
  const eventTarget=scout.locator('.rer-field').filter({hasText:'Veranstaltung speichern für'}).locator('select')
  await eventTarget.selectOption('new')
  await scout.getByPlaceholder('z. B. 10').fill('10')
  const mode=scout.locator('.rer-field').filter({hasText:'Vorbereitung'}).locator('select')
  await mode.selectOption('participation')
  await goalVisual(mode,'goal-event-save')
  await scout.getByRole('button',{name:'Diese Angaben und Quellen speichern'}).click()
  await scout.getByText('Weiteres Ziel und Veranstaltung gespeichert. Dein Hauptziel bleibt unverändert.').waitFor()
  assert.equal(designFlow.syntheticEventSaved,true)
  assert.equal(await scout.locator('#rer-url').inputValue(),'','successful save clears input')
  assert.equal(await scout.locator('.rer-result').count(),0,'no saved draft stays in editor')
  designFlow.scoutWithoutMain=false
  await portfolio.getByRole('button',{name:'Zielverwaltung schließen'}).click()
  const timeline=design.page.locator('.goal-timeline')
  await timeline.getByRole('button',{name:/Synthetic side event/}).waitFor()
  assert.match(await timeline.locator('.goal-timeline-row').first().innerText(),/Synthetic side event/)
  await goalVisual(timeline,'b1-goal-timeline')
  await design.page.getByRole('button',{name:'Weitere Ziele',exact:true}).click()
  const courseItem=portfolio.locator('.rgp-item').filter({hasText:'Synthetic side event'})
  await courseItem.getByRole('button',{name:'Bearbeiten'}).click()
  const courseEditor=portfolio.getByLabel('Strecke des ausgewählten Ziels bearbeiten')
  const loopInput=courseEditor.getByLabel('Offizielle Rundenlänge (km, optional)')
  await loopInput.fill('2.5')
  await courseEditor.getByRole('button',{name:'Streckendaten speichern'}).click()
  await courseEditor.getByText('Streckendaten gespeichert. Race Prep übernimmt deine Streckendaten.').waitFor()
  await goalVisual(loopInput,'b1-course-edit')
  const gpx=Buffer.from('<gpx><trk><trkseg><trkpt lat="51" lon="8"><ele>100</ele></trkpt><trkpt lat="51.01" lon="8"><ele>150</ele></trkpt><trkpt lat="51" lon="8"><ele>100</ele></trkpt></trkseg></trk></gpx>')
  await courseEditor.locator('.rrv-file input').setInputFiles({name:'synthetic.gpx',mimeType:'application/gpx+xml',buffer:gpx})
  await courseEditor.getByRole('button',{name:'Diese Strecke speichern'}).click()
  await courseEditor.getByText('Strecke für diese Austragung gespeichert. Ältere Ausgaben bleiben erhalten.').waitFor()
  await portfolio.getByRole('button',{name:'Zielverwaltung schließen'}).click()
  await design.page.getByRole('button',{name:/Race Prep öffnen/}).click()
  const workspace=design.page.locator('.race-b1')
  await workspace.getByRole('heading',{name:'Synthetic side event'}).waitFor()
  const selector=workspace.getByLabel('Veranstaltung auswählen')
  assert.equal(await selector.inputValue(),designFlow.sideGoal.id)
  const raceUrl=design.page.url()
  await design.page.goBack()
  await timeline.waitFor({state:'visible'})
  await design.page.goForward()
  await workspace.getByRole('heading',{name:'Synthetic side event'}).waitFor()
  assert.equal(await selector.inputValue(),designFlow.sideGoal.id,'browser forward keeps exact secondary race')
  assert.equal(design.page.url(),raceUrl,'race focus never enters URL')
  await goalVisual(workspace,'b1-race-prep')
  const inlineWeather=workspace.locator('.rfc-root')
  const inlineRoute=workspace.locator('.rrv-root')
  await inlineWeather.waitFor();await inlineRoute.getByRole('img',{name:'Geometrischer Streckenverlauf mit ausgewähltem Punkt'}).waitFor()
  assert.equal(await workspace.getByRole('button',{name:'Rennwetter',exact:true}).count(),0)
  assert.equal(await workspace.getByRole('button',{name:'Strecke & Höhenprofil',exact:true}).count(),0)
  const trackLine=inlineRoute.locator('.rrv-map polyline')
  // A true north-south GPX polyline has zero geometric width; the SVG stroke still paints it.
  assert.ok(await inlineRoute.locator('.rrv-map svg').isVisible(),'GPX map is directly visible')
  const trackPaint=await trackLine.evaluate(el=>({stroke:getComputedStyle(el).stroke,length:el.getTotalLength(),width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}))
  assert.equal(trackPaint.stroke,'rgb(154, 230, 203)','standalone stroke also works with a hidden Goals route editor')
  assert.ok(trackPaint.length>100&&Math.max(trackPaint.width,trackPaint.height)>30,'GPX geometry spans visible map')
  await goalVisual(inlineWeather,'b1-inline-weather');await goalVisual(inlineRoute,'b1-inline-route')
  for(const [label,slug] of [['Verpflegung','fuel'],['Wettkampfstrategie','strategy']]){
   const button=workspace.getByRole('button',{name:label,exact:true})
   await button.click()
   const modal=design.page.getByRole('dialog',{name:label,exact:true})
   await modal.waitFor()
   assert.match(await modal.locator('header').first().innerText(),/Synthetic side event/)
   await modal.getByLabel('Automatische Empfehlung aus deinen Zieldaten').getByText(/4 × 2,5 km/).waitFor()
   if(slug==='strategy'){
    await modal.getByText(/km analysiert/).waitFor()
    assert.equal(await modal.getByText(/keine GPS-Stützpunkte/i).count(),0,'saved geometry must also reach strategy')
   }
   await goalVisual(modal,'b1-modal-'+slug)
   await modal.getByRole('button',{name:'Detailansicht schließen'}).click()
   await modal.waitFor({state:'hidden'})
   assert.ok(await button.evaluate(el=>document.activeElement===el),'modal returns focus')
  }
  // P15.1: private plan, two visits to one station, readback, concurrent revision, deletion.
  designFlow.routeStrategyRows={}
  const strategyButton=workspace.getByRole('button',{name:'Wettkampfstrategie',exact:true})
  const openPassages=async()=>{
   await strategyButton.click()
   const modal=design.page.getByRole('dialog',{name:'Wettkampfstrategie',exact:true})
   await modal.waitFor()
   const details=modal.locator('.rsp-details')
   if(!await details.evaluate(el=>el.open))await details.locator(':scope > summary').click()
   const edit=details.locator(':scope > div > details.rsp-edit')
   if(!await edit.evaluate(el=>el.open))await edit.locator(':scope > summary').click()
   const passages=modal.getByRole('region',{name:'Individuelle Versorgungspunkte',exact:true})
   await passages.getByRole('button',{name:'Versorgungspunkt hinzufügen'}).waitFor()
   await design.page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Versorgungspunkt hinzufügen')&&!b.disabled&&b.getBoundingClientRect().width>0))
   return {modal,passages}
  }
  const closeStrategy=async modal=>{await modal.getByRole('button',{name:'Detailansicht schließen'}).click();await modal.waitFor({state:'hidden'})}
  let {modal:p15Modal,passages:p15Editor}=await openPassages()
  await p15Modal.getByLabel('Streckenart',{exact:true}).selectOption('point_to_point')
  await p15Modal.getByLabel('Geplantes Lauftempo (min/km)',{exact:true}).fill('06:00')
  for(const [km,direction] of [['2.5','Hinweg'],['7.5','Rückweg']]){
   await p15Editor.getByRole('button',{name:'Versorgungspunkt hinzufügen'}).click()
   const row=p15Editor.locator('details').last()
   await row.getByLabel('Name',{exact:true}).fill('Fixture station')
   await row.getByLabel('km gesamt',{exact:true}).fill(km)
   await row.getByLabel('Pause (Min.)',{exact:true}).fill('3')
   await row.getByLabel('Passage / Richtung',{exact:true}).fill(direction)
  }
  await goalVisual(p15Editor.locator('details').first().getByLabel('Name',{exact:true}),'p151-passage-editor')
  await p15Modal.getByRole('button',{name:'Rennplan speichern',exact:true}).click()
  await p15Modal.getByText('Dein Rennplan ist gespeichert.',{exact:false}).waitFor()
  const strategyKey=designFlow.sideGoal.race_date+'|'+designFlow.sideGoal.race_name
  assert.equal(designFlow.routeStrategyRows[strategyKey].route_passages.length,2)
  assert.notEqual(designFlow.routeStrategyRows[strategyKey].route_passages[0].id,designFlow.routeStrategyRows[strategyKey].route_passages[1].id)
  await goalVisual(p15Modal.getByRole('region',{name:'Versorgungspassagen im Rennplan',exact:true}),'p151-saved-passages')
  await closeStrategy(p15Modal)
  // P15.2 manual portions use the existing inventory, preserve unknowns,
  // remain explicitly planned and survive authenticated fixture reload.
  designFlow.fuelFixture={inventory:[
   {id:'00000000-0000-4000-8000-000000000041',user_id:uid,catalog_id:null,custom_brand:'Fixture',custom_name:'Gel',custom_kind:'gel',custom_serving_label:'Gel',custom_carbs_g:20,custom_caffeine_mg:0,custom_sodium_mg:30,custom_fluid_ml:0,quantity:3,priority:1,flavor_note:''},
   {id:'00000000-0000-4000-8000-000000000042',user_id:uid,catalog_id:null,custom_brand:'Fixture',custom_name:'Drink',custom_kind:'drink',custom_serving_label:'500 ml',custom_carbs_g:40,custom_caffeine_mg:0,custom_sodium_mg:null,custom_fluid_ml:500,quantity:2,priority:1,flavor_note:''}
  ]}
  const fuelButton=workspace.getByRole('button',{name:'Verpflegung',exact:true})
  const openPortions=async()=>{
   await fuelButton.click()
   const fuelModal=design.page.getByRole('dialog',{name:'Verpflegung',exact:true})
   const portionEditor=fuelModal.locator('details.gip-crew-backup').filter({hasText:'Individuelle Portionen an Versorgungspunkten'})
   await portionEditor.getByRole('button',{name:'Portion hinzufügen'}).waitFor()
   return {fuelModal,portionEditor}
  }
  let {fuelModal,portionEditor}=await openPortions()
  await portionEditor.getByRole('button',{name:'Portion hinzufügen'}).click()
  await portionEditor.getByLabel('Produkt',{exact:true}).selectOption('00000000-0000-4000-8000-000000000042')
  await portionEditor.getByLabel('Anzahl Portionen',{exact:true}).fill('0.5')
  await portionEditor.getByLabel('Menge für diesen Punkt bestätigt',{exact:true}).check()
  await portionEditor.getByText(/KH 20 g · Flüssigkeit 250 ml/).waitFor()
  await goalVisual(portionEditor.getByLabel('Anzahl Portionen',{exact:true}),'p152-portion-editor')
  await fuelModal.getByRole('button',{name:'Verpflegungsplan speichern',exact:true}).click()
  await fuelModal.getByText('Verpflegungs- und Koffeinplanung für diesen Wettkampf gespeichert.').waitFor()
  assert.equal(designFlow.fuelFixture.prefs.passage_portions[0].quantity,0.5)
  assert.equal(designFlow.fuelFixture.inventory[1].quantity,2)
  await fuelModal.getByRole('button',{name:'Detailansicht schließen'}).click()
  await fuelModal.waitFor({state:'hidden'})
  ;({fuelModal,portionEditor}=await openPortions())
  assert.equal(await portionEditor.getByLabel('Anzahl Portionen',{exact:true}).inputValue(),'0.5')
  await portionEditor.getByRole('button',{name:'Portion entfernen',exact:true}).click()
  await fuelModal.getByRole('button',{name:'Verpflegungsplan speichern',exact:true}).click()
  await fuelModal.getByText('Verpflegungs- und Koffeinplanung für diesen Wettkampf gespeichert.').waitFor()
  assert.deepEqual(designFlow.fuelFixture.prefs.passage_portions,[])
  assert.equal(designFlow.fuelFixture.writes,2)
  await fuelModal.getByRole('button',{name:'Detailansicht schließen'}).click()
  await fuelModal.waitFor({state:'hidden'})
  await design.page.reload()
  // P15.1 validates persisted strategy after a full reload and explicit navigation.
  // Restoration of the selected destination/event itself is a separate P15.6 gate.
  await designNav.getByRole('button',{name:'Goals',exact:true}).click()
  await design.page.getByRole('button',{name:/Race Prep öffnen/}).click()
  await selector.waitFor()
  await selector.selectOption(designFlow.sideGoal.id)
  await workspace.getByRole('heading',{name:'Synthetic side event'}).waitFor()
  ;({modal:p15Modal,passages:p15Editor}=await openPassages())
  await p15Editor.getByLabel('Name',{exact:true}).last().waitFor()
  assert.equal(await p15Editor.getByLabel('Name',{exact:true}).last().inputValue(),'Fixture station')
  await p15Editor.locator('details').first().getByLabel('Pause (Min.)',{exact:true}).fill('4')
  await p15Editor.locator('details').last().getByRole('button',{name:'Punkt entfernen'}).click()
  await p15Modal.getByRole('button',{name:'Rennplan speichern',exact:true}).click()
  await p15Modal.getByText('Dein Rennplan ist gespeichert.',{exact:false}).waitFor()
  assert.equal(designFlow.routeStrategyRows[strategyKey].route_passages.length,1)
  assert.equal(designFlow.routeStrategyRows[strategyKey].route_passages[0].pauseMinutes,4)
  designFlow.routeStrategyRows[strategyKey].updated_at='2026-01-01T00:00:00Z'
  await p15Editor.getByLabel('Pause (Min.)',{exact:true}).fill('9')
  await p15Modal.getByRole('button',{name:'Rennplan speichern',exact:true}).click()
  await p15Modal.getByText(/Rennplan wurde inzwischen geändert/).waitFor()
  assert.equal(designFlow.routeStrategyRows[strategyKey].route_passages[0].pauseMinutes,4)
  await p15Modal.getByRole('button',{name:'Ungespeicherten Entwurf verwerfen und aktuellen Rennplan laden'}).click()
  await design.page.waitForFunction(()=>[...document.querySelectorAll('.rsp-passages input')].some(e=>e.closest('label')?.textContent?.startsWith('Pause (Min.)')&&e.value==='4'&&!e.disabled))
  assert.equal(await p15Editor.getByLabel('Pause (Min.)',{exact:true}).inputValue(),'4','explicit reload restores the newer revision')
  await p15Editor.getByRole('button',{name:'Punkt entfernen'}).click()
  await p15Modal.getByRole('button',{name:'Rennplan speichern',exact:true}).click()
  await p15Modal.getByText('Dein Rennplan ist gespeichert.',{exact:false}).waitFor()
  assert.deepEqual(designFlow.routeStrategyRows[strategyKey].route_passages,[])
  assert.equal(designFlow.routeStrategyWrites,3)
  await closeStrategy(p15Modal)
  // P15.3: new device read, offline runner intake, reconnect and explicit conflict resolution.
  designFlow.cockpitFixture={revision:null,snapshot:null,writes:0}
  const openCockpit=async()=>{
   await strategyButton.click()
   const modal=design.page.getByRole('dialog',{name:'Wettkampfstrategie',exact:true})
   const section=modal.locator('details.rsp-cockpit')
   await section.locator(':scope > summary').waitFor()
   if(!await section.evaluate(el=>el.open))await section.locator(':scope > summary').click()
   const sync=section.getByRole('region',{name:'Rennstand Synchronisierung'})
   await sync.getByText('Cloud-Abgleich bestätigt',{exact:true}).waitFor()
   return {modal,section,sync,runner:section.getByRole('region',{name:'Runner Mode: nächste Runde und Versorgung'})}
  }
  let cockpit=await openCockpit()
  await cockpit.runner.getByRole('button',{name:'Runde geschafft'}).click()
  await cockpit.sync.getByText('Cloud-Abgleich bestätigt',{exact:true}).waitFor()
  assert.equal(designFlow.cockpitFixture.snapshot.runnerCompleted,1)
  await goalVisual(cockpit.runner,'p153-runner')
  await design.ctx.setOffline(true)
  await cockpit.runner.locator('details.rrf-fuel-check > summary').click()
  await cockpit.runner.getByRole('button',{name:'Etwas anderes'}).click()
  await cockpit.sync.getByText('Offline · lokaler Rennstand',{exact:true}).waitFor()
  assert.deepEqual(designFlow.cockpitFixture.snapshot.fuelMarks,{})
  await goalVisual(cockpit.sync,'p153-offline-sync')
  await design.ctx.setOffline(false)
  await cockpit.sync.getByText('Cloud-Abgleich bestätigt',{exact:true}).waitFor()
  assert.deepEqual(designFlow.cockpitFixture.snapshot.fuelMarks,{'1':'different'})
  await design.ctx.setOffline(true)
  await cockpit.runner.getByRole('button',{name:'Ausgelassen'}).click()
  await cockpit.sync.getByText('Offline · lokaler Rennstand',{exact:true}).waitFor()
  designFlow.cockpitFixture.revision=crypto.randomUUID()
  designFlow.cockpitFixture.snapshot={...designFlow.cockpitFixture.snapshot,fuelMarks:{'1':'planned'}}
  await design.ctx.setOffline(false)
  await cockpit.sync.getByText('Rennstand-Konflikt',{exact:true}).waitFor()
  assert.deepEqual(designFlow.cockpitFixture.snapshot.fuelMarks,{'1':'planned'})
  await goalVisual(cockpit.sync,'p153-sync-conflict')
  design.page.once('dialog',d=>d.accept())
  await cockpit.sync.getByRole('button',{name:'Cloud-Stand übernehmen'}).click()
  await cockpit.sync.getByText('Cloud-Abgleich bestätigt',{exact:true}).waitFor()
  assert.equal(await cockpit.runner.getByRole('button',{name:'Wie geplant',exact:true}).getAttribute('aria-pressed'),'true')
  await closeStrategy(cockpit.modal)
  // Remove only the local copy, like an authenticated fresh device. Server state must restore.
  await design.page.evaluate(()=>{for(const key of Object.keys(localStorage))if(key.startsWith('garmin-ai:race-day:v2:'))localStorage.removeItem(key)})
  cockpit=await openCockpit()
  await cockpit.runner.getByText('Geschafft!',{exact:true}).waitFor()
  await cockpit.runner.locator('details.rrf-fuel-check > summary').click()
  assert.equal(await cockpit.runner.getByRole('button',{name:'Wie geplant',exact:true}).getAttribute('aria-pressed'),'true')
  designFlow.cockpitFixture.failNextWrite=true
  await cockpit.runner.getByRole('button',{name:'Ausgelassen'}).click()
  await cockpit.sync.getByText(/Cloud-Abgleich nicht bestätigt/).waitFor()
  assert.deepEqual(designFlow.cockpitFixture.snapshot.fuelMarks,{'1':'planned'},'failed cloud write preserves server state')
  await cockpit.sync.getByRole('button',{name:'Rennstand abgleichen'}).click()
  await cockpit.sync.getByText('Cloud-Abgleich bestätigt',{exact:true}).waitFor()
  assert.deepEqual(designFlow.cockpitFixture.snapshot.fuelMarks,{'1':'skipped'},'explicit retry synchronizes retained local state')
  const completedProtocol=structuredClone(designFlow.cockpitFixture.snapshot)
  const crew=cockpit.section.locator('details.rrf-crew')
  await crew.locator(':scope > summary').click()
  await goalVisual(crew.getByLabel('Startuhrzeit',{exact:true}),'p153-crew')
  const oldRevision=designFlow.cockpitFixture.revision
  design.page.once('dialog',d=>d.accept())
  await crew.getByRole('button',{name:'Rennlog zurücksetzen'}).click()
  await cockpit.sync.getByText('Cloud-Abgleich bestätigt',{exact:true}).waitFor()
  assert.notEqual(designFlow.cockpitFixture.revision,oldRevision)
  assert.equal(designFlow.cockpitFixture.snapshot.runnerCompleted,0)
  assert.deepEqual(designFlow.cockpitFixture.snapshot.fuelMarks,{})
  await closeStrategy(cockpit.modal)
  // Isolated completed race: the existing Race AfterAction reads the confirmed
  // manual marks separately from planned intake and Garmin observations.
  const reviewGoal={...designFlow.sideGoal,race_date:coachAddDays(today,-1),race_name:'Synthetic completed event'}
  const reviewFlow={snapshot:structuredClone(designFlow.snapshot),plan:null,writes:[],designFixture:true,sideGoal:reviewGoal,cockpitFixture:{revision:crypto.randomUUID(),snapshot:{...completedProtocol,raceDate:reviewGoal.race_date,raceName:reviewGoal.race_name},writes:0}}
  const reviewBrowser=await context('owner',390,844,reviewFlow)
  await reviewBrowser.page.locator('.footmobile').getByRole('button',{name:'Goals',exact:true}).click()
  const pastTimeline=reviewBrowser.page.locator('.goal-timeline')
  await pastTimeline.getByText(/Vergangene Ziele/).click()
  await pastTimeline.getByRole('button',{name:/Synthetic completed event/}).click()
  const reviewWorkspace=reviewBrowser.page.locator('.race-b1')
  await reviewWorkspace.getByRole('heading',{name:'Synthetic completed event',exact:true}).waitFor()
  await reviewWorkspace.getByRole('button',{name:'Wettkampfstrategie',exact:true}).click()
  const retrospective=reviewBrowser.page.getByRole('region',{name:'Manuell bestätigtes Rennprotokoll'})
  await retrospective.getByText(/1 von 1 Abschnitten bestätigt/).waitFor()
  await retrospective.getByText(/1 ausgelassen/).waitFor()
  await retrospective.getByText(/Mengen bleiben unbekannt/).waitFor()
  assert.equal(reviewFlow.cockpitFixture.writes,0,'race retrospective is read-only')
  assert.deepEqual(reviewFlow.writes,[])
  assert.deepEqual(reviewBrowser.errors,[])
  await reviewBrowser.ctx.close()
  designFlow.primaryRouteFixture=true
  await selector.selectOption('primary')
  await workspace.getByRole('heading',{name:'Synthetic race',exact:true}).waitFor()
  const komootFrame=workspace.locator('iframe[title^="Komoot-Karte"]')
  await komootFrame.waitFor()
  await komootFrame.scrollIntoViewIfNeeded()
  const embedUrl=new URL(await komootFrame.getAttribute('src'))
  assert.equal(embedUrl.origin,'https://www.komoot.com')
  assert.equal(embedUrl.pathname,'/tour/123456789/embed')
  await komootFrame.contentFrame().getByText('Isolierte Komoot-Einbettung (Testfixture, keine GPS-Daten)',{exact:true}).waitFor()
  assert.equal(await komootFrame.contentFrame().locator('body').evaluate((_,keys)=>{try{return keys.every(key=>localStorage.getItem(key)===null)}catch(error){if(error.name==='SecurityError')return true;throw error}},[storageKey,primaryStorageKey]),true,'external frame never receives fixture sessions')
  await workspace.getByText(/Komoot-Karte und Höhenprofil sind eingebunden/).waitFor()
  await workspace.getByRole('button',{name:'Wettkampfstrategie',exact:true}).click()
  const linkModal=design.page.getByRole('dialog',{name:'Wettkampfstrategie',exact:true})
  await linkModal.getByText(/Komoot-Karte und Höhenprofil sind eingebunden/).waitFor()
  assert.equal(await linkModal.getByText(/km analysiert/).count(),0,'linked map cannot inherit side goal track')
  await goalVisual(linkModal,'b1-komoot-only-strategy')
  await linkModal.getByRole('button',{name:'Detailansicht schließen'}).click()
  await linkModal.waitFor({state:'hidden'})
  await goalVisual(workspace.locator('.rrv-root'),'b1-komoot-only-route')
  await selector.selectOption(designFlow.sideGoal.id)
  await workspace.getByRole('heading',{name:'Synthetic side event',exact:true}).waitFor()
  await workspace.getByRole('img',{name:'Geometrischer Streckenverlauf mit ausgewähltem Punkt'}).waitFor()
  designFlow.primaryRouteError=true
  await selector.selectOption('primary')
  await workspace.getByRole('heading',{name:'Synthetic race',exact:true}).waitFor()
  await workspace.getByText(/konnte nicht geladen werden/).waitFor()
  await workspace.getByRole('button',{name:'Wettkampfstrategie',exact:true}).click()
  await linkModal.getByText(/Noch keine Aussage zur Verfügbarkeit/).waitFor()
  await goalVisual(linkModal,'b1-route-error-strategy')
  await linkModal.getByRole('button',{name:'Detailansicht schließen'}).click()
  await linkModal.waitFor({state:'hidden'})
  designFlow.primaryRouteError=false
  designFlow.primaryRouteFixture=false
  await selector.selectOption(designFlow.sideGoal.id)
  await workspace.getByRole('heading',{name:'Synthetic side event',exact:true}).waitFor()
  await workspace.getByRole('img',{name:'Geometrischer Streckenverlauf mit ausgewähltem Punkt'}).waitFor()
  await designNav.getByRole('button',{name:'Kalender',exact:true}).click()
  const weekRace=design.page.locator('.hwb-card.is-race').filter({hasText:'Synthetic side event'})
  await weekRace.waitFor()
  await weekRace.click()
  await design.page.getByLabel('Gespeicherte Wettkampfziele').getByText('Synthetic side event',{exact:true}).waitFor()
  await goalVisual(weekRace,'b1-calendar-week')
  await design.page.getByRole('button',{name:'Monat',exact:true}).click()
  const monthRace=design.page.locator('.cmb-event-list').getByRole('button',{name:/Synthetic side event/})
  await monthRace.waitFor()
  await monthRace.click()
  await goalVisual(monthRace,'b1-calendar-month')
  await designNav.getByRole('button',{name:'Goals',exact:true}).click()
  await timeline.getByRole('button',{name:/Synthetic side event/}).waitFor()
  await design.page.getByRole('button',{name:'Weitere Ziele',exact:true}).click()
  const item=portfolio.locator('.rgp-item').filter({hasText:'Synthetic side event'})
  await item.getByRole('button',{name:'Bearbeiten'}).click()
  await portfolio.getByLabel('Datum',{exact:true}).fill(coachAddDays(today,3))
  await portfolio.getByRole('button',{name:'Änderungen speichern'}).click()
  await portfolio.getByText(/Änderungen am Ziel gespeichert/).waitFor()
  await portfolio.getByRole('button',{name:'Zielverwaltung schließen'}).click()
  await designNav.getByRole('button',{name:'Kalender',exact:true}).click()
  await design.page.getByRole('button',{name:'Woche',exact:true}).click()
  await weekRace.waitFor()
  assert.match(await weekRace.locator('xpath=ancestor::section[contains(@class,"hwb-day")]').innerText(),/20\.11/)
  await designNav.getByRole('button',{name:'Goals',exact:true}).click()
  await design.page.getByRole('button',{name:'Weitere Ziele',exact:true}).click()
  await item.getByRole('button',{name:'Entfernen',exact:true}).click()
  await item.getByRole('button',{name:'Entfernen bestätigen'}).click()
  await portfolio.getByText('Zusätzliches Ziel entfernt.').waitFor()
  await portfolio.getByRole('button',{name:'Zielverwaltung schließen'}).click()
  await timeline.getByRole('button',{name:/Synthetic side event/}).waitFor({state:'detached'})
  await design.page.getByRole('button',{name:/Race Prep öffnen/}).click()
  await workspace.getByRole('heading',{name:'Synthetic race',exact:true}).waitFor()
  await designNav.getByRole('button',{name:'Kalender',exact:true}).click()
  await weekRace.waitFor({state:'detached'})
 }

 await designNav.getByRole('button',{name:'Mehr',exact:true}).click()
 await design.page.getByRole('button',{name:/Equipment/}).click()
 await design.page.getByText('Fixture Laufschuh',{exact:true}).waitFor()
 await designSurface('.page.active .gcs-card','design-equipment')
 await design.page.getByRole('button',{name:'Zurück zu Mehr'}).click()
 await design.page.getByRole('button',{name:/Einstellungen/}).click()
 await design.page.locator('.page.active #settings-health').waitFor()
 await designSurface('.page.active #settings-health .health-profile-card','design-settings')
 await visualWorkspace(design.page,'settings-health')
 for(const [label,id] of [['Training','settings-rhythm'],['Ausrüstung','settings-equipment'],['Konto','settings-account']]){
  await chooseSettings(design.page,label)
  await design.page.locator('#'+id).waitFor()
  assert.equal(await design.page.locator('#settings-health').count(),0,'only selected settings category is mounted')
  await visualWorkspace(design.page,'settings-'+id)
 }
 await chooseSettings(design.page,'Gesundheit')
 await chooseSettings(design.page,'Verbindungen')
 await design.page.locator('#settings-sync').waitFor()
 await visualWorkspace(design.page,'settings-connections')
 assert.equal(await design.page.locator('#settings-health').count(),0)
 await design.page.reload({waitUntil:'domcontentloaded'})
 await design.page.locator('#settings-sync').waitFor()
 await design.page.goBack()
 await design.page.locator('#settings-health').waitFor()
 await designNav.getByRole('button',{name:'Analyse',exact:true}).click()
 await design.page.getByRole('button',{name:'Entwicklung Fortschritt & Trends'}).click()
 await design.page.getByRole('heading',{name:'Meine Entwicklung'}).waitFor()
 await chooseDevelopment(design.page,'Leistung & Ziele')
 const progress=design.page.locator('.cpp-root')
 await progress.locator('.cpp-coach-head [data-assessment-tone]').waitFor()
 await visualWorkspace(design.page,'analysis-performance')
 assert.equal(await progress.locator('.cpp-head .coach-avatar').count(),0,'progress header prioritizes metrics, not artwork')
 assert.ok(await progress.locator('.cpp-metrics').isVisible())
 await assertAssessmentMarks(design.page,'Development',true)
 for(const width of [320,390,1440]){
  await design.page.setViewportSize({width,height:844})
  const clipped=await progress.locator('.cpp-metric').evaluateAll(cards=>cards.flatMap(card=>{
   const box=card.getBoundingClientRect()
   return [...card.querySelectorAll('span,strong,small')].filter(el=>{
    const range=document.createRange();range.selectNodeContents(el)
    return [...range.getClientRects()].some(r=>r.right>box.right+1||r.left<box.left-1)
   }).map(el=>el.textContent)
  }))
  assert.deepEqual(clipped,[],'progress KPI text fits inside each card at '+width)
 }
 await design.page.setViewportSize({width:390,height:844})
 await visual(design.page,'design-development')
 await design.page.getByRole('button',{name:'Historie Wochen, Monate & Jahre'}).click()
 await design.page.getByRole('heading',{name:'Meine Trainingshistorie'}).waitFor()
 await designSurface('.page.active .th-history','design-history')
 designFlow.archiveFixture={fail:'2026-02',rows:{
  '2026-01':[{activity_id:'12340001',start_time_local:'2026-01-08T10:00:00',sport_type:'running',activity_name:'Fixture Winterlauf',distance_m:8000,duration_s:3000}],
  '2026-11':[{activity_id:'12340002',start_time_local:'2026-11-10T10:00:00',sport_type:'running',activity_name:'Fixture Herbstlauf',distance_m:12000,duration_s:4800}]
 }}
 await design.page.getByRole('button',{name:'Jahr',exact:true}).click()
 const overview=design.page.getByRole('region',{name:'Trainingsarchiv Zeitraum'})
 await overview.getByRole('button',{name:'November 2026 öffnen',exact:true}).waitFor()
 assert.match(await overview.locator('.th-metrics').first().innerText(),/20\s*km/)
 assert.match(await overview.getByRole('button',{name:'Februar 2026 öffnen',exact:true}).innerText(),/Monatsdaten nicht verfügbar/)
 for(const width of [320,390,820,1440]){
  await design.page.setViewportSize({width,height:844})
  await overview.locator('.ta-months').scrollIntoViewIfNeeded()
  if(visualDir){
   const dir=join(visualDir,secondary?'secondary':'primary')
   await design.page.screenshot({path:join(dir,'p155-year-'+width+'.png'),animations:'disabled'})
   await overview.locator('.ta-chart').scrollIntoViewIfNeeded()
   await design.page.screenshot({path:join(dir,'p155-year-chart-'+width+'.png'),animations:'disabled'})
  }
  const dimensions=await design.page.evaluate(()=>({document:document.documentElement.scrollWidth,viewport:window.innerWidth}))
  assert.ok(dimensions.document<=dimensions.viewport+2,'year archive fits '+width+' ('+JSON.stringify(dimensions)+')')
 }
 await design.page.setViewportSize({width:390,height:844})
 await overview.getByLabel('Mit Vorjahr vergleichen').check()
 await overview.getByText('Kein belastbarer Vergleich wegen leerer, fehlender oder unvollständiger Monatswerte.',{exact:true}).waitFor()
 await overview.getByLabel('Mit Vorjahr vergleichen').uncheck()
 await design.page.getByRole('button',{name:'Block',exact:true}).click()
 await overview.getByLabel('Von',{exact:true}).fill('2026-11-09')
 await overview.getByLabel('Bis',{exact:true}).fill('2026-11-15')
 await overview.getByRole('button',{name:'Zeitraum anzeigen',exact:true}).click()
 await overview.locator('.ta-highlights').getByRole('button',{name:'09.11.2026 – 15.11.2026',exact:true}).waitFor()
 for(const width of [320,390,820,1440]){
  await design.page.setViewportSize({width,height:844})
  await overview.locator('.ta-controls').scrollIntoViewIfNeeded()
  assert.ok(await design.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'block archive fits '+width)
  if(visualDir)await design.page.screenshot({path:join(visualDir,secondary?'secondary':'primary','p155-block-'+width+'.png'),animations:'disabled'})
 }
 await design.page.setViewportSize({width:390,height:844})
 await overview.locator('.ta-highlights').getByRole('button',{name:'09.11.2026 – 15.11.2026',exact:true}).click()
 await design.page.locator('.th-week[open]').getByRole('button',{name:/Fixture Herbstlauf/}).waitFor()
 await design.page.goBack()
 await overview.getByLabel('Von',{exact:true}).waitFor()
 assert.equal(await overview.getByLabel('Von',{exact:true}).inputValue(),'2026-11-09','back restores exact block start')
 assert.equal(await overview.getByLabel('Bis',{exact:true}).inputValue(),'2026-11-15','back restores exact block end')
 await design.page.goForward()
 await design.page.locator('.th-week[open]').getByRole('button',{name:/Fixture Herbstlauf/}).waitFor()
 assert.deepEqual(designFlow.writes,[],'design navigation is read only')
 assert.deepEqual(design.errors,[])
 await design.ctx.close()
 // B3 synthetic owner-only settings workflow, including persistence on re-entry.
 const profileFlow={snapshot,plan:null,writes:[],healthProfile:{heightCm:172,birthYear:1984,adultConfirmed:true,weighReminder:'off'}}
 const profileBrowser=await context('owner',390,844,profileFlow)
 const profileNav=profileBrowser.page.locator('.footmobile')
 await profileNav.getByRole('button',{name:'Mehr',exact:true}).click()
 await profileBrowser.page.getByRole('button',{name:/Einstellungen/}).click()
 const profileCard=profileBrowser.page.locator('.page.active .health-profile-card').filter({has:profileBrowser.page.getByRole('heading',{name:'Dein Gesundheitsprofil',exact:true})})
 await profileCard.getByText(/Bisher gespeichert: nur Jahr 1984/).waitFor()
 const birthday=profileCard.getByLabel('Geburtsdatum (freiwillig)')
 assert.equal(await birthday.inputValue(),'','legacy year does not fabricate a date')
 await birthday.fill('1984-05-17')
 await profileCard.getByRole('button',{name:'Profil speichern',exact:true}).click()
 await profileCard.getByText('Gesundheitsprofil gespeichert.',{exact:true}).waitFor()
 for(const width of [320,390,820,1440]){
  await profileBrowser.page.setViewportSize({width,height:844})
  assert.ok(await profileCard.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'profile card fits '+width)
  if(visualDir&&(width===390||width===1440))await visual(profileBrowser.page,'b3-health-profile-'+width)
 }
 await profileBrowser.page.setViewportSize({width:390,height:844})
 await profileNav.getByRole('button',{name:'Health',exact:true}).click()
 await chooseHealth(profileBrowser.page,'Messwerte')
 await profileBrowser.page.locator('.page.active .health-measurements').waitFor()
 assert.equal(await profileCard.count(),0,'no duplicate personal profile editor in Health')
 await chooseHealth(profileBrowser.page,'Gewicht')
 assert.equal(await profileBrowser.page.locator('.page.active .health-profile-link').count(),0,'confirmed BMI profile has no missing-input link')
 await chooseHealth(profileBrowser.page,'Übersicht')
 if(secondary){
  // The unconsented secondary fixture still legitimately displays a cycle prompt.
  await profileBrowser.page.locator('.page.active .manual-cycle-card').getByRole('button',{name:'Zykluserfassung aktivieren'}).waitFor()
 }else assert.equal(await profileBrowser.page.locator('.page.active .manual-cycle-card').count(),0,'primary has no cycle prompt')
 await profileNav.getByRole('button',{name:'Mehr',exact:true}).click()
 await profileBrowser.page.getByRole('button',{name:/Einstellungen/}).click()
 await profileCard.getByRole('button',{name:'Profil speichern',exact:true}).waitFor()
 await profileBrowser.page.waitForFunction(()=>document.querySelector('.page.active .health-profile-fields input[type=date]')?.value==='1984-05-17')
 assert.deepEqual(profileFlow.writes,['health-profile-save'])
 assert.deepEqual(profileBrowser.errors,[])
 await profileBrowser.ctx.close()
 const retina=await context('owner',390,844,{snapshot,plan:null,writes:[]},2)
 await retina.page.locator('.footmobile').getByRole('button',{name:'Coach',exact:true}).click()
 await retina.page.locator('.cdb-root [data-assessment-tone]').waitFor()
 await assertAssessmentMarks(retina.page,'2x display',true)
 assert.deepEqual(retina.errors,[])
 await retina.ctx.close()
 const libraryFlow={snapshot,plan:null,writes:[],library:true,savedArchive:{id:'00000000-0000-4000-8000-000000000099',title:librarySource.workout.title,workout:{...librarySource.workout,groups:[librarySource.workout.groups[0]]},coach_name:'Fixture',source_label:'Fixture',source_kind:'orc_reference',source_image_sha256:librarySource.sourceImageSha256,created_at:'2026-11-16T11:00:00Z'}}
 const library=await context('owner',390,844,libraryFlow)
 if(visualDir){
  await library.page.locator('.footmobile').getByRole('button',{name:'Workouts',exact:true}).click()
  await library.page.getByRole('button',{name:'Stabi & Mobility',exact:true}).waitFor()
  await visualWorkspace(library.page,'workouts-reference')
  await visual(library.page,'library-strength-reference')
  await library.page.getByRole('button',{name:'Lauftraining & Intervalle',exact:true}).click()
  await library.page.locator('.wa-orc-list').getByRole('button',{name:/Bibliothek Fixture 1000 m/}).waitFor()
  assert.equal(await library.page.locator('.wa-product-library .p10-library-import').getAttribute('open'),null,'dedicated library prioritizes catalog')
  await visual(library.page,'library-running')
  await library.page.locator('.footmobile').getByRole('button',{name:'Mehr',exact:true}).click()
  await library.page.getByRole('button',{name:/Equipment/}).waitFor()
  await visual(library.page,'more-navigation')
 }
 await library.page.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 await library.page.getByRole('button',{name:'Workout planen',exact:true}).click()
 // The reviewed archive and immutable originals load independently.
 // Wait for both lists, then select the ORIGINAL, not a same-title reviewed copy.
 await library.page.locator('.wa-orc-library .wa-list-header').getByText('1 Vorlagen',{exact:true}).waitFor()
 const original=library.page.locator('.wa-orc-list').getByRole('button',{name:/Bibliothek Fixture 1000 m.*Prüfung offen/})
 await original.waitFor()
 await original.click()
 assert.equal(await library.page.getByText('Dein Trainingsarchiv',{exact:true}).count(),0)
 await library.page.getByText('Bereits gespeicherte Versionen (1)',{exact:true}).waitFor()
 await library.page.getByLabel('Trainingsgruppe',{exact:true}).selectOption('1')
 await library.page.getByText(/Originalvorlage noch in Prüfung/).waitFor()
 const paceSelect=library.page.getByLabel('Tempo auswählen',{exact:true})
 // Native option disabledness is exposed by HTMLOptionElement.disabled.
 // Playwright's isDisabled() on option is not reliable across engine versions.
 assert.equal(await paceSelect.locator('option[value="own"]').evaluate(option=>option.disabled),true,'flagged template blocks individual adaptation')
 assert.equal(await paceSelect.locator('option[value="coach"]').evaluate(option=>option.disabled),true,'flagged template blocks Coach adaptation')
 assert.deepEqual(libraryFlow.writes,[])
 await library.page.getByRole('button',{name:/Tiger prüfen & für/}).click()
 const review=library.page.getByRole('dialog',{name:'Trainertraining prüfen'})
 await review.getByText('Prüfung offen: Bitte die Angaben dieser Gruppe mit dem Originalbild vergleichen.').waitFor()
 const take=review.getByRole('button',{name:/^Für .* übernehmen$/})
 assert.ok(await take.isDisabled(),'review is required before save+plan')
 assert.deepEqual(libraryFlow.writes,[])
 await review.getByRole('checkbox',{name:'Ich habe diese Gruppe anhand des Originals geprüft.'}).check()
 assert.ok(await take.isDisabled(),'off-day appointment requires time and place')
 await review.getByLabel('Trainingszeit',{exact:true}).fill('17:35')
 await review.getByLabel('Trainingsort',{exact:true}).fill('Synthetic track')
 assert.ok(await take.isEnabled())
 await take.click()
 const confirmation=library.page.getByRole('dialog',{name:'Training im Kalender gespeichert'})
 await confirmation.waitFor()
 await confirmation.getByText('Das Training ist als Entwurf gespeichert und noch nicht an Intervals.icu gesendet.').waitFor()
 assert.deepEqual(libraryFlow.writes,['library-use'],'popup never publishes or creates archive copies')
 assert.equal(libraryFlow.savedArchive.id,'00000000-0000-4000-8000-000000000099','historical archive ID remains unchanged')
 assert.equal(await review.getByRole('button',{name:'Geprüfte Vorlage archivieren'}).count(),0)
 await library.page.keyboard.press('Escape')
 assert.ok(await confirmation.isVisible(),'explicit acknowledgement required')
 await confirmation.getByRole('button',{name:'OK',exact:true}).click()
 await confirmation.waitFor({state:'hidden'})
 await library.page.locator('.hc-entry').filter({hasText:'Bibliothek Fixture 1000 m'}).first().waitFor()
 await library.page.locator('.hc-entry').filter({hasText:'Bibliothek Fixture 1000 m'}).getByText('17:35 Uhr · Synthetic track',{exact:true}).waitFor()
 assert.deepEqual(libraryFlow.writes,['library-use'])
 assert.equal(librarySource.workout.groups.length,2,'source fixture never changed')
 assert.deepEqual(library.errors,[])
 await library.ctx.close()
 // Synthetic import: save commits before the first reply is lost. After reload,
 // the confirmed original must not be uploaded again and the same UUID must reconcile.
 const photoBytes=Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64'),Buffer.alloc(2000)])
 const photoFixture={hash:createHash('sha256').update(photoBytes).digest('hex'),workout:{...structuredClone(librarySource.workout),title:'Synthetic photo retry'},saved:null,original:null,refreshFails:false}
 const photoFlow={snapshot,plan:null,writes:[],photoFixture}
 const photoBrowser=await context('owner',390,844,photoFlow),pp=photoBrowser.page
 async function openPhotoLibrary(){
  await pp.locator('.footmobile').getByRole('button',{name:'Workouts',exact:true}).click()
  await pp.getByRole('button',{name:'Lauftraining & Intervalle',exact:true}).click()
  const importer=pp.locator('.p10-library-import')
  await importer.waitFor()
  if(await importer.getAttribute('open')===null)await importer.locator(':scope > summary').click()
 }
 await openPhotoLibrary()
 await pp.locator('.wa-paid-alternative summary').waitFor()
 await pp.locator('.wa-paid-alternative summary').click()
 await pp.locator('.wa-paid-alternative input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:photoBytes})
 const photoReview=pp.getByRole('dialog',{name:'Trainertraining prüfen'})
 await photoReview.getByText('Synthetic photo retry',{exact:true}).waitFor()
 await photoReview.getByRole('checkbox',{name:/Ich habe alle Gruppen geprüft/}).check()
 await photoReview.getByRole('button',{name:'In beide Bibliotheken speichern'}).click()
 await photoReview.getByRole('button',{name:'Speicherung erneut prüfen'}).waitFor()
 await photoReview.getByText('Speicherauftrag prüfen',{exact:true}).waitFor()
 assert.deepEqual(photoFlow.writes,['original','archive-save'])
 assert.ok(await photoReview.getByRole('button',{name:'Bearbeiten',exact:true}).isDisabled(),'uncertain save freezes draft')
 for(const width of [320,390,820,1440]){
  await pp.setViewportSize({width,height:844})
  assert.ok(await pp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'photo retry fits '+width)
  const retryButton=photoReview.getByRole('button',{name:'Speicherung erneut prüfen'})
  await retryButton.click({trial:true})
  const retry=await retryButton.boundingBox()
  assert.ok(retry&&retry.height>=44&&retry.x>=0&&retry.x+retry.width<=width+1&&retry.y>=0&&retry.y+retry.height<=844+1,'accessible visible retry '+width)
  // Fixed modal must be captured in its actual viewport, not a resized full-page canvas.
  if(visualDir)await pp.screenshot({path:join(visualDir,secondary?'secondary':'primary','photo-import-retry-'+width+'.png'),fullPage:false,animations:'disabled'})
 }
 await pp.setViewportSize({width:390,height:844})
 await pp.reload({waitUntil:'domcontentloaded'})
 await openPhotoLibrary()
 await pp.getByRole('button',{name:'Letzten Entwurf fortsetzen'}).click()
 await photoReview.getByText('Speicherauftrag prüfen',{exact:true}).waitFor()
 assert.equal(await photoReview.getByText('Originalfoto erneut anhängen').count(),0,'confirmed original survives reload')
 await photoReview.getByRole('checkbox',{name:/Ich habe alle Gruppen geprüft/}).check()
 await photoReview.getByRole('button',{name:'Speicherung erneut prüfen'}).click()
 await photoReview.waitFor({state:'hidden'})
 await pp.getByText('Training ist gespeichert. Nur die Bibliotheksaktualisierung ist fehlgeschlagen. Bitte neu laden – nicht erneut speichern.',{exact:true}).waitFor()
 assert.deepEqual(photoFlow.writes,['original','archive-save','archive-save'],'same request reconciles; no original replay or second record')
 await pp.getByText('Training und Originalbild gespeichert. Automatische Spiegelung für beide Nutzer vorgemerkt.',{exact:true}).waitFor()
 for(const width of [320,390,820,1440]){
  await pp.setViewportSize({width,height:844})
  assert.ok(await pp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'photo confirmed refresh warning fits '+width)
  if(visualDir)await pp.screenshot({path:join(visualDir,secondary?'secondary':'primary','photo-import-confirmed-'+width+'.png'),fullPage:true,animations:'disabled'})
 }
 assert.deepEqual(photoBrowser.errors,[])
 await photoBrowser.ctx.close()
 const safeFlow={...libraryFlow,plan:null,writes:[],reviewRequired:false,savedArchive:null,expectedOwn:true}
 const safe=await context('owner',390,844,safeFlow)
 // Secondary build namespaces all app-owned sessionStorage keys at compile time.
 const importKey=prefix+'garmin-ai:workout-draft:v1:'+supabase.origin+':'+uid
 const pendingImport={workout:{...structuredClone(librarySource.workout),title:'Synthetic unfinished import'},kind:'trainer_photo',hash:'b'.repeat(64),id:'00000000-0000-4000-8000-000000000098',locked:true,originalConfirmed:true}
 await safe.page.evaluate(({key,draft})=>sessionStorage.setItem(key,JSON.stringify(draft)),{key:importKey,draft:pendingImport})
 await safe.page.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 await safe.page.getByRole('button',{name:'Workout planen',exact:true}).click()
 await safe.page.locator('.wa-orc-list').getByRole('button',{name:/Bibliothek Fixture 1000 m.*Auswählen/}).click()
 await safe.page.getByLabel('Trainingsgruppe',{exact:true}).selectOption('1')
 await safe.page.getByLabel('Tempo auswählen',{exact:true}).selectOption('own')
 const own=safe.page.getByRole('button',{name:/Eigene Pace prüfen & für/})
 assert.ok(await own.isDisabled(),'missing personal pace cannot be taken over')
 await safe.page.getByLabel('Eigene Belastungs-Pace (min/km)',{exact:true}).fill('5:30')
 await safe.page.getByLabel('Eigene Trab-Pace (optional)',{exact:true}).fill('6:00')
 await safe.page.locator('.wa-orc-detail ol').getByText(/5:30\/km/).waitFor()
 await safe.page.locator('.wa-orc-detail ol').getByText(/6:00\/km/).waitFor()
 assert.ok(await own.isEnabled(),'valid own pace can be reviewed')
 assert.deepEqual(safeFlow.writes,[],'pace preview remains read only')
 await own.click()
 const ownReview=safe.page.getByRole('dialog',{name:'Trainertraining prüfen'})
 await ownReview.waitFor()
 assert.equal(await ownReview.getByText('Speicherauftrag prüfen',{exact:true}).count(),0,'import lock does not leak into library editor')
 await safe.page.waitForFunction(key=>!!sessionStorage.getItem(key+':library'),importKey)
 assert.deepEqual(await safe.page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),importKey),pendingImport,'original uncertain import stays intact')
 assert.deepEqual(safeFlow.writes,[],'selection does not retry import or write workouts')
 if(visualDir)for(const width of [320,390,820,1440]){
  await safe.page.setViewportSize({width,height:844})
  await safe.page.evaluate(async()=>{await document.fonts.ready})
  assert.ok(await safe.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'independent library editor fits '+width)
  await safe.page.screenshot({path:join(visualDir,secondary?'secondary':'primary','library-independent-import-'+width+'.png'),fullPage:false,animations:'disabled'})
 }
 await safe.page.setViewportSize({width:390,height:844})
 await ownReview.getByRole('checkbox',{name:'Ich habe diese Gruppe anhand des Originals geprüft.'}).check()
 await ownReview.getByLabel('Trainingszeit',{exact:true}).fill('17:35')
 await ownReview.getByLabel('Trainingsort',{exact:true}).fill('Synthetic track')
 await ownReview.getByRole('button',{name:/^Für .* übernehmen$/}).click()
 const ownConfirmation=safe.page.getByRole('dialog',{name:'Training im Kalender gespeichert'})
 await ownConfirmation.waitFor()
 assert.deepEqual(safeFlow.writes,['library-use'],'only the private plan is written, never a new archive copy')
 assert.deepEqual(await safe.page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),importKey),pendingImport,'saving the library version preserves the import request')
 assert.equal(await safe.page.evaluate(key=>sessionStorage.getItem(key+':library'),importKey),null,'only the confirmed library slot is cleared')
 await ownConfirmation.getByRole('button',{name:'OK',exact:true}).click()
 await ownConfirmation.waitFor({state:'hidden'})
 assert.equal(safeFlow.savedArchive,null,'personal pace does not create an archive row')
 // Independently verify adaptation of a pre-existing legacy archive; seed only the mock fixture.
 safeFlow.savedArchive={id:fixtureArchiveId,title:librarySource.workout.title,workout:{...librarySource.workout,groups:[{...structuredClone(librarySource.workout.groups[1]),name:'Eigene Pace · 5:30'}]},coach_name:'Fixture',source_label:'Fixture',source_kind:'orc_reference',source_image_sha256:librarySource.sourceImageSha256,created_at:'2026-11-16T11:00:00Z'}
 await safe.page.locator('.footmobile').getByRole('button',{name:'Workouts',exact:true}).click()
 await safe.page.getByRole('button',{name:'Lauftraining & Intervalle',exact:true}).click()
 await safe.page.locator('.wa-orc-list').getByRole('button',{name:/Bibliothek Fixture 1000 m.*Auswählen/}).click()
 const versions=safe.page.locator('.wa-orc-detail details').filter({hasText:'Bereits gespeicherte Versionen'})
 await versions.locator('summary').click()
 await versions.getByRole('button',{name:/Eigene Pace/}).click()
 await ownReview.getByRole('button',{name:'Für diesen Termin anpassen'}).click()
 await ownReview.getByRole('button',{name:'Bearbeiten',exact:true}).waitFor()
 assert.ok(await ownReview.getByRole('button',{name:'Bearbeiten',exact:true}).isEnabled(),'existing archive adaptation not frozen by pending import')
 assert.deepEqual(await safe.page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),importKey),pendingImport)
 assert.deepEqual(safeFlow.writes,['library-use'])
 await ownReview.getByRole('button',{name:'Trainingsfenster schließen'}).click()
 assert.deepEqual(safe.errors,[])
 await safe.ctx.close()
 // Deliberate version creation is distinct from ordinary per-date use.
 {
  const parent=structuredClone(safeFlow.savedArchive)
  const versionFlow={...libraryFlow,plan:null,writes:[],savedArchive:parent,newVersions:[],reviewRequired:false,templateHistoryFixture:true}
  const vb=await context('owner',390,844,versionFlow),vp=vb.page
  // A real rendered synthetic poster, never a private source photo.
  const poster=await vb.ctx.newPage()
  await poster.setViewportSize({width:720,height:560})
  await poster.setContent('<html lang="de"><body style="margin:0;background:#e8eefb;color:#17233e;font-family:Arial;padding:32px"><h1>SYNTHETISCHE TRAININGSVORLAGE</h1><h2>2 × 1000 m</h2><p>Beispiel · keine persönlichen Trainingsdaten</p><hr><h3>Einlaufen: 2 km</h3><p>Gruppe Wolf · 4:35/km</p><p>Gruppe Tiger · 4:55/km</p><h3>200 m Trabpause</h3><p>Auslaufen · locker</p></body></html>')
  versionFlow.originalPhotoFixture=(await poster.screenshot({type:'png'})).toString('base64')
  await poster.close()
  const visibleZoom=async()=>vp.waitForFunction(()=>{
   const el=document.querySelector('[aria-label="Vergrößertes Originalbild, horizontal und vertikal scrollbar"]')
   if(!el)return false
   const box=el.getBoundingClientRect(),scroll=el.closest('.wr-scroll'),clip=scroll?.getBoundingClientRect()
   return Math.min(innerHeight,clip?.bottom??innerHeight,box.bottom)-Math.max(0,clip?.top??0,box.top)>=Math.min(220,box.height)
  })
  const capturePhoto=async name=>{for(const width of [320,390,820,1440]){
   await vp.setViewportSize({width,height:844})
   if(name.endsWith('-zoom')){
    const region=vp.getByRole('region',{name:/Vergrößertes Originalbild/})
    await region.scrollIntoViewIfNeeded()
    await visibleZoom()
    assert.equal(await vp.locator('.wr-original-wrap .wr-original').count(),0,'zoom replaces, not duplicates the fitted image')
    const pan=await region.evaluate(el=>{el.scrollLeft=150;el.scrollTop=150;const result={x:el.scrollLeft,y:el.scrollTop};el.scrollLeft=0;el.scrollTop=0;return result})
    assert.ok(pan.x>0&&pan.y>0,'zoom can be panned in both directions at '+width)
   }
   assert.ok(await vp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'photo/detail fits '+width)
   if(visualDir)await vp.screenshot({path:join(visualDir,secondary?'secondary':'primary','p133-'+name+'-'+width+'.png'),fullPage:false,animations:'disabled'})
  }await vp.setViewportSize({width:390,height:844})}
  await vp.locator('.footmobile').getByRole('button',{name:'Workouts',exact:true}).click()
  await vp.getByRole('button',{name:'Lauftraining & Intervalle',exact:true}).click()
  await vp.locator('.wa-orc-list').getByRole('button',{name:/Bibliothek Fixture 1000 m.*Auswählen/}).click()
  const sourceDetail=vp.locator('.wa-orc-detail')
  const captureHistory=async(name,scope,selector)=>{
   const card=scope.locator('.wth')
   for(const width of [320,390,820,1440]){
    await vp.setViewportSize({width,height:844})
    await card.locator(selector).first().scrollIntoViewIfNeeded()
    assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'history fits '+width)
    // Mouse position survives clicks and viewport changes. Verify the actual
    // CSS interaction state against its specific token, not just normal color.
    const buttons=await card.locator('.wth-content button:visible').evaluateAll(async nodes=>{
     await Promise.all(nodes.flatMap(el=>el.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))))
     return nodes.map(el=>{
      const style=getComputedStyle(el),hover=el.matches(':hover:not(:disabled)')
      const probe=document.createElement('span')
      probe.style.cssText='position:absolute;visibility:hidden;pointer-events:none'
      probe.style.backgroundColor='var('+(hover?'--ds-panel':'--ds-tile')+')'
      probe.style.borderColor='var('+(hover?'--ds-focus':'--ds-border')+')'
      el.appendChild(probe)
      const token=getComputedStyle(probe)
      const expected=token.backgroundColor,border=token.borderTopColor
      probe.remove()
      return {bg:style.backgroundColor,expected,border:style.borderTopColor,expectedBorder:border,appearance:style.appearance,hover,height:el.getBoundingClientRect().height,radius:parseFloat(style.borderTopLeftRadius)}
     })
    })
    for(const button of buttons){
     assert.equal(button.bg,button.expected,'history action uses the correct design token for '+(button.hover?'hover':'normal')+' state')
     assert.equal(button.border,button.expectedBorder,'history action uses the correct border token')
     assert.equal(button.appearance,'none','history action is not a native button')
     assert.ok(button.height>=44&&button.radius>=10,'history action has standard touch target and radius')
    }
    assert.ok(await vp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'history viewport fits '+width)
    if(visualDir)await vp.screenshot({path:join(visualDir,secondary?'secondary':'primary','p134-'+name+'-'+width+'.png'),fullPage:false,animations:'disabled'})
   }
   await vp.setViewportSize({width:390,height:844})
  }
  const sourceHistory=sourceDetail.getByRole('region',{name:'Persönliche Trainingshistorie'})
  await sourceHistory.getByText('2 vollständig belegt · 3 zugeordnet',{exact:true}).waitFor()
  await sourceHistory.getByRole('button',{name:/Meine Trainingshistorie/}).click()
  assert.equal(await sourceHistory.locator('.wth-record').count(),4)
  await sourceHistory.getByText('Vergleich mit 20.11.2026 · gleiche Variante',{exact:true}).waitFor()
  await sourceHistory.getByText('-5 s/km · -5 bpm · -1 RPE',{exact:true}).waitFor()
  await captureHistory('source-summary',sourceDetail,'.wth-summary')
  await captureHistory('source-comparison',sourceDetail,'.wth-compare')
  await sourceHistory.getByRole('button',{name:/Kalenderpläne ohne bestätigte Durchführung/}).click()
  await sourceHistory.getByText('Zuordnung offen',{exact:true}).waitFor()
  await sourceHistory.getByText('Abgesagt',{exact:true}).waitFor()
  await captureHistory('source-plans',sourceDetail,'.wth-plans')
  // P13.6: a refreshed exact split counts once; changed source evidence must
  // remove the completed state, not retain the old successful result.
  versionFlow.historySplitFixture='complete'
  await sourceHistory.getByRole('button',{name:'Historie aktualisieren',exact:true}).click()
  await sourceHistory.getByText('3 vollständig belegt · 4 zugeordnet',{exact:true}).waitFor()
  const splitHistory=sourceHistory.locator('.wth-record').filter({hasText:'28.11.2026'})
  await splitHistory.getByText('Sollfolge vollständig belegt',{exact:true}).waitFor()
  await splitHistory.getByText(/Keine gemeinsame Pace- oder Leistungsbewertung/).waitFor()
  assert.equal(await splitHistory.locator('.wth-compare').count(),0)
  assert.equal(await splitHistory.locator('.wth-metrics > div').nth(1).locator('strong').innerText(),'–')
  await captureHistory('split-complete',sourceDetail,'.wth-record:first-of-type')
  versionFlow.historySplitFixture='changed'
  await sourceHistory.getByRole('button',{name:'Historie aktualisieren',exact:true}).click()
  await sourceHistory.getByText('2 vollständig belegt · 4 zugeordnet',{exact:true}).waitFor()
  await splitHistory.getByText('Durchführung nicht vollständig belegt',{exact:true}).waitFor()
  assert.equal(await splitHistory.getByText('Sollfolge vollständig belegt',{exact:true}).count(),0)
  await captureHistory('split-resync',sourceDetail,'.wth-record:first-of-type')
  versionFlow.historySplitFixture=null
  await sourceHistory.getByRole('button',{name:/Meine Trainingshistorie/}).click()
  assert.deepEqual(versionFlow.writes,[],'reading source history makes no writes')
  await sourceDetail.getByRole('button',{name:'Originalbild anzeigen',exact:true}).click()
  await sourceDetail.locator('.wr-original').evaluate(img=>img.decode())
  await sourceDetail.getByRole('button',{name:'Originalbild vergrößern'}).click()
  const zoomRegion=sourceDetail.getByRole('region',{name:/Vergrößertes Originalbild/})
  await zoomRegion.waitFor()
  await visibleZoom()
  assert.ok(await zoomRegion.evaluate(el=>el.scrollWidth>el.clientWidth),'zoom stays inside scrollable region')
  await capturePhoto('source-zoom')
  await sourceDetail.getByRole('button',{name:'Originalbild verkleinern'}).click()
  await sourceDetail.getByRole('button',{name:'Originalbild ausblenden'}).click()
  const existing=vp.locator('.wa-orc-detail details').filter({hasText:'Bereits gespeicherte Versionen'})
  await existing.locator('summary').click()
  versionFlow.historyStatus='error'
  await existing.getByRole('button',{name:/Eigene Pace/}).click()
  const vr=vp.getByRole('dialog',{name:'Trainertraining prüfen'})
  const archiveHistory=vr.getByRole('region',{name:'Persönliche Trainingshistorie'})
  await archiveHistory.getByText('Derzeit nicht verfügbar',{exact:true}).waitFor()
  await archiveHistory.getByRole('button',{name:/Meine Trainingshistorie/}).click()
  await archiveHistory.getByText(/Historie konnte nicht geladen werden/).waitFor()
  assert.equal(await archiveHistory.locator('.wth-record').count(),0)
  await captureHistory('archive-error',vr,'.wth-content')
  versionFlow.historyStatus='ready'
  await archiveHistory.getByRole('button',{name:'Historie erneut laden'}).click()
  await archiveHistory.getByText('2 vollständig belegt · 3 zugeordnet',{exact:true}).waitFor()
  await archiveHistory.getByText('Eigene Pace · 5:30 · Basis Wolf',{exact:true}).first().waitFor()
  await captureHistory('archive-summary',vr,'.wth-summary')
  await captureHistory('archive-comparison',vr,'.wth-compare')
  await archiveHistory.getByRole('button',{name:/Meine Trainingshistorie/}).click()
  versionFlow.originalPhotoStatus='error'
  await vr.getByRole('button',{name:'Originalbild anzeigen',exact:true}).click()
  await vr.getByText('Originalbild derzeit nicht verfügbar',{exact:true}).waitFor()
  await capturePhoto('archive-error')
  versionFlow.originalPhotoStatus='ready'
  await vr.getByRole('button',{name:'Erneut versuchen',exact:true}).click()
  await vr.locator('.wr-original').evaluate(img=>img.decode())
  await vr.getByRole('button',{name:'Originalbild vergrößern'}).click()
  await vr.getByRole('region',{name:/Vergrößertes Originalbild/}).waitFor()
  await visibleZoom()
  await capturePhoto('archive-zoom')
  await vr.getByRole('button',{name:'Originalbild verkleinern'}).click()
  await vr.getByRole('button',{name:'Foto ausblenden',exact:true}).click()
  await vr.getByRole('button',{name:/Alle Soll-Schritte.*ausblenden/}).click()
  assert.equal(await vr.locator('.wr-interval').count(),0)
  await vr.getByRole('button',{name:/Alle Soll-Schritte.*anzeigen/}).click()
  assert.equal(await vr.locator('.wr-interval').count(),parent.workout.groups[0].steps.length)
  await capturePhoto('archive-structure')
  assert.deepEqual(versionFlow.writes,[],'original photo and details are read-only')
  await vr.getByRole('button',{name:'Als neue Version bearbeiten'}).click()
  await vr.getByRole('checkbox',{name:'Ich habe die Trainerangaben und alle Gruppen geprüft.'}).check()
  await vr.getByRole('button',{name:'Geprüfte Vorlage archivieren'}).click()
  await vr.getByRole('alert').filter({hasText:'Die Vorlage ist unverändert'}).waitFor()
  assert.deepEqual(versionFlow.writes,[],'unchanged explicit version creates no copy')
  const capture=async name=>{for(const width of [320,390,820,1440]){await vp.setViewportSize({width,height:844});assert.ok(await vp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'version editor fits '+width);if(visualDir)await vp.screenshot({path:join(visualDir,secondary?'secondary':'primary','p132-'+name+'-'+width+'.png'),fullPage:false,animations:'disabled'})}await vp.setViewportSize({width:390,height:844})}
  await capture('unchanged-version')
  await vr.getByRole('button',{name:'Bearbeiten',exact:true}).click()
  await vr.getByLabel('Training',{exact:true}).fill('Fixture bewusst geändert')
  const pauseEditor=vr.locator('.wr-edit-step').nth(1)
  await pauseEditor.getByLabel('Pausenart Schritt 2',{exact:true}).selectOption('standing')
  assert.ok(await pauseEditor.getByLabel('Tempo/km').isDisabled(),'passive pauses do not allow running pace')
  await pauseEditor.getByLabel('Sekunden',{exact:true}).fill('60')
  await pauseEditor.getByLabel('Meter',{exact:true}).fill('')
  await pauseEditor.getByLabel('Endmodus Schritt 2',{exact:true}).selectOption('time')
  assert.equal(await pauseEditor.getByLabel('Tempo/km').inputValue(),'','no stale pace displayed for rest')
  assert.equal(await vr.getByRole('alert').filter({hasText:'Die Vorlage ist unverändert'}).count(),0,'stale unchanged error clears after editing')
  for(const width of [320,390,820,1440]){
   await vp.setViewportSize({width,height:844})
   await pauseEditor.scrollIntoViewIfNeeded()
   assert.ok(await vp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'pause editor fits '+width)
   assert.ok(await pauseEditor.getByLabel('Pausenart Schritt 2',{exact:true}).evaluate(el=>el.getBoundingClientRect().width>=140),'role selection has sufficient width at '+width)
   if(visualDir)await vp.screenshot({path:join(visualDir,secondary?'secondary':'primary','p135-pause-editor-'+width+'.png'),fullPage:false,animations:'disabled'})
  }
  await vp.setViewportSize({width:390,height:844})
  await vr.getByRole('checkbox',{name:'Ich habe die Trainerangaben und alle Gruppen geprüft.'}).check()
  await capture('changed-version')
  await vr.getByRole('button',{name:'Geprüfte Vorlage archivieren'}).click()
  await vr.waitFor({state:'hidden'})
  assert.deepEqual(versionFlow.writes,['new-version'])
  assert.deepEqual(versionFlow.savedArchive,parent)
  assert.equal(versionFlow.newVersions.length,1)
  const savedPause=versionFlow.newVersions[0].workout.groups[0].steps[1]
  assert.equal(savedPause.pauseRole,'standing')
  assert.equal(savedPause.durationSeconds,60)
  assert.equal(savedPause.paceSecondsPerKm,null)
  assert.equal(savedPause.distanceMeters,null)
  // The original detail intentionally remains open after saving a private version.
  // Return to the library overview before asserting the newly saved card.
  await vp.getByRole('button',{name:/Zurück zur Trainingsauswahl/}).click()
  await vp.locator('.wa-orc-list').getByRole('button',{name:/Fixture bewusst geändert/}).waitFor()
  await vp.locator('.wa-orc-list').getByRole('button',{name:/Fixture bewusst geändert/}).click()
  await vr.getByRole('button',{name:'Für diesen Termin anpassen'}).waitFor()
  await vr.getByText('Stehpause',{exact:false}).first().waitFor()
  assert.equal(versionFlow.newVersions[0].workout.groups[0].steps[1].endMode,'time','timed step survives saved private version')
  const newHistory=vr.getByRole('region',{name:'Persönliche Trainingshistorie'})
  await newHistory.getByText('0 vollständig belegt · 0 zugeordnet',{exact:true}).waitFor()
  await newHistory.getByRole('button',{name:/Meine Trainingshistorie/}).click()
  await newHistory.getByText(/Noch keine eindeutig zugeordnete Durchführung gespeichert/).waitFor()
  assert.equal(await newHistory.locator('.wth-record').count(),0,'new version never inherits earlier session history')
  await captureHistory('new-version-empty',vr,'.wth-content')
  await newHistory.getByRole('button',{name:/Meine Trainingshistorie/}).click()
  await vr.getByRole('button',{name:'Originalbild anzeigen',exact:true}).click()
  await vr.locator('.wr-original').evaluate(img=>img.decode())
  await capturePhoto('version-original')
  await vr.getByRole('button',{name:'Trainingsfenster schließen'}).click()
  versionFlow.originalPhotoStatus='missing'
  const previousHistoryReads=versionFlow.historyReads
  await vp.locator('.wa-orc-list').getByRole('button',{name:/Fixture bewusst geändert/}).click()
  await vr.getByText('0 vollständig belegt · 0 zugeordnet',{exact:true}).waitFor()
  assert.ok(versionFlow.historyReads>previousHistoryReads,'re-entering the same template refreshes history')
  await vr.getByRole('button',{name:'Originalbild anzeigen',exact:true}).click()
  await vr.getByText('Kein eindeutig verknüpftes Originalbild',{exact:true}).waitFor()
  assert.equal(await vr.locator('.wr-original').count(),0,'no stale original image is retained')
  await capturePhoto('version-missing')
  assert.deepEqual(versionFlow.writes,['new-version'],'opening persisted version and photo does not write')
  assert.deepEqual(vb.errors,[])
  await vb.ctx.close()
 }
 const variantSource=structuredClone(librarySource)
 variantSource.number=20
 variantSource.individualRule={anchor:'threshold',recoveryOffsetFromWork:[25,25]}
 variantSource.sourceNotes='Wettkampfläufer maximal 3 Wiederholungen; Float zwischen Intervallen.'
 variantSource.workout.title='Variant Fixture'
 variantSource.workout.groups=[{name:'Wolf',notes:'4–5 Wiederholungen laut Vorlage; obere Grenze als Beispiel.',steps:Array.from({length:5},(_,i)=>[
  {kind:'run',distanceMeters:1600,durationSeconds:null,paceSecondsPerKm:270,notes:''},
  ...(i===4?[]:[{kind:'recovery',distanceMeters:400,durationSeconds:null,paceSecondsPerKm:295,notes:'Aktive Pause'}])
 ]).flat()}]
 const variantFlow={...libraryFlow,plan:null,writes:[],savedArchive:null,librarySource:variantSource}
 const variant=await context('owner',390,844,variantFlow)
 await variant.page.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 await variant.page.getByRole('button',{name:'Workout planen',exact:true}).click()
 await variant.page.locator('.wa-orc-list').getByRole('button',{name:/Variant Fixture.*Prüfung offen/}).click()
 const variantSelect=variant.page.getByLabel('Trainingsvariante',{exact:true})
 await variantSelect.waitFor()
 const variantTake=variant.page.getByRole('button',{name:/Wolf prüfen & für/})
 assert.ok(await variantTake.isDisabled(),'explicit repetition selection required')
 assert.equal(await variant.page.locator('.wa-orc-detail ol li').count(),9)
 await variantSelect.selectOption('race-3')
 assert.ok(await variantTake.isEnabled())
 assert.equal(await variant.page.locator('.wa-orc-detail ol li').count(),5)
 assert.equal(await variant.page.locator('.wa-orc-detail ol li').filter({hasText:'Aktive Pause'}).count(),2)
 await variant.page.getByLabel('Tempo auswählen',{exact:true}).selectOption('own')
 await variant.page.getByLabel('Eigene Belastungs-Pace (min/km)',{exact:true}).fill('5:30')
 assert.equal(await variant.page.getByLabel('Eigene Trab-Pace (optional)',{exact:true}).count(),0)
 assert.equal(await variant.page.locator('.wa-orc-detail ol li').filter({hasText:'Float-Pause'}).count(),2)
 assert.equal(await variant.page.locator('.wa-orc-detail ol li').filter({hasText:'5:55/km'}).count(),2)
 assert.ok(await variant.page.getByRole('button',{name:/Eigene Pace prüfen & für/}).isEnabled())
 assert.equal(await variant.page.getByLabel('Tempo auswählen',{exact:true}).locator('option[value="coach"]').evaluate(option=>option.disabled),true)
 await variant.page.getByLabel('Tempo auswählen',{exact:true}).selectOption('group')
 await variantTake.click()
 await variant.page.getByRole('dialog',{name:'Trainertraining prüfen'}).getByText('Prüfung offen: Bitte die Angaben dieser Gruppe mit dem Originalbild vergleichen.').waitFor()
 assert.deepEqual(variantFlow.writes,[],'variant selection and review never writes or exports')
 assert.equal(variantSource.workout.groups[0].steps.length,9,'original unchanged')
 assert.deepEqual(variant.errors,[])
 await variant.ctx.close()
 const rangeSource=structuredClone(librarySource)
 rangeSource.number=8
 rangeSource.individualRule={anchor:'work_pace',offsetSecondsPerKm:0,recoveryOffsetFromWork:[20,25]}
 rangeSource.sourceNotes='Je Paar 400 m schnell + 400 m Float. Trinkpause nach Hälfte zusätzlich, nicht Ersatz der Float-Strecke; Grafik zeigt Paare. Vor Export prüfen.'
 rangeSource.workout.title='Range Fixture'
 rangeSource.workout.groups=[{name:'Wolf',notes:'',steps:Array.from({length:12},(_,i)=>[
  {kind:'run',distanceMeters:400,durationSeconds:null,paceSecondsPerKm:270,notes:''},
  {kind:'recovery',distanceMeters:400,durationSeconds:null,paceSecondsPerKm:290,notes:'Zügige Pause: 4:50–4:55 min/km'},
  ...(i===5?[{kind:'recovery',distanceMeters:null,durationSeconds:60,paceSecondsPerKm:null,notes:'Trinkpause'}]:[])
 ]).flat()}]
 const rangeFlow={...libraryFlow,plan:null,writes:[],savedArchive:null,librarySource:rangeSource}
 const range=await context('owner',390,844,rangeFlow)
 await range.page.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 await range.page.getByRole('button',{name:'Workout planen',exact:true}).click()
 await range.page.locator('.wa-orc-list').getByRole('button',{name:/Range Fixture.*Prüfung offen/}).click()
 await range.page.getByLabel('Tempo auswählen',{exact:true}).selectOption('own')
 await range.page.getByLabel('Eigene Belastungs-Pace (min/km)',{exact:true}).fill('5:30')
 const rangeTake=range.page.getByRole('button',{name:/Eigene Pace prüfen & für/})
 assert.ok(await rangeTake.isDisabled(),'range requires explicit selection')
 await range.page.getByLabel('Float-Abstand',{exact:true}).selectOption('23')
 assert.ok(await rangeTake.isEnabled())
 assert.equal(await range.page.locator('.wa-orc-detail ol li').count(),25)
 assert.equal(await range.page.locator('.wa-orc-detail ol li').filter({hasText:'Float-Bereich 5:50–5:55'}).count(),12)
 assert.equal(await range.page.locator('.wa-orc-detail ol li').filter({hasText:'Trinkpause'}).count(),1)
 await rangeTake.click()
 await range.page.getByRole('dialog',{name:'Trainertraining prüfen'}).getByText('Prüfung offen: Bitte die Angaben dieser Gruppe mit dem Originalbild vergleichen.').waitFor()
 assert.deepEqual(rangeFlow.writes,[])
 assert.deepEqual(range.errors,[])
 await range.ctx.close()
 const terrainSource=structuredClone(librarySource)
 terrainSource.number=27
 terrainSource.individualRule={hill:'effort_not_flat_pace',anchor:'threshold',offsetSecondsPerKm:0,terrainAdjustment:5}
 terrainSource.sourceNotes='Original nur vier Gruppen; angegebene Schwellenpace bei Profil/Vorermüdung ca. +5 s/km anpassen.'
 terrainSource.workout.title='Hill Fixture'
 terrainSource.workout.groups=[{name:'Wolf',notes:'',steps:[...Array.from({length:9},()=>[
  {kind:'run',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:300,notes:'Bergauf, Zielzeit 60 s'},
  {kind:'recovery',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:null,notes:'Locker bergab zum Start'}]).flat(),
  {kind:'run',distanceMeters:2500,durationSeconds:null,paceSecondsPerKm:330,notes:'Schwelle'}]}]
 const terrainFlow={...libraryFlow,plan:null,writes:[],savedArchive:null,librarySource:terrainSource}
 const hill=await context('owner',390,844,terrainFlow)
 await hill.page.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 await hill.page.getByRole('button',{name:'Workout planen',exact:true}).click()
 await hill.page.locator('.wa-orc-list').getByRole('button',{name:/Hill Fixture.*Prüfung offen/}).click()
 const hillTake=hill.page.getByRole('button',{name:/Wolf prüfen & für/})
 assert.ok(await hillTake.isDisabled(),'terrain choice explicit')
 await hill.page.getByLabel('Gelände-Anpassung',{exact:true}).selectOption('5')
 assert.ok(await hillTake.isEnabled())
 assert.equal(await hill.page.locator('.wa-orc-detail ol li').filter({hasText:'Bergauf · nach Belastung'}).count(),9)
 assert.equal(await hill.page.locator('.wa-orc-detail ol li').filter({hasText:'Bergauf · nach Belastung'}).filter({hasText:'/km'}).count(),0)
 assert.equal(await hill.page.locator('.wa-orc-detail ol li').filter({hasText:'5:35/km'}).count(),1)
 await hillTake.click()
 await hill.page.getByRole('dialog',{name:'Trainertraining prüfen'}).getByText('Prüfung offen: Bitte die Angaben dieser Gruppe mit dem Originalbild vergleichen.').waitFor()
 assert.deepEqual(terrainFlow.writes,[])
 assert.deepEqual(hill.errors,[])
 await hill.ctx.close()
 const pauseSource=structuredClone(librarySource)
 pauseSource.number=24
 pauseSource.individualRule={anchor:'threshold',offsetSecondsPerKm:-10,fastOffsetFromThreshold:-40}
 pauseSource.sourceNotes='Text nennt 200 m Trab nach jedem Intervall und 200 m Satzpause; ob zusätzlich oder ersetzend nicht eindeutig. Hier ersetzend; vor Export prüfen.'
 pauseSource.workout.title='Pause Fixture'
 const prun=(distanceMeters,paceSecondsPerKm)=>({kind:'run',distanceMeters,durationSeconds:null,paceSecondsPerKm,notes:''})
 const prest=(notes='Locker traben')=>({kind:'recovery',distanceMeters:200,durationSeconds:null,paceSecondsPerKm:null,notes})
 pauseSource.workout.groups=[{name:'Tiger',notes:'',steps:Array.from({length:3},(_,i)=>[
  prun(400,310),prest(),prun(400,310),prest(),prun(400,310),prest(),prun(200,280),prest(),prun(200,280),
  ...(i===2?[]:[prest('Satzpause: sehr langsam traben oder gehen')])]).flat()}]
 const pauseFlow={...libraryFlow,plan:null,writes:[],savedArchive:null,librarySource:pauseSource}
 const pause=await context('owner',390,844,pauseFlow)
 await pause.page.locator('.footmobile').getByRole('button',{name:'Kalender',exact:true}).click()
 await pause.page.getByRole('button',{name:'Workout planen',exact:true}).click()
 await pause.page.locator('.wa-orc-list').getByRole('button',{name:/Pause Fixture.*Prüfung offen/}).click()
 const pauseTake=pause.page.getByRole('button',{name:/Tiger prüfen & für/})
 assert.ok(await pauseTake.isDisabled())
 await pause.page.getByLabel('Trainingsvariante',{exact:true}).selectOption('set-add')
 assert.equal(await pause.page.locator('.wa-orc-detail ol li').count(),31)
 assert.ok(await pauseTake.isEnabled())
 await pauseTake.click()
 await pause.page.getByRole('dialog',{name:'Trainertraining prüfen'}).getByText('Prüfung offen: Bitte die Angaben dieser Gruppe mit dem Originalbild vergleichen.').waitFor()
 assert.deepEqual(pauseFlow.writes,[])
 assert.deepEqual(pause.errors,[])
 await pause.ctx.close()
 console.log('Library browser workflow passed: original selection, direct calendar use without archive copy, private pace, deliberate changed version, no remote publish.')

 console.log('Browser smoke passed: anonymous, denied, isolated owner navigation, three viewports, manual session selection.')
}finally{await browser.close()}
