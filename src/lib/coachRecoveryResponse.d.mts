export type RecoveryResponseGroup={count:number;weeks:number;hrvDelta:number;pulseDelta:number}
export function coachRecoveryResponse(input:{today:string;boards:unknown;health:unknown}):{low:RecoveryResponseGroup;high:RecoveryResponseGroup}|null

export type RecoveryResponsePair={activityId:string;date:string;nextDate:string;week:string;rpe:number|null;hrvBefore:number;hrvAfter:number;pulseBefore:number;pulseAfter:number;hrv:number;pulse:number}
export function recoveryResponsePairs(input:{today:string;boards:unknown;health:unknown}):RecoveryResponsePair[]
