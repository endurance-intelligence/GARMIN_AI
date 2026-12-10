import type {WorkoutRole} from './workoutStructure.mjs'
export type PartialFitAlignment={status:'partial';plannedSteps:number;observedLaps:number;plannedEfforts:number;observedEfforts:number;matched:number;unassignedLaps:number;unassignedSteps:number;rows:{lap:number;step:number|null;plannedRole:WorkoutRole|null;fitIntensity:string;distanceM:number;timerS:number;elapsedS:number;timerStoppedS:number;avgHr:number|null}[];reason:string}
export function partialFitAlignment(snapshot:unknown,laps:unknown,activity:unknown,options?:{sourceBoundaries?:boolean}):PartialFitAlignment|null
