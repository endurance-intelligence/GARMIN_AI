import {useEffect,useId,useRef,useState} from 'react'

export type VenueSuggestion={
 name:string;city:string;address:string|null;subtitle:string;source:string;hasFullAddress:boolean;latitude?:number;longitude?:number;kind?:'street'|'address'|'place'
}
// A shared queue prevents start/finish editors from racing the owner-scoped backend cooldown.
let searchQueue:Promise<unknown>=Promise.resolve()
let lastCompletion=0
function enqueue<T>(work:()=>Promise<T>,current:()=>boolean):Promise<T|undefined>{
 const next=searchQueue.catch(()=>{}).then(async()=>{
  if(!current())return
  const gap=Math.max(0,1200-(Date.now()-lastCompletion))
  if(gap)await new Promise<void>(resolve=>setTimeout(resolve,gap))
  if(!current())return
  try{return await work()}finally{lastCompletion=Date.now()}
 })
 searchQueue=next
 return next
}
export function VenueAutocomplete({value,city,disabled,onChange,onPick,request}:{
 value:string;city:string;disabled?:boolean;
 onChange:(value:string)=>void;onPick:(suggestion:VenueSuggestion)=>void;
 request:(query:string,city:string)=>Promise<VenueSuggestion[]>
}){
 const listId=useId()
 const [suggestions,setSuggestions]=useState<VenueSuggestion[]>([])
 const [searching,setSearching]=useState(false)
 const [focused,setFocused]=useState(false)
 const [message,setMessage]=useState('')
 const [highlight,setHighlight]=useState(-1)
 const [failed,setFailed]=useState(false)
 const [retry,setRetry]=useState(0)
 const sequence=useRef(0)
 const [confirmed,setConfirmed]=useState<string|null>(null)
 useEffect(()=>{
  const n=++sequence.current
  setSuggestions([]);setHighlight(-1);setMessage('');setFailed(false)
  if(disabled||!focused||value.trim().length<4||value===confirmed){
   setSearching(false);return
  }
  setSearching(true)
  const timer=setTimeout(()=>{
   void enqueue(()=>request(value.trim(),city),()=>sequence.current===n).then(items=>{
    if(sequence.current===n&&items){setSuggestions(items);setMessage(items.length?'':'Keine passenden Straßen, Adressen oder Orte gefunden.')}
   }).catch(e=>{
    if(sequence.current===n){setSuggestions([]);setFailed(true);setMessage(e instanceof Error?e.message:'Adresssuche derzeit nicht erreichbar.')}
   }).finally(()=>{if(sequence.current===n)setSearching(false)})
  },500)
  return ()=>{clearTimeout(timer);sequence.current++}
 },[value,city,disabled,focused,confirmed,request,retry])
 const select=(item:VenueSuggestion)=>{
  sequence.current++
  setConfirmed(item.address||item.name)
  setSuggestions([]);setFocused(false);setMessage('');setSearching(false)
  onPick(item)
 }
 const open=focused&&!disabled&&value.trim().length>=4&&value!==confirmed
 return <div className="rer-autocomplete" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}>
  <input type="text" role="combobox" value={value} disabled={disabled} autoComplete="off" spellCheck={false}
   aria-label="Adresse suchen oder eingeben" aria-autocomplete="list" aria-controls={open?listId:undefined}
   aria-expanded={open} aria-activedescendant={open&&highlight>=0?listId+'-'+highlight:undefined}
   placeholder="Straße, Hausnummer oder Ort eingeben"
   onChange={e=>{setConfirmed(null);setFocused(true);onChange(e.target.value)}}
   onFocus={()=>setFocused(true)}
   onKeyDown={e=>{
    if(e.key==='Escape'&&open){setFocused(false);e.preventDefault();e.stopPropagation();return}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     e.preventDefault();setFocused(true)
     if(suggestions.length)setHighlight(i=>e.key==='ArrowDown'?(i+1)%suggestions.length:(i<=0?suggestions.length-1:i-1))
    }
    if(e.key==='Enter'&&open&&highlight>=0&&suggestions[highlight]){e.preventDefault();select(suggestions[highlight])}
   }}/>
  {open&&<div className="rer-suggest-list">
   <div role="listbox" id={listId} aria-label="Gefundene Adressen und Orte">
    {!searching&&suggestions.map((item,i)=><button id={listId+'-'+i} role="option" aria-selected={highlight===i} key={item.source+'-'+i} type="button" tabIndex={-1}
      onPointerDown={e=>e.preventDefault()} onClick={()=>select(item)}>
      <span><b>{item.address||item.name}</b><small>{item.subtitle||item.city}</small></span>
      <span className="rer-suggest-origin">{item.hasFullAddress?'Adresse':item.kind==='street'?'Straße':'Ort'}</span>
     </button>)}
   </div>
   {searching&&<div className="rer-suggest-status" role="status">Suche Straßen und Adressen{city?' in '+city:''} …</div>}
   {!searching&&message&&<div className="rer-suggest-status" role="status">{message}{failed&&<button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>setRetry(n=>n+1)}>Erneut suchen</button>}</div>}
   {suggestions.length>0&&<small className="rer-suggest-credit">Kartendaten © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · Photon</small>}
  </div>}
  <small className="rer-suggest-help">Ab 4 Zeichen erscheinen Vorschläge. Stadt oder PLZ kannst du direkt mit eintippen. Manuelle Eingabe bleibt möglich.</small>
 </div>
}
