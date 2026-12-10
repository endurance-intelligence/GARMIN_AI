import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8')
test('logical training routes stay behind existing owner check; writes scoped and confirmed',()=>{
 const route=read('supabase/functions/read-garmin-session/index.ts'),api=read('supabase/functions/_shared/logical-training-api.ts')
 assert.ok(route.indexOf("auth.auth.getUser(")<route.indexOf("return await logicalTrainingApi"))
 assert.ok(route.indexOf("user.email_confirmed_at")<route.indexOf("return await logicalTrainingApi"))
 assert.match(api,/\.eq\('user_id',userId\)\.eq\('training_date',date\)/)
 assert.match(api,/body\.confirm!==true/)
 assert.match(api,/garmin_replace_logical_training/)
 assert.match(api,/garminChanged:false,intervalsChanged:false/)
 assert.doesNotMatch(api,/\.from\('garmin_activities'\)[\s\S]{0,80}\.(?:delete|insert|update|upsert)\(/)
})
test('membership SQL uses single owner advisory lock, uniqueness and optimistic compare-and-replace',()=>{
 const sql=read('supabase/sql/p13_logical_training.sql')
 assert.match(sql,/primary key \(user_id,activity_id\)/)
 assert.match(sql,/enable row level security/)
 assert.match(sql,/security invoker set search_path = ''/)
 assert.match(sql,/pg_advisory_xact_lock/)
 assert.match(sql,/current_ids<>expected_ids/)
 assert.match(sql,/revoke all on function[\s\S]*from public,anon,authenticated/)
})
