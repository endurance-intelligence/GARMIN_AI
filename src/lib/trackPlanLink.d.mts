export type TrackPlanLink={date:string;planId:string;revision:number;code:string;title:string;group:string;startTime:string;location:string;latitude:number;longitude:number}
export function resolveTrackPlanLink(input:{date:string;plans?:unknown;options?:unknown;choices?:unknown;archive?:unknown}):TrackPlanLink|null
export function trackLinksForSnapshot(snapshot:unknown,plans:unknown):TrackPlanLink[]

export type FixedTrackAppointment={mode:'fixed';code:string;startTime:string;location:string;latitude:number;longitude:number}
export type CustomTrackAppointment={mode:'custom';startTime:string;location:string}
export type TrackAppointment=FixedTrackAppointment|CustomTrackAppointment
export type TrackAppointmentRequest={mode:'fixed';code:string;startTime:string;location:string}|CustomTrackAppointment
export function photoTrackSource(kind:unknown):boolean
export function fixedTrackAppointment(input:{date:string;options?:unknown;choices?:unknown;plans?:unknown;ignorePlanId?:string}):FixedTrackAppointment|null
export function normalizeTrackAppointment(request:unknown,fixed?:FixedTrackAppointment|null):TrackAppointment|null
export function storedTrackAppointment(snapshot:unknown):TrackAppointment|null
export function trackAppointmentRequest(fixed:FixedTrackAppointment|null,time:string,location:string):TrackAppointmentRequest|null
export function isArchiveTrainingPlan(plan:unknown):boolean
