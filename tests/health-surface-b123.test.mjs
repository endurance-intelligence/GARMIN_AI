import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('one owner for each editing surface',()=>{
 const health=read('src/pages/HealthPage.tsx'),settings=read('src/pages/SettingsPage.tsx'),calendar=read('src/pages/CalendarPage.tsx')
 assert.doesNotMatch(health,/CoachUnitOverride|CoachRecoverySummary|HealthProfileCard/)
 assert.match(calendar,/<CoachUnitOverride/)
 assert.match(settings,/<HealthProfileCard active=\{active\}/)
 assert.match(health,/preferences&&\(!preferences.adultConfirmed\|\|preferences.heightCm===null\)/)
 assert.match(health,/<ManualCycleCard active=\{active\} promptOnly/)
 const cycle=read('src/components/ManualCycleCard.tsx')
 assert.match(cycle,/VITE_GARMIN_INSTANCE==='secondary'/)
 assert.match(cycle,/!active\|\|!eligible/)
 assert.match(cycle,/promptOnly&&!data\)return null/)
 const readOnly=cycle.match(/if\(promptOnly&&data\?\.enabled\)return ([^\n]+)/)?.[1]
 assert.ok(readOnly,'enabled Health cycle context has an explicit early read-only return')
 assert.match(readOnly,/<CycleSummary data=\{data\}\/>/)
 assert.match(readOnly,/onClick=\{onHealth\}/)
 assert.doesNotMatch(readOnly,/<(?:input|fieldset|form)\b|\bsave\(|\bsetDeleting\(|\brequestCycle\(/)
 assert.match(health,/promptOnly onHealth=\{\(\)=>onGo\('settings'\)\}/)
})
test('design contract and weight icon are checked in',()=>{
 const doc=read('docs/DESIGN_SYSTEM.md')
 assert.match(doc,/KETTLEBELL · ORIGINAL COMIC GUIDE/)
 assert.match(doc,/840×1050/)
 assert.match(doc,/tatsächlich gerenderte Screenshots/)
 assert.match(read('AGENTS.md'),/docs\/DESIGN_SYSTEM.md/)
 assert.match(read('src/pages/CoachPage.tsx'),/<Icon name="scale"\/> Gewicht/)
 assert.doesNotMatch(read('src/pages/CoachPage.tsx'),/className="co-plus"/)
})
