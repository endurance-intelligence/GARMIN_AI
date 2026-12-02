import type {PlanActualActivity,PlanActualMatch} from './planActual.mjs'
export type StructuredFinding={activityId:string;date:string;kind:'intervals';reason:string;until:string;objective:boolean;caution:boolean;tip:string;workCount:number;pauseCount:number}
type Input={today:string;boards?:unknown;plans?:unknown;evidence?:unknown;assignments?:unknown}
export function recentEasyCandidates(input:Input):{activity:PlanActualActivity;match:PlanActualMatch}[]
export function recentStructuredCandidates(input:Input):{activity:PlanActualActivity;planId:string;revision:number|null;assignment?:import('./sessionAssignment.mjs').SessionAssignment}[]
export function recentStructuredFeedback(input:Input):StructuredFinding[]
export function priorGarminUpper(profiles:unknown,activityDate:string):number|null
export function compactPurposeExposure(activity:unknown,samples:unknown,upperBpm:number):unknown
export function recentPurposeFeedback(input:Input):{active:boolean;findings:Array<{activityId:string;date:string;kind:string;reason:string;until:string;objective:boolean}>;latest:{activityId:string;date:string;kind:string;reason:string;until:string;objective:boolean}|null;structured:StructuredFinding[]}
