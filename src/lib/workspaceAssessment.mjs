/** UI-only presentation of existing evidence, never a new score or training gate. */
export function sessionAssessmentTone(context,comparison){
 if(!context)return 'neutral'
 if(context.mode==='positive')return 'positive'
 // A verified purpose-specific deviation is distinct from general caution.
 // An overriding recovery guard remains caution, not a grade of the run.
 if(context.mode==='caution')return context.purpose?.mode==='caution'&&context.verdict===context.purpose.verdict?'negative':'caution'
 if(context.mode==='review'&&context.modeLabel==='Mit Einschränkung')return 'caution'
 if(context.mode==='review'&&context.purpose?.kind==='intervals'&&comparison?.status==='plausible'){
  const pauses=comparison.ordered?.status==='plausible'?comparison.ordered.rows.filter(row=>['jog','drink','set','float','standing','unknown-pause'].includes(row.role)):[]
  if(comparison.fast+comparison.slow>0||pauses.some(row=>['fast','slow'].includes(row.status)||['shorter','longer'].includes(row.timeStatus)))return 'caution'
 }
 return 'neutral'
}
export function dailyAssessmentTone(day){
 if(!day)return 'neutral'
 if(day.kind==='illness'||day.selectedGroup?.advice==='skip')return 'negative'
 if(day.qualityBlocked||day.kind==='return_easy'||day.taperIntent?.conditional||day.complementaryLoad?.qualityCaution||['easy','review'].includes(day.selectedGroup?.advice))return 'caution'
 // A plan, an accepted decision or a merely recorded completion is not
 // evidence that its execution was good.
 return 'neutral'
}
export function recoveryAssessmentTone(level){
 return level==='pause'?'negative':['caution','rest'].includes(level)?'caution':'neutral'
}
