import assert from 'node:assert/strict'
import {photonAutocompleteURL} from '../supabase/functions/_shared/race-venue-geocode.mjs'
import {formatVenueSuggestions} from '../supabase/functions/_shared/race-event-archive.mjs'
// One read-only public example. Never use an athlete address, API token, or test data in production.
const endpoint=photonAutocompleteURL('Friedrichstr','Berlin')
const res=await fetch(endpoint,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json','User-Agent':'GARMIN_AI Event Scout (https://github.com/endurance-intelligence/GARMIN_AI)'}})
assert.ok(res.ok,'Photon HTTP '+res.status)
const raw=await res.text()
assert.ok(raw.length<125000,'Provider response too large')
const suggestions=formatVenueSuggestions(JSON.parse(raw).features,'Berlin')
const clean=s=>String(s??'').toLocaleLowerCase('de-DE').replace(/ß/g,'ss')
assert.ok(suggestions.some(s=>s.address&&clean(s.city).includes('berlin')&&clean(s.address).includes('friedrichstr')),'No selectable street/address returned for public Berlin example')
console.log('Live Photon provider: '+suggestions.length+' selectable suggestions; street/address result confirmed.')
