import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('iPad compact 761–1024px uses bottom touch nav, not cramped desktop sidebar',()=>{
  const css=read('src/styles/mobile-ux-v084.css')
  assert.match(css,/@media\s*\(min-width:761px\)\s*and\s*\(max-width:1024px\)/)
  assert.match(css,/\.sidebar\s*\{display:none\}/)
  assert.match(css,/\.footmobile\s*\{[^}]*display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/s)
  assert.match(css,/min-height:calc\(75px \+ env\(safe-area-inset-bottom\)\)/)
  assert.match(css,/\.main\s*\{[^}]*calc\(116px \+ env\(safe-area-inset-bottom\)\)/s)
})

test('real Garmin recovery appears before REAL Coach decision and no fake prototype remains',()=>{
  const coach=read('src/pages/CoachPage.tsx')
  const iRecovery=coach.indexOf('<CoachGlance active={active}')
  const iDecision=coach.indexOf('<AskCoachCard')
  assert.ok(iRecovery>=0&&iRecovery<iDecision)
  assert.match(read('src/components/CoachGlance.tsx'),/MORGENCHECK/)
  assert.match(read('src/components/CoachSevenDay.tsx'),/<CoachDecisionLive/)
  assert.doesNotMatch(coach,/DEMO · keine Änderung am Trainingsplan/)
  const css=read('src/styles/mobile-ux-v084.css')
  assert.match(css,/\.introduction-v3 \.seg\s*\{[^}]*display:inline-flex/s)
})

test('training data source disclaimer does not falsely describe real sessions as demo',()=>{
  const training=read('src/pages/TrainingPage.tsx')
  assert.match(training,/<WorkspaceHeader title="Dein Training"/)
  assert.match(training,/Nur verfügbare Garmin- und Intervals\.icu-Daten\. Keine künstlichen Trainingsnoten,\s*keine vorgetäuschten Analyseergebnisse und keine automatischen Änderungen am Trainingsplan\./)
  assert.match(read('src/components/TrainingDevelopment.tsx'),/presentation="development"/)
  assert.doesNotMatch(training,/demoSessions|BEISPIELANALYSEN|DIE BEISPIELANALYSEN/)
  assert.match(training,/<LiveSessionAnalyst active=\{active&&view==='session'\} focus=\{focus\} onSelection=\{onSelection\} section=\{sessionSection\} onSection=\{onSessionSection\}\/>/)
})

test('equipment cards, charts and recovery data are touch-sized on iPhone',()=>{
  const css=read('src/styles/mobile-ux-v084.css')
  assert.match(css,/\.gcs-visual-list\s*\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(css,/\.gcs-archive summary\s*\{min-height:45px/)
  assert.match(css,/\.lsa-picker select\s*\{min-width:0;font-size:16px;min-height:49px\}/)
  assert.match(css,/\.ri-metric-grid\s*\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(css,/@media \(max-width:390px\)/)
})

test('settings navigation opens only the chosen real section',()=>{
  const settings=read('src/pages/SettingsPage.tsx')
  for(const id of ['settings-sync','settings-account','settings-zones'])assert.ok(settings.includes('id="'+id+'"'))
  assert.match(settings,/<WorkspaceSections label="Einstellungsbereich"/)
  assert.doesNotMatch(settings,/scrollIntoView/)
  assert.match(settings,/<SyncCenter active=\{active\} mode="status"\/>/)
  assert.match(settings,/<GarminAuthSettings\/>/)
  assert.match(settings,/<HeartRateZonesSettings active=\{active\}\/>/)
})
test('layout-only release preserves owner gate, weight writes and all private services',()=>{
  const app=read('src/App.tsx')
  assert.match(app,/import '.\/styles\/mobile-first.css'/)
  assert.match(app,/import '.\/styles\/mobile-ux-v084.css'/)
  assert.match(app,/<OnlineAccessGate>/)
  assert.match(app,/aria-current=\{navActive\(page,item.id\)\?'page':undefined\}/)
  const css=read('src/styles/mobile-ux-v084.css')
  assert.doesNotMatch(css,/service_role|oauth_token|Authorization\s*:/i)
  const sync=read('src/components/SyncCenter.tsx')
  assert.match(sync,/session,'POST',\{date,kg\}/)
  assert.match(sync,/Garmin Connect nicht bestätigt/)
})
