import type {RaceFuelRoadmap} from './raceFuelRoadmap.mjs'
import type {EventMenu} from './raceEventMenu.mjs'
import type {DetailedRacePassage} from './racePassageDetails.mjs'
import type {RacePassagePlan} from './raceExecution.mjs'
export type CrewBackup={
 status:'ready'|'partial'|'missing';text:string;roundCount:number;
 warnings:string[]
}
export declare function buildRaceCrewBackup(input:{
 raceName?:string;raceDate?:string;startTime?:string;
 roadmap?:RaceFuelRoadmap|null;eventMenu?:EventMenu|null;
 gelScheduleReady?:boolean;aidScheduleReady?:boolean;planSaved?:boolean;
 courseMode?:string;strategySaved?:boolean;passages?:DetailedRacePassage[];
 passagePlan?:RacePassagePlan|null;raceStart?:string|null;
 manualPortions?:import('./racePortions.mjs').PlannedPortion[];manualIssues?:boolean
}):CrewBackup
