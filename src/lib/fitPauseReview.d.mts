export type PauseReviewRole='jog'|'drink'|'standing'|'set-active'|'set-passive'|'float'|'device-stop'|'unknown'
export type PauseReviewScope='lap'|'timer-stop'
export type PauseEvidence={lap:number;scope:PauseReviewScope;fingerprint:string;intensity:string;distanceM:number;timerS:number;elapsedS:number;timerStoppedS:number}
export type PauseReviewRow=PauseEvidence&{note:{role:PauseReviewRole;revision:string;stale:boolean}|null}
export type PauseReviewResponse={status:'ready'|'unavailable';rows:PauseReviewRow[];orphaned:{lap:number;scope:PauseReviewScope;revision:string}[];saved?:boolean;error?:string}
export const pauseReviewRoles:readonly PauseReviewRole[]
export function pauseReviewLabel(role:string):string
export function pauseReviewRoleAllowed(scope:string,role:string):boolean
export function pauseReviewKey(lap:number,scope:string):string
export function fitPauseEvidence(details:unknown):Promise<PauseEvidence[]|null>
export function attachPauseReviews(evidence:PauseEvidence[]|null,stored:unknown[]):PauseReviewResponse
export function validPauseReviewRequest(body:unknown):boolean
