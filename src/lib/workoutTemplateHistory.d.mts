import type {TrainerGroup} from './workoutLibrary'
export type HistoryStatus='completed'|'deviation'|'unverified'|'ambiguous'
export type TemplateHistoryRow={id:string;date:string;group:string;baseGroup:string;expected:number;observed:number|null;pace:number|null;avgHr:number|null;rpe:number|null;parts:number;status:HistoryStatus;previous:{date:string;pace:number|null;avgHr:number|null;rpe:number|null}|null}
export type TemplatePlanRow={id:string;date:string;group:string;baseGroup:string;expected:number;status:'cancelled'|'planned'|'unassigned'}
export type TemplateCoachEvidence={id:string;date:string;sport:string;rpe:number;feeling:number;group:TrainerGroup;comparison:{status:'plausible';judged:number;near:number;fade:boolean;rows:{actualPace:number|null;targetPace:number|null;status:string}[]}}
export type TemplateHistory={templateId:string;kind:'source'|'archive';completed:number;recorded:number;lastCompleted:string|null;rows:TemplateHistoryRow[];planned:TemplatePlanRow[];coachEvidence:TemplateCoachEvidence[]}
export function templatePlanIdentity(plan:unknown,template:unknown):boolean
export function templateAssignmentIdentity(assignment:unknown,template:unknown,plans?:unknown[]):{baseGroup:string;planId:string|null}|null
export function templateHistory(input:Record<string,unknown>):TemplateHistory
