import {AssessmentMark} from './AssessmentMark'
import {recoveryAssessmentTone} from '../lib/workspaceAssessment.mjs'
import type {RecoveryAdvice} from '../lib/coachRecoveryAdvice.mjs'
import '../styles/coach-glance.css'
export function CoachRecoverySummary({guidance,narrative,onDetails,compact=false}:{guidance:RecoveryAdvice;narrative?:string;onDetails?:()=>void;compact?:boolean}){
 if(compact)return <div className="health-recovery-evidence" aria-label="Gemeinsame Coach-Einschätzung">
  <AssessmentMark tone={recoveryAssessmentTone(guidance.level)} label={guidance.title}/>
  <details><summary>Grundlage der Einschätzung</summary><p>{guidance.advice}</p><p>{guidance.planText}</p>{guidance.evidence&&<p>{guidance.evidence}</p>}</details>
  {onDetails&&<button type="button" className="secondary" onClick={onDetails}>Zum Morgencheck</button>}
 </div>
 return <div className="co-recovery-insight" aria-label="Gemeinsame Coach-Einschätzung">
  <div className="co-recovery-coach-copy">
   <AssessmentMark tone={recoveryAssessmentTone(guidance.level)} label={guidance.title}/>
   <div className={'co-recovery-reading co-recovery-guidance '+guidance.level}>
    <p className="co-recovery-lead">{guidance.advice}</p>
    <div className="co-recovery-next"><span className="co-eyebrow">DEIN NÄCHSTER SCHRITT</span><p>{guidance.tip}</p></div>
    <details className="co-recovery-why"><summary>Was deine Werte sagen · Tagesplan</summary>{narrative&&<p>{narrative}</p>}<p className="co-recovery-plan">{guidance.planText}</p>{guidance.evidence&&<p>{guidance.evidence}</p>}</details>
    {onDetails&&<button type="button" className="secondary" onClick={onDetails}>Zum Coach</button>}
   </div>
  </div>
 </div>
}
