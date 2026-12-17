import type {RacePassage} from './raceExecution.mjs'
type Metadata={direction:string;source:string;availability:'unknown'|'confirmed'|'unavailable';opensAt:string;closesAt:string;water:string;food:string;logistics:string}
export type DetailedRacePassage=RacePassage&Metadata
export type RacePassageDraft=Omit<DetailedRacePassage,'distanceKm'|'pauseMinutes'>&{distanceKm:string;pauseMinutes:string}
export function blankRacePassage(id:string):RacePassageDraft
export function parseRacePassageDrafts(drafts:unknown,distanceKm:number):{ok:true;passages:DetailedRacePassage[]}|{ok:false;reason:string;passages:[]}
export function racePassageDrafts(value:unknown,distanceKm:number):RacePassageDraft[]
export function passageOpeningStatus(passage:DetailedRacePassage,raceStart:string|null,arrivalMinutes:number,departureMinutes:number):'unknown'|'unavailable'|'within-window'|'outside-window'
