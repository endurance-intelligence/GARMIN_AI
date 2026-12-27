import type {Page} from '../navigation'
export type CalendarView='week'|'month'
export type TrainingView='session'|'history'|'development'
export type HistoryFocus={mode:'month'|'weeks'|'year'|'block';month?:string;week?:string;year?:number;start?:string;end?:string;compare?:boolean}
export type CalendarLocation={date:string;view:CalendarView;month?:string;coach?:boolean}
export type RaceLocation={goalId?:string;goalKey?:string;weather?:boolean}
export type LibraryLocation={tab?:'strength'|'running';date?:string}
export type GoalsView='events'|'roadmap'
export type SessionSection='overview'|'comparison'|'route'|'evidence'
export type DevelopmentView='volume'|'performance'|'learning'
export type CoachView='today'|'morning'|'week'
export type HealthView='overview'|'measurements'|'trends'|'patterns'|'weight'
export type SettingsSection='health'|'training'|'equipment'|'connections'|'account'
export type WorkspaceRoute={page:'goals';view?:GoalsView}|{page:'home';view?:CoachView}|{page:'health';view?:HealthView}|{page:'settings';section?:SettingsSection}|({page:'calendar'}&Partial<CalendarLocation>)|({page:'race'}&RaceLocation)|({page:'strength'}&LibraryLocation)|{page:'training';view?:TrainingView;activityId?:string;history?:HistoryFocus;development?:DevelopmentView;sessionSection?:SessionSection}|{page:Exclude<Page,'calendar'|'race'|'strength'|'training'|'home'|'health'|'settings'|'goals'>}
export type WorkspaceEntry={route:WorkspaceRoute;backPage:Page|null}
export function workspaceDate(v:unknown):v is string
export function normalizeWorkspaceRoute(v:unknown):WorkspaceRoute|null
export function homeRoute():{page:'home'}
export function verifiedWorkspaceScope(storage:Pick<Storage,'getItem'|'setItem'>,project:string,owner:string,makeScope:()=>string):string
export function invalidateWorkspaceScope(storage:Pick<Storage,'removeItem'>,history:Pick<History,'state'|'replaceState'>):void
export function readWorkspaceState(state:unknown,scope:string):WorkspaceEntry|null
export function workspaceState(scope:string,route:WorkspaceRoute,backPage?:Page|null,base?:unknown):Record<string,unknown>
export function sameWorkspaceRoute(a:WorkspaceRoute,b:WorkspaceRoute):boolean
