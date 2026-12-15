import test from 'node:test'
import assert from 'node:assert/strict'
import {cloudBootstrapExpectedVersion} from '../supabase/functions/_shared/garmin-cloud-backoff.mjs'
import {readFileSync} from 'node:fs'
import {isGarminCloudSession} from '../supabase/functions/_shared/garmin-connect-tokens.mjs'

function example() {
  return {oauth1:{oauth_token:'a'.repeat(24),oauth_token_secret:'b'.repeat(24),
                  domain:'garmin.com'},
          oauth2:{access_token:'c'.repeat(48),refresh_token:'d'.repeat(48),
                  expires_at:1793980000,refresh_token_expires_at:1803980000}}
}
test('valid garminconnect-js session envelope can be stored privately',()=>{
  assert.equal(isGarminCloudSession(example()),true)
})
test('must have both valid Garmin OAuth versions',()=>{
  const sample=example()
  for(const broken of [
    null,[],{},sample.oauth2,
    {...sample,oauth1:{...sample.oauth1,oauth_token:''}},
    {...sample,oauth2:{...sample.oauth2,refresh_token:undefined}},
    {...sample,oauth2:{...sample.oauth2,expires_at:null}},
    {...sample,oauth2:{...sample.oauth2,refresh_token_expires_at:'2026-11-06'}}
  ]) assert.equal(isGarminCloudSession(broken),false)
})
test('Garmin COM cannot accept a Garmin CN session',()=>{
  const sample=example()
  sample.oauth1.domain='garmin.cn'
  assert.equal(isGarminCloudSession(sample),false)
})
test('oversized credentials are rejected before Vault RPC',()=>{
  const sample=example()
  sample.oauth2.access_token='x'.repeat(8193)
  assert.equal(isGarminCloudSession(sample),false)
})
test('validation never mutates original tokens',()=>{
  const sample=example()
  const before=JSON.stringify(sample)
  assert.equal(isGarminCloudSession(sample),true)
  assert.equal(JSON.stringify(sample),before)
})

test('bootstrap recovery is explicit, limited to rejected version and never bypasses cooldown',()=>{
 const session={connected:true,version:4}
 const rejected={auth_rejected_version:4}
 const now='2026-12-15T08:00:00Z'
 assert.equal(cloudBootstrapExpectedVersion({connected:false},null,false,now),0)
 assert.equal(cloudBootstrapExpectedVersion({connected:false},null,true,now),null)
 assert.equal(cloudBootstrapExpectedVersion(session,rejected,false,now),null)
 assert.equal(cloudBootstrapExpectedVersion(session,{},true,now),null)
 assert.equal(cloudBootstrapExpectedVersion(session,rejected,true,now),4)
 assert.equal(cloudBootstrapExpectedVersion({...session,version:5},rejected,true,now),null)
 assert.equal(cloudBootstrapExpectedVersion(session,{...rejected,retry_after:'2026-12-15T09:00:00Z'},true,now),null)
 const local=readFileSync(new URL('../server/garminConnectBootstrapLocal.ts',import.meta.url),'utf8')
 const edge=readFileSync(new URL('../supabase/functions/garmin-connect-bootstrap/index.ts',import.meta.url),'utf8')
 assert.ok(local.indexOf('const ownerState=await ownerCheck.json()')<local.indexOf('new FileTokenStore'))
 assert.ok(local.indexOf('if(reauthorize)await client.refreshTokens()')<local.indexOf('await garmin.getUserProfile()'))
 assert.match(edge,/input.expectedVersion!==expectedVersion/)
 assert.match(edge,/p_expected_version:expectedVersion/)
 assert.match(edge,/prior.data\?\.version!==expectedVersion/)
})
