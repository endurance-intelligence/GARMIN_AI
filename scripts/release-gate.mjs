import {readFileSync,appendFileSync} from 'node:fs'
import {releaseGate,validApproval} from './release-gate-policy.mjs'
const repository=process.env.GITHUB_REPOSITORY
const token=process.env.GITHUB_TOKEN
const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'))
if(!repository||!token||!/^[-\w.]+\/[-\w.]+$/.test(repository))throw Error('Missing repository context')
const prefix='/repos/'+repository
async function api(path,{method='GET',body}={}){
 const r=await fetch('https://api.github.com'+prefix+path,{method,headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},...(body?{body:JSON.stringify(body),headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','content-type':'application/json'}}:{})})
 if(!r.ok)throw Error('GitHub API '+method+' '+r.status+' ('+path.split('?')[0]+')')
 return r.status===204?null:await r.json()
}
function report(msg){
 console.log(msg)
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,msg+'\n')
}
const workflow='garmin-ai-mobile-web.yml'
const enc=encodeURIComponent
async function main(){
 let number
 if(process.env.GITHUB_EVENT_NAME==='issue_comment'){
  if(!event.issue?.pull_request||!/^release-ready [0-9a-f]{40} [0-9a-f]{40}$/.test(event.comment?.body?.trim()||''))return
  number=event.issue.number
 }else if(process.env.GITHUB_EVENT_NAME==='workflow_run'){
  const run=event.workflow_run
  if(run?.event!=='pull_request'||run.head_repository?.full_name!==repository||run.path!=='.github/workflows/'+workflow)return
  const prs=await api('/pulls?state=open&base=main&head='+enc(repository.split('/')[0]+':'+run.head_branch)+'&per_page=100')
  const matches=prs.filter(p=>p.head.sha===run.head_sha&&p.head.repo?.full_name===repository)
  if(matches.length!==1)return
  number=matches[0].number
 }else return
 if(!Number.isInteger(number))return
 const pr=await api('/pulls/'+number)
 const base=(await api('/git/ref/heads/main')).object.sha
 if(pr.state!=='open'||pr.draft!==false||pr.head.repo?.full_name!==repository||pr.base.ref!=='main')return
 const comments=await api('/issues/'+number+'/comments?per_page=100&sort=created&direction=desc')
 let approved=false
 // Never trust text from an unknown author. Check current repository write access.
 for(const c of comments.filter(c=>validApproval(c.body,pr.head.sha,base))){
  if(!c.user?.login||c.user.type!=='User')continue
  const permission=await api('/collaborators/'+enc(c.user.login)+'/permission')
  if(['admin','maintain','write'].includes(permission.permission)){approved=true;break}
 }
 if(!approved){report('PR #'+number+': no current SHA-bound release approval.');return}
 if(pr.changed_files>100){report('PR #'+number+': manual review required (file count).');return}
 const files=await api('/pulls/'+number+'/files?per_page=100')
 const comparison=await api('/compare/'+base+'...'+pr.head.sha+'?per_page=1')
 const runs=(await api('/actions/workflows/'+workflow+'/runs?event=pull_request&head_sha='+pr.head.sha+'&per_page=10')).workflow_runs
 const run=runs?.[0]
 let jobPassed=false
 if(run?.conclusion==='success'&&run.status==='completed'){
  const jobs=(await api('/actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs?per_page=100')).jobs
  jobPassed=jobs?.filter(j=>j.name==='Test full production source'&&j.conclusion==='success').length===1
 }
 const status=releaseGate({pr,repo:repository,base,run,files,comparison,approved,jobPassed})
 report('PR #'+number+': '+status)
 if(status!=='ready')return
 // Do not dispatch a deployment while a prior production run is active.
 const active=(await api('/actions/workflows/'+workflow+'/runs?branch=main&per_page=10')).workflow_runs
 if(active.some(r=>['push','workflow_dispatch'].includes(r.event)&&r.status!=='completed')){report('Production release active; approval can be repeated after it finishes.');return}
 const latest=await api('/pulls/'+number)
 const current=(await api('/git/ref/heads/main')).object.sha
 if(current!==base||latest.head.sha!==pr.head.sha||latest.draft||latest.state!=='open'||latest.mergeable!==true)throw Error('PR or base changed; new approval required')
 const merged=await api('/pulls/'+number+'/merge',{method:'PUT',body:{sha:pr.head.sha,merge_method:'squash'}})
 if(!merged?.merged)throw Error('Merge not confirmed')
 const newMain=(await api('/git/ref/heads/main')).object.sha
 if(newMain!==merged.sha)throw Error('Main advanced after merge; manual release check required')
 // GITHUB_TOKEN merges suppress normal push-triggered workflows.
 await api('/actions/workflows/'+workflow+'/dispatches',{method:'POST',body:{ref:'main'}})
 report('PR #'+number+' merged; production CI dispatched. Not yet a completed deployment.')
}
await main()
