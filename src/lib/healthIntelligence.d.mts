export type HealthMeasureTone='usual'|'mild'|'notice'|'unknown'|'higher'
export type HealthMeasure={key:string;label:string;unit:string;current:number|null;previous:number|null;delta:number|null;tone:HealthMeasureTone;status:string}
export type HealthDailyMeasure=HealthMeasure&{day:string;count:number}
export type HealthWindow={start:string;end:string;priorStart:string;priorEnd:string;days:number;items:(HealthMeasure&{currentCount:number;previousCount:number})[]}
type Stat={median:number;count:number;weeks:number}
export type HealthIntelligence={
 status:'observe'|'limited'|'context';limited:boolean;observed:number;compared:number;daily:HealthDailyMeasure[];
 positive:{key:string;text:string}[];signals:{key:string;text:string}[];tips:{title:string;text:string}[];
 weekly:HealthWindow;monthly:HealthWindow;longTerm:string|null;
 load:{km:number;previousKm:number;minutes:number|null;previousMinutes:number|null}|null;
 patterns:{stress:{weekday:Stat;weekend:Stat}|null;lateSleep:{late:Stat;earlier:Stat}|null;
 sports:{kind:string;label:string;count:number;weeks:number;hrv:number;pulse:number}[];
 response:{low:{count:number;weeks:number;hrvDelta:number;pulseDelta:number};high:{count:number;weeks:number;hrvDelta:number;pulseDelta:number}}|null;
 duration:{count:number;weeks:number;day2:number;day3:number;notByDay3:number}|null;
 weeklyBlocks:{start:string;end:string;minutes:number;count:number;hrv:number|null;pulse:number|null;hrvCount:number;pulseCount:number}[];historyComplete:boolean}
}
export function healthIntelligence(input:{today:string;health:unknown;boards?:unknown}):HealthIntelligence|null
