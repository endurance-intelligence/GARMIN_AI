import {WorkspaceHeader} from '../components/WorkspaceSections'
import {GarminConnectSnapshot} from '../components/GarminConnectSnapshot'
export function GearPage({active}: {active:boolean; onGo:(page: import('../navigation').Page)=>void}) {
  return <section className={active?'page active':'page'}>
    <WorkspaceHeader title="Equipment"/>
    <GarminConnectSnapshot mode="gear" active={active}/>
  </section>
}
