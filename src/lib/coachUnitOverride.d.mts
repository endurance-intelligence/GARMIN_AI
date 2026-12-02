import type {SevenDayPlan} from './coachSevenDay.mjs'
import type {CoachSnapshot} from './coachSnapshot'
export type UnitChoice='planned'|'reduce'|'pause'
export type UnitOverride={training_date:string;unit_key:string;choice:UnitChoice;updated_at:string}
export type OverrideTarget={date:string;key:string;title:string;reason:string;kind:'plan'|'group'|'proposal'|'rhythm';choice:UnitChoice|null;updatedAt:string|null}
export const UNIT_CHOICES:Record<UnitChoice,string>
export function resolveOverrideTargets(input:{plan:SevenDayPlan|null;snapshot:CoachSnapshot|null;date:string}):OverrideTarget[]
export function overrideChoiceValid(choice:unknown):boolean
