import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {buildCoachDailyBrief} from '../src/lib/coachDailyBrief.mjs'
import {coachMood} from '../src/lib/coachPersonality.mjs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const today='2026-12-01'
const make=(kind,extra={})=>({today,days:[{date:today,kind,title:'Originaler Trainingsplan',reason:'Konkrete Begründung aus der Planung.',minutes:30,...extra}]})
const brief=plan=>buildCoachDailyBrief({plan,today,health:{metrics:[{metric_date:today}]}})
test('P7 same planned session and reason; distinct clear cross-sport voice',()=>{
 for(const [kind,label] of [['rowing','RUDERN'],['cycling','RADFAHREN'],['walking','WALKING']]){
  const b=brief(make(kind));assert.equal(b.label,label);assert.equal(b.minutes,30)
  assert.equal(b.title,'Originaler Trainingsplan');assert.equal(b.reason,'Konkrete Begründung aus der Planung.')
  assert.ok(b.next.length<85)
 }
})
test('P7 concise presentation preserves illness, group warning, refusal and race protections',()=>{
 const b=brief(make('illness'));assert.match(b.next,/Pause beibehalten/);assert.match(b.next,/nicht trainieren/);assert.equal(coachMood(make('illness')),'firm')
 const group=brief(make('recovery',{selectedGroup:{title:'ORC Track',advice:'skip'}}))
 assert.equal(group.label,'TEILNAHME BESTÄTIGT');assert.match(group.guidance,/rät von der Teilnahme ab/);assert.match(group.next,/keine Trainingsfreigabe/)
 assert.match(brief(make('race')).next,/Keine zusätzliche/)
 assert.match(brief(make('completed')).next,/Nichts nachholen/)
})
test('P7 same original comic component across training, motivation, health and decisions',()=>{
 const avatar=read('src/components/CoachAvatar.tsx')
 for(const role of ['training','motivation','health'])assert.match(avatar,new RegExp(role+':\\{label:'))
 assert.match(avatar,/const mode=health\?'health'/)
 assert.match(avatar,/aria-label=\{'Coach · '\+r.label/)
 assert.match(avatar,/coach\/coach-moods.webp/)
 assert.match(avatar,/data-portrait-cell=\{cell\}/)
 assert.match(avatar,/mode==='health'\?\(mood==='firm'\|\|mood==='reflective'\?8:7\):e.cell/)
 assert.doesNotMatch(avatar,/exerciseComicUrl|data-original-comic/)
 const image=readFileSync(new URL('../public/coach/coach-moods.webp',import.meta.url))
 assert.equal(image.toString('ascii',0,4),'RIFF')
 assert.equal(image.toString('ascii',8,12),'WEBP')
 assert.ok(image.length>9000)
 assert.match(avatar,/data-coach-portrait=\{mood\}/)
 assert.match(avatar,/backgroundImage:`url\("\$\{url\}"\)`/)
 assert.match(avatar,/backgroundPosition:`\$\{\(cell%3\)\*50\}% \$\{Math.floor\(cell\/3\)\*50\}%`/)
 assert.doesNotMatch(avatar,/<img|width:'300%'/)
 assert.equal(image.readUInt16LE(26)&0x3fff,336)
 assert.equal(image.readUInt16LE(28)&0x3fff,336)
 assert.doesNotMatch(avatar,/<svg|<path|e\.brows|e\.mouth/)
 for(const mood of ['friendly','neutral','firm','supportive','focused','reflective','celebrate'])assert.match(avatar,new RegExp(mood+':\\{label:'))
 assert.doesNotMatch(avatar,/https?:\/\//)
 for(const path of ['CoachDailyBrief','CoachRecoverySummary','CoachDecisionLive','CoachProgressPulse','AskCoachCard'])assert.match(read('src/components/'+path+'.tsx'),/<CoachAvatar/)
 assert.match(read('src/components/CoachRecoverySummary.tsx'),/<CoachAvatar health/)
 assert.match(read('src/components/CoachGlance.tsx'),/<CoachRecoverySummary guidance=\{guidance\}/)
 // Health is now an evidence-only workspace; Coach owns the recovery recommendation.
 assert.doesNotMatch(read('src/pages/HealthPage.tsx'),/<CoachRecoverySummary|<CoachUnitOverride/)
 assert.match(read('src/components/CoachProgressPulse.tsx'),/role="motivation"/)
})
test('P7 details preserve evidence; presentation never writes training',()=>{
 const daily=read('src/components/CoachDailyBrief.tsx'),health=read('src/components/CoachRecoverySummary.tsx'),decision=read('src/components/CoachDecisionLive.tsx')
 assert.match(daily,/<details className="cdb-reason/);assert.match(daily,/\{brief.reason\}/)
 assert.match(health,/<details className="co-recovery-why"/);assert.match(health,/\{guidance.evidence\}/)
 assert.match(decision,/Ein Workout bleibt bis zur separaten Freigabe ein Entwurf/)
 for(const s of [daily,decision])assert.doesNotMatch(s,/method:\s*'POST'/)
})
