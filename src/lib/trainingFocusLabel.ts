type FocusInput={kind?:string;sport?:string;qualityIntent?:unknown;intensityIntent?:string;selectedGroup?:{code:string;title:string};qualityArchive?:{efforts:number;effortMeters:number}}
export function trainingFocusLabel(day:FocusInput):string{
 const kind=day.kind||'', sport=day.sport||'', group=day.selectedGroup
 if(group&&/track/i.test(group.code+' '+group.title)||day.qualityIntent||day.intensityIntent==='quality'||/interval|threshold|schwelle/i.test(kind))return 'Qualitätseinheit'
 if(/race/.test(kind))return 'Wettkampf'
 if(group&&/football|soccer|fußball/i.test(group.code+' '+group.title)||/football|soccer/.test(sport))return 'Fußball'
 if(/illness|blocked|rest|recovery/.test(kind))return 'Regeneration'
 if(/long/.test(kind))return 'Langer Dauerlauf'
 if(/easy|return_easy/.test(kind))return 'Lockerer Dauerlauf'
 if(/mobility|gym|strength/.test(kind+' '+sport))return 'Stabi / Kraft'
 if(/rowing/.test(kind+' '+sport))return 'Rudern'
 if(/cycling/.test(kind+' '+sport))return 'Radtraining'
 if(/walking/.test(kind+' '+sport))return 'Walking'
 if(day.intensityIntent==='low'||day.intensityIntent==='low-option')return 'Lockere Belastung'
 if(/run/i.test(sport)||group&&/run/i.test(group.title))return 'Lauftraining'
 return 'Trainingsfokus offen'
}
