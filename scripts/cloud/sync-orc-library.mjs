import {syncSharedOrc} from '../../src/lib/orcSharedSync.mjs'
const projects=['eurgupsebxypjqvyizci','yinlaorrgfeodsnwxhah']
async function adapter(project){
 const endpoint='https://'+project+'.supabase.co/functions/v1/orc-library-sync'
 // Test the actual deployed endpoint, not merely local claim validation.
 for(const headers of [{},{authorization:'Bearer invalid'},{origin:'https://endurance-intelligence.github.io'}]){
  const probe=await fetch(endpoint,{headers,redirect:'error',signal:AbortSignal.timeout(15000)})
  if(![401,403].includes(probe.status))throw Error('Live authorization probe failed')
  await probe.body?.cancel()
 }
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL)
 url.searchParams.set('audience','orc-library-sync:'+project)
 const tokenResponse=await fetch(url,{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(15000)})
 if(!tokenResponse.ok)throw Error('Identity unavailable')
 const {value}=await tokenResponse.json()
 if(typeof value!=='string'||!value)throw Error('Identity unavailable')
 const request=async (path='',body)=>{
  const r=await fetch(endpoint+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+value,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)})
  if(!r.ok)throw Error('Sync request failed')
  return r.json()
 }
 return {list:()=>request(),read:id=>request('?id='+encodeURIComponent(id)),save:body=>request('',body)}
}
try{
 const [left,right]=await Promise.all(projects.map(adapter))
 const result=await syncSharedOrc(left,right)
 // No image, source title, ID, token or response body in public CI logs.
 console.log('ORC sync counts:',JSON.stringify(result))
 if(result.failed||result.conflicts||result.pending)process.exitCode=1
}catch{console.error('ORC synchronization not confirmed');process.exitCode=1}
