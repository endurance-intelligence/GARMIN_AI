import test from 'node:test'
import assert from 'node:assert/strict'
import {formatVenueSuggestions} from '../supabase/functions/_shared/race-event-archive.mjs'
import {photonAutocompleteURL} from '../supabase/functions/_shared/race-venue-geocode.mjs'
import {readFileSync} from 'node:fs'
const feature=(p)=>({properties:p,geometry:{coordinates:[8,51]}})
test('street name without number is selectable, with actual city and optional postcode',()=>{
 const [v]=formatVenueSuggestions([feature({name:'Beispielstraße',osm_key:'highway',city:'Beispielstadt',postcode:'12345'})])
 assert.equal(v.address,'Beispielstraße, 12345 Beispielstadt');assert.equal(v.kind,'street');assert.equal(v.hasFullAddress,false)
})
test('address without postcode is usable but not complete; unknown city never fabricated',()=>{
 const list=formatVenueSuggestions([feature({street:'Testweg',housenumber:'3',town:'Anderer Ort'}),feature({name:'Testweg',osm_key:'highway'})],'Beispielstadt')
 assert.equal(list.length,1);assert.equal(list[0].address,'Testweg 3, Anderer Ort');assert.equal(list[0].hasFullAddress,false)
})
test('explicit city or postcode overrides the city hint; free text search uses the actual query',()=>{
 assert.equal(new URL(photonAutocompleteURL('Testweg','Beispielstadt')).searchParams.get('q'),'Testweg Beispielstadt')
 assert.equal(new URL(photonAutocompleteURL('Testweg, Anderer Ort','Beispielstadt')).searchParams.get('q'),'Testweg, Anderer Ort')
 assert.equal(new URL(photonAutocompleteURL('Testweg 12345','Beispielstadt')).searchParams.get('q'),'Testweg 12345')
})
test('new scout never resurrects old draft or main-goal URL; template adoption is explicit',()=>{
 const ui=readFileSync(new URL('../src/components/RaceEventResearch.tsx',import.meta.url),'utf8')
 assert.doesNotMatch(ui,/cacheKey\(goal\.raceDate\)|setUrl\(matchingSaved.event_url\)|heartbeat ultra\/i/)
 assert.match(ui,/setPendingDraft\(readSavedDraft\(key\)\)/)
 assert.match(ui,/onClick=\{resumeDraft\}/)
 assert.match(ui,/sessionStorage\.removeItem\(scope\)/)
 assert.match(ui,/eventDate:null,startTime:null,endTime:null/)
 assert.match(ui,/resetDraft\(true\)/)
 assert.match(ui,/onClick=\{\(\)=>resetDraft\(\)\}/)
})
