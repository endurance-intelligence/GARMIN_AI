import {summarizeWorkoutStructure,workoutStepRole} from './workoutStructure.mjs'
import {isOrcFloatStep} from './orcFloatPace.mjs'
// Preserve the existing ORC-specific float contract in the read-only display.
// A generic "Aktive Pause" outside an ORC source is not proof of a float.
export function summarizeWorkoutDisplayStructure(group,title='',orcSource=false){
 if(!orcSource)return summarizeWorkoutStructure(group,title)
 const steps=(group?.steps||[]).map(step=>{
  const role=workoutStepRole(step)
  return step.pauseRole===undefined&&['jog','recovery-unknown'].includes(role)&&isOrcFloatStep(step)?{...step,pauseRole:'float'}:step
 })
 return summarizeWorkoutStructure({...group,steps},title)
}
