import {createClient} from 'npm:@supabase/supabase-js@2'
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6'
import {ORC_SHARE_SCOPE,sharedOrcFingerprint,trustedOrcSyncClaims,validateSharedOrc} from '../../../src/lib/orcSharedSync.mjs'
import {validOrcId} from '../../../src/lib/orcSource.mjs'
import {reviewedArchiveColumns,reviewedArchiveMatchesSource,normalizeSharedReviewedArchive,reviewedArchiveFingerprint} from '../../../src/lib/orcReviewedArchiveSync.mjs'
const project=Deno.env.get('SUPABASE_URL')||''
const projects=['https://eurgupsebxypjqvyizci.supabase.co','https://yinlaorrgfeodsnwxhah.supabase.co']
const jwks=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'))
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
function serviceKey(){
 try{const keys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');if(typeof keys.default==='string'&&keys.default)return keys.default}catch{}
 return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||''
}
Deno.serve(async req=>{
 if(req.headers.has('origin')||!['GET','POST'].includes(req.method))return reply(403,{error:'Private worker'})
 if(!projects.includes(project)||!serviceKey())return reply(503,{error:'Unavailable'})
 const token=/^Bearer\s+(.+)$/i.exec(req.headers.get('authorization')||'')
 if(!token)return reply(401,{error:'Unauthorized'})
 try{
  const {payload}=await jwtVerify(token[1],jwks,{issuer:'https://token.actions.githubusercontent.com',audience:'orc-library-sync:'+new URL(project).hostname.split('.')[0],algorithms:['RS256']})
  if(!trustedOrcSyncClaims(payload))return reply(403,{error:'Unauthorized'})
 }catch{return reply(401,{error:'Unauthorized'})}
 const db=createClient(project,serviceKey(),{auth:{persistSession:false,autoRefreshToken:false}})
 try{
  const url=new URL(req.url)
  const kind=url.searchParams.get('kind')
  if(kind==='reviewed'){
   const source=async (id:string)=>{
    const {data,error}=await db.from('garmin_orc_source').select('source_entry').eq('id',id).eq('source_entry->>shareScope',ORC_SHARE_SCOPE).maybeSingle()
    if(error)throw Error('Source unavailable')
    return data?.source_entry??null
   }
   const archive=async (id:string)=>{
    const {data,error}=await db.from('garmin_workout_archive').select(reviewedArchiveColumns).eq('client_request_id',id).maybeSingle()
    if(error)throw Error('Archive unavailable')
    return data
   }
   if(req.method==='GET'){
    const id=url.searchParams.get('id')
    if(id!==null){
     if(!validOrcId(id))return reply(422,{error:'Invalid archive'})
     const [entry,row]=await Promise.all([source(id),archive(id)])
     if(!entry||!row)return reply(404,{error:'Not found'})
     if(!reviewedArchiveMatchesSource(row,entry))return reply(409,{error:'Archive conflict'})
     return reply(200,{entry,archive:normalizeSharedReviewedArchive(row)})
    }
    const rows=[]
    for(let offset=0;offset<=1000;offset+=100){
     const {data,error}=await db.from('garmin_orc_source').select('id,source_entry').eq('source_entry->>shareScope',ORC_SHARE_SCOPE).order('id').range(offset,offset+99)
     if(error||!data)return reply(503,{error:'Unavailable'})
     if(data.length){
      const ids=data.map(row=>row.id)
      const found=await db.from('garmin_workout_archive').select(reviewedArchiveColumns).in('client_request_id',ids)
      if(found.error||!found.data)return reply(503,{error:'Archive unavailable'})
      const byId=new Map(data.map(row=>[row.id,row.source_entry]))
      for(const row of found.data){
       if(!reviewedArchiveMatchesSource(row,byId.get(row.client_request_id)))return reply(409,{error:'Archive conflict'})
       rows.push({id:row.client_request_id,fingerprint:await reviewedArchiveFingerprint(row)})
      }
     }
     if(rows.length>1000)return reply(503,{error:'Manifest limit'})
     if(data.length<100)return reply(200,rows)
    }
    return reply(503,{error:'Incomplete manifest'})
   }
   if(Number(req.headers.get('content-length')||0)>400000)return reply(413,{error:'Too large'})
   const raw=await req.text()
   if(new TextEncoder().encode(raw).length>400000)return reply(413,{error:'Too large'})
   let row
   try{const body=JSON.parse(raw);row=normalizeSharedReviewedArchive(body.archive)}catch{return reply(422,{error:'Invalid archive'})}
   const entry=await source(row.client_request_id)
   if(!reviewedArchiveMatchesSource(row,entry))return reply(409,{error:'Original not confirmed'})
   const fingerprint=await reviewedArchiveFingerprint(row)
   const first=await archive(row.client_request_id)
   if(!first){
    const {error}=await db.from('garmin_workout_archive').insert(row)
    if(error&&!await archive(row.client_request_id))return reply(503,{error:'Archive write not confirmed'})
   }
   const confirmed=await archive(row.client_request_id)
   if(!confirmed||!reviewedArchiveMatchesSource(confirmed,entry)||await reviewedArchiveFingerprint(confirmed)!==fingerprint)return reply(409,{error:'Archive conflict'})
   return reply(200,{saved:true,id:row.client_request_id,fingerprint})
  }
  if(kind!==null)return reply(422,{error:'Invalid transfer kind'})
  if(req.method==='GET'){
   const id=new URL(req.url).searchParams.get('id')
   if(id!==null){
    if(!validOrcId(id))return reply(422,{error:'Invalid source'})
    const {data,error}=await db.from('garmin_orc_source').select('source_entry,image_base64').eq('id',id).eq('source_entry->>shareScope',ORC_SHARE_SCOPE).maybeSingle()
    if(error)return reply(503,{error:'Unavailable'})
    if(!data)return reply(404,{error:'Not found'})
    await validateSharedOrc(data.source_entry,data.image_base64)
    return reply(200,{entry:data.source_entry,image:data.image_base64})
   }
   const rows=[]
   for(let offset=0;offset<=1000;offset+=100){
    const {data,error}=await db.from('garmin_orc_source').select('id,source_entry').eq('source_entry->>shareScope',ORC_SHARE_SCOPE).order('id').range(offset,offset+99)
    if(error||!data)return reply(503,{error:'Unavailable'})
    for(const row of data)rows.push({id:row.id,fingerprint:await sharedOrcFingerprint(row.source_entry)})
    if(rows.length>1000)return reply(503,{error:'Manifest limit'})
    if(data.length<100)return reply(200,rows)
   }
   return reply(503,{error:'Incomplete manifest'})
  }
  if(Number(req.headers.get('content-length')||0)>3750000)return reply(413,{error:'Too large'})
  const raw=await req.text()
  if(new TextEncoder().encode(raw).length>3750000)return reply(413,{error:'Too large'})
  let row
  try{const body=JSON.parse(raw);row=await validateSharedOrc(body.entry,body.image)}catch{return reply(422,{error:'Invalid source'})}
  // Never change or delete existing data; a race or collision is resolved only by exact readback.
  const find=()=>db.from('garmin_orc_source').select('source_entry,image_base64').eq('id',row.id).maybeSingle()
  const first=await find()
  if(first.error)return reply(503,{error:'Unavailable'})
  if(!first.data)await db.from('garmin_orc_source').insert(row)
  const confirmed=await find()
  if(confirmed.error||!confirmed.data)return reply(503,{error:'Write not confirmed'})
  const fingerprint=await sharedOrcFingerprint(row.source_entry)
  if(confirmed.data.image_base64!==row.image_base64||await sharedOrcFingerprint(confirmed.data.source_entry)!==fingerprint)return reply(409,{error:'Source conflict'})
  return reply(200,{saved:true,id:row.id,fingerprint})
 }catch{return reply(503,{error:'Sync not confirmed'})}
})
