// Explicit review-only interpretations of known ambiguous original prescriptions.
// No source mutation, no Coach auto-adaptation, no guessed missing distances.
const clean=s=>String(s??'').trim().replace(/[–—]/g,'-').replace(/\s+/g,' ')
const pace=p=>Number.isSafeInteger(p)&&p>=120&&p<=900
const lap=s=>s?.durationSeconds===null&&['lap','distance'].includes(s.endMode??'lap')
const run=(s,d)=>s?.kind==='run'&&s.distanceMeters===d&&lap(s)&&pace(s.paceSecondsPerKm)
const rest=(s,note)=>s?.kind==='recovery'&&s.distanceMeters===200&&lap(s)&&s.paceSecondsPerKm===null&&clean(s.notes)===note
const drink=s=>s?.kind==='recovery'&&s.distanceMeters===null&&s.durationSeconds===null&&s.paceSecondsPerKm===null&&clean(s.notes)==='Trinkpause'&&(s.endMode??'lap')==='lap'
const standardGroup=(g)=>['Fuchs','Wolf','Tiger','Bären','Capybara'].includes(g?.name)&&clean(g.notes)===''
function variant(group,id,label,steps){return {id,label,group:{...structuredClone(group),steps:structuredClone(steps)}}}
const hillContract=(e,g)=>{
 const n=e?.number,r=e?.individualRule
 if(![3,27].includes(n)||r?.hill!=='effort_not_flat_pace'||r.anchor!=='threshold'||r.offsetSecondsPerKm!==0||!standardGroup(g))return null
 if(n===3&&clean(e.sourceNotes)!=='Bergzeit getrennt; nicht aus flacher Schwelle erzwingen.')return null
 if(n===27&&(r.terrainAdjustment!==5||clean(e.sourceNotes)!=='Original nur vier Gruppen; angegebene Schwellenpace bei Profil/Vorermüdung ca. +5 s/km anpassen.'))return null
 // The two original hill sessions have different group repetition counts.
 const counts=n===3?{Fuchs:10,Wolf:9,Tiger:8,Bären:7,Capybara:6}:{Fuchs:10,Wolf:9,Tiger:9,Bären:8}
 const expected=counts[g.name],steps=g.steps,tail=steps?.at(-1)
 if(!expected||!Array.isArray(steps)||!run(tail,n===3?2000:({Fuchs:3000,Wolf:2500,Tiger:2500,Bären:2000})[g.name])||clean(tail.notes)!=='Schwelle')return null
 const end=n===3?steps.length-2:steps.length-1
 if(n===3&&!drink(steps.at(-2)))return null
 if(end!==expected*2&&!(n===3&&end===expected*2-1))return null
 const first=steps[0]
 if(!run(first,200)||clean(first.notes)!=='Bergauf, Zielzeit '+first.paceSecondsPerKm/5+' s')return null
 for(let i=0;i<end;i++){
  const s=steps[i]
  if(i%2===0){if(!run(s,200)||s.paceSecondsPerKm!==first.paceSecondsPerKm||clean(s.notes)!==clean(first.notes))return null}
  else if(!rest(s,'Locker bergab zum Start'))return null
 }
 return {thresholdIndex:steps.length-1,hillCount:expected,adjustment:n===27?5:0}
}
export function orcTerrainReview(entry,group){return hillContract(entry,group)}
// The hill target time remains a reference in the note, not a flat pace alert.
// Only the distinct threshold section may be adapted; terrain offset is opt-in.
export function individualOrcTerrainGroup(entry,group,threshold,adjustment){
 const contract=hillContract(entry,group)
 if(!contract)return {group:null,error:'Bergvorgabe nicht eindeutig geprüft.'}
 if(!pace(threshold)||![0,contract.adjustment].includes(adjustment)||!pace(threshold+adjustment))return {group:null,error:'Bitte Schwellenpace und Gelände-Anpassung ausdrücklich wählen.'}
 const copy=structuredClone(group)
 for(const s of copy.steps){if(s.kind==='run'&&/^Bergauf, Zielzeit /.test(s.notes)){s.notes+=' · Richtwert; bergauf nach Belastung, keine flache Pace erzwingen.';s.paceSecondsPerKm=null}}
 const tail=copy.steps[contract.thresholdIndex]
 tail.paceSecondsPerKm=threshold+adjustment
 tail.notes='Schwelle'+(adjustment?' · Profil/Vorermüdung: +5 s/km':' · ohne Geländeaufschlag')
 return {group:copy,error:null}
}
export function orcRecoveryVariants(entry,group){
 if(entry?.reviewRequired!==true||!Array.isArray(group?.steps))return []
 const s=group.steps,n=entry.number,r=entry.individualRule
 const variants=[]
 const add=(id,label,steps)=>variants.push(variant(group,id,label,steps))
 if(n===3&&hillContract(entry,group)&&rest(s.at(-3),'Locker bergab zum Start')){
  add('hill-return','Letzten Bergab-Rückweg vor Trinkpause beibehalten',s)
  add('hill-direct','Trinkpause direkt am Ende des Anstiegs (nur wenn vor Ort möglich)',s.filter((_,i)=>i!==s.length-3))
 }else if(n===9&&standardGroup(group)&&clean(entry.sourceNotes)===''&&r?.anchor==='vo2max_pace'&&r.offsetSecondsPerKm===0&&r.secondWorkOffset===-25){
  const blocks={Fuchs:6,Wolf:6,Tiger:5,Bären:5,Capybara:4}[group.name]
  const rests=s.filter(x=>rest(x,'Locker traben')),d=s.findIndex(drink)
  const efforts=s.filter(x=>x.kind==='run'),first=efforts[0]?.paceSecondsPerKm
  if(efforts.length!==blocks*2||s.filter(drink).length!==1||!pace(first)||!efforts.every((x,i)=>run(x,i%2?200:600)&&clean(x.notes)===''&&x.paceSecondsPerKm===first-(i%2?25:0)))return []
  const expected=[]
  for(let i=0;i<efforts.length;i++){expected.push('R'+efforts[i].distanceMeters);if(i===5||group.name==='Capybara'&&i===3){if(group.name!=='Capybara'||i===3){expected.push('D');continue}}if(i!==efforts.length-1)expected.push('T')}
  // Capybara has its drink after the second pair, not after pair three.
  const signature=s.map(x=>drink(x)?'D':rest(x,'Locker traben')?'T':x.kind==='run'?'R'+x.distanceMeters:'?')
  if(signature.join(',')!==expected.join(',')||d<1||!rests.length)return []
  for(const mid of [false,true])for(const end of [false,true]){
   const steps=s.flatMap((x,i)=>i===d&&mid?[rests[0],x]:[x])
   if(end)steps.push(rests[0])
   add('jog-'+Number(mid)+'-'+Number(end),'Vor Trinkpause: '+(mid?'200 m Trab zusätzlich':'direkt trinken')+' · am Ende: '+(end?'200 m Trab':'direkt auslaufen'),steps)
  }
 }else if(n===24&&standardGroup(group)&&clean(entry.sourceNotes)==='Text nennt 200 m Trab nach jedem Intervall und 200 m Satzpause; ob zusätzlich oder ersetzend nicht eindeutig. Hier ersetzend; vor Export prüfen.'&&r?.anchor==='threshold'&&r.offsetSecondsPerKm===-10&&r.fastOffsetFromThreshold===-40){
  const blocks=['Fuchs','Wolf'].includes(group.name)?4:3,slow=s[0]?.paceSecondsPerKm
  if(!pace(slow)||s.length!==blocks*10-1)return []
  for(let i=0;i<s.length;i++){
   const j=i%10,x=s[i]
   if(j%2===0){const d=j<6?400:200;if(!run(x,d)||x.paceSecondsPerKm!==slow-(d===200?30:0)||clean(x.notes)!=='')return []}
   else if(!rest(x,j===9?'Satzpause: sehr langsam traben oder gehen':'Locker traben'))return []
  }
  add('set-replace','200 m Satzpause ersetzt die normale Trabpause',s)
  add('set-add','200 m Trabpause zusätzlich zur 200 m Satzpause',s.flatMap((x,i)=>i%10===9?[s[1],x]:[x]))
 }else if(n===26&&/^(Geparden|Fuchs|Wolf|Tiger|Bären) - Wettkampf$/.test(clean(group.name))&&clean(group.notes)==='4 × 800 + 4 × 200'&&clean(entry.sourceNotes)==='Originalgruppen Geparden, Fuchs, Wolf, Tiger, Bären; Capybara nicht vorhanden. Je zwei Varianten.'&&r?.anchor==='threshold'&&r.offsetSecondsPerKm===0&&r.fastOffsetFromThreshold===-40){
  const slow=s[0]?.paceSecondsPerKm
  if(s.length!==15||!pace(slow)||!s.every((x,i)=>i%2?rest(x,'Locker traben'):run(x,i<8?800:200)&&x.paceSecondsPerKm===slow-(i<8?0:40)&&clean(x.notes)===''))return []
  add('race-finish','Nach letztem Intervall direkt auslaufen',s)
  add('race-final-jog','200 m Trab nach letztem Intervall, dann auslaufen',[...s,s[1]])
 }
 return variants
}
