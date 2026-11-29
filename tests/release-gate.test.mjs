import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {releaseGate,approval,validApproval,permittedFile} from '../scripts/release-gate-policy.mjs'
const repo='owner/project',head='a'.repeat(40),base='b'.repeat(40)
const fixture=()=>({
 repo,base,approved:true,jobPassed:true,
 pr:{state:'open',draft:false,mergeable:true,changed_files:2,
  base:{ref:'main',sha:base,repo:{full_name:repo}},head:{sha:head,repo:{full_name:repo}}},
 run:{event:'pull_request',path:'.github/workflows/garmin-ai-mobile-web.yml',
  head_repository:{full_name:repo},head_sha:head,status:'completed',conclusion:'success'},
 files:[{filename:'src/components/Example.tsx',status:'modified'},{filename:'tests/example.test.mjs',status:'added'}],
 comparison:{behind_by:0,merge_base_commit:{sha:base}}
})
test('only an explicitly approved exact head/base with full green CI can merge',()=>{
 assert.equal(releaseGate(fixture()),'ready')
 assert.equal(validApproval(approval(head,base),head,base),true)
 assert.equal(validApproval(approval(head,base),'c'.repeat(40),base),false)
 assert.equal(validApproval(approval(head,base),head,'d'.repeat(40)),false)
 assert.equal(validApproval('prefix '+approval(head,base),head,base),false)
 assert.equal(releaseGate({...fixture(),approved:false}),'approval-missing')
 assert.equal(releaseGate({...fixture(),jobPassed:false}),'ci-not-green')
 const a=fixture();a.run.conclusion='failure';assert.equal(releaseGate(a),'ci-not-green')
 const b=fixture();b.run.head_sha='c'.repeat(40);assert.equal(releaseGate(b),'ci-not-green')
 const c=fixture();c.pr.head.repo.full_name='fork/project';assert.equal(releaseGate(c),'pr-not-current')
 const d=fixture();d.pr.draft=true;assert.equal(releaseGate(d),'pr-not-current')
 const e=fixture();e.comparison.behind_by=1;assert.equal(releaseGate(e),'update-branch')
})
test('backend, shared core, workflow, build and incomplete change sets stay manual',()=>{
 for(const filename of ['supabase/functions/test/index.ts','src/lib/coachSevenDay.mjs','.github/workflows/ci.yml','scripts/release-gate.mjs','package.json','src/components/../lib/secret.ts','src/components/Test.js']){
  assert.equal(permittedFile({filename,status:'modified'}),false)
  const f=fixture();f.files[0].filename=filename;assert.equal(releaseGate(f),'manual-scope')
 }
 const f=fixture();f.files.pop();assert.equal(releaseGate(f),'manual-scope')
 assert.equal(permittedFile({filename:'src/components/Test.tsx',status:'renamed'}),false)
})
test('privileged job only checks out trusted base; no PR artifact execution, no Garmin credentials',()=>{
 const wf=readFileSync(new URL('../.github/workflows/garmin-release-gate.yml',import.meta.url),'utf8')
 const script=readFileSync(new URL('../scripts/release-gate.mjs',import.meta.url),'utf8')
 assert.match(wf,/workflow_run:/)
 assert.match(wf,/issue_comment:/)
 assert.match(wf,/ref: \$\{\{ github.sha \}\}/)
 assert.match(wf,/persist-credentials: false/)
 assert.doesNotMatch(wf,/head_sha|pull_request.head|download-artifact|npm ci|SUPABASE|GARMIN.*SECRET/)
 assert.match(script,/collaborators\//)
 assert.match(script,/sha:pr.head.sha,merge_method:'squash'/)
 assert.match(script,/dispatches/)
})
