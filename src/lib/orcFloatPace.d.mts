import type {TrainerGroup,TrainerStep} from './workoutLibrary'
import type {OrcSourceEntry} from './orcZip.mjs'
export function isOrcFloatStep(step:TrainerStep):boolean
export function exactOrcFloatOffset(entry:OrcSourceEntry,group:TrainerGroup,variantSelected?:boolean):number|null
export function individualOrcFloatGroup(entry:OrcSourceEntry,group:TrainerGroup,targetPace:number|null,variantSelected?:boolean):{group:TrainerGroup|null;error:string|null}

export function orcFloatRange(entry:OrcSourceEntry,group:TrainerGroup):{min:number;max:number}|null
export function individualOrcFloatRangeGroup(entry:OrcSourceEntry,group:TrainerGroup,targetPace:number|null,offset:number|null):{group:TrainerGroup|null;error:string|null}
