// Explicit alternatives are derived only from already reviewed source metadata.
// A source record is immutable; the selected variant is a new personal review copy.
const normalize=s=>String(s??'').trim().replace(/[–—]/g,'-').replace(/\s+/g,' ')
const uniform=(xs,key)=>xs.every(x=>key(x)===key(xs[0]))
const signature=s=>JSON.stringify([s.kind,s.distanceMeters,s.durationSeconds,s.paceSecondsPerKm,s.notes,s.endMode??'lap',s.pauseRole??null])
function alternating(group){
 const steps=group?.steps
 if(!Array.isArray(steps)||steps.length<3||steps.length%2!==1)return null
 if(steps.some((s,i)=>s.kind!==(i%2?'recovery':'run')||!Number.isSafeInteger(s.distanceMeters)||s.distanceMeters<=0||s.durationSeconds!==null))return null
 const runs=steps.filter((_,i)=>i%2===0),rests=steps.filter((_,i)=>i%2===1)
 // No drink/series breaks, fixed time or heterogeneous recovery may be removed.
 if(rests.some(s=>s.pauseRole!==undefined&&!['jog','float'].includes(s.pauseRole))||!uniform(rests,signature)||!(/^(?:locker traben|\d+ m trabpause|aktive pause)$/i.test(normalize(rests[0].notes))))return null
 return {runs,rests}
}
export function orcRepeatVariants(entry,group){
 const p=alternating(group)
 if(!p)return []
 const {runs}=p,n=runs.length,notes=normalize(group.notes),source=normalize(entry?.sourceNotes)
 const result=[]
 function add(id,label,indices){
  if(!indices.length||indices.some((i,j)=>i<0||i>=n||(j>0&&i<=indices[j-1])))return
  const steps=indices.flatMap((i,j)=>j===indices.length-1?[runs[i]]:[runs[i],p.rests[i]])
  // All intervening recoveries are structurally identical, so deleting a repetition
  // cannot delete an extra set break. Finish convention stays run-only.
  if(steps.some(s=>!s))return
  result.push({id,label,group:{...structuredClone(group),steps:structuredClone(steps)}})
 }
 const prefix=(count)=>Array.from({length:count},(_,i)=>i)
 const repeated=(count,distance)=>n===count&&runs.every(s=>s.distanceMeters===distance)&&uniform(runs,signature)
 // The exact recognized note contracts and expected step shapes prevent accidental
 // application to a newly imported unrelated workout with a reused source number.
 if(entry?.number===18&&/^Tiger: 3-4 × 600 \+ 4-5 × 400; hier obere Grenze\.$/.test(notes)&&n===9&&runs.slice(0,4).every(s=>s.distanceMeters===600)&&runs.slice(4).every(s=>s.distanceMeters===400)&&uniform(runs.slice(0,4),signature)&&uniform(runs.slice(4),signature)){
  for(const a of [3,4])for(const b of [4,5])add('blocks-'+a+'-'+b,a+' × 600 + '+b+' × 400 m',[...prefix(a),...prefix(b).map(i=>i+4)])
 }else if(entry?.number===20&&/Wettkampfläufer maximal 3 Wiederholungen; Float zwischen Intervallen\./.test(source)&&n>=3&&n<=5&&uniform(runs,signature)&&runs.every(s=>s.distanceMeters===1600)){
  if(n===5&&/^4-5 Wiederholungen laut Vorlage; obere Grenze als Beispiel\.$/.test(notes))add('standard-4','Standard · 4 Wiederholungen',prefix(4))
  add('standard-'+n,'Standard · '+n+' Wiederholungen',prefix(n))
  if(n>3)add('race-3','Wettkampf · maximal 3 Wiederholungen',prefix(3))
 }else if(entry?.number===22&&/^5-6 Wiederholungen laut Vorlage; obere Grenze als Beispiel\.$/.test(notes)&&repeated(6,800)){
  for(const count of [5,6])add('standard-'+count,count+' Wiederholungen',prefix(count))
 }else if(entry?.number===23&&/^Wolf\/Tiger 7-8 \(hier 8\), Wettkampfläufer 4\./.test(source)&&[6,8,9].includes(n)&&runs.every(s=>s.distanceMeters===1000)&&runs.every((s,i)=>signature(s)===signature(runs[i%3]))){
  if(n===8&&['Wolf','Tiger'].includes(group.name))add('standard-7','Standard · 7 Wiederholungen',prefix(7))
  add('standard-'+n,'Standard · '+n+' Wiederholungen',prefix(n))
  add('race-4','Wettkampf · 4 Wiederholungen',prefix(4))
 }else if(entry?.number===26&&/^Standard: insgesamt 6-8 × 800, hier 8\.$/.test(notes)&&repeated(8,800)){
  for(const count of [6,7,8])add('standard-'+count,count+' × 800 m',prefix(count))
 }
 // New photo originals carry an independent UUID and display bucket 100.
 // Accept only an explicit reviewed repetition range, a homogeneous run block,
 // identical interleaved recoveries and the documented upper-bound representation.
 if(!result.length&&entry?.number===100){
  const range=/^(?:Standard: insgesamt )?(\d{1,2})-(\d{1,2}) (?:Wiederholungen laut Vorlage; obere Grenze als Beispiel\.|× (\d{2,5}), hier \d{1,2}\.)$/.exec(notes)
  if(range){
   const low=Number(range[1]),high=Number(range[2]),distance=range[3]?Number(range[3]):runs[0].distanceMeters
   if(low>=2&&high===n&&high-low<=5&&low<high&&repeated(high,distance)){
    for(let count=low;count<=high;count++)add('standard-'+count,count+' Wiederholungen',prefix(count))
   }
  }
 }
 return result.length>1?result:[]
}
