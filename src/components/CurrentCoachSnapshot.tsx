import {createContext,useContext,useEffect,useMemo,useState} from 'react'
import type {ReactNode} from 'react'
import {garminSupabase} from '../lib/garminSupabase'
import {buildSevenDayCoach} from '../lib/coachSevenDay.mjs'
import type {SevenDayPlan} from '../lib/coachSevenDay.mjs'
import {loadCoachSnapshot} from '../lib/coachSnapshot'
import type {CoachSnapshot} from '../lib/coachSnapshot'
import {berlinToday} from './WeeklyTrainingOptions'
type Shared={today:string;snapshot:CoachSnapshot|null;plan:SevenDayPlan|null;loading:boolean;error:boolean;refresh:()=>void}
const Current=createContext<Shared|null>(null)
// All three foreground views read the same owner-bound snapshot. Never persist
// health data in storage or show previous data as a fresh recommendation.
export function CurrentCoachSnapshot({active,children}:{active:boolean;children:ReactNode}){
 const [today,setToday]=useState(berlinToday)
 const [state,setState]=useState<{snapshot:CoachSnapshot|null;loading:boolean;error:boolean}>({snapshot:null,loading:true,error:false})
 const [revision,setRevision]=useState(0)
 useEffect(()=>{
  const update=()=>{setToday(berlinToday());setRevision(n=>n+1)}
  const visibility=()=>{if(document.visibilityState==='visible')update()}
  // The automatic current-week archive is a derived output of this snapshot.
  // Its save notification refreshes the history view only; listening here
  // would unmount the archive and trigger another save on every reload.
  const events=['garmin-ai-weekly-choice-changed','garmin-ai-coach-changed']
  for(const name of events)window.addEventListener(name,update)
  document.addEventListener('visibilitychange',visibility)
  return ()=>{for(const name of events)window.removeEventListener(name,update);document.removeEventListener('visibilitychange',visibility)}
 },[])
 useEffect(()=>{
  if(!active||!garminSupabase)return
  const c=new AbortController()
  let live=true
  setState({snapshot:null,loading:true,error:false})
  void garminSupabase.auth.getSession().then(({data:{session}})=>{
   if(!session)throw Error('Login required')
   return loadCoachSnapshot(session,today,c.signal,undefined,4)
  }).then(snapshot=>{if(live)setState({snapshot,loading:false,error:false})}).catch(e=>{if(live&&e?.name!=='AbortError')setState({snapshot:null,loading:false,error:true})})
  return ()=>{live=false;c.abort()}
 },[active,today,revision])
 const plan=useMemo(()=>state.snapshot?buildSevenDayCoach({today,health:state.snapshot.health,boards:state.snapshot.boards,options:state.snapshot.options,plans:state.snapshot.plans,goal:state.snapshot.goal,life:state.snapshot.life,racePortfolio:state.snapshot.racePortfolio,goalRoute:state.snapshot.goalRoute}):null,[state.snapshot,today])
 const value=useMemo(()=>({...state,today,plan,refresh:()=>{setToday(berlinToday());setRevision(n=>n+1)}}),[state,today,plan])
 return <Current.Provider value={value}>{children}</Current.Provider>
}
export function useCurrentCoachSnapshot(){
 const value=useContext(Current)
 if(!value)throw Error('Shared Coach snapshot provider missing')
 return value
}
