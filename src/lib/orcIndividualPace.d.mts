import type {TrainerGroup} from './workoutLibrary'
export function individualOrcGroup(group:TrainerGroup,anchorIndex:number,targetPace:number|null,jogPace?:number|null):{group:TrainerGroup|null;error:string|null}
export function orcAdaptationBlock(group:TrainerGroup,reviewRequired?:boolean):string|null
