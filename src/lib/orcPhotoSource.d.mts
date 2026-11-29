import type {TrainerWorkout} from './workoutLibrary'
import type {OrcSourceEntry} from './orcZip.mjs'
type Input={id:string;workout:TrainerWorkout;photo:Blob;expectedHash:string;shareWithBoth?:boolean}
type Payload={action:'orc_import';entry:OrcSourceEntry;image:string}
export function prepareOrcPhotoSource(input:Input):Promise<Payload>
export function saveOrcPhotoSource(input:Input,send:(payload:Payload)=>Promise<{saved:boolean;id:string}>):Promise<{saved:boolean;id:string}>
