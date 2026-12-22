import test from 'node:test'
import assert from 'node:assert/strict'
import {coachDayPresentation} from '../src/lib/coachDayPresentation.mjs'

const recovery={date:'2026-01-07',kind:'recovery',title:'Erholung nach Event prüfen',minutes:null,sport:'other',approvable:false,reason:'Aktuelle Prüfung erforderlich'}
test('conditional taper display preserves executable recovery and does not mutate or approve a run',()=>{
 const day=Object.freeze({...recovery,taperIntent:Object.freeze({title:'Gruppenlauf · locker',minutes:30,conditional:true,reason:'Vorläufig'})})
 assert.deepEqual(coachDayPresentation(day),{title:'Gruppenlauf · locker',detail:'Nur nach Neubewertung',amount:'30 Min.',conditional:true,taperRecovery:true,guardTitle:recovery.title})
 assert.equal(day.kind,'recovery')
 assert.equal(day.minutes,null)
 assert.equal(day.approvable,false)
})
test('rest and unavailable taper run explicitly preserve the reason of the current guard',()=>{
 assert.deepEqual(coachDayPresentation({...recovery,taperIntent:{title:'Ruhetag',minutes:null,conditional:false}}),{title:'Ruhetag',detail:'Tagesform hat Vorrang',amount:'—',conditional:false,taperRecovery:true,guardTitle:recovery.title})
 const blocked=coachDayPresentation({...recovery,taperIntent:{title:'Lockerer Lauf',minutes:25,conditional:false}})
 assert.equal(blocked.title,'Erholung prüfen')
 assert.equal(blocked.guardTitle,recovery.title)
 assert.equal(blocked.amount,'—')
 assert.equal(blocked.conditional,false)
})
test('existing, completed, race, illness, chosen and decided days never become conditional promises',()=>{
 const intent={title:'Lockerer Lauf',minutes:30,conditional:true}
 for(const kind of ['existing','completed','race','illness','blocked','chosen','easy']){
  const day={...recovery,kind,taperIntent:intent}
  assert.equal(coachDayPresentation(day).title,day.title)
  assert.equal(coachDayPresentation(day).conditional,false)
 }
 for(const change of [{decision:'declined'},{decision:'accepted'},{selectedGroup:{code:'group'}},{approvable:true}]){
  assert.equal(coachDayPresentation({...recovery,...change,taperIntent:intent}).conditional,false)
 }
 assert.equal(coachDayPresentation({...recovery,taperIntent:{...intent,minutes:null}}).conditional,false)
})
test('actual executable adjustment keeps actual title, duration and approval intact',()=>{
 const d={...recovery,kind:'easy',title:'Lockerer Lauf · 30 Min.',minutes:30,approvable:true,weeklyAdjustment:{from:40,to:30}}
 assert.deepEqual(coachDayPresentation(d),{title:d.title,detail:'Coach-Vorschlag',amount:'30 Min.',conditional:false,taperRecovery:false,guardTitle:null})
 assert.equal(d.weeklyAdjustment.from,40)
})
