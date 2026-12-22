/** Read-only projection of the canonical CoachDay.
 * A conditional taper outline is NOT the currently executable recommendation.
 * Keep the underlying day, reason, decision and approval/export gates untouched.
 */
export function coachDayPresentation(day){
 const basic={title:day.title,detail:day.kind==='completed'?'Absolviert':day.kind==='existing'?'Im Kalender':day.kind==='race'?'Wettkampf':day.decision==='declined'?'Abgelehnt':day.decision==='accepted'?'Bestätigt':day.selectedGroup?'Zusage · prüfen':day.approvable?'Coach-Vorschlag':'',amount:day.minutes!=null?day.minutes+' Min.':'',conditional:false,taperRecovery:false,guardTitle:null}
 const intent=day.taperIntent
 if(day.kind!=='recovery'||!intent||day.decision||day.selectedGroup||day.approvable)return basic
 const conditional=intent.conditional===true&&Number.isFinite(intent.minutes)&&intent.minutes>0
 const title=conditional||intent.minutes===null?intent.title:'Erholung prüfen'
 return {...basic,title,detail:conditional?'Nur nach Neubewertung':'Tagesform hat Vorrang',amount:conditional?intent.minutes+' Min.':'—',conditional,taperRecovery:true,guardTitle:day.title===title?null:day.title}
}
