import type {TrainerGroup} from './workoutLibrary'
import type {PurposeReview} from './trainingPurposeAssessment.mjs'
import type {TemplateCoachEvidence} from './workoutTemplateHistory.mjs'
export type OrcPaceAdvice={pace:number|null;dates:string[];reason:string}
export function recommendOrcPace(input:{group:TrainerGroup;anchorIndex:number;today:string;qualityAllowed:boolean;boards:Record<string,unknown>[];plans:Record<string,unknown>[];reviews:PurposeReview[];templateEvidence?:TemplateCoachEvidence[]}):OrcPaceAdvice
