import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fitPauseEvidence,attachPauseReviews,validPauseReviewRequest} from '../src/lib/fitPauseReview.mjs'
const parts=[['warmup',1000,300,300],['active',400,120,150],['rest',0,40,90],['recovery',200,90,90],['cooldown',500,240,240]]
function original(){let now=Date.parse('2025-01-01T10:00:00Z');return {fit_status:'complete',fit_quality:{source:'original-fit'},fit_laps:parts.map(([intensity,distanceM,movingS,elapsedS],i)=>{const startTime=new Date(now).toISOString();now+=elapsedS*1000;return {index:i+1,intensity,distanceM,movingS,elapsedS,startTime,timestamp:new Date(now).toISOString()}})}}
test('only original pause laps or timer difference are offered, separately',async()=>{
 const raw=original(),r=await fitPauseEvidence(raw)
 assert.deepEqual(r.map(e=>[e.lap,e.scope]),[[2,'timer-stop'],[3,'lap'],[3,'timer-stop'],[4,'lap']])
 assert.equal(r[0].timerStoppedS,30);assert.equal(r[2].timerStoppedS,50)
 assert.ok(r.every(e=>/^[0-9a-f]{64}$/.test(e.fingerprint)))
 assert.equal(await fitPauseEvidence({...raw,fit_status:'partial'}),null)
 const broken=original();broken.fit_laps[1].movingS=null;assert.equal(await fitPauseEvidence(broken),null)
})
test('changed FIT data never inherit a confirmed reason; orphan remains removable',async()=>{
 const raw=original(),r=await fitPauseEvidence(raw),revision='00000000-0000-4000-8000-000000000001'
 const stored=[{lap_index:3,scope:'lap',role:'drink',fit_fingerprint:r[1].fingerprint,revision}]
 assert.equal(attachPauseReviews(r,stored).rows[1].note.stale,false)
 raw.fit_laps[2].movingS=42
 const changed=await fitPauseEvidence(raw)
 assert.equal(attachPauseReviews(changed,stored).rows[1].note.stale,true)
 assert.deepEqual(attachPauseReviews(null,stored).orphaned,[{lap:3,scope:'lap',revision}])
 assert.equal(validPauseReviewRequest({confirm:true,action:'save',lap:3,scope:'lap',role:'drink',fingerprint:r[1].fingerprint,expectedRevision:null}),true)
 assert.equal(validPauseReviewRequest({confirm:true,action:'save',lap:3,scope:'timer-stop',role:'jog',fingerprint:r[1].fingerprint,expectedRevision:null}),false)
 assert.equal(validPauseReviewRequest({confirm:false,action:'remove',lap:3,scope:'lap',expectedRevision:revision}),false)
})
test('pause review endpoint is behind existing authenticated owner guard, no external or original writes',()=>{
 const route=readFileSync(new URL('../supabase/functions/read-garmin-session/index.ts',import.meta.url),'utf8'),api=readFileSync(new URL('../supabase/functions/_shared/fit-pause-review-api.ts',import.meta.url),'utf8')
 assert.ok(route.indexOf('user.email_confirmed_at')<route.indexOf('return await fitPauseReviewApi'))
 assert.match(api,/eq\('user_id',userId\)/)
 assert.match(api,/eq\('revision',current.revision\)/)
 assert.match(api,/e.fingerprint!==body.fingerprint/)
 assert.doesNotMatch(api,/fetch\(|\.rpc\(/)
})

test('short original recordings can be annotated without relaxing the ordered comparison gate',async()=>{
 const raw=original();raw.fit_laps=raw.fit_laps.slice(0,2)
 assert.deepEqual((await fitPauseEvidence(raw)).map(e=>[e.lap,e.scope]),[[2,'timer-stop']])
})
