import test from 'node:test'
import assert from 'node:assert/strict'
import {readFlexibleWeeks,flexibleWeekWrite,checkFlexibleSession} from '../supabase/functions/_shared/flexible-week-api.ts'
const start='2026-01-05',today='2026-01-07',owner='synthetic-a',other='synthetic-b'
const week=(days=[],targetKm=null)=>({weekStart:start,targetKm,days})
const slot=(date,maxMinutes=30,start='09:00',end='09:45')=>({date,maxMinutes,start,end})
const action=(week,expectedRevision=null)=>({action:'set_flexible_week',weekStart:start,expectedRevision,week,confirm:true})
function fixture(){
 const rows=[]
 const f={rows,writes:0,failRead:false,loseCAS:false,corruptReadback:false,from(table){
  assert.equal(table,'garmin_coach_flexible_weeks')
  const predicates=[]
  let method='select',value=null
  const matching=()=>rows.filter(r=>predicates.every(p=>p(r)))
  function execute(){
   if(method==='select'){
    if(f.failRead)return {error:{message:'unavailable'},data:null}
    const selected=structuredClone(matching())
    if(f.corruptReadback&&f.writes&&selected[0]?.settings)selected[0].settings.targetKm=99
    return {data:selected,error:null}
   }
   if(method==='insert'){
    if(rows.some(r=>r.week_start===value.week_start&&r.user_id===value.user_id))return {error:{message:'duplicate'},data:null}
    f.writes++;rows.push(structuredClone(value));return {data:[{revision:value.revision}],error:null}
   }
   if(f.loseCAS)return {data:[],error:null}
   const updated=matching()
   f.writes+=updated.length
   for(const r of updated)Object.assign(r,structuredClone(value))
   return {data:updated.map(r=>({revision:r.revision})),error:null}
  }
  const q={
   select(){return q},
   eq(k,v){predicates.push(r=>r[k]===v);return q},
   gte(k,v){predicates.push(r=>r[k]>=v);return q},
   lte(k,v){predicates.push(r=>r[k]<=v);return q},
   order(){return q},limit(){return q},
   update(v){method='update';value=v;return q},
   insert(v){method='insert';value=v;return q},
   async maybeSingle(){const r=execute();return {...r,data:r.data?.[0]??null}},
   then(resolve,reject){return Promise.resolve(execute()).then(resolve,reject)}
  }
  return q
 }}
 return f
}
test('confirmed owner preferences persist independently, precise readback and tombstone prevent stale restoration',async()=>{
 const db=fixture()
 const a=await flexibleWeekWrite(db,owner,today,action(week([slot(today)],35)))
 assert.equal(a.status,200)
 assert.equal(a.record.week.targetKm,35)
 const b=await flexibleWeekWrite(db,other,today,action(week([],20)))
 assert.equal(b.status,200)
 assert.deepEqual(await readFlexibleWeeks(db,owner,today),[a.record])
 assert.deepEqual(await readFlexibleWeeks(db,other,today),[b.record])
 assert.equal(await checkFlexibleSession(db,owner,today,30,'09:15'),true)
 assert.equal(await checkFlexibleSession(db,owner,today,30,'09:16'),false)
 assert.equal(await checkFlexibleSession(db,owner,today,31,'09:00'),false)
 assert.equal(await checkFlexibleSession(db,other,today,60,'09:00'),true)
 assert.equal((await flexibleWeekWrite(db,owner,today,action(week([],40)))).status,409)
 assert.equal(db.writes,2)
 const removed=await flexibleWeekWrite(db,owner,today,action(null,a.record.revision))
 assert.equal(removed.status,200);assert.equal(removed.record.week,null)
 assert.notEqual(removed.record.revision,a.record.revision)
 assert.equal((await flexibleWeekWrite(db,owner,today,action(week([],40),a.record.revision))).status,409)
 assert.deepEqual(await readFlexibleWeeks(db,other,today),[b.record])
 assert.equal(await checkFlexibleSession(db,owner,today,60,'09:00'),true)
})
test('invalid requests, retroactive modifications, concurrent compare-and-swap and uncertain readbacks fail closed',async()=>{
 const db=fixture()
 for(const input of [{...action(week()),confirm:false},{...action(week()),user_id:other},action(week([slot('2026-01-06')])),{...action(week()),weekStart:'2026-01-06'},{...action(week()),weekStart:'2027-01-11'}]){
  assert.equal((await flexibleWeekWrite(db,owner,today,input)).status,422)
 }
 assert.equal(db.writes,0)
 const a=await flexibleWeekWrite(db,owner,today,action(week([slot(today)],35)))
 assert.equal(a.status,200)
 db.loseCAS=true
 assert.equal((await flexibleWeekWrite(db,owner,today,action(week([],40),a.record.revision))).status,409)
 assert.equal(db.writes,1)
 db.loseCAS=false
 db.corruptReadback=true
 assert.equal((await flexibleWeekWrite(db,owner,today,action(week([],40),a.record.revision))).status,409)
 db.failRead=true
 await assert.rejects(readFlexibleWeeks(db,owner,today),/unavailable/)
 await assert.rejects(checkFlexibleSession(db,owner,today,20,'09:00'),/unavailable/)
})
