/** One-click event research for an already saved race objective.
 * Owner only. All extraction is provisional until athlete explicitly confirms.
 * No LLM speculation and NO Garmin/Intervals writes.
 */
import {createClient} from 'npm:@supabase/supabase-js@2'
import {safeWebsiteUrl,parseEventPages,rankEventPages,discoverEventLogo} from '../_shared/race-event-extract.mjs'
import {formatVenueSuggestions,archiveCanonicalUrl,researchForGoal} from '../_shared/race-event-archive.mjs'
import {komootTourRequest,parseKomootTour} from '../_shared/komoot-tour-import.mjs'
import {venueAddressMatch,photonLookupURL,photonAutocompleteURL} from '../_shared/race-venue-geocode.mjs'
const project='https://eurgupsebxypjqvyizci.supabase.co'
const owner=(Deno.env.get('GARMIN_HEALTH_OWNER_EMAIL')||'').trim().toLowerCase()
const isDev=(s:string)=>/^http:\/\/(localhost|127\.0\.0\.1):517[3-9]$/.test(s)
function key(k:'public'|'secret'){
 try{const json=JSON.parse(Deno.env.get(k==='public'?'SUPABASE_PUBLISHABLE_KEYS':'SUPABASE_SECRET_KEYS')||'{}');
 if(typeof json.default==='string'&&json.default)return json.default}catch{}
 return Deno.env.get(k==='public'?'SUPABASE_ANON_KEY':'SUPABASE_SERVICE_ROLE_KEY')||''
}
function headers(origin:string|null){
 const allowed=!!origin&&(origin==='https://endurance-intelligence.github.io'||isDev(origin))
 return {'Content-Type':'application/json; charset=utf-8',
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Access-Control-Allow-Methods':'GET,POST,OPTIONS',
 'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
 ...(allowed?{'Access-Control-Allow-Origin':origin!,'Vary':'Origin'}:{})}
}
function reply(status:number,body:unknown,h:Record<string,string>){
 return new Response(JSON.stringify(body),{status,headers:h})
}
const dateValid=(d:unknown):d is string=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 !Number.isNaN(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
function cleanString(v:unknown,max:number):string|null{
 if(v===null||v===undefined||v==='')return null
 if(typeof v!=='string'||v.length>max)throw Error('Invalid event field')
 return v.trim().slice(0,max)||null
}
const numberValue=(v:unknown,min:number,max:number)=>{
 if(v===null||v===undefined||v==='')return null
 if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid numeric event field')
 return v
}
function reviewed(data:unknown){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Missing research')
 const value=data as Record<string,unknown>,fields:Record<string,unknown>={}
 for(const name of ['eventName','venue','venueAddress','city','finishVenue','finishCity','finishAddress','routeNotes'] as const)
  fields[name]=cleanString(value[name],name==='routeNotes'?240:190)
 for(const name of ['routeUrl','gpxUrl','logoUrl'] as const)
  fields[name]=value[name]?safeWebsiteUrl(String(value[name])):null
 fields.eventDate=value.eventDate===null?null:
  (dateValid(value.eventDate)?value.eventDate:(()=>{throw Error('Invalid event date')})())
 for(const name of ['startTime','endTime'] as const){
  const v=value[name];fields[name]=v===null?null:
   typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?v:
   (()=>{throw Error('Invalid event time')})()
 }
 const allowedCourseTypes=['loop','point_to_point','out_and_back','multi_loop']
 const type=value.courseType
 if(type!==undefined&&type!==null&&type!==''&&
    (typeof type!=='string'||!allowedCourseTypes.includes(type)))
  throw Error('Ungültiger Streckentyp')
 fields.courseType=typeof type==='string'&&type?type:null
 // An unknown finish is NOT silently replaced by the start.
 // Separate start/finish are only meaningful for a point-to-point course.
 if(fields.courseType!=='point_to_point'){
  fields.finishVenue=null;fields.finishCity=null;fields.finishAddress=null
 }
 fields.officialLoopKm=numberValue(value.officialLoopKm,0.1,200)
 fields.maximumDistanceKm=numberValue(value.maximumDistanceKm,0.1,500)
 return fields
}
async function htmlPage(target:string){
 // The request and streamed HTML body have one shared timeout.
 // Redirects are resolved manually and each destination is validated.
 let current=safeWebsiteUrl(target)
 for(let i=0;i<3;i++){
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),8000)
  try{
   const res=await fetch(current,{redirect:'manual',cache:'no-store',
    signal:control.signal,headers:{Accept:'text/html,application/xhtml+xml;q=0.9'}})
   if([301,302,303,307,308].includes(res.status)){
    const location=res.headers.get('location')
    if(!location)throw Error('Redirect ohne Ziel')
    current=safeWebsiteUrl(new URL(location,current).href)
    continue
   }
   if(!res.ok)throw Error('Website HTTP '+res.status)
   if(!/text\/html|application\/xhtml/i.test(res.headers.get('content-type')||''))
    throw Error('Seite enthält kein lesbares HTML')
   const advertised=Number(res.headers.get('content-length')||0)
   if(advertised>750000)throw Error('Webseite ist zu groß')
   const reader=res.body?.getReader()
   if(!reader)throw Error('Seite konnte nicht gelesen werden')
   const chunks:Uint8Array[]=[]
   let total=0
   try{
    while(true){
     const {done,value}=await reader.read()
     if(done)break
     total+=value.length
     if(total>750000){await reader.cancel();throw Error('Webseite ist zu groß')}
     chunks.push(value)
    }
   }finally{reader.releaseLock()}
   const bytes=new Uint8Array(total)
   let offset=0
   for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
   return {url:current,html:new TextDecoder().decode(bytes)}
  }finally{clearTimeout(timer)}
 }
 throw Error('Zu viele Weiterleitungen')
}
/** Single on-demand geocode per website scan. Results are cached 30 days.
 * There is no retry or autocomplete. Missing / ambiguous matches stay blank.
 * Photon is a shared public demonstration API; provider can be replaced here.
 */
async function resolveVenueAddress(db:any,userId:string,venue:string,city:string){
 const queryKey=(venue.trim()+'|'+city.trim()).toLocaleLowerCase('de-DE').slice(0,300)
 const {data:cached,error:cacheError}=await db.from('garmin_race_venue_geocode_cache')
  .select('result,checked_at').eq('user_id',userId).eq('query_key',queryKey).maybeSingle()
 if(cacheError)throw Error('Der Adresscache ist derzeit nicht verfügbar.')
 if(cached&&Date.now()-Date.parse(cached.checked_at)<30*86400000)
  return {match:cached.result,status:cached.result?'cached':'not_found'}
 const control=new AbortController(),timer=setTimeout(()=>control.abort(),6000)
 let result:any=null
 try{
  const response=await fetch(photonLookupURL(venue,city),{redirect:'error',cache:'no-store',
   signal:control.signal,headers:{
    Accept:'application/json', 'User-Agent':'GARMIN_AI Race Event Scout (https://github.com/endurance-intelligence/GARMIN_AI)'
   }})
  if(!response.ok)throw Error('Photon HTTP '+response.status)
  const raw=await response.text()
  if(raw.length>130000)throw Error('Antwort des Kartendienstes zu groß')
  const data=JSON.parse(raw)
  result=venueAddressMatch(venue,city,data.features||[])
 }finally{clearTimeout(timer)}
 const {error:saveError}=await db.from('garmin_race_venue_geocode_cache').upsert({
  user_id:userId,query_key:queryKey,result,checked_at:new Date().toISOString()
 },{onConflict:'user_id,query_key'})
 if(saveError)throw Error('Adresscache konnte nicht gespeichert werden.')
 return {match:result,status:result?'matched':'not_found'}
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin'),h=headers(origin)
 if(origin&&!h['Access-Control-Allow-Origin'])return reply(403,{error:'Origin not allowed'},h)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h})
 if(req.method!=='GET'&&req.method!=='POST')return reply(405,{error:'Method not allowed'},h)
 if(Deno.env.get('SUPABASE_URL')!==project||!owner||!key('public')||!key('secret'))
  return reply(503,{error:'Private race research unavailable'},h)
 const match=/^Bearer\s+(.+)$/i.exec(req.headers.get('authorization')||'')
 if(!match)return reply(401,{error:'Sign in required'},h)
 try{
  const auth=createClient(project,key('public'),{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:{user},error:authError}=await auth.auth.getUser(match[1])
  if(authError||!user)return reply(401,{error:'Invalid user session'},h)
  if(!user.email_confirmed_at||user.email?.trim().toLowerCase()!==owner)
   return reply(403,{error:'Not authorized'},h)
  const db=createClient(project,key('secret'),{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:main,error:goalError}=await db.from('garmin_coach_goals')
   .select('race_name,race_date,race_location,race_start_time').eq('user_id',user.id).maybeSingle()
  if(goalError)return reply(503,{error:'Race goal unavailable'},h)
  const {data:otherGoals,error:portfolioError}=await db.from('garmin_coach_secondary_goals').select('id,race_name,race_date,race_location,race_start_time').eq('user_id',user.id).order('race_date',{ascending:true}).limit(100)
  if(portfolioError)return reply(503,{error:'Weitere Ziele nicht verfügbar'},h)
  const targets=[...(main?[{...main,id:'primary'}]:[]),...(otherGoals||[])]
  // Empty context is not a goal: only independent portfolio actions may use it.
  let goal=main??{race_name:'',race_date:'',race_location:'',race_start_time:null}
  if(req.method==='GET'){
   const portfolio=new URL(req.url).searchParams.get('portfolio')==='1'
   const targetGoalId=new URL(req.url).searchParams.get('targetGoalId')
   if(targetGoalId){
    const target=targets.find(x=>x.id===targetGoalId)
    if(!target||portfolio)return reply(409,{error:'Ausgewähltes Ziel nicht mehr vorhanden. Bitte aktualisieren.'},h)
    goal=target
   }else if(!main&&!portfolio)return reply(409,{error:'Bitte zuerst dein Hauptziel speichern.'},h)
   const ownResearch=db.from('garmin_race_event_research').select('id,race_date,event_url,event_title,details,evidence,reviewed_at,checked_at').eq('user_id',user.id)
   const {data,error}=await (portfolio?ownResearch:ownResearch.eq('race_date',goal.race_date)).order('reviewed_at',{ascending:false}).limit(100)
   if(error)return reply(503,{error:'Gespeicherte Recherchen nicht verfügbar'},h)
   const {data:archive,error:archiveError}=await db.from('garmin_race_event_archive')
    .select('id,canonical_url,event_name,template_details,evidence,last_race_date,updated_at')
    .eq('user_id',user.id).order('updated_at',{ascending:false}).limit(30)
   if(archiveError)return reply(503,{error:'Wettkampfarchiv nicht verfügbar'},h)
   return reply(200,{goal:{raceName:goal.race_name,raceDate:goal.race_date,raceLocation:goal.race_location,raceStartTime:goal.race_start_time},
    saved:portfolio?data||[]:researchForGoal(data||[],goal,targets.filter(x=>x.race_date===goal.race_date).length>1||!!targetGoalId).slice(0,5),archive:archive||[],...(portfolio?{targets:targets.map(x=>({id:x.id,raceName:x.race_name,raceDate:x.race_date,raceLocation:x.race_location}))}:{}),autoSaved:false},h)
  }
  const raw=await req.text()
  if(raw.length>22000)return reply(413,{error:'Anfrage zu groß'},h)
  let input:Record<string,unknown>
  try{
   const data=JSON.parse(raw)
   if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid')
   input=data
  }catch{return reply(422,{error:'Ungültige Eingabe'},h)}
  if(!main&&!['suggest_venues','save_route','save_new_goal'].includes(String(input.action))&&
     !(input.action==='scan'&&input.independent===true)&&
     !(input.action==='save'&&typeof input.targetGoalId==='string')&&
     !(['save_challenge','save_course','import_komoot'].includes(String(input.action))&&typeof input.targetGoalId==='string'))
   return reply(409,{error:'Bitte zuerst ein passendes Ziel auswählen oder anlegen.'},h)
  if(input.targetGoalId!==undefined){
   const target=targets.find(x=>x.id===input.targetGoalId)
   if(!target)return reply(409,{error:'Ausgewähltes Ziel nicht mehr vorhanden. Bitte aktualisieren.'},h)
   goal=target
  }
  if(input.raceDate!==goal.race_date&&input.action!=='suggest_venues'&&input.action!=='save_route')
   return reply(409,{error:'Wettkampfziel hat sich geändert. Bitte Ziele aktualisieren.'},h)
  if(input.action==='import_komoot'){
   if(input.raceName!==goal.race_name)return reply(409,{error:'Aktives Ziel hat sich geändert.'},h)
   const tour=komootTourRequest(input.url)
   if(!tour)return reply(422,{error:'Bitte einen gültigen Komoot-Tour-Link einfügen.'},h)
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500)
   try{
    const res=await fetch(tour.url,{redirect:'error',cache:'no-store',signal:controller.signal,
     headers:{Accept:'application/hal+json, application/json'}})
    if(!res.ok||!/(?:application\/(?:hal\+)?json)/i.test(res.headers.get('content-type')||''))
     return reply(200,{available:false,message:'Komoot stellt für diese Tour keine lesbaren Daten bereit. Karte oder GPX verwenden.'},h)
    const reader=res.body?.getReader()
    if(!reader)throw Error('Missing body')
    const decoder=new TextDecoder();let raw='',bytes=0
    try{
     while(true){const {done,value}=await reader.read();if(done)break
      bytes+=value.length
      if(bytes>1000000){await reader.cancel();throw Error('Response too large')}
      raw+=decoder.decode(value,{stream:true})
     }
     raw+=decoder.decode()
    }finally{reader.releaseLock()}
    const metadata=parseKomootTour(JSON.parse(raw),tour.id)
    if(!metadata)return reply(200,{available:false,message:'Keine eindeutigen Tourdaten gefunden. Karte oder GPX verwenden.'},h)
    return reply(200,{available:true,metadata,source:'komoot_tour',saved:false},h)
   }catch{
    // Do not log the URL, token, upstream body or exception.
    return reply(200,{available:false,message:'Komoot-Datenabruf derzeit nicht möglich. Karte und GPX bleiben verfügbar.'},h)
   }finally{clearTimeout(timer)}
  }
  if(input.action==='suggest_venues'){
   const query=String(input.query||'').trim(),city=String(input.city||'').trim()
   if(query.length<4||query.length>80||city.length>100)
    return reply(422,{error:'Bitte mindestens vier Zeichen eingeben.'},h)
   const cacheKey=('suggest|v4|'+query.toLocaleLowerCase('de-DE')+'|'+city.toLocaleLowerCase('de-DE')).slice(0,300)
   const {data:cached,error:cacheError}=await db.from('garmin_race_venue_geocode_cache')
    .select('result,checked_at').eq('user_id',user.id).eq('query_key',cacheKey).maybeSingle()
   if(cacheError)return reply(503,{error:'Adresssuche gerade nicht verfügbar'},h)
   if(cached&&Date.now()-Date.parse(cached.checked_at)<(Array.isArray(cached.result)&&cached.result.length?30*86400000:300000))
    return reply(200,{suggestions:Array.isArray(cached.result)?cached.result:[],cached:true},h)
   const {data:last,error:lastError}=await db.from('garmin_race_venue_geocode_cache')
    .select('checked_at').eq('user_id',user.id).like('query_key','suggest|%')
    .order('checked_at',{ascending:false}).limit(1)
   if(lastError)return reply(503,{error:'Adresssuche gerade nicht verfügbar'},h)
   if(last?.length&&Date.now()-Date.parse(last[0].checked_at)<1100)
    return reply(429,{error:'Bitte einen Moment warten und weitertippen.'},h)
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500)
   try{
    const endpoint=photonAutocompleteURL(query,city)
    const upstream=await fetch(endpoint,{redirect:'error',signal:controller.signal,
     headers:{Accept:'application/json','User-Agent':'GARMIN_AI Event Scout (https://github.com/endurance-intelligence/GARMIN_AI)'}})
    if(!upstream.ok)throw Error('Kartendienst HTTP '+upstream.status)
    const raw=await upstream.text()
    if(raw.length>125000)throw Error('Suchantwort zu groß')
    const suggestions=formatVenueSuggestions(JSON.parse(raw).features,city)
    await db.from('garmin_race_venue_geocode_cache')
     .upsert({user_id:user.id,query_key:cacheKey,result:suggestions,checked_at:new Date().toISOString()},
      {onConflict:'user_id,query_key'})
    return reply(200,{suggestions,cached:false},h)
   }catch{return reply(503,{error:'Ortsvorschläge gerade nicht erreichbar. Adresse kann manuell eingegeben werden.'},h)}
   finally{clearTimeout(timer)}
  }
  if(input.action==='scan'){
   let url:string
   try{url=safeWebsiteUrl(String(input.url||''))}catch(e){
    return reply(422,{error:e instanceof Error?e.message:'Webseite ungültig'},h)
   }
   try{
    const root=await htmlPage(url)
    const other=rankEventPages(root.url,root.html)
    const pages=[root]
    // No more than three internal subpages; failures are reported but cannot
    // cause a false claim that the whole site was read.
    const warnings:string[]=[]
    for(const page of other.slice(0,3)){
     try{pages.push(await htmlPage(page.url))}
     catch{warnings.push('Unterseite nicht lesbar: '+page.url)}
    }
    const result=parseEventPages(pages,input.independent===true?{}:{raceDateHint:goal.race_date,raceNameHint:goal.race_name})
    const logo=discoverEventLogo(pages)
    if(logo){
     result.details.logoUrl=logo.url
     result.sources.push({field:'logoUrl',url:logo.source,
      evidence:logo.kind==='site_logo'?'Logo von Veranstalter-Webseite':'Website-Icon vom Veranstalter'})
    }
    // Reuse the extracted venue and city (or the user's goal location as a
    // search hint, not as website evidence). Never guess a street number.
    let addressResolution='not_required'
    if(!result.details.venueAddress&&result.details.venue){
     const city=String(result.details.city||(input.independent===true?'':goal.race_location)||'').trim()
     if(city){
      try{
       const geo=await resolveVenueAddress(db,user.id,String(result.details.venue),city)
       addressResolution=geo.status
       if(geo.match){
        result.details.venueAddress=geo.match.address
        result.sources.push({field:'venueAddress',url:geo.match.source,
         evidence:'OpenStreetMap/Photon: '+geo.match.matchedVenue+' · '+geo.match.address})
        if(!result.details.city){
         result.details.city=geo.match.matchedCity
         result.sources.push({field:'city',url:geo.match.source,
          evidence:'OpenStreetMap/Photon: '+geo.match.matchedCity})
        }
       }else{
        warnings.push('Keine eindeutige Straßenadresse zum Veranstaltungsort gefunden.')
       }
      }catch(e){
       addressResolution='unavailable'
       warnings.push('Adresssuche nicht verfügbar: '+
        (e instanceof Error?e.message:'Kartendienst nicht erreichbar'))
      }
     }else addressResolution='missing_city'
    }
    if(goal.race_date&&result.details.eventDate&&result.details.eventDate!==goal.race_date)
     warnings.push('Der gefundene Termin gehört möglicherweise zu einem weiteren Ziel. Wähle das passende Ziel oder lege ein neues an.')
    return reply(200,{sourceUrl:root.url,...result,warnings,
     complete:result.missing.length===0,needsReview:true,saved:false,
     routeMetadataStatus:result.details.routeUrl?'route_link_found_not_gpx_verified':'not_found',
     addressResolution},h)
   }catch(e){return reply(422,{error:'Webseite konnte nicht vollständig geprüft werden: '+
      (e instanceof Error?e.message:'Abruf fehlgeschlagen')},h)}
  }
  if(input.action==='save_course'){
   if(input.confirm!==true||input.raceName!==goal.race_name||!goal.race_date||typeof input.recordId!=='string'||typeof input.reviewedAt!=='string')return reply(409,{error:'Ziel und Streckendaten erneut prüfen.'},h)
   try{
    const {data:record,error:readError}=await db.from('garmin_race_event_research').select('id,race_date,event_url,event_title,details,evidence,reviewed_at').eq('user_id',user.id).eq('id',input.recordId).eq('race_date',goal.race_date).maybeSingle()
    if(readError||!record||record.reviewed_at!==input.reviewedAt||researchForGoal([record],goal,true).length!==1)return reply(409,{error:'Austragung geändert oder nicht diesem Ziel zugeordnet. Bitte neu laden.'},h)
    const fields=reviewed(input.details),supplied=input.details as Record<string,unknown>
    if(fields.eventDate!==goal.race_date)return reply(409,{error:'Zieldatum geändert.'},h)
    const lat=numberValue(supplied.startLatitude,-90,90),lon=numberValue(supplied.startLongitude,-180,180)
    if((lat===null)!==(lon===null))throw Error('Startkoordinaten müssen vollständig sein.')
    const patch:Record<string,unknown>={startLatitude:lat,startLongitude:lon,ascentM:numberValue(supplied.ascentM,0,30000)}
    for(const field of ['routeUrl','courseType','venue','venueAddress','city','finishVenue','finishCity','finishAddress','routeNotes','officialLoopKm'])patch[field]=fields[field]
    const changed=Object.keys(patch).filter(k=>JSON.stringify(record.details?.[k]??null)!==JSON.stringify(patch[k]??null))
    const details={...record.details,...patch,goalName:goal.race_name}
    const evidence=(Array.isArray(record.evidence)?record.evidence:[]).filter((x:any)=>!changed.includes(x.field))
    const {data,error}=await db.from('garmin_race_event_research').update({details,evidence,reviewed_at:new Date().toISOString()}).eq('user_id',user.id).eq('id',record.id).eq('reviewed_at',record.reviewed_at).select('id,race_date,event_url,event_title,details,evidence,reviewed_at,checked_at').single()
    if(error||!data)return reply(409,{error:'Strecke nicht gespeichert; Austragung bitte neu laden.'},h)
    return reply(200,{saved:true,record:data,trainingGoalChanged:false,garminChanged:false,intervalsChanged:false},h)
   }catch(e){return reply(422,{error:e instanceof Error?e.message:'Streckendaten ungültig'},h)}
  }
  if(input.action==='save_challenge'){
   if(input.confirm!==true||input.raceName!==goal.race_name)return reply(409,{error:'Aktives Ziel prüfen und Angaben bestätigen.'},h)
   try{
    const fields=reviewed(input.details)
    if(fields.eventDate!==goal.race_date)return reply(409,{error:'Zieldatum hat sich geändert.'},h)
    fields.eventName=goal.race_name
    fields.goalName=goal.race_name
    fields.eventKind='challenge'
    const supplied=input.details as Record<string,unknown>
    const lat=numberValue(supplied.startLatitude,-90,90),lon=numberValue(supplied.startLongitude,-180,180)
    if((lat===null)!==(lon===null))throw Error('Startkoordinaten müssen vollständig sein.')
    fields.startLatitude=lat;fields.startLongitude=lon
    fields.ascentM=numberValue(supplied.ascentM,0,30000)
    // This is an internal record identifier, never a researched website.
    const eventUrl='https://endurance-intelligence.github.io/GARMIN_AI/challenge/'+goal.race_date+'/'+encodeURIComponent(goal.race_name)
    const row={user_id:user.id,race_date:goal.race_date,event_url:eventUrl,
     event_title:goal.race_name,details:fields,evidence:[],checked_at:new Date().toISOString(),reviewed_at:new Date().toISOString()}
    const {data,error}=await db.from('garmin_race_event_research').upsert(row,{onConflict:'user_id,race_date,event_url'})
     .select('id,race_date,event_url,event_title,details,evidence,reviewed_at,checked_at').single()
    if(error||!data)return reply(503,{error:'Challenge konnte nicht gespeichert werden.'},h)
    return reply(200,{saved:true,record:data,trainingGoalChanged:false,garminChanged:false,intervalsChanged:false},h)
   }catch(e){return reply(422,{error:e instanceof Error?e.message:'Challenge-Angaben ungültig'},h)}
  }
  if(input.action==='save_route'){
   if(input.confirm!==true||typeof input.recordId!=='string')return reply(422,{error:'Streckenänderung bestätigen.'},h)
   const {data:record,error:readError}=await db.from('garmin_race_event_research').select('id,race_date,event_url,event_title,details,evidence').eq('user_id',user.id).eq('id',input.recordId).maybeSingle()
   if(readError||!record)return reply(404,{error:'Gespeicherte Austragung nicht gefunden.'},h)
   const tour=komootTourRequest(input.routeUrl)
   if(!tour)return reply(422,{error:'Gültigen Komoot-Link angeben.'},h)
   const url=safeWebsiteUrl(String(input.routeUrl))
   const details={...record.details,routeUrl:url},evidence=[...(Array.isArray(record.evidence)?record.evidence:[]).filter((x:any)=>x.field!=='routeUrl'),{field:'routeUrl',url,evidence:'Komoot-Tour vom Athleten ausgewählt'}]
   const {data,error}=await db.from('garmin_race_event_research').update({details,evidence,reviewed_at:new Date().toISOString()}).eq('user_id',user.id).eq('id',record.id).select('id,race_date,event_url,event_title,details,evidence,reviewed_at,checked_at').single()
   if(error||!data)return reply(503,{error:'Streckenlink nicht gespeichert.'},h)
   const {goalName:_,...eventDetails}=details
   const {data:archived,error:archiveError}=await db.from('garmin_race_event_archive').upsert({user_id:user.id,canonical_url:archiveCanonicalUrl(record.event_url),event_name:record.event_title,template_details:{...eventDetails,eventDate:null},evidence,last_race_date:record.race_date,updated_at:new Date().toISOString()},{onConflict:'user_id,canonical_url'}).select('id,canonical_url,event_name,template_details,evidence,last_race_date,updated_at').single()
   return reply(200,{saved:true,record:data,archiveSaved:!archiveError&&!!archived,archive:archived||null},h)
  }
  if(input.action==='save'||input.action==='save_new_goal'){
   if(input.confirm!==true)return reply(422,{error:'Angaben müssen vor dem Speichern bestätigt werden.'},h)
   try{
    const eventUrl=safeWebsiteUrl(String(input.sourceUrl||''))
    const details=reviewed(input.details)
    const creating=input.action==='save_new_goal'
    if(!creating&&details.eventDate&&details.eventDate!==goal.race_date)
     return reply(409,{error:'Veranstaltungsdatum passt nicht zum ausgewählten Ziel. Bitte passendes Ziel wählen oder neues Ziel anlegen.'},h)
    if(creating&&(!dateValid(details.eventDate)||typeof details.eventName!=='string'||details.eventName.length<3||details.eventName.length>100||typeof input.distanceKm!=='number'||!Number.isFinite(input.distanceKm)||input.distanceKm<0.1||input.distanceKm>500||!['classic','adapted','participation'].includes(String(input.preparationMode))))return reply(422,{error:'Für ein neues Ziel Name, Datum, persönliche Distanz und Vorbereitung wählen.'},h)
    const evidence=Array.isArray(input.sources)?input.sources.slice(0,35).map((x:unknown)=>{
     const s=x as Record<string,unknown>
     return {field:cleanString(s.field,60),url:safeWebsiteUrl(String(s.url||'')),
      evidence:cleanString(s.evidence,180)}
    }):[]
    const title=String(details.eventName||goal.race_name).slice(0,150)
    const eventDate=creating?String(details.eventDate):goal.race_date
    const goalName=creating?title:goal.race_name
    const {data:prior,error:priorError}=await db.from('garmin_race_event_research').select('details,event_title').eq('user_id',user.id).eq('race_date',eventDate).eq('event_url',eventUrl).maybeSingle()
    if(priorError)return reply(503,{error:'Bestehende Zuordnung nicht prüfbar.'},h)
    if(prior&&typeof prior.details?.goalName==='string'&&prior.details.goalName!==goalName)return reply(409,{error:'Diese Austragung ist bereits einem anderen Ziel zugeordnet.'},h)
    const row={user_id:user.id,race_date:eventDate,event_url:eventUrl,event_title:title,details:{...details,goalName},evidence,checked_at:new Date().toISOString(),reviewed_at:new Date().toISOString()}
    let data:any, error:any
    if(creating){
     const result=await db.rpc('garmin_save_additional_event',{p_user_id:user.id,p_row:row,p_distance_km:input.distanceKm,p_preparation_mode:input.preparationMode})
     data=result.data?.record;error=result.error
    }else{
     const result=await db.from('garmin_race_event_research').upsert(row,{onConflict:'user_id,race_date,event_url'}).select('id,race_date,event_url,event_title,details,evidence,reviewed_at,checked_at').single()
     data=result.data;error=result.error
    }
    if(error||!data)return reply(409,{error:'Recherche oder neues Ziel konnte nicht gespeichert werden. Prüfe, ob das Ziel bereits existiert; dann dieses Ziel auswählen.'},h)
    const template={...details,eventDate:null}
    const canonicalUrl=archiveCanonicalUrl(eventUrl)
    const {data:archived,error:archiveError}=await db.from('garmin_race_event_archive')
     .upsert({user_id:user.id,canonical_url:canonicalUrl,event_name:title,
       template_details:template,evidence,last_race_date:eventDate,
       updated_at:new Date().toISOString()},{onConflict:'user_id,canonical_url'})
     .select('id,canonical_url,event_name,template_details,evidence,last_race_date,updated_at')
     .single()
    return reply(200,{saved:true,record:data,goalCreated:creating,archiveSaved:!archiveError&&!!archived,
     archive:archived||null,archiveWarning:archiveError?
      'Veranstaltung gespeichert, aber das Archiv konnte nicht aktualisiert werden.':null,
     trainingGoalChanged:false,garminChanged:false,intervalsChanged:false},h)
   }catch(e){return reply(422,{error:e instanceof Error?e.message:'Daten ungültig'},h)}
  }
  return reply(422,{error:'Unbekannte Aktion'},h)
 }catch{return reply(503,{error:'Private race research unavailable'},h)}
})
