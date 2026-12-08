import type {CoachGoal} from './coachGoal'
export type PortfolioGoal=CoachGoal&{id:string;primary:boolean}
export function goalIdentity(goal:Pick<CoachGoal,'race_date'|'race_name'>):string
export function normalizeRacePortfolio(portfolio:unknown):PortfolioGoal[]
export function upcomingRaceGoals(goals:PortfolioGoal[],today:string):PortfolioGoal[]
export function chooseRaceGoal(goals:PortfolioGoal[],today:string,selectedId?:string|null):PortfolioGoal|null
export function calendarRaceGoals(goals:PortfolioGoal[],date:string):PortfolioGoal[]
export function racePreparationLabel(goal:PortfolioGoal):string
export function raceGoalMeta(goal:PortfolioGoal):string
