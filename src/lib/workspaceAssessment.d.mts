export type AssessmentTone='positive'|'caution'|'negative'|'neutral'
export function sessionAssessmentTone(context:{mode:string;verdict:string;modeLabel:string;purpose?:{kind?:string;mode:string;verdict:string}|null}|null,comparison?:import('./intervalTargetComparison.mjs').IntervalTargetComparison|null):AssessmentTone
export function dailyAssessmentTone(day:{kind:string;qualityBlocked?:boolean;taperIntent?:{conditional?:boolean}|null;complementaryLoad?:{qualityCaution?:boolean}|null;selectedGroup?:{advice?:string}|null}|null):AssessmentTone
export function recoveryAssessmentTone(level:string):AssessmentTone
