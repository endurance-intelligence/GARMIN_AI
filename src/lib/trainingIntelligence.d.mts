export type TrainingIntelligence={
 weeks:Array<{start:string;end:string;partial:boolean;km:number|null;count:number|null;dominant:{name:string;date:string;km:number;share:number}|null;jump:{baseline:number;change:number;flag:boolean}|null}>;
 knownWeeks:number;consistent:number;longest:number;trend:{earlier:number;recent:number;change:number}|null;fall:boolean;last7:number|null;last28:number|null;ratio:number|null;longRunShare:number|null;shareWeeks:number;
 performance:{value:{low:number;high:number;early:number;late:number;change:number;earlyCount:number;lateCount:number}|null;exclusions:Array<{name:string;date:string;reason:string}>;reason:string|null};
 finding:{title:string;detail:string;evidence:Array<{value:string;label:string}>}|null
}
export function trainingIntelligence(input:{today:string;boards:unknown[];raceDates?:string[]}):TrainingIntelligence|null
export function snapshotTrainingIntelligence(snapshot:unknown,today:string):TrainingIntelligence|null
export function volumeJump(current:number|null,previous:Array<number|null>):{baseline:number;change:number;flag:boolean}|null
export function intelligenceQuestions(view:TrainingIntelligence|null):Array<{id:'intelligenceVolume'|'intelligenceConsistency'|'intelligencePace'|'intelligenceLoad';label:string;title:string;body:string[];details:string[]}>
