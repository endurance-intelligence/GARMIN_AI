import type {CoachDay} from './coachSevenDay.mjs'
export type WeeklyBudget={start:string;end:string;current:boolean;phase:string;phaseLabel:string;strategicPhaseLabel?:string|null;actualDays?:Array<{date:string;kinds:string[];km:number|null}>;strategicTarget?:{low:number;high:number}|null;target:{low:number;high:number}|null;actualKm:number|null;approvedKm:number;draftKm:number;suggestedKm:number;forecastKm:number|null;unknown:number;paceSeconds:number|null;gapKm:number|null;longRunMinutes:number|null;longestActualMinutes:number|null;qualityOptions:number;qualityActual?:number;trackSlots?:Array<{date:string;code:string;status:string}>;qualityPlanned:number;qualityCandidates:number;rowingDays:number|null;strengthDays:number|null;rowingTarget:number|null;strengthTarget:number|null;cyclingDays?:number|null;cyclingTarget?:number|null;focus:string;proposedParts:{date:string;km:number|null;minutes:number|null}[]}
export function weekStart(date:string):string
export function trainingWeekBaseline(history:unknown,raceDates?:string[]):number|null
export function buildWeeklyBudget(input:any):WeeklyBudget|null
export function replacementImpact(budget:WeeklyBudget|null|undefined,date:string):{allowed:boolean;removedKm:number|null;afterKm:number|null;reason:string}
export function protectRhythmReplacements(original:CoachDay[],proposed:CoachDay[],budgetFor:(days:CoachDay[],date:string)=>WeeklyBudget|null):CoachDay[]

export function allocateWeeklyRunning(days:CoachDay[],budgetFor:(days:CoachDay[],date:string)=>WeeklyBudget|null,context:{today:string;protectedPhase?:boolean;volumeStatus?:string;alreadyAdjusted?:boolean;maxMinutes?:number;referenceWeeks?:Array<number|null>|null}):{days:CoachDay[];changes:{date:string;from:number;to:number;reason:string}[]}

export function observedEasyPace(boards:unknown[],today:string,raceDates?:string[]):number|null
