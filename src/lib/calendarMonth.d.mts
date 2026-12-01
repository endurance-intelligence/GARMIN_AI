import type {CoachDay} from './coachSevenDay.mjs'
import type {HistoryEntry,SportGroup} from './trainingHistory.mjs'
export type MonthCell={date:string;inMonth:boolean;actual:HistoryEntry[]|null;saved:{id:string;title:string;kind:SportGroup;state:string}[];suggestion:CoachDay|null}
export function calendarMonthDays(month:string,input:{today:string;activities?:unknown[];manual?:unknown[];plans?:unknown[];coachDays?:CoachDay[];actualAvailable?:boolean}):MonthCell[]
export function shiftCalendarMonth(month:string,delta:number):string|null
export function calendarWeekOffset(day:string,today:string):number|null
