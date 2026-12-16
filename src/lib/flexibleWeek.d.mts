import type {CoachDay} from './coachSevenDay.mjs'
import type {WeeklyBudget} from './weeklyTraining.mjs'
export type FlexibleDay={date:string;start:string|null;end:string|null;maxMinutes:number|null}
export type FlexibleWeek={weekStart:string;targetKm:number|null;days:FlexibleDay[]}
export type FlexibleWeekRecord={weekStart:string;week:FlexibleWeek|null;revision:string}
export type FlexibleSummary={weekStart:string;targetKm:number|null;forecastKm:number|null;complete:boolean;conflicts:{date:string;reason:string}[];note:string}
export function validFlexibleWeek(w:unknown):w is FlexibleWeek
export function flexibleMinutes(d:FlexibleDay|undefined|null):number|null
export function flexibleWeekFor(weeks:unknown,date:string):FlexibleWeek|null
export function applyFlexibleWeeks(days:CoachDay[],context:{today:string;weeks:unknown;budgetFor:(days:CoachDay[],date:string)=>WeeklyBudget|null}):{days:CoachDay[];changes:{date:string;from:number|null;to:number|null;reason:string}[];summaries:FlexibleSummary[]}
export function flexibleScheduledStarts(day?:{date:string;minutes:number|null;availabilityStart?:string|null;availabilityEnd?:string|null;availabilityMaxMinutes?:number|null}|null):string[]
export function flexibleSessionFits(window:FlexibleDay|undefined|null,minutes:number|null,startTime?:string|null):boolean

export function flexibleWeekMonday(date:string):string|null
export function flexibleWeekAddDays(date:string,days:number):string
