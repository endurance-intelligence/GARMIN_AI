export type HealthPoint={date:string;value:number}
export function shiftDay(date:string,days:number):string
export function healthOverview(rows:unknown,today:string):{key:string;latest:HealthPoint|null;median:number|null;count:number;points:HealthPoint[]}[]
export function weightHistory(rows:unknown,today:string):HealthPoint[]

export type HealthFreshness={lastRowSync:string|null;available:number;total:number;details:{key:string;expected:string;status:'current'|'ambiguous'|'older'|'missing';latestDate:string|null;source:'garmin'|'intervals'|null;importedAt:string|null}[]}
export function healthFreshness(rows:unknown,today:string):HealthFreshness|null
