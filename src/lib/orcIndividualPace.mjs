// A personal copy, never a change to the original trainer prescription.
// Anchor is an explicitly selected effort; offsets between effort paces remain intact.
const validPace=p=>Number.isSafeInteger(p)&&p>=120&&p<=900
const drink=s=>s.kind==='recovery'&&/(?:trinkpause|trink-pause|drink break|wasserpause)/i.test(s.notes||'')
// The current v1 schema represents a single scalar pace and a fixed step list.
// Do not pretend it can represent terrain prescriptions, float ranges or selectable variants.
const terrain=/\b(?:hill(?:s|y)?|uphill|downhill|berg(?:auf|ab|intervalle?|sprint[s]?)?|anstieg|steigung(?:en)?|gefälle)\b/i
const float=/\b(?:float(?:s|ing)?|aktive\s+(?:pause|erholung)|zügige\s+(?:pause|erholung))\b/i
const variable=/\b(?:wettkampfvariante|race\s+variant|wahlweise|alternativ|variable\s+wiederholungen)\b|\b\d+\s*(?:\/|–|—|-|bis)\s*\d+\s*[x×]|\b\d{1,2}:\d{2}\s*(?:[-–—]|bis|\/)\s*\d{1,2}:\d{2}\b/i
export function orcAdaptationBlock(group,reviewRequired=false){
 if(reviewRequired)return 'Originalvorlage noch in Prüfung. Gruppen-Pace kann manuell geprüft werden; persönliche Tempo-Anpassung ist erst nach Klärung möglich.'
 if(!Array.isArray(group?.steps))return 'Trainingsstruktur fehlt.'
 const notes=[group.notes,...group.steps.map(s=>s.notes)].join(' ')
 if(terrain.test(notes))return 'Bergintervalle nicht als flache Pace umrechnen. Bitte Trainerhinweise manuell prüfen.'
 if(group.steps.some(s=>s.pauseRole==='float')||float.test(notes))return 'Float-Pausen haben eigene Tempo-Vorgaben. Bitte diese Vorlage manuell prüfen.'
 if(variable.test(notes))return 'Variable Wiederholungen, Wettkampfvarianten oder Pace-Bereiche benötigen eine eindeutige Auswahl.'
 return null
}
export function individualOrcGroup(group,anchorIndex,targetPace,jogPace=null){
 if(!group||!Array.isArray(group.steps)||!validPace(targetPace)||
 (jogPace!==null&&!validPace(jogPace)))return {group:null,error:'Bitte ein gültiges Tempo eingeben.'}
 const blocked=orcAdaptationBlock(group)
 if(blocked)return {group:null,error:blocked}
 const anchor=group.steps[anchorIndex]
 if(!anchor||anchor.kind!=='run'||!validPace(anchor.paceSecondsPerKm))
  return {group:null,error:'Bitte einen eindeutig angegebenen Belastungsabschnitt auswählen.'}
 const delta=targetPace-anchor.paceSecondsPerKm
 const next=structuredClone(group)
 let jogChanges=0
 for(const step of next.steps){
  if(step.kind==='run'){
   if(!validPace(step.paceSecondsPerKm))return {group:null,error:'Mindestens ein Belastungstempo fehlt. Bitte die Originalvorlage zuerst prüfen.'}
   if(delta!==0&&step.distanceMeters!==null&&step.durationSeconds!==null)
    return {group:null,error:'Distanz und Zeit sind gleichzeitig vorgegeben. Bitte diese Vorlage manuell anpassen.'}
   const adjusted=step.paceSecondsPerKm+delta
   if(!validPace(adjusted))return {group:null,error:'Ein angepasstes Tempo liegt außerhalb des gültigen Bereichs.'}
   step.paceSecondsPerKm=adjusted
  }else if(jogPace!==null&&step.kind==='recovery'&&(step.pauseRole===undefined?!drink(step):['jog','set-active'].includes(step.pauseRole))&&step.distanceMeters!==null&&step.durationSeconds===null){
   step.paceSecondsPerKm=jogPace;jogChanges++
  }
 }
 if(jogPace!==null&&!jogChanges)return {group:null,error:'Keine distanzbasierte Trabpause ohne feste Zeit für diese Pace-Auswahl vorhanden.'}
 return {group:next,error:null}
}
