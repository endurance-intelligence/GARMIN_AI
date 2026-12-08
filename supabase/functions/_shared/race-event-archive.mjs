/** Photon suggestion formatting – do not infer unprovided street/house numbers.
 * Browser only receives name, city, formatted address and source URL.
 */
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
export function formatVenueSuggestions(features,cityHint=''){
 if(!Array.isArray(features))return [];
 const seen=new Set(),out=[];
 for(const feature of features.slice(0,14)){
  const p=feature?.properties||{},city=clean(p.city||p.town||p.village||p.municipality||p.locality||((p.type==='city'||p.type==='locality')?p.name:''));
  const name=clean(p.name)||[clean(p.street),clean(p.housenumber)].filter(Boolean).join(' ');
  // Never assign the requested city to a POI in another or unknown city.
  const normalizeCity=v=>clean(v).toLocaleLowerCase('de-DE').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g,'');
  if(!name||!city)continue;
  const preferred=!!cityHint&&normalizeCity(city)===normalizeCity(cityHint);
  const isStreet=p.osm_key==='highway'||p.type==='street';
  const street=clean(p.street)||(isStreet?clean(p.name):''),number=clean(p.housenumber),postcode=clean(p.postcode);
  const complete=!!street&&!!number&&!!postcode&&!!city;
  const address=street&&(number||isStreet)?[street+(number?' '+number:''),[postcode,city].filter(Boolean).join(' ')].join(', '):null;
  const kind=isStreet&&!number?'street':street&&number?'address':'place';
  const shortAddress=[street,number,postcode,city||cityHint].filter(Boolean).join(' ');
  const coords=feature?.geometry?.coordinates;
  if(!Array.isArray(coords)||coords.length<2||!Number.isFinite(coords[0])||!Number.isFinite(coords[1])||Math.abs(coords[0])>180||Math.abs(coords[1])>90)continue;
  const osmType=String(p.osm_type||'').toUpperCase(),osmId=Number(p.osm_id);
  const type=({N:'node',W:'way',R:'relation',NODE:'node',WAY:'way',RELATION:'relation'})[osmType];
  const source=type&&Number.isSafeInteger(osmId)&&osmId>0
   ?'https://www.openstreetmap.org/'+type+'/'+osmId
   :'https://www.openstreetmap.org/?mlat='+Number(coords[1])+'&mlon='+Number(coords[0]);
  const id=source+'|'+name+'|'+address;
  if(seen.has(id))continue;
  seen.add(id);
  out.push({name:name.slice(0,150),city:(city||cityHint).slice(0,100),address,
   subtitle:shortAddress.slice(0,190),source,hasFullAddress:complete,latitude:coords[1],longitude:coords[0],kind,preferred});
 }
 return out.sort((a,b)=>Number(b.preferred)-Number(a.preferred)).slice(0,6).map(({preferred,...item})=>item);
}
export function archiveCanonicalUrl(input){
 const value=new URL(input);
 if(value.protocol!=='https:')throw Error('HTTPS needed');
 value.hash='';value.search='';
 const path=value.pathname.replace(/\/+$/,'');
 value.pathname=path||'/';
 return value.href;
}
/** Race edition date is never copied from last year's event. */
export function archiveForNewEdition(template,raceDate){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(raceDate))throw Error('Invalid goal date');
 const src=template&&typeof template==='object'?template:{};
 return {...src,eventDate:raceDate};
}

/** Explicit association beats legacy date-only association. */
export function researchForGoal(rows,goal,competing=false){
 if(!Array.isArray(rows)||!goal)return []
 const norm=x=>clean(x).toLocaleLowerCase('de-DE')
 return rows.filter(r=>r?.race_date===goal.race_date && (typeof r.details?.goalName==='string'?norm(r.details.goalName)===norm(goal.race_name):!competing||norm(r.event_title)===norm(goal.race_name)))
}
