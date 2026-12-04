export type TrackPlanLink={date:string;planId:string;revision:number;code:string;title:string;group:string;startTime:string;location:string;latitude:number;longitude:number}
export function resolveTrackPlanLink(input:{date:string;plans?:unknown;options?:unknown;choices?:unknown;archive?:unknown}):TrackPlanLink|null
export function trackLinksForSnapshot(snapshot:unknown,plans:unknown):TrackPlanLink[]
