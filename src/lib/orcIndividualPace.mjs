// A personal copy, never a change to the original trainer prescription.
// Anchor is an explicitly selected effort; offsets between effort paces remain intact.
const validPace=p=>Number.isSafeInteger(p)&&p>=120&&p<=900
const drink=s=>s.kind==='recovery'&&/(?:trinkpause|trink-pause|drink break|wasserpause)/i.test(s.notes||'')
export function individualOrcGroup(group,anchorIndex,targetPace,jogPace=null){
 if(!group||!Array.isArray(group.steps)||!validPace(targetPace)||
 (jogPace!==null&&!validPace(jogPace)))return {group:null,error:'Bitte ein gültiges Tempo eingeben.'}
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
  }else if(jogPace!==null&&step.kind==='recovery'&&!drink(step)&&step.distanceMeters!==null&&step.durationSeconds===null){
   step.paceSecondsPerKm=jogPace;jogChanges++
  }
 }
 if(jogPace!==null&&!jogChanges)return {group:null,error:'Keine distanzbasierte Trabpause ohne feste Zeit für diese Pace-Auswahl vorhanden.'}
 return {group:next,error:null}
}
