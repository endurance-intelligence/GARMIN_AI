/** Temporary availability refines open proposals only; never alters actuals,
 * saved plans, group appointments, health guards or the long-term roadmap. */
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k))
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
const monday=d=>validDate(d)?add(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7)):null
const validClock=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const mins=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5))
const finite=n=>typeof n==='number'&&Number.isFinite(n)
export function validFlexibleWeek(w){
 return Boolean(exact(w,['weekStart','targetKm','days'])&&validDate(w.weekStart)&&monday(w.weekStart)===w.weekStart&&
  (w.targetKm===null||finite(w.targetKm)&&w.targetKm>=0&&w.targetKm<=250&&Math.abs(Math.round(w.targetKm*10)-w.targetKm*10)<1e-8)&&
  Array.isArray(w.days)&&w.days.length<=7&&new Set(w.days.map(d=>d?.date)).size===w.days.length&&
  w.days.every(d=>exact(d,['date','start','end','maxMinutes'])&&validDate(d.date)&&d.date>=w.weekStart&&d.date<=add(w.weekStart,6)&&
   (d.start===null&&d.end===null||validClock(d.start)&&validClock(d.end)&&mins(d.end)>mins(d.start))&&
   (d.maxMinutes===null||Number.isInteger(d.maxMinutes)&&d.maxMinutes>=10&&d.maxMinutes<=600)&&
   (d.maxMinutes!==null||d.start!==null)))
}
export function flexibleMinutes(d){
 if(!d)return null
 const window=d.start!==null?mins(d.end)-mins(d.start):Infinity
 const cap=d.maxMinutes??Infinity
 const n=Math.min(window,cap)
 return Number.isFinite(n)?n:null
}
export function flexibleWeekFor(weeks,date){
 if(!validDate(date)||!Array.isArray(weeks))return null
 const matches=weeks.filter(w=>validFlexibleWeek(w)&&w.weekStart===monday(date))
 return matches.length===1?matches[0]:null
}
const fixedKinds=new Set(['existing','race','option','chosen'])
const untouchedKinds=new Set(['completed','blocked','illness','recovery'])
const easyKinds=new Set(['easy','long','return_easy','mobility','rowing','cycling','gym'])
const remaining=(d,window)=>{
 if(!window?.start)return null
 const start=d.selectedGroup?.startTime?.slice(0,5)
 if(!validClock(start))return null
 const at=mins(start)
 if(at<mins(window.start)||at>=mins(window.end))return false
 return finite(d.minutes)?at+d.minutes<=mins(window.end):null
}
const limited=(d,cap,reason,window)=>({...d,availabilityMaxMinutes:cap,availabilityStart:window.start,availabilityEnd:window.end,reason:d.reason+' '+reason})
/** Uses the same budget function as the existing Coach. A wish never raises
 * the safe proposal. Lesser wishes shorten only editable, easy proposals;
 * no fixed or already approved workout is changed or silently discarded. */
export function applyFlexibleWeeks(days,{today,weeks,budgetFor}){
 const result=days.slice(),conflicts=[],changes=[]
 const modify=(i,next,reason)=>{const old=result[i];result[i]=next;if(old.minutes!==next.minutes)changes.push({date:old.date,from:old.minutes,to:next.minutes,reason})}
 for(let i=0;i<result.length;i++){
  const d=result[i],w=flexibleWeekFor(weeks,d.date)
  if(!w||d.date<today)continue
  const window=w.days.find(x=>x.date===d.date),cap=flexibleMinutes(window)
  if(cap===null)continue
  const label=window.start?window.start+'–'+window.end+' Uhr, höchstens '+cap+' Min.':'Höchstens '+cap+' Min.'
  const note='Verfügbarkeit: '+label+'.'
  if(d.kind==='blocked'){result[i]=limited(d,cap,note+' Dein ganztägiger Sperrzeitraum hat Vorrang.',window);continue}
  if(fixedKinds.has(d.kind)||d.selectedGroup||d.decision){
   const fits=remaining(d,window)
   const reason=fits===false?'Fixtermin passt nicht in das Zeitfenster.':finite(d.minutes)&&d.minutes>cap?'Fixtermin dauert länger als verfügbar.':finite(d.minutes)&&(!window.start||fits===true)?null:'Dauer oder Uhrzeit des bestehenden/festen Termins nicht vollständig geprüft.'
   if(reason)conflicts.push({date:d.date,reason})
   result[i]=limited(d,cap,note+(reason?' '+reason+' Nicht automatisch verändert.':''),window);continue
  }
  if(untouchedKinds.has(d.kind)){result[i]=limited(d,cap,note,window);continue}
  if(!finite(d.minutes)){
   const reason='Dauer nicht belegt; keine neue Einheit zur Freigabe.'
   if(d.approvable){conflicts.push({date:d.date,reason});result[i]={...limited(d,cap,note+' '+reason,window),approvable:false,qualityBlocked:true}}
   else result[i]=limited(d,cap,note+' Dauer nicht belegt; Termin prüfen.',window)
   continue
  }
  if(d.minutes<=cap){result[i]=limited(d,cap,note,window);continue}
  const min=d.kind==='long'?35:d.kind==='easy'||d.kind==='return_easy'?20:10
  const next= Math.floor(cap/5)*5
  if(easyKinds.has(d.kind)&&next>=min){
   const title=d.title.replace(/\d+\s*Min\.?/,next+' Min.')
   modify(i,{...limited(d,cap,note+' Nur der offene Vorschlag wird gekürzt.',window),minutes:next,title},'Tagesverfügbarkeit')
  }else{
   const reason='Die Einheit passt nicht sicher in die verfügbare Zeit; kein automatischer Ersatz oder Nachholen.'
   conflicts.push({date:d.date,reason})
   modify(i,{...limited(d,cap,note+' '+reason,window),kind:'recovery',sport:'rest',title:'Zeitfenster reicht nicht für diese Einheit',minutes:null,approvable:false,qualityIntent:undefined,qualityArchive:undefined,qualityBlocked:true},reason)
  }
 }
 const summaries=[]
 const starts=[...new Set(result.filter(d=>d.date>=today).map(d=>monday(d.date)))]
 for(const start of starts){
  const w=flexibleWeekFor(weeks,start)
  if(!w)continue
  let budget=budgetFor(result,start)
  // Reduce only known easy open distance and only when a fully known current
  // forecast exceeds the optional lower wish. The wish is not a target mandate.
  if(w.targetKm!==null&&budget?.unknown===0&&budget.forecastKm!==null&&budget.paceSeconds>0&&budget.target){
   const candidates=result.map((d,i)=>({d,i})).filter(({d})=>d.date>=today&&monday(d.date)===start&&d.kind==='easy'&&d.approvable&&!d.decision&&!d.selectedGroup&&finite(d.minutes)&&d.minutes>20).sort((a,b)=>b.d.minutes-a.d.minutes||a.d.date.localeCompare(b.d.date))
   for(const {i} of candidates){
    if(budget.forecastKm<=w.targetKm)break
    const d=result[i],reduction=Math.ceil((budget.forecastKm-w.targetKm)*budget.paceSeconds/60/5)*5
    const next=Math.max(20,d.minutes-reduction)
    if(next>=d.minutes)continue
    modify(i,{...d,minutes:next,title:d.title.replace(/\d+\s*Min\.?/,next+' Min.'),reason:d.reason+' Optionaler niedrigerer Wochenwunsch: offener lockerer Lauf gekürzt.'},'Temporärer Wochenwunsch')
    budget=budgetFor(result,start)
   }
  }
  const known=budget?.forecastKm??null
  const complete=known!==null&&budget?.unknown===0
  let note='Zeitfenster gelten nur für diese ISO-Woche; Erholung und bestätigte Termine bleiben vorrangig.'
  if(w.targetKm!==null){
   if(!complete)note+=' Die Kilometerprognose ist unvollständig; Erreichbarkeit bleibt offen.'
   else if(known<w.targetKm)note+=' Bekannte Prognose unter dem Wunsch. Keine zusätzlichen Kilometer erzwingen.'
   else if(known>w.targetKm)note+=' Bekannte Prognose über dem Wunsch; bestätigte und notwendige Einheiten nicht automatisch löschen.'
   else note+=' Bekannte Prognose entspricht dem Wunsch, nicht als Garantie.'
   if(!budget?.target)note+=' Gesundheits-/Zielphase oder unvollständige Daten haben Vorrang.'
  }
  summaries.push({weekStart:start,targetKm:w.targetKm,forecastKm:known,complete,conflicts:conflicts.filter(c=>monday(c.date)===start),note})
 }
 return {days:result,changes,summaries}
}

/** A structured new session must fit both the date-specific duration and,
 * if it has one, the explicit time window. Unknown duration is not a pass. */
/** Match supported workout export quarter-hours; do not silently choose an out-of-window start. */
export function flexibleScheduledStarts(day){
 if(!day?.availabilityStart)return Array.from({length:31},(_,i)=>String(6+Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00'))
 const window={date:day.date,start:day.availabilityStart,end:day.availabilityEnd,maxMinutes:day.availabilityMaxMinutes}
 return Array.from({length:72},(_,i)=>String(5+Math.floor(i/4)).padStart(2,'0')+':'+String((i%4)*15).padStart(2,'0')).filter(time=>flexibleSessionFits(window,day.minutes,time))
}
export function flexibleSessionFits(window,minutes,startTime=null){
 if(!window)return true
 const cap=flexibleMinutes(window)
 if(cap===null||!finite(minutes)||minutes<=0||minutes>cap)return false
 if(window.start===null)return true
 // A calendar event without a scheduled start can be placed manually inside
 // the window. Structured scheduled starts must be inside including its end.
 if(startTime===null)return true
 return validClock(startTime)&&mins(startTime)>=mins(window.start)&&mins(startTime)+minutes<=mins(window.end)
}

export {monday as flexibleWeekMonday,add as flexibleWeekAddDays}
