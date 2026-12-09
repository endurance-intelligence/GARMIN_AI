import type {CoachGoal} from './coachGoal'
import type {Point} from './gpxRaceRoute.mjs'
import type {Forecast} from './weatherIntelligence'
import type {RaceCheckpoint} from './raceExecution.mjs'
export type EventPlanDetails={officialLoopKm?:number|null;endTime?:string|null;ascentM?:number|null}
export type EventRacePlan={
 km:number|null;loop:number|null;laps:number|null;lastLapKm:number|null;lapMinutes:number|null;durationMinutes:number|null;durationSource:'target'|'window'|'missing';windowMinutes:number|null;paceSeconds:number|null;paceLabel:string|null;cutoffConflict:boolean;checkpoints:RaceCheckpoint[];
 routeKm:number|null;scope:'full'|'lap'|'track'|null;routeScope:string;ascentM:number|null;manualAscent:number|null;elevationKnown:boolean;windKnown:boolean;completeWeather:boolean;weatherPlace:string|null;weatherWindow:string;
 sections:{fromKm:number;toKm:number;windComponent:number|null;grade:number|null;advice:string[]}[];fuelRange:number[]|null;totalCarbs:number[]|null;suggestedCarbsPerHour:number|null;fuelAdvice:string;hydrationAdvice:string
}
export function buildEventRacePlan(input:{goal:CoachGoal;details?:EventPlanDetails|null;points?:Point[]|null;forecast?:Forecast|null}):EventRacePlan
