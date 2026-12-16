import type {HistoryEntry,HistorySummary,HistoryRevision} from './trainingHistory.mjs'
export type ArchiveRange={start:string;end:string}
export type ArchiveWeek={start:string;end:string;received:boolean;fullyInRange:boolean;actual:HistorySummary|null;first:HistoryRevision|null;last:HistoryRevision|null;original:HistorySummary|null;planned:HistorySummary|null}
export type ArchiveMonth={month:string;start:string;end:string;received:boolean;partial:boolean;actual:HistorySummary|null;planned:HistorySummary|null;savedWeeks:number;overlapWeeks:number;entries:HistoryEntry[]}
export type ArchiveModel={start:string;end:string;today:string;cards:ArchiveMonth[];weeks:ArchiveWeek[];actual:HistorySummary|null;original:HistorySummary|null;planned:HistorySummary|null;savedWeeks:number;requestedMonths:number;receivedMonths:number;observedMonths:number;coverageComplete:boolean;peak:ArchiveWeek|null;longest:HistoryEntry|null;longestRun:HistoryEntry|null;entries:HistoryEntry[]}
export function archiveMonths(start:string,end:string,today:string):string[]
export function archiveComparison(start:string,end:string,today:string,mode:'year'|'block'):ArchiveRange|null
export function archiveModel(input:{start:string;end:string;today:string;responses?:unknown[]}):ArchiveModel|null
export function archiveDelta(current:ArchiveModel|null,previous:ArchiveModel|null):number|null
