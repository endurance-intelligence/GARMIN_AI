/** Owner-confirmed equipment only. Old clients cannot erase newer Kettlebell fields. */
import {createClient} from 'npm:@supabase/supabase-js@2'
const project='https://eurgupsebxypjqvyizci.supabase.co'
const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
const ids=['bodyweight','kettlebell','rowing','treadmill','bike','trainer']
const experiences=['beginner','familiar','experienced']
function key(kind:'public'|'secret'){
 try{const value=JSON.parse(Deno.env.get(kind==='public'?'SUPABASE_PUBLISHABLE_KEYS':'SUPABASE_SECRET_KEYS')||'{}');if(typeof value.default==='string'&&value.default)return value.default}catch{/* legacy */}
 return Deno.env.get(kind==='public'?'SUPABASE_ANON_KEY':'SUPABASE_SERVICE_ROLE_KEY')||''
}
type Profile={available:string[];treadmillMaxInclinePct:number|null;kettlebellWeightsKg:number[];kettlebellCount:number;kettlebellExperience:string|null;kettlebellSwingConfirmed:boolean}
const has=(value:Record<string,unknown>,name:string)=>Object.prototype.hasOwnProperty.call(value,name)
function weights(value:unknown){
 if(!Array.isArray(value)||value.length>8)return null
 const v=value.map(Number)
 if(v.some(x=>!Number.isFinite(x)||x<1||x>80||Math.round(x*2)!==x*2))return null
 const unique=[...new Set(v)].sort((a,b)=>a-b)
 return unique.length===v.length?unique:null
}
function validate(value:unknown,existing:Profile|null=null):Profile|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null
 const p=value as Record<string,unknown>,rawAvailable=p.available,incline=p.treadmillMaxInclinePct??null
 if(!Array.isArray(rawAvailable)||rawAvailable.some(x=>typeof x!=='string'||!ids.includes(x))||new Set(rawAvailable).size!==rawAvailable.length)return null
 const modern=['kettlebellWeightsKg','kettlebellCount','kettlebellExperience','kettlebellSwingConfirmed'].some(name=>has(p,name))
 const availableInput=[...rawAvailable] as string[]
 if(!modern&&existing?.available.includes('kettlebell')&&!availableInput.includes('kettlebell'))availableInput.push('kettlebell')
 const available=ids.filter(x=>availableInput.includes(x))
 if(incline!==null&&(typeof incline!=='number'||!available.includes('treadmill')||!Number.isFinite(incline)||incline<0||incline>40||Math.round(incline*10)!==incline*10))return null
 const rawWeights=modern?p.kettlebellWeightsKg:(existing?.kettlebellWeightsKg||[])
 const kbWeights=weights(rawWeights);if(kbWeights===null)return null
 const count=modern?Number(p.kettlebellCount??0):(existing?.kettlebellCount||0)
 const experience=modern?(p.kettlebellExperience??null):(existing?.kettlebellExperience??null)
 const swing=modern?p.kettlebellSwingConfirmed===true:(existing?.kettlebellSwingConfirmed===true)
 if(available.includes('kettlebell')){
  if(kbWeights.length<1||!Number.isInteger(count)||count<1||count>8||typeof experience!=='string'||!experiences.includes(experience))return null
 }else if(kbWeights.length||count!==0||experience!==null||swing)return null
 return {available,treadmillMaxInclinePct:incline as number|null,kettlebellWeightsKg:kbWeights,kettlebellCount:count,kettlebellExperience:experience as string|null,kettlebellSwingConfirmed:swing}
}
const rowProfile=(data:any)=>validate({available:data.available,treadmillMaxInclinePct:data.treadmill_max_incline_pct,kettlebellWeightsKg:data.kettlebell_weights_kg,kettlebellCount:data.kettlebell_count,kettlebellExperience:data.kettlebell_experience,kettlebellSwingConfirmed:data.kettlebell_swing_confirmed})
Deno.serve(async req=>{
 const origin=req.headers.get('origin'),allowed=origin==='https://endurance-intelligence.github.io'||!!origin&&/^http:\/\/(localhost|127\.0\.0\.1):517[3-9]$/.test(origin)
 const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',...(allowed?{'Access-Control-Allow-Origin':origin!,'Vary':'Origin'}:{})}
 const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:h})
 if(origin&&!allowed)return reply(403,{error:'Origin forbidden'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h})
 if(!['GET','POST'].includes(req.method))return reply(405,{error:'Method not allowed'})
 if(Deno.env.get('SUPABASE_URL')!==project||!owner||!key('public')||!key('secret'))return reply(503,{error:'Ausrüstungsprofil nicht eingerichtet'})
 const bearer=/^Bearer\s+(.+)$/i.exec(req.headers.get('authorization')||'')
 if(!bearer)return reply(401,{error:'Anmeldung erforderlich'})
 try{
  const auth=createClient(project,key('public'),{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error}=await auth.auth.getUser(bearer[1])
  if(error||!user)return reply(401,{error:'Ungültige Anmeldung'})
  if(!user.email_confirmed_at||user.email?.trim().toLowerCase()!==owner)return reply(403,{error:'Zugriff nicht erlaubt'})
  const db=createClient(project,key('secret'),{auth:{persistSession:false,autoRefreshToken:false}})
  const fields='available,treadmill_max_incline_pct,kettlebell_weights_kg,kettlebell_count,kettlebell_experience,kettlebell_swing_confirmed'
  const read=async()=>{const {data,error}=await db.from('garmin_equipment_profile').select(fields).eq('user_id',user.id).maybeSingle();if(error)throw Error('read');return data}
  if(req.method==='GET'){
   const data=await read()
   if(!data)return reply(200,{profile:null})
   const profile=rowProfile(data)
   return profile?reply(200,{profile}):reply(503,{error:'Gespeichertes Profil ungültig'})
  }
  const raw=await req.text()
  if(raw.length>2500)return reply(413,{error:'Anfrage zu groß'})
  let input;try{input=JSON.parse(raw)}catch{return reply(422,{error:'Ungültiges JSON'})}
  if(!input||input.action!=='save'||input.confirm!==true)return reply(422,{error:'Bestätigung erforderlich'})
  const existingRow=await read()
  const existing=existingRow?rowProfile(existingRow):null
  if(existingRow&&!existing)return reply(503,{error:'Gespeichertes Profil ungültig'})
  const profile=validate(input.profile,existing)
  if(!profile)return reply(422,{error:'Ausrüstungsprofil ungültig'})
  const {data,error:writeError}=await db.from('garmin_equipment_profile').upsert({
   user_id:user.id,available:profile.available,treadmill_max_incline_pct:profile.treadmillMaxInclinePct,
   kettlebell_weights_kg:profile.kettlebellWeightsKg,kettlebell_count:profile.kettlebellCount,
   kettlebell_experience:profile.kettlebellExperience,kettlebell_swing_confirmed:profile.kettlebellSwingConfirmed,
   updated_at:new Date().toISOString()
  },{onConflict:'user_id'}).select(fields).single()
  if(writeError||!data)return reply(503,{error:'Profil konnte nicht gespeichert werden'})
  const saved=rowProfile(data)
  return saved?reply(200,{saved:true,profile:saved,trainingPlanChanged:false}):reply(503,{error:'Profil konnte nicht bestätigt werden'})
 }catch{return reply(503,{error:'Profil derzeit nicht verfügbar'})}
})
