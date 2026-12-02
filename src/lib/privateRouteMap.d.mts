export type RoutePoint=[number,number]
export type RouteMapModel={width:number;height:number;zoom:number;tiles:{z:number;x:number;y:number;left:number;top:number}[];lines:RoutePoint[][];start:RoutePoint;finish:RoutePoint}
export function routeMapModel(paths:unknown):RouteMapModel|null
