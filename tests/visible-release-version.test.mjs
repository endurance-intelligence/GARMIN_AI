import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('release version has one canonical source and consistent lock metadata',()=>{
 const pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'))
 assert.match(pkg.version,/^\d+\.\d+\.\d+(?:\+hotfix\.[1-9]\d*)?$/)
 assert.notEqual(pkg.version,'0.0.0')
 assert.equal(pkg.version,lock.version)
 assert.equal(pkg.version,lock.packages[''].version)
})
test('actual compiled release stamp uses build SHA, not fetched main or hardcoded commit',()=>{
 const config=read('vite.config.ts'),component=read('src/components/AppVersion.tsx'),app=read('src/App.tsx')
 assert.match(config,/process\.env\.GITHUB_SHA/)
 assert.match(config,/define:\{__GARMIN_BUILD__:JSON\.stringify\(buildMetadata\)\}/)
 assert.match(component,/commit\.slice\(0,7\)/)
 assert.match(component,/\{version,commit,instance\}=__GARMIN_BUILD__/)
 assert.match(app,/<AppVersion\/>/)
 assert.doesNotMatch(component,/fetch\(|localStorage|sessionStorage|[0-9a-f]{40}/)
})

import {releaseDisplayVersion} from '../src/lib/releaseVersion.mjs'
test('hotfix metadata displays a unique human revision',()=>{for(const [v,x] of [['2.12.6','2.12.6'],['2.12.6+hotfix.1','2.12.6a'],['2.12.6+hotfix.26','2.12.6z'],['2.12.6+hotfix.27','2.12.6aa'],['2.13.1','2.13.1']])assert.equal(releaseDisplayVersion(v),x);assert.throws(()=>releaseDisplayVersion('2.12.6a'))})
