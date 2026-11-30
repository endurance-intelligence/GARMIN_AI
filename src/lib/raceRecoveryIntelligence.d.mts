export type AutoRaceRecovery={
 status:'missing'|'upcoming'|'outside'|'matched'|'ambiguous'|'awaiting-sync';
 raceDate:string|null;raceName:string|null;daysSince:number|null;
 phase:'none'|'race'|'rest'|'protect'|'observe'|'return'|'rebuild';
 title:string;next:string;matchStatus:'unique'|'confirmed'|'ambiguous'|'unavailable';
 activityId:string|null;actualMinutes:number|null;actualKm:number|null;
 garminRpe:number|null;garminFeeling:number|null;
 signals:string[];recoveryCaution:boolean;healthEvidence:number;
 objectiveRecoveryUnknown:boolean;checked:boolean;
 check:{reportedOn:string;fatigue:number;soreness:number;warning:boolean}|null;
 source:string;careNote:string
}
export declare function analyzeAutoRaceRecovery(input:{
 today:string;goal?:{race_name?:string;race_date?:string;distance_km?:number}|null;
 boards?:any[];health?:any;life?:any
}):AutoRaceRecovery

export type RaceReturn={status:'inactive'|'observe'|'first'|'follow-up'|'next'|'rebuild'|'retry'|'routine';active:boolean;count:number;latestDate:string|null;reason:string;minutes:number|null}
export function assessRaceReturn(input:{today:string;race?:AutoRaceRecovery;boards?:unknown;health?:unknown;life?:unknown}):RaceReturn

export function raceReturnCandidateDate(plan:unknown,date:string,minutes:unknown,expectedRaceDate?:string):string|null
