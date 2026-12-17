import type {RacePassagePlan} from './raceExecution.mjs'
export type NutrientKey='carbsG'|'sodiumMg'|'caffeineMg'|'fluidMl'
export type Nutrients=Record<NutrientKey,number|null>
export type FuelProduct=Nutrients&{id:string;name:string;unit:string;kind:'gel'|'drink'|'food'|'other'}
export type OwnedFuelProduct=FuelProduct&{stock:number;priority:1|2|3}
export type PortionDraft={id:string;passageId:string;productId:string;quantity:number;confirmed:boolean;reserveConfirmed:boolean}
export type PlannedPortion=PortionDraft&{product:OwnedFuelProduct;nutrients:Nutrients;minute:number;planOnly:true}
export type PortionTotals=Record<NutrientKey,{known:number;complete:boolean}>
export type PortionPlan={status:'ready'|'partial'|'invalid';reason?:string;issues?:{id:string;reason:string}[];
 rows:PlannedPortion[];totals:PortionTotals|null;aidEvents:{passageId:string;portionId:string;minute:number;carbsG:number;planOnly:true}[];
 stock:{id:string;planned:number;available:number;remaining:number;toBuy:number}[];caffeineRemaining:number;planOnly:true}
export type ActualPortion={id:string;product:FuelProduct;quantity:number;tolerance:'unknown'|'good'|'watch'|'bad';note:string}
export function portionNutrients(product:FuelProduct,quantity:number):Nutrients|null
export function summarizePortions(rows:{product:FuelProduct;quantity:number}[]):PortionTotals|null
export function buildPassageFuelPlan(input:{products?:OwnedFuelProduct[];portions?:PortionDraft[];passagePlan?:RacePassagePlan|null;allowCaffeine?:boolean;caffeineStartMinute?:number;caffeineMaxMg?:number}):PortionPlan
export function summarizeActualFuel(entries:ActualPortion[]):{status:'invalid'|'empty'|'recorded';totals:PortionTotals|null;rows:(ActualPortion&{nutrients:Nutrients})[];actualOnly?:true;toleranceEvidence?:{productId:string;tolerance:ActualPortion['tolerance'];note:string}[]}

export function inventoryFuelProducts(inventory: any[],catalog: any[]):OwnedFuelProduct[]
export function fuelProductSnapshot(product:FuelProduct):FuelProduct|null
export function validActualFuelRequest(body:unknown):boolean
export function actualFuelFingerprint(entries:ActualPortion[]):string|null
export function actualFuelTargetDelta(entries:ActualPortion[],targetCarbsG:number|null):number|null
