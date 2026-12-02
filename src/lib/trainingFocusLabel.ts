import {savedQualityIntent} from './trainingIntent.mjs'
type FocusInput={
 kind?:string;sport?:string;qualityIntent?:unknown;qualityBlocked?:boolean;intensityIntent?:string;decision?:string;
 selectedGroup?:{code:string;title:string;advice?:'skip'|'easy'|'review'};qualityArchive?:{efforts:number;effortMeters:number}
}
type PlanInput={state?:unknown;session_type?:unknown;sport?:unknown;archive_snapshot?:unknown;archive_workout_id?:unknown}
const string=(v:unknown)=>typeof v==='string'?v:''
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}
export function trainingFocusLabel(day:FocusInput):string{
 const kind=(day.kind||'').toLowerCase(),sport=(day.sport||'').toLowerCase(),group=day.selectedGroup
 // An attendance or training type is not a clearance for intensity.
 if(group?.advice==='skip'||kind==='illness'||kind==='blocked')return 'Auslassen'
 if(kind==='race')return 'Wettkampf'
 if(group?.advice==='easy')return 'Verkürzt & locker'
 if(day.qualityBlocked)return 'Intensität prüfen'
 if(day.decision==='declined')return 'Abgelehnt'
 if(day.qualityIntent==='candidate')return 'Qualität · Option'
 if(day.qualityIntent==='planned'||day.intensityIntent==='quality')return 'Qualitätseinheit'
 if(day.intensityIntent==='low-option')return 'Lockere Option'
 if(/rest|recovery/.test(kind))return 'Regeneration'
 if(group&&/football|soccer|fußball/i.test(group.code+' '+group.title)||/football|soccer/.test(sport))return 'Fußball'
 if(/long/.test(kind))return 'Langer Dauerlauf'
 if(/easy|return_easy/.test(kind))return 'Lockerer Dauerlauf'
 if(/mobility|gym|strength/.test(kind+' '+sport))return 'Stabi / Kraft'
 if(/rowing/.test(kind+' '+sport))return 'Rudern'
 if(/cycling|bik/.test(kind+' '+sport))return 'Radtraining'
 if(/walking/.test(kind+' '+sport))return 'Walking'
 if(day.intensityIntent==='low')return 'Lockere Belastung'
 if(group&&/track|bahn|intervall/i.test(group.code+' '+group.title))return 'Bahntraining · Intensität offen'
 if(/interval|threshold|schwelle|tempo/.test(kind))return 'Intervalltraining · Intensität prüfen'
 if(/run/i.test(sport)||group&&/run/i.test(group.title))return 'Lauftraining'
 return 'Trainingsfokus offen'
}
export function plannedTrainingFocus(plan:PlanInput,qualityBlocked=false):string{
 const snapshot=object(plan.archive_snapshot)
 return trainingFocusLabel({kind:string(snapshot.coachKind)||string(plan.session_type),sport:string(plan.sport),qualityIntent:savedQualityIntent(plan),qualityBlocked:qualityBlocked&&!!savedQualityIntent(plan)})
}
