import type {TrainerGroup} from './workoutLibrary'
import {summarizeWorkoutStructure} from './workoutStructure.mjs'
export function summarizeWorkoutDisplayStructure(group:TrainerGroup,title?:string,orcSource?:boolean):ReturnType<typeof summarizeWorkoutStructure>
