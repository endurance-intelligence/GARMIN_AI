import type {PortfolioGoal} from './goalPortfolio.mjs'
import type {TrackPlanLink} from './trackPlanLink.mjs'
import type {CoachDay} from './coachSevenDay.mjs'
import type {HistoryEntry,SportGroup} from './trainingHistory.mjs'
export type MonthCell={date:string;races:PortfolioGoal[];groups:{code:string;title:string}[];inMonth:boolean;rest:boolean;matchedTitle:string|null;actual:HistoryEntry[]|null;saved:{id:string;title:string;kind:SportGroup;state:string}[];suggestion:CoachDay|null}
export function calendarMonthDays(month:string,input:{today:string;activities?:unknown[];manual?:unknown[];plans?:unknown[];coachDays?:CoachDay[];options?:unknown[];choices?:unknown[];actualAvailable?:boolean;logicalGroups?:unknown[];planHistoryFrom?:string|null;trackLinks?:TrackPlanLink[];completionSnapshot?:unknown;raceGoals?:PortfolioGoal[]}):MonthCell[]
export function shiftCalendarMonth(month:string,delta:number):string|null
export function calendarWeekOffset(day:string,today:string):number|null
export function isRecordedRestDay(date:string,today:string,actualAvailable:boolean,planHistoryFrom:string|null,actualCount:number,savedCount:number):boolean
