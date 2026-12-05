export function archiveDeadline<T>(task:(signal:AbortSignal)=>Promise<T>,ms?:number):Promise<T>
export function runReviewedArchiveSave<T extends {saved:boolean;id:string}>(input:{phase:(value:string)=>void;original?:(signal:AbortSignal)=>Promise<unknown>;save:()=>Promise<T>}):Promise<T>
export function refreshAfterArchiveSave(refresh:()=>Promise<boolean>):Promise<boolean>
