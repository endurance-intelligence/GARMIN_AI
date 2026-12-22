export type LongTermWeek={
 index:number;start:string;end:string;
 phase:'base'|'build'|'specific'|'peak'|'taper'|'race'|'recovery'|'paused'
 strategicTargetKm?:{low:number;high:number}|null;strategicPhase?:LongTermWeek['phase'];strategicPhaseLabel?:string;keyStimulus?:string|null;
 phaseLabel:string;focus:string;key:string;deload?:boolean;
 targetKm:{low:number;high:number}|null;longRunMinutes:number|null;
 kind:string;isCurrent:boolean;isRaceWeek:boolean;
 trainingMethod:'polarized';qualityOptions:number;polarization:string;
 status:'caution'|'race'|'draft'
}
export type LongTermPlan={
 raceName:string|null;raceDate:string|null;baselineKm:number|null;
 capacity?:{ready:boolean;stable:boolean;baselineKm:number|null;currentCapKm:number|null;measuredWeeks:number;recentWeeks:number;longMinutes:number|null;easyMinutes:number|null;runDays:number[];longDay:number|null}|null;
 dailyCaution?:boolean;weeks:LongTermWeek[];hasGoal:boolean;message:string;notes:string[];
 period:string;source:string;trainingMethod:'polarized'
}
export function buildLongTermCoachPlan(input:{
 today:string;boards?:unknown[];plans?:unknown[];goal?:any;health?:any;life?:any;racePortfolio?:{others?:any[]};options?:unknown[];history?:import('./coachFourWeeks.mjs').CoachFourWeeks
}):LongTermPlan
