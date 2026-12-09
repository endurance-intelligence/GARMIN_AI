export type PreparationMode='classic'|'adapted'|'participation'
export const PREPARATION_MODES:PreparationMode[]
export function preparationLabel(mode:unknown):string
export function preparationProfile(goal:any,options?:{secondary?:boolean}):{mode:PreparationMode;label:string;days:number;reason:string}
export function recommendPreparation(goal:any,boards?:unknown,today?:string):string
export function longestRecentRun(boards:unknown,today:string):number|null
export function preparationForDay(goal:any,others:unknown,day:string):({goal:any;secondary:boolean;mode:PreparationMode;label:string;days:number;reason:string;remaining:number})|null
export function routineParticipation(goal:any,boards?:unknown,checks?:unknown):boolean
