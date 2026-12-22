import type {CoachSnapshot} from './coachSnapshot'
import type {PortfolioGoal} from './goalPortfolio.mjs'
export type CockpitRun={id:string;date:string;time:string;name:string;distanceM:number|null;durationS:number|null}
export type CockpitView={portfolioKnown:boolean;nextRace:{goal:PortfolioGoal;route:{page:'race';goalId:string;goalKey:string}|null;days:number}|null;recent:CockpitRun[];conflictingRecordings:number}
export function athleteCockpit(snapshot:CoachSnapshot|null|undefined,today:string):CockpitView|null
