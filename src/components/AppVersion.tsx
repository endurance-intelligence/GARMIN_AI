import {releaseDisplayVersion} from '../lib/releaseVersion.mjs'
declare const __GARMIN_BUILD__:Readonly<{version:string;commit:string|null;instance:'primary'|'secondary'}>

export function AppVersion(){
 const {version,commit,instance}=__GARMIN_BUILD__
 const display=releaseDisplayVersion(version)
 const build=commit?commit.slice(0,7):'lokal'
 const instanceLabel=instance==='secondary'?'Athlet 2':'Athlet 1'
 return <span className="app-version" aria-label={'App-Version '+display+', Build '+build+', '+instanceLabel} title={'GARMIN_AI v'+display+' · Build '+(commit||'lokal')+' · '+instanceLabel}>
  <span>v{display}</span><span className="app-version-dot" aria-hidden="true">·</span><code>{build}</code>
 </span>
}
