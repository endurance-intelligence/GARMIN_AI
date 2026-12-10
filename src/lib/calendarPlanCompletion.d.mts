export type CalendarCompletion={activityId:string;planId:string;title:string;kind:'confirmed'|'plausible'}
export function calendarPlanCompletion(input:{date:string;today:string;plans?:unknown;activities?:unknown;snapshot?:unknown;trackLinks?:unknown}):{byActivity:Map<string,CalendarCompletion>;byPlan:Map<string,CalendarCompletion>}
export function completionLabel(match:CalendarCompletion):string

export function calendarLogicalProjection<A>(rows:A[],groups:unknown,completion?:{byActivity:Map<string,CalendarCompletion>;byPlan:Map<string,CalendarCompletion>}|null):{activities:(A & {logical_group_id?:string;logical_member_ids?:string[]})[];completion:{byActivity:Map<string,CalendarCompletion>;byPlan:Map<string,CalendarCompletion>};groups:unknown[]}