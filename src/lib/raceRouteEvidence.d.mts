import type {Point} from './gpxRaceRoute.mjs'
export type RouteStatus='loading'|'error'|'ready'|'invalid'|'komoot_only'|'link_only'|'missing'
export type RouteEvidence={status:RouteStatus;points:Point[]|null}
export function validRaceTrack(raw:unknown):Point[]|null
export function raceRouteEvidence(loaded:{route?:{coordinates?:unknown}|null;routeUrl?:string|null}|null,error?:string):RouteEvidence
export function raceRouteNotice(status:RouteStatus):string|null
