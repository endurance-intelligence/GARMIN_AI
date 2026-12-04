import {garminSupabase,garminSupabaseUrl,garminPublishableKey} from './garminSupabase'
import {normalizeEquipmentProfile} from './equipmentProfile.mjs'
import type {EquipmentProfile} from './equipmentProfile.mjs'

async function request(profile?:EquipmentProfile,signal?:AbortSignal):Promise<EquipmentProfile|null>{
 if(!garminSupabase)throw Error('Bitte zuerst anmelden.')
 const {data:{session}}=await garminSupabase.auth.getSession()
 if(!session)throw Error('Bitte zuerst anmelden.')
 const response=await fetch(garminSupabaseUrl+'/functions/v1/garmin-equipment-profile',{
  signal,cache:'no-store',method:profile?'POST':'GET',
  headers:{authorization:'Bearer '+session.access_token,apikey:garminPublishableKey,...(profile?{'content-type':'application/json'}:{})},
  ...(profile?{body:JSON.stringify({action:'save',confirm:true,profile})}:{})
 })
 const data=await response.json().catch(()=>({}))
 if(!response.ok)throw Error(data.error||'Ausrüstungsprofil nicht erreichbar.')
 if(profile&&data.saved!==true)throw Error('Speicherung nicht bestätigt.')
 if(data.profile===null)return null
 const value=normalizeEquipmentProfile(data.profile)
 if(!value)throw Error('Ausrüstungsprofil ungültig.')
 return value
}
export const loadEquipmentProfile=(signal?:AbortSignal)=>request(undefined,signal)
export const saveEquipmentProfile=(profile:EquipmentProfile)=>request(profile)
