// Pure gate: only reviewed frontend-only changes. Server-shared libraries,
// scripts, workflow changes, dependencies, migrations and Edge code stay manual.
const sha=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s)
export const approval=(head,base)=>'release-ready '+head+' '+base
export const validApproval=(body,head,base)=>sha(head)&&sha(base)&&typeof body==='string'&&body.trim()===approval(head,base)
export const permittedFile=f=>f&&typeof f.filename==='string'&&
 ['added','modified','removed'].includes(f.status)&&
 /^(src\/(components|pages|styles)\/[^\\]+\.(tsx|ts|css)|tests\/[^\\]+\.test\.mjs)$/.test(f.filename)&&
 !f.filename.split('/').some(s=>s==='.'||s==='..')
export function releaseGate({pr,repo,base,run,files,comparison,approved,jobPassed}){
 if(!pr||pr.state!=='open'||pr.draft!==false||pr.mergeable!==true||pr.base?.ref!=='main'||
  pr.head?.repo?.full_name!==repo||pr.base?.repo?.full_name!==repo||
  !sha(pr.head?.sha)||!sha(base)||pr.base.sha!==base)return 'pr-not-current'
 if(!approved)return 'approval-missing'
 if(!Array.isArray(files)||!Number.isInteger(pr.changed_files)||files.length!==pr.changed_files||files.length===0||!files.every(permittedFile))return 'manual-scope'
 if(comparison?.behind_by!==0||comparison?.merge_base_commit?.sha!==base)return 'update-branch'
 if(run?.event!=='pull_request'||run?.path!=='.github/workflows/garmin-ai-mobile-web.yml'||
  run?.head_repository?.full_name!==repo||run?.head_sha!==pr.head.sha||run?.status!=='completed'||
  run?.conclusion!=='success'||!jobPassed)return 'ci-not-green'
 return 'ready'
}
