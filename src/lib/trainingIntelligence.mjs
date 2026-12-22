import {projectLogicalActivityRows} from './logicalTraining.mjs'
import {sportGroup} from './trainingHistory.mjs'

const DAY=86400000
const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d
const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*DAY).toISOString().slice(0,10)
const monday=d=>add(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7))
const day=a=>String(a?.start_time_local??'').slice(0,10)
const finite=n=>typeof n==='number'&&Number.isFinite(n)
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null
const median=xs=>{const s=[...xs].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length?(s.length%2?s[i]:(s[i-1]+s[i])/2):null}
const round=n=>Math.round(n*10)/10
const fmt=n=>round(n).toLocaleString('de-DE',{maximumFractionDigits:1})
const pct=n=>(n>0?'+':'')+fmt(n)+'\u00a0%'
const pace=n=>Math.floor(Math.round(n)/60)+':'+String(Math.round(n)%60).padStart(2,'0')
const isRun=a=>sportGroup(a?.sport_type)==='running'
const id=a=>a?.activity_id==null?'':String(a.activity_id)
const km=a=>finite(a.distance_m)&&a.distance_m>0?a.distance_m/1000:null
const label=a=>String(a.activity_name||'Lauf').slice(0,100)
const climb=a=>finite(a.elevation_gain_m)?a.elevation_gain_m:typeof a.elevation_gain_m==='string'&&/^\d+(?:\.\d+)?$/.test(a.elevation_gain_m)?Number(a.elevation_gain_m):null
const totals=ws=>ws.length&&ws.every(w=>w?.km!==null&&finite(w?.km))?mean(ws.map(w=>w.km)):null

// One descriptive definition. It is not a readiness score or injury threshold.
export function volumeJump(current,previous){
 if(!finite(current)||current<30||!Array.isArray(previous)||previous.length!==4||!previous.every(n=>finite(n)&&n>=0))return null
 const baseline=mean(previous)
 if(baseline<30)return null
 const change=(current/baseline-1)*100
 return {baseline,change,flag:current>baseline*1.3}
}

function readWeek(boards,start,today){
 const candidates=boards.filter(b=>b?.start===start&&Array.isArray(b.activities)&&Array.isArray(b.manual))
 const end=add(start,6),partial=end>=today
 const empty={start,end,partial,km:null,count:null,runs:[],other:{},dominant:null,share:null,jump:null}
 if(candidates.length!==1)return empty
 const b=candidates[0]
 if(b.activities.length>=250||b.logicalConflicts?.length)return empty
 const raw=b.activities.filter(a=>valid(day(a))&&day(a)>=start&&day(a)<=end&&day(a)<=today)
 // An empty result is not proof of complete import coverage.
 if(!raw.length)return empty
 const unique=new Map()
 for(const a of raw){
  if(!id(a))return empty
  const old=unique.get(id(a))
  if(old&&JSON.stringify(old)!==JSON.stringify(a))return empty
  unique.set(id(a),a)
 }
 const original=[...unique.values()]
 const groups=b.logicalGroups||[]
 const projected=projectLogicalActivityRows(original,groups)
 if(groups.some(g=>!projected.some(a=>a.logical_group_id===g.groupId)))return empty
 const runs=projected.filter(isRun)
 const other={}
 for(const a of original.filter(a=>!isRun(a))){const kind=/swim/i.test(a.sport_type)?'swimming':sportGroup(a.sport_type);other[kind]=(other[kind]||0)+1}
 if(runs.some(a=>km(a)===null))return {...empty,other}
 const sum=runs.reduce((n,a)=>n+km(a),0),longest=[...runs].sort((a,b)=>km(b)-km(a))[0]
 const share=sum>0?km(longest)/sum:null
 const dominant=share!==null&&share>1/3?{name:label(longest),date:day(longest),km:km(longest),share}:null
 // Only independent originals without confirmed multi-part grouping for HR comparison.
 const excludedIds=new Set(projected.flatMap(a=>a.logical_member_ids||[]))
 return {...empty,km:sum,count:runs.length,runs:original.filter(isRun).map(a=>({...a,grouped:excludedIds.has(id(a))})),other,dominant,share}
}

function comparablePace(weeks,raceDates){
 const exclusions=[],pool=[]
 const split=weeks.length/2
 for(let i=0;i<weeks.length;i++)for(const a of weeks[i].runs){
  const k=km(a),s=a.duration_s,hr=a.average_heart_rate,e=climb(a)
  let reason=null
  if(a.grouped)reason='Verbundene Teilaufzeichnung'
  else if(a.sport_type!=='running'||/trail|berg|mountain|hike|bahn|intervall|interval|wettkampf|race/i.test(label(a)))reason='Andere Laufart oder Schlüsselreiz'
  else if(raceDates.has(day(a)))reason='Wettkampftag'
  else if(k===null||!finite(s)||s<=0||k<3)reason='Zu kurze oder unvollständige Einheit'
  else if(e===null||e<0)reason='Höhenmeter fehlen'
  else if(e/k>15)reason='Mehr als 15 Hm/km'
  else if(!finite(hr)||hr<40||hr>220)reason='Puls fehlt'
  else if(s/k<180||s/k>900)reason='Tempo außerhalb Vergleichsbereich'
  if(reason){exclusions.push({name:label(a),date:day(a),reason});continue}
  pool.push({name:label(a),date:day(a),week:weeks[i].start,period:i<split?0:1,hr,pace:s/k})
 }
 const med=median(pool.map(a=>a.pace))
 const mad=med===null?null:median(pool.map(a=>Math.abs(a.pace-med)))
 const usable=pool.filter(a=>{
  if(Math.abs(a.pace-med)>Math.max(med*.25,3*(mad??0))){exclusions.push({name:a.name,date:a.date,reason:'Tempo-Ausreißer'});return false}
  return true
 })
 const bands=[]
 for(let low=40;low<=210;low+=10){
  const values=usable.filter(a=>a.hr>=low&&a.hr<low+10)
  const early=values.filter(a=>a.period===0),late=values.filter(a=>a.period===1)
  if([early,late].every(xs=>xs.length>=4&&new Set(xs.map(a=>a.week)).size>=2))bands.push({low,early,late})
 }
 bands.sort((a,b)=>Math.min(b.early.length,b.late.length)-Math.min(a.early.length,a.late.length)||(b.early.length+b.late.length)-(a.early.length+a.late.length)||a.low-b.low)
 const b=bands[0]
 if(!b)return {value:null,exclusions,reason:'Mindestens vier vergleichbare Läufe je Zeitraum aus jeweils zwei Wochen im selben 10-bpm-Band nötig.'}
 const early=mean(b.early.map(a=>a.pace)),late=mean(b.late.map(a=>a.pace))
 return {value:{low:b.low,high:b.low+9,early,late,change:(late/early-1)*100,earlyCount:b.early.length,lateCount:b.late.length},exclusions,reason:null}
}

export function trainingIntelligence({today,boards,raceDates=[]}={}){
 if(!valid(today)||!Array.isArray(boards))return null
 const current=monday(today)
 // 12 chart weeks incl current, plus 4 comparison weeks prior to chart.
 const all=Array.from({length:16},(_,i)=>readWeek(boards,add(current,(i-15)*7),today))
 for(let i=4;i<all.length-1;i++)all[i].jump=volumeJump(all[i].km,all.slice(i-4,i).map(w=>w.km))
 const weeks=all.slice(-12),complete=weeks.slice(0,-1),known=complete.filter(w=>w.km!==null)
 const latest8=complete.slice(-8),earlier=totals(latest8.slice(0,4)),recent=totals(latest8.slice(4))
 const trend=earlier!==null&&recent!==null&&earlier>=30?{earlier,recent,change:(recent/earlier-1)*100}:null
 const fall=trend&&trend.change<=-25
 const consecutive=complete.filter((w,i)=>w.jump?.flag&&complete[i-1]?.jump?.flag)
 let streak=0,longest=0,consistent=0
 for(const w of complete){if(w.count!==null&&w.count>=3){consistent++;streak++;longest=Math.max(longest,streak)}else streak=0}
 const shares=known.filter(w=>w.count>=3&&w.share!==null)
 const longRunShare=shares.length?mean(shares.map(w=>w.share))*100:null
 const rolling=n=>{
  const from=add(today,1-n),ws=all.filter(w=>w.start<=today&&w.end>=from)
  if(ws.some(w=>w.km===null))return null
  return ws.flatMap(w=>w.runs).filter(a=>day(a)>=from&&day(a)<=today).reduce((s,a)=>s+(km(a)??0),0)
 }
 const last7=rolling(7),last28=rolling(28),ratio=last7!==null&&last28!==null&&last28>0?last7/(last28/4):null
 const performance=latest8.every(w=>w.km!==null)?comparablePace(latest8,new Set(raceDates)):{value:null,exclusions:[],reason:'Acht abgeschlossene, belegte Wochen erforderlich.'}
 const p=performance.value
 const evidence=(value,label)=>({value,label})
 const raceAffected=latest8.some(w=>raceDates.some(d=>d>=w.start&&d<=w.end))
 const dominant=known.filter(w=>w.dominant).sort((a,b)=>b.dominant.km-a.dominant.km)[0]
 let finding=null
 if(fall){
  finding={title:'Dein aufgezeichneter Laufumfang ist deutlich zurückgegangen.'+(p&&p.change>=3?' Auch bei ähnlichem Puls war dein Tempo langsamer.':''),detail:raceAffected?'Wettkampf im Vergleichszeitraum: geplante Entlastung und Rennkilometer berücksichtigen. Keine Fitnessdiagnose.':'Prüfe, ob die Verringerung geplant war; keine versäumten Kilometer nachholen.',evidence:[evidence(fmt(earlier)+' km','Ø frühere 4 Wochen'),evidence(fmt(recent)+' km','Ø letzte 4 Wochen'),evidence(p&&p.change>=3?pace(p.early)+' → '+pace(p.late):pct(trend.change),p&&p.change>=3?'Tempo · min/km':'Umfangsänderung')]}
 }else if(consecutive.length){
  const w=consecutive.at(-1)
  finding={title:'Zwei aufeinanderfolgende Wochen liegen deutlich über ihrer jeweiligen Laufbasis.',detail:'Die Markierung ist ein Umfangshinweis, keine Verletzungsprognose. '+(w.dominant?w.dominant.name+' prägt die Woche.':''),evidence:[evidence(fmt(w.km)+' km','jüngste markierte Woche'),evidence(fmt(w.jump.baseline)+' km','Ø vier Vorwochen'),evidence(pct(w.jump.change),'Abweichung')]}
 }else if(p&&Math.abs(p.change)>=3){
  finding={title:'Bei ähnlichem Puls waren deine vergleichbaren Läufe '+(p.change<0?'schneller.':'langsamer.'),detail:'Strecke, Wetter und Tagesform bleiben mögliche Einflussfaktoren; keine isolierte Fitnessmessung.',evidence:[evidence(pace(p.early),'früher · min/km'),evidence(pace(p.late),'zuletzt · min/km'),evidence(p.low+'–'+p.high+' bpm','gemeinsamer Pulsbereich')]}
 }else if(shares.length>=4&&longRunShare>=45){
  finding={title:'Ein großer Teil deiner Laufkilometer hängt am langen Lauf.',detail:'Nur Wochen mit mindestens drei dokumentierten Laufeinheiten fließen in den Durchschnitt ein.',evidence:[evidence(fmt(longRunShare)+'\u00a0%','Ø Longrun-Anteil'),evidence(String(shares.length),'vergleichbare Wochen'),evidence(dominant?fmt(dominant.dominant.km)+' km':'–','längster prägender Lauf')]}
 }else if(trend&&Math.abs(trend.change)<=15&&known.length>=8&&consistent/known.length>=.75&&!complete.some(w=>w.jump?.flag)){
  finding={title:'Dein aufgezeichneter Laufumfang und deine Trainingsroutine sind stabil.',detail:'Kein zusätzlicher Änderungsbedarf allein aus diesem Rückblick. Die aktuelle Tagesbewertung bleibt maßgeblich.',evidence:[evidence(fmt(earlier)+' km','Ø frühere 4 Wochen'),evidence(fmt(recent)+' km','Ø letzte 4 Wochen'),evidence(consistent+'/'+known.length,'Wochen mit ≥3 Läufen')]}
 }
 return {weeks,knownWeeks:known.length,consistent,longest,trend,fall:!!fall,last7,last28,ratio,longRunShare,shareWeeks:shares.length,performance,finding}
}

export function intelligenceQuestions(view){
 if(!view)return []
 const answers=[]
 if(view.trend){const t=view.trend;answers.push({id:'intelligenceVolume',label:'Wie hat sich mein Umfang entwickelt?',title:'Deine letzten vier Wochen im Vergleich.',body:['Früher durchschnittlich '+fmt(t.earlier)+' km/Woche, zuletzt '+fmt(t.recent)+' km/Woche ('+pct(t.change)+').','Der Vergleich nutzt acht abgeschlossene Wochen, nicht die unvollständige laufende Woche. Wettkämpfe und geplante Entlastung mitdenken.'],details:[]})}
 if(view.knownWeeks>=4)answers.push({id:'intelligenceConsistency',label:'Wie konstant laufe ich?',title:'Deine Trainingsroutine.',body:[view.consistent+' von '+view.knownWeeks+' belegten abgeschlossenen Wochen mit mindestens drei Laufeinheiten.','Die längste zusammenhängende Serie solcher Wochen beträgt '+view.longest+' Wochen. Datenlücken unterbrechen die Serie.'],details:[]})
 if(view.performance.value){const p=view.performance.value;answers.push({id:'intelligencePace',label:'Werde ich bei ähnlichem Puls schneller?',title:'Tempo bei vergleichbarem Puls.',body:[pace(p.early)+' → '+pace(p.late)+' min/km bei '+p.low+'–'+p.high+' bpm.','Je Zeitraum '+p.earlyCount+' bzw. '+p.lateCount+' vergleichbare Straßenläufe. Das ist ein beobachteter Vergleich, kein Fitnessnachweis.'],details:[view.performance.exclusions.length+' Läufe ausgeschlossen; Gründe in der Trainingsanalyse.']})}
 if(view.ratio!==null)answers.push({id:'intelligenceLoad',label:'Wie liegt mein Umfang im 7/28-Vergleich?',title:'Aktueller und längerfristiger Laufumfang.',body:[fmt(view.last7)+' km in 7 Tagen gegenüber '+fmt(view.last28/4)+' km/Woche in 28 Tagen; Verhältnis '+view.ratio.toFixed(2)+'.','Diese Kennzahl ist wissenschaftlich umstritten und berücksichtigt weder Intensität noch andere Sportarten. Keine Trainingsfreigabe daraus ableiten.'],details:[]})
 return answers.slice(0,3)
}

export function snapshotTrainingIntelligence(snapshot,today){
 if(!snapshot)return null
 const raceDates=[snapshot.goal?.goal,...(Array.isArray(snapshot.racePortfolio?.others)?snapshot.racePortfolio.others:[])].map(g=>g?.race_date).filter(valid)
 const boards=[...(Array.isArray(snapshot.boards)?snapshot.boards:[]),...(Array.isArray(snapshot.trendBoards)?snapshot.trendBoards:[])]
 return trainingIntelligence({today,boards,raceDates})
}
