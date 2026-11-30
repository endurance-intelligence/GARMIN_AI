export type CycleObservation={key:string;label:string;unit:string;delta:number;count:number}
export type ManualCycleContext={status:'empty'|'learning'|'variable'|'stale'|'observed';lastStart:string|null;daysSince:number|null;intervalCount:number;typical:{low:number;high:number;median:number}|null;observations:CycleObservation[]}
export function normalizeCycleStarts(value:unknown,today:string):string[]|null
export function manualCycleContext(input:{today:string;starts:unknown;health?:unknown;weights?:unknown}):ManualCycleContext
