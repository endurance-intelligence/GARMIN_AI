import type {TrainerWorkout} from './workoutLibrary.ts'
import {withNumberedSplitNotes} from './workoutSplitNotes.ts'
import {validateTrainerWorkout} from '../../supabase/functions/_shared/workout-archive-schema.mjs'
import {canonicalJson} from './orcSource.mjs'

// The same sanitization and generated split comments apply to both sides.
// A regenerated split prefix or legacy default endMode is not a new workout.
export function sameTrainerVersion(a:unknown,b:unknown):boolean{
 const normalize=(v:unknown)=>{
  const checked=validateTrainerWorkout(v) as TrainerWorkout|null
  if(!checked)return null
  return validateTrainerWorkout({...checked,groups:checked.groups.map(g=>({...g,steps:withNumberedSplitNotes(g.steps)}))})
 }
 const left=normalize(a),right=normalize(b)
 return !!left&&!!right&&canonicalJson(left)===canonicalJson(right)
}
