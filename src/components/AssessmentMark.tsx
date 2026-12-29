import type {AssessmentTone} from '../lib/workspaceAssessment.mjs'
import {Icon} from './Icon'
const defaultLabels:Record<AssessmentTone,string>={positive:'Positiv',caution:'Auffälligkeit',negative:'Abweichung / Warnung',neutral:'Noch keine eindeutige Bewertung'}
const icons:Record<AssessmentTone,string>={positive:'check-circle',caution:'alert-triangle',negative:'x-circle',neutral:'info'}
export function AssessmentMark({tone,label}:{tone:AssessmentTone;label?:string}){
 return <span className={'assessment-mark assessment-'+tone} data-assessment-tone={tone}><Icon name={icons[tone]}/><span>{label||defaultLabels[tone]}</span></span>
}
