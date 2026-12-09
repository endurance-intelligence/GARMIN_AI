export type GapReason='not_worn'|'sync_pending'|'other'
export type GapReport={metric_date:string;reason:GapReason;reported_at:string}
export const GAP_REASONS:Record<GapReason,string>
export function normalizeGapReport(value:unknown,today:string):GapReport|null
export function missingMorningFields(rows:unknown,today:string):string[]
export function healthGapNote(value:unknown,today:string,rows:unknown):string
