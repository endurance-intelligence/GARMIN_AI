export type RecoveryDuration={count:number;weeks:number;day2:number;day3:number;notByDay3:number}
export function coachRecoveryDuration(input:{today:string;boards:unknown;health:unknown}):RecoveryDuration|null

export type PersonalRecoveryWindow={date:string;until:string;count:number;delayed:number;reason:string}
export function personalRecoveryWindow(input:{today:string;boards?:unknown;health?:unknown}):PersonalRecoveryWindow|null
