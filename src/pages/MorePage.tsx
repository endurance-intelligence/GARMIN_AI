import {WorkspaceHeader} from '../components/WorkspaceSections'
import {Icon} from '../components/Icon'
import type {Page} from '../navigation'
import '../styles/horizon-calendar.css'

export function MorePage({active,onGo}:{active:boolean;onGo:(page:Page)=>void}){
 return <section className={active?'page active':'page'}>
  <WorkspaceHeader title="Mehr" className="hc-intro"/>
  <div className="hc-more-grid">
   <button type="button" className="hc-more-link" onClick={()=>onGo('gear')}>
    <span className="hc-more-symbol"><Icon name="footprints"/></span>
    <span><strong>Equipment</strong><small>Laufschuhe, Garmin-Zuordnungen und Kilometerstände</small></span>
    <span className="hc-more-chevron">›</span>
   </button>
   <button type="button" className="hc-more-link" onClick={()=>onGo('settings')}>
    <span className="hc-more-symbol"><Icon name="settings"/></span>
    <span><strong>Einstellungen</strong><small>Synchronisierung, Konto und Herzfrequenzzonen</small></span>
    <span className="hc-more-chevron">›</span>
   </button>
  </div>
 </section>
}
