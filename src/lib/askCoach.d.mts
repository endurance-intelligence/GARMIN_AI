import type {SevenDayPlan} from './coachSevenDay.mjs'
export type CoachTopic='today'|'recovery'|'recoveryResponse'|'progress'|'goal'|'week'|'memory'|'symptoms'|'weather'|'lastRun'|'volume'|'load'|'method'|'intelligenceVolume'|'intelligenceConsistency'|'intelligencePace'|'intelligenceLoad'
export type CoachAnswer={title:string;body:string[];details?:string[];source:string;action:'decision'|'progress'|'goals'|'symptoms'|null}
export declare const COACH_QUESTIONS:Array<{id:CoachTopic;label:string}>
export declare function resolveCoachQuestion(raw:unknown):CoachTopic|null
export declare function answerCoachQuestion(input:{topic:CoachTopic|null;today:string;snapshot:unknown;plan:SevenDayPlan|null;weather?:{date:string;text:string}|null;query?:string;previousQuery?:string}):CoachAnswer

export declare function availableCoachQuestions(input:{today:string;snapshot:unknown;plan:SevenDayPlan|null;weather?:{date:string;text:string}|null}):Array<{id:CoachTopic;label:string}>
