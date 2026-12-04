export const KETTLEBELL_COMPLETION_IDS=Object.freeze([
 'goblet-squat','kettlebell-deadlift','kettlebell-swing','single-leg-romanian-deadlift',
 'suitcase-carry','kettlebell-reverse-lunge','kettlebell-split-squat',
 'kettlebell-single-arm-row','kettlebell-halo','half-kneeling-press','kettlebell-around-the-world'
])
const kb=new Set(KETTLEBELL_COMPLETION_IDS)
export const isKettlebellCompletionExercise=id=>kb.has(String(id||''))
export function completionPerformanceSummary(rows=[]){
 const clean=(Array.isArray(rows)?rows:[]).filter(x=>x&&isKettlebellCompletionExercise(x.exerciseId)&&Number.isFinite(Number(x.weightKg)))
 if(!clean.length)return ''
 const weights=[...new Set(clean.map(x=>Number(x.weightKg)))].sort((a,b)=>a-b)
 const kg=weights.map(x=>String(x).replace('.',',')).join(' / ')+' kg'
 return clean.length+' Übung'+(clean.length===1?'':'en')+' · '+kg
}
