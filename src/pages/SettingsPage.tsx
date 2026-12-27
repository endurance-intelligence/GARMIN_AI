import type { Page } from '../navigation'
import { GarminAuthSettings } from '../components/GarminAuthSettings'
import { HeartRateZonesSettings } from '../components/HeartRateZonesSettings'
import { SyncCenter } from '../components/SyncCenter'
import { IntervalsConnection } from '../components/IntervalsConnection'
import {TrainingRhythmSettings} from '../components/TrainingRhythmSettings'
import { HealthProfileCard } from '../components/HealthProfileCard'
import { ManualCycleCard } from '../components/ManualCycleCard'
import { EquipmentProfileSettings } from '../components/EquipmentProfileSettings'

import {WorkspaceHeader,WorkspaceSections} from '../components/WorkspaceSections'
import type {SettingsSection} from '../lib/workspaceRoute.mjs'
const sections=[{id:'health',label:'Gesundheit'},{id:'training',label:'Training'},{id:'equipment',label:'Ausrüstung'},{id:'connections',label:'Verbindungen'},{id:'account',label:'Konto'}] as const
export function SettingsPage({active,section,onSection}:{active:boolean;onGo:(page:Page)=>void;section:SettingsSection;onSection:(s:SettingsSection)=>void}){
 if(!active)return null
 return <section className="page active settings-workspace">
  <WorkspaceHeader title="Einstellungen" actions={<button type="button" className="secondary" onClick={()=>window.dispatchEvent(new Event('garmin-ai-open-onboarding'))}>Persönliches Athletenprofil bearbeiten</button>}/>
  <WorkspaceSections label="Einstellungsbereich" items={sections} value={section} onChange={onSection}/>
  {section==='health'&&<div id="settings-health" className="workspace-panel"><HealthProfileCard active={active}/><ManualCycleCard active={active}/></div>}
  {section==='training'&&<div className="workspace-panel"><div id="settings-rhythm"><TrainingRhythmSettings active={active} onSaved={()=>{}}/></div><div id="settings-zones"><HeartRateZonesSettings active={active}/></div><p className="workspace-note">Der Coach wertet Trainingsdaten aus, ohne bestätigte Einheiten eigenmächtig zu überschreiben. Übertragungen an Intervals.icu erfolgen erst nach deiner Freigabe.</p></div>}
  {section==='equipment'&&<div id="settings-equipment" className="workspace-panel"><EquipmentProfileSettings active={active}/></div>}
  {section==='connections'&&<div id="settings-sync" className="workspace-panel"><SyncCenter active={active} mode="status"/><div id="settings-intervals"><IntervalsConnection active={active}/></div></div>}
  {section==='account'&&<div id="settings-account" className="workspace-panel"><GarminAuthSettings/></div>}
 </section>
}
