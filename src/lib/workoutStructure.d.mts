import type {TrainerGroup,TrainerStep,PauseRole} from './workoutLibrary'
export type WorkoutRole='effort'|'warmup'|'cooldown'|'drill'|'jog'|'drink'|'standing'|'set-active'|'set-passive'|'set-unknown'|'float'|'recovery-unknown'|'unknown'
export const pauseRoles:readonly PauseRole[]
export function workoutStepRole(s:{kind:string;notes?:string;pauseRole?:PauseRole}):WorkoutRole
export function proposedFitIntensity(s:TrainerStep):'active'|'warmup'|'cooldown'|'other'|'rest'|'recovery'|null
export function roleLabel(role:WorkoutRole):string
export function summarizeWorkoutStructure(group:TrainerGroup,title?:string):{structure:string;counts:Partial<Record<WorkoutRole,number>>;efforts:number;sets:number|null;declared:{sets:number;repeats:number;meters:number;efforts:number}|null;warning:string|null;roles:WorkoutRole[]}
