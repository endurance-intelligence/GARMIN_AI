import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {normalizeGapReport,missingMorningFields,healthGapNote} from '../src/lib/healthGap.mjs'
import {buildCoachDailyBrief} from '../src/lib/coachDailyBrief.mjs'
const today='2026-10-27',report={metric_date:today,reason:'not_worn',reported_at:today+'T10:00:00Z'}
const rows=[{metric_date:today,resting_heart_rate:45}]
test('only dated validated reports; no fabricated measurements',()=>{
 assert.deepEqual(normalizeGapReport(report,today),report)
 assert.equal(normalizeGapReport(report,'2026-10-28'),null)
 assert.equal(normalizeGapReport({...report,reason:'__proto__'},today),null)
 assert.equal(normalizeGapReport({...report,reported_at:'invalid'},today),null)
 assert.deepEqual(missingMorningFields(rows,today),['HRV','Schlafdauer','Schlafscore'])
 assert.match(healthGapNote(report,today,rows),/Keine automatische Trainingsfreigabe/)
 assert.match(healthGapNote({...report,reason:'sync_pending'},today,rows),/Datenabgleich läuft weiter/)
 assert.match(healthGapNote({...report,reason:'other'},today,rows),/Datenabgleich läuft weiter/)
 assert.equal(healthGapNote(report,'2026-10-28',rows),'')
 assert.match(healthGapNote(report,today,[{...rows[0],hrv_ms:50,sleep_seconds:25200,sleepDetail:{score:0}}]),/inzwischen vorhanden/)
 assert.deepEqual(rows,[{metric_date:today,resting_heart_rate:45}])
})
test('Coach reason explains without changing existing decision or real warnings',()=>{
 const plan={days:[{date:today,kind:'illness',title:'Pause',reason:'Beschwerden',qualityBlocked:true}],ill:true,recoveryEvidence:{date:today,missingMorning:['hrv_ms','sleep_seconds']}}
 const plain=buildCoachDailyBrief({plan,health:{metrics:rows},today})
 const reported=buildCoachDailyBrief({plan,health:{metrics:rows,gapReport:report},today})
 assert.equal(reported.kind,plain.kind);assert.equal(reported.qualityBlocked,true)
 assert.match(reported.dataNote,/Deine Angabe: Uhr geladen/)
 assert.match(reported.shortReason,/Beschwerden/)
})
test('owner endpoint persists separately with explicit readback',()=>{
 const src=readFileSync(new URL('../supabase/functions/garmin-coach-context/index.ts',import.meta.url),'utf8')
 const action=src.slice(src.indexOf("if(input.action==='set_health_gap_reason')"),src.indexOf("if(input.action==='set_unit_override')"))
 assert.match(action,/date!==today/)
 assert.match(action,/input.confirm!==true/)
 assert.match(action,/user_id:user.id/)
 assert.match(action,/eq\('user_id',user.id\).eq\('metric_date',date\)/)
 assert.match(action,/gapReport:readback.data/)
 assert.doesNotMatch(action,/garmin_daily_metrics|\.rpc\(/)
})
