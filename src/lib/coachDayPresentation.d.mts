import type {CoachDay} from './coachSevenDay.mjs'
export type CoachDayPresentation={title:string;detail:string;amount:string;conditional:boolean;taperRecovery:boolean;guardTitle:string|null}
export function coachDayPresentation(day:CoachDay):CoachDayPresentation;
