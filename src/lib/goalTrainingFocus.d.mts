export type GoalRouteEvidence={raceName:string;raceDate:string;ascentM:number}
export type GoalProfile={kind:'short'|'half'|'marathon'|'ultra'|'maintenance'|'unknown';label:string;km:number|null;ascentM:number|null;ascentPerKm:number|null;hills:boolean;daysUntil:number|null;preparationDays?:number;name:string|null;requirements:string[];terrainNote:string}
export type ComplementaryLoadProfile='kettlebell'|'stability'|'strength'|'mobility'|'football'|'rowing'|'cycling'|'running'|'hiking'|'other'
export type ComplementaryLoadEvidence={profile:ComplementaryLoadProfile;loadFamily:'muscular'|'mobility'|'aerobic';intensity:'recovery'|'light'|'moderate'|'high'|'unknown';rpe:number|null;qualityCaution:boolean;blocksQuality:boolean;label:string;description:string}
export type CrossTrainingRow={date:string;kind:string;minutes:number;rpe:number|null;source:string;activityName?:string;exerciseIds?:string[]}&ComplementaryLoadEvidence
export type GoalSupplementSuggestion={date:string;kind:'strength'|'rowing'|'cycling'|'treadmill-run'|'treadmill-hike';title:string;minutes:number;intensity:string;reason:string;mode:'existing-slot'|'alternative';segments?:import('./treadmillTraining.mjs').TreadmillSegment[];note?:string}
export type GoalSupplement={suggestion:GoalSupplementSuggestion|null;evidence:{complete:boolean;strengthDays:number|null;mobilityDays:number|null;kettlebellDays:number|null;stabilityDays:number|null;rowingDays:number|null;cyclingDays:number|null;footballDays:number|null;minutes:number|null;recentHard:boolean;rows:CrossTrainingRow[]};reason:string}
export function exactGoalRoute(goal:unknown,records:unknown):GoalRouteEvidence|null
export function buildGoalProfile(input:{today:string;goal?:unknown;route?:GoalRouteEvidence|null}):GoalProfile
export function goalPhaseFocus(profile:GoalProfile,phase:string,options?:{deload?:boolean;hasBase?:boolean}):{title:string;focus:string;complement:string}
export function complementarySessionLoad(row:{kind?:string;sport_type?:string;exerciseIds?:unknown[];exercise_ids?:unknown[];activityName?:string;activity_name?:string;minutes?:number;rpe?:number|null;rpeRaw?:number|null;rpe_raw?:number|null}):ComplementaryLoadEvidence
export function crossTrainingEvidence(input:{today:string;boards?:unknown}):GoalSupplement['evidence']
export function buildGoalSupplement(input:{today:string;profile:GoalProfile;days:unknown[];boards?:unknown;protectedPhase?:boolean;qualityDay?:string|null;equipment?:unknown;candidateDate?:string}):GoalSupplement
export function buildDailyTrainingAlternatives(input:Parameters<typeof buildGoalSupplement>[0]&{athleteProfile?:import('./athleteProfile.mjs').PlanningAthleteProfile|null}):GoalSupplementSuggestion[]
export function trainingAlternativeForDate(plan:import('./coachSevenDay.mjs').SevenDayPlan|null|undefined,date:string):GoalSupplementSuggestion|null
export function recentCrossSportLoad(input:{today:string;evidence:unknown}):({date:string;until:string;kind:string}&ComplementaryLoadEvidence)|null
