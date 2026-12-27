import test from 'node:test'
import assert from 'node:assert/strict'
import {sessionAssessmentTone,dailyAssessmentTone,recoveryAssessmentTone} from '../src/lib/workspaceAssessment.mjs'
import {normalizeWorkspaceRoute} from '../src/lib/workspaceRoute.mjs'
test('assessment uses existing evidence and never grades missing or merely planned training',()=>{
 const purpose={mode:'caution',verdict:'Ziel verfehlt'}
 assert.equal(sessionAssessmentTone({mode:'positive'}),'positive')
 assert.equal(sessionAssessmentTone({mode:'caution',verdict:'Ziel verfehlt',purpose}),'negative')
 assert.equal(sessionAssessmentTone({mode:'caution',verdict:'Erholung schützen',purpose}),'caution')
 assert.equal(sessionAssessmentTone({mode:'review',modeLabel:'Bewertung offen'}),'neutral')
 assert.equal(sessionAssessmentTone({mode:'review',modeLabel:'Mit Einschränkung'}),'caution')
 assert.equal(sessionAssessmentTone(null),'neutral')
 const intervalReview={mode:'review',modeLabel:'Ausführung einordnen',purpose:{kind:'intervals'}}
 assert.equal(sessionAssessmentTone(intervalReview,{status:'plausible',fast:0,slow:0,ordered:{status:'plausible',rows:[{role:'drink',timeStatus:'longer'}]}}),'caution')
 assert.equal(sessionAssessmentTone(intervalReview,{status:'unavailable',partial:{}}),'neutral')
 assert.equal(dailyAssessmentTone({kind:'completed'}),'neutral')
 assert.equal(dailyAssessmentTone({kind:'blocked'}),'neutral')
 assert.equal(dailyAssessmentTone({kind:'chosen',selectedGroup:{advice:'skip'}}),'negative')
 assert.equal(dailyAssessmentTone({kind:'illness'}),'negative')
 assert.equal(dailyAssessmentTone({kind:'recovery'}),'neutral')
 assert.equal(dailyAssessmentTone({kind:'recovery',qualityBlocked:true}),'caution')
 assert.equal(recoveryAssessmentTone('rest'),'caution')
 assert.equal(recoveryAssessmentTone('pause'),'negative')
})
test('section routes are allowlisted and preserve owner-scoped navigation',()=>{
 for(const r of [{page:'home',view:'morning'},{page:'home',view:'week'},{page:'health',view:'weight'},{page:'settings',section:'connections'},{page:'goals',view:'roadmap'},{page:'training',view:'development',development:'learning'},{page:'training',view:'session',sessionSection:'comparison'}])assert.deepEqual(normalizeWorkspaceRoute(r),r)
 for(const r of [{page:'home',view:'bad'},{page:'health',view:'invalid'},{page:'settings',section:'password'},{page:'settings',section:'account',owner:'private'},{page:'goals',view:'private'},{page:'training',view:'session',development:'learning'},{page:'training',view:'history',sessionSection:'route'}])assert.equal(normalizeWorkspaceRoute(r),null)
})
