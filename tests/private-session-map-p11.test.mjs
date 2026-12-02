import test from 'node:test'
import assert from 'node:assert/strict'
import {routeMapModel} from '../src/lib/privateRouteMap.mjs'
test('bounded geographic map fits all points and preserves GPS gaps and endpoints',()=>{
 const m=routeMapModel([[[52,8],[52.01,8.01]],[[52.02,8.02],[52.03,8.03]]])
 assert.ok(m&&m.tiles.length<=16&&m.zoom<=17)
 assert.equal(m.lines.length,2)
 assert.deepEqual(m.start,m.lines[0][0]);assert.deepEqual(m.finish,m.lines[1][1])
 for(const [x,y] of m.lines.flat()){assert.ok(x>=39&&x<=601);assert.ok(y>=39&&y<=321)}
 assert.equal(routeMapModel([[[91,0],[90,1]]]),null)
 assert.equal(routeMapModel([[[52,8],[52,8]]]),null)
})
test('antimeridian fit avoids wrapping around the whole globe',()=>{
 const m=routeMapModel([[[10,179.99],[10.01,-179.99]]])
 assert.ok(m.zoom>10)
 assert.ok(m.tiles.every(t=>t.x>=0&&t.x<2**m.zoom))
})
