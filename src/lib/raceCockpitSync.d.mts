import type {RaceCheckpoint} from './raceExecution.mjs'
import type {RaceMarks} from './raceDayCockpit.mjs'
import type {FuelMarks} from './raceFuelLog.mjs'
export type CockpitScope={project:string;owner:string;raceDate:string;raceName:string}
export type CockpitSnapshot={version:1;raceDate:string;raceName:string;planSignature:string;total:number;startTime:string;marks:RaceMarks;runnerCompleted:number;runnerTapAt:number|null;fuelMarks:FuelMarks}
export type CockpitEnvelope={version:2;scope:CockpitScope;revision:string|null;pending:boolean;snapshot:CockpitSnapshot}
export type CockpitRemote={revision:string|null;snapshot:CockpitSnapshot|null}
export function cockpitPlanSignature(checkpoints:RaceCheckpoint[]):string|null
export function validCockpitScope(scope:unknown):boolean
export function cockpitLocalKey(scope:CockpitScope):string|null
export function validCockpitSnapshot(s:unknown,scope?:{raceDate:string;raceName:string},signature?:string):s is CockpitSnapshot
export function cockpitFingerprint(s:unknown):string|null
export function validCockpitEnvelope(value:unknown,scope:CockpitScope,signature:string):value is CockpitEnvelope
export function validCockpitRemote(remote:unknown,scope:{raceDate:string;raceName:string}):remote is CockpitRemote
export function decideCockpitSync(local:CockpitEnvelope|null,remote:CockpitRemote,scope:CockpitScope,signature:string):{action:'adopt'|'empty'|'keep'|'push'|'conflict'|'invalid';reason?:string}
export function validCockpitRequest(input:unknown):boolean
