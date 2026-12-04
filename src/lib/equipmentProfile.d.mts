export type EquipmentId='bodyweight'|'kettlebell'|'rowing'|'treadmill'|'bike'|'trainer'
export type KettlebellExperience='beginner'|'familiar'|'experienced'
export type EquipmentProfile={
 available:EquipmentId[];
 treadmillMaxInclinePct:number|null;
 kettlebellWeightsKg:number[];
 kettlebellCount:number;
 kettlebellExperience:KettlebellExperience|null;
 kettlebellSwingConfirmed:boolean
}
export const EQUIPMENT_OPTIONS:Array<{id:EquipmentId;label:string;description:string}>
export const KETTLEBELL_EXPERIENCE_OPTIONS:Array<{id:KettlebellExperience;label:string;description:string}>
export function normalizeEquipmentProfile(value:unknown):EquipmentProfile|null
export function hasEquipment(profile:unknown,kind:EquipmentId|'cycling'):boolean
export function hasConfirmedKettlebell(profile:unknown):boolean
