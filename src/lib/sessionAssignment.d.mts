import type {PlanActualActivity,PlanActualPlan,PlanActualMatch} from './planActual.mjs'
export type AssignmentSource='plan'|'archive'|'library'
export type AssignmentSelection={source:AssignmentSource;sourceId:string;revision?:number;groupIndex?:number;personalPace?:number|null;anchorIndex?:number;jogPace?:number|null}
export type SessionAssignment={activity_id:string;training_date:string;source_kind:AssignmentSource;source_id:string;source_revision:number|null;title:string;target_snapshot:NonNullable<PlanActualPlan['archive_snapshot']>;updated_at?:string}
export const assignmentSources:AssignmentSource[]
export function validAssignmentSelection(x:unknown):boolean
export function resolveAssignmentSnapshot(selection:AssignmentSelection,source:unknown,activity:PlanActualActivity):SessionAssignment
export function assignmentForActivity(rows:SessionAssignment[],activity:PlanActualActivity|null):SessionAssignment|null
export function unclaimedPlans(plans:PlanActualPlan[],rows:SessionAssignment[],activity:PlanActualActivity|null):PlanActualPlan[]
export function manualPlanMatch(activity:PlanActualActivity,assignment:SessionAssignment|null):PlanActualMatch|null
