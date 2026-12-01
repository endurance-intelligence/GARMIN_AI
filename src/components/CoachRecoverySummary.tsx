import {CoachAvatar} from './CoachAvatar'
import type {RecoveryAdvice} from '../lib/coachRecoveryAdvice.mjs'
import '../styles/coach-glance.css'
export function CoachRecoverySummary({guidance,narrative,onDetails}:{guidance:RecoveryAdvice;narrative?:string;onDetails?:()=>void}){
 return <div className="co-recovery-insight" aria-label="Gemeinsame Coach-Einschätzung">
  <CoachAvatar health mood={guidance.level==='pause'||guidance.level==='caution'?'focused':guidance.level==='balanced'?'friendly':'supportive'}/>
  <div className="co-recovery-coach-copy">
   <span className="co-eyebrow">DEIN COACH · GESUNDHEIT</span>
   <div className={'co-recovery-reading co-recovery-guidance '+guidance.level}>
    <strong>{guidance.title}</strong><p className="co-recovery-lead">{guidance.advice}</p>
    <div className="co-recovery-next"><span className="co-eyebrow">DEIN NÄCHSTER SCHRITT</span><p>{guidance.tip}</p></div>
    <details className="co-recovery-why"><summary>Was deine Werte sagen · Tagesplan</summary>{narrative&&<p>{narrative}</p>}<p className="co-recovery-plan">{guidance.planText}</p>{guidance.evidence&&<p>{guidance.evidence}</p>}</details>
    {onDetails&&<button type="button" className="secondary" onClick={onDetails}>Zum Coach</button>}
   </div>
  </div>
 </div>
}
