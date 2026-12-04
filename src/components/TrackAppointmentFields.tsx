import type {FixedTrackAppointment} from '../lib/trackPlanLink.mjs'
import {Icon} from './Icon'
import '../styles/track-appointment.css'
export function TrackAppointmentFields({fixed,time,location,onTime,onLocation,disabled=false}:{fixed:FixedTrackAppointment|null;time:string;location:string;onTime:(value:string)=>void;onLocation:(value:string)=>void;disabled?:boolean}){
 return <fieldset className="track-appointment" disabled={disabled}><legend><Icon name="calendar-days"/> Wann und wo trainierst du?</legend>
  {fixed?<><strong>ORC Track · {fixed.startTime} Uhr</strong><small>{fixed.location} · aus deinem gespeicherten Trainingsrhythmus</small></>:<><label>Startzeit <input type="time" aria-label="Trainingszeit" value={time} onChange={e=>onTime(e.target.value)} required/></label><label>Trainingsort <input type="text" aria-label="Trainingsort" value={location} onChange={e=>onLocation(e.target.value)} maxLength={100} placeholder="Ort oder Sportanlage" required/></label><small>Individueller Termin. Wetter nur bei verifiziertem Standort.</small></>}
 </fieldset>
}
