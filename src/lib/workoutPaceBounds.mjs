const integer=(n,a,b)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=a&&n<=b
// A deliberately new marker preserves the serializer for previously published
// snapshots. Only a canonical, internally consistent 5 s/km float band can
// override the standard +/-10 tolerance; arbitrary notes are never grammar.
export function paceBounds(s){
 const p=s.paceSecondsPerKm
 const notes=String(s.notes??'')
 if(notes.includes('Exportbereich.')){
  const raw=notes.replace(/^T[1-9]\d?: (?:\d{1,3}:[0-5]\d|Zeit offen) · /,'')
  const m=/^Float-Bereich (\d{1,2}):([0-5]\d)–(\d{1,2}):([0-5]\d) min\/km; gewählt (\d{1,2}):([0-5]\d) min\/km \(\+ (2[0-5]) s\/km\)\. Exportbereich\.$/.exec(raw)
  if(!m||s.kind!=='recovery'||s.distanceMeters!==400||s.durationSeconds!==null||!integer(p,120,900))throw Error('Invalid explicit float range')
  const fast=Number(m[1])*60+Number(m[2]),slow=Number(m[3])*60+Number(m[4]),selected=Number(m[5])*60+Number(m[6]),offset=Number(m[7])
  if(!integer(fast,120,900)||!integer(slow,120,900)||slow-fast!==5||selected!==p||selected!==fast+offset-20)throw Error('Invalid explicit float range')
  return {fast,slow,explicit:true}
 }
 if(p===null||p===undefined)return null
 if(!integer(p,120,900))throw Error('Invalid running pace')
 return {fast:Math.max(120,p-10),slow:Math.min(900,p+10),explicit:false}
}
