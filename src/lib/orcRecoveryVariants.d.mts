import type {TrainerGroup} from './workoutLibrary'
import type {OrcSourceEntry} from './orcZip.mjs'
export function orcRecoveryVariants(entry:OrcSourceEntry,group:TrainerGroup):{id:string;label:string;group:TrainerGroup}[]
export function orcTerrainReview(entry:OrcSourceEntry,group:TrainerGroup):{thresholdIndex:number;hillCount:number;adjustment:number}|null
export function individualOrcTerrainGroup(entry:OrcSourceEntry,group:TrainerGroup,threshold:number|null,adjustment:number|null):{group:TrainerGroup|null;error:string|null}
