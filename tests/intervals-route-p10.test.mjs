import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {relativeActivityRoute} from '../supabase/functions/garmin-intervals-insights/intervalsInsights.mjs'
const stream=(data,data2)=>[{type:'latlng',data,data2}]
test('relative route preserves path shape and gaps without absolute coordinates',()=>{
 const route=relativeActivityRoute(stream([10,10.01,null,10.02,10.03],[20,20.01,null,20.02,20.03]))
 assert.equal(route.paths.length,2)
 assert.equal(route.paths[0].length,2)
 assert.equal(route.paths[1].length,2)
 assert.deepEqual(Object.keys(route),['paths'])
 assert.ok(route.paths.flat().every(p=>p.length===2&&p.every(n=>Number.isInteger(n)&&n>=50&&n<=950)))
 assert.ok(route.paths[0][0][1]>route.paths[0][1][1])
 assert.notDeepEqual(route.paths[0].at(-1),route.paths[1][0])
})
test('unavailable, malformed, stationary and oversized routes remain absent; output is bounded',()=>{
 assert.equal(relativeActivityRoute(null),null)
 assert.equal(relativeActivityRoute(stream([1,2],[3])),null)
 assert.equal(relativeActivityRoute(stream([1,1],[2,2])),null)
 assert.equal(relativeActivityRoute(stream([1,'2'],[3,4])),null)
 const n=10000,lat=Array.from({length:n},(_,i)=>10+i/100000),lon=lat.map(v=>v+10)
 const route=relativeActivityRoute(stream(lat,lon))
 assert.ok(route.paths[0].length<=202)
 assert.deepEqual(route.paths[0][0],relativeActivityRoute(stream([lat[0],lat.at(-1)],[lon[0],lon.at(-1)])).paths[0][0])
 assert.deepEqual(route.paths[0].at(-1),relativeActivityRoute(stream([lat[0],lat.at(-1)],[lon[0],lon.at(-1)])).paths[0].at(-1))
})
test('route request is owner-only and restricted to the matched activity',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const edge=read('supabase/functions/garmin-intervals-insights/index.ts')
 const ui=read('src/components/LiveSessionAnalyst.tsx')
 assert.ok(edge.indexOf('user.email_confirmed_at')<edge.indexOf('/streams.json?types=latlng'))
 assert.match(edge,/if\(match&&typeof match.id==='string'/)
 assert.match(edge,/url.searchParams.get\('route'\)==='1'/)
 assert.match(ui,/Streckenform ohne Kartenhintergrund/)
 assert.match(ui,/result.activity\?\.matched===true&&c\?\.activityDate===activity.date.slice/)
 assert.match(ui,/Streckenverlauf nicht verfügbar/)
})
