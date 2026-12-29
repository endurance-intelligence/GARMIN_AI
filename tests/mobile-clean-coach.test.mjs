import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('Coach uses focused daily hero and real recovery glance',()=>{
 const c=read('src/pages/CoachPage.tsx')
 assert.match(c,/<WorkspaceHeader title="Dein Coach"/)
 assert.match(c,/<CoachDailyBrief brief=\{dailyBrief\}/)
 assert.match(c,/<CoachGlance active=\{active\}/)
 assert.match(c,/<CoachTodayWeather active=\{active\} snapshot=/)
 assert.match(read('src/components/CoachGlance.tsx'),/<details className="co-recovery-details">/)
 assert.doesNotMatch(c,/<details className="co-extra co-demo"/)
 assert.doesNotMatch(c,/<CoachSevenDay/)
 assert.match(read('src/pages/CalendarPage.tsx'),/<CoachSevenDay key=/)
 assert.doesNotMatch(c,/<LiveRecovery active=/)
 assert.ok(c.indexOf('<CoachGlance')<c.indexOf('<AskCoachCard'))
 assert.doesNotMatch(c,/<CoachEvidenceSummary/)
 assert.match(read('src/components/TrainingDevelopment.tsx'),/<CoachEvidenceSummary/)
})

test('weight is one quick sheet with direct swipe wheels and verified save',()=>{
 const c=read('src/pages/CoachPage.tsx')
 const picker=read('src/components/WeightWheelPicker.tsx')
 const sync=read('src/components/SyncCenter.tsx')
 assert.match(c,/className="co-weight-action"/)
 assert.match(c,/aria-haspopup="dialog"/)
 assert.match(c,/role="dialog" aria-modal="true"/)
 assert.match(c,/mode="weight" inlineWheel onSaved=/)
 assert.match(picker,/if\(inline\)return <div className="weight-inline-control"/)
 assert.match(picker,/<WheelColumn label="Kilogramm"/)
 assert.match(picker,/<WheelColumn label="Zehntel"/)
 assert.match(sync,/session,'POST',\{date,kg\}/)
 assert.match(sync,/onSaved\?\.\(kg,intervalsStatus,deliveryAttemptFailed\)/)
 assert.match(sync,/Keine automatische Garmin-Connect-Gewichtsübertragung/)
})

test('old simulated Coach prototype is retired and replaced by live decision panels',()=>{
 const c=read('src/pages/CoachPage.tsx')
 assert.doesNotMatch(c,/Coach-Prototyp ansehen · Demo/)
 assert.doesNotMatch(c,/DEMO · keine Änderung am Trainingsplan/)
 assert.match(read('src/components/CoachSevenDay.tsx'),/<CoachDecisionLive/)
 assert.match(read('src/components/CoachDecisionLive.tsx'),/ECHTE DATEN/)
})

test('overview is backed by existing authenticated Garmin services',()=>{
 const c=read('src/components/CoachGlance.tsx')
 for(const endpoint of ['garmin-weekly-options','garmin-training-plan','read-garmin-health']){
  assert.ok(c.includes(endpoint),endpoint)
 }
 assert.match(c,/garminSupabase.auth.getSession\(\)/)
 assert.match(c,/authorization:'Bearer '\+token/)
 assert.match(c,/cache:'no-store'/)
 assert.match(c,/Heute trainingsfrei · bewusst ausgelassen/)
 assert.doesNotMatch(c,/Heute noch offen/)
 assert.match(c,/Trainingskalender nicht vollständig erreichbar/)
 assert.match(c,/get\('garmin-coach-context',token\)/)
 assert.doesNotMatch(c,/service_role|SUPABASE_SECRET|scheduleWorkout\(/)
})

test('glance CSS stays responsive and sheet has iOS safe-area bottom padding',()=>{
 const css=read('src/styles/coach-glance.css')
 assert.match(css,/\.co-trend-grid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/)
 assert.match(css,/@media\(max-width:760px\)/)
 assert.match(css,/safe-area-inset-bottom/)
 assert.match(css,/\.weight-inline-control/)
 const w=read('src/styles/weather-panel.css')
 assert.match(w,/\.wx-brief-line/)
 assert.match(read('src/components/WeatherPanel.tsx'),/if\(compact&&mode==='training'\)/)
})

test('all current project views keep owner gate and race weather untouched',()=>{
 const app=read('src/App.tsx')
 assert.match(app,/<OnlineAccessGate>/)
 const race=read('src/pages/RacePage.tsx')
 assert.match(race,/<RaceForecastCompact active=\{active\}/)
})


test('weight quick dialog is centered on desktop, iPhone and iPad and scrolls in short viewports',()=>{
 const css=read('src/styles/coach-glance.css')
 const modal=css.match(/\.co-dialog-backdrop\{([^}]+)\}/)?.[1]||''
 assert.match(modal,/position:fixed;inset:0/)
 assert.match(modal,/align-items:center;justify-content:center/)
 assert.doesNotMatch(modal,/align-items:flex-end/)
 assert.match(modal,/safe-area-inset-top/)
 assert.match(modal,/safe-area-inset-bottom/)
 assert.match(css,/\.co-dialog\{width:min\(100%,440px\);max-height:min\(90dvh,calc\(100dvh - 24px/)
 assert.match(css,/overflow-y:auto;overscroll-behavior:contain/)
 assert.match(css,/@media\(max-width:760px\)\{[\s\S]*?\.co-dialog\{border-radius:22px;max-height:min\(90dvh/)
 assert.doesNotMatch(css,/\.co-dialog\{border-radius:22px 22px 13px 13px/)
 const page=read('src/pages/CoachPage.tsx')
 assert.match(page,/createPortal\(<div className="co-dialog-backdrop"/)
 assert.match(page,/role="dialog" aria-modal="true"/)
})
