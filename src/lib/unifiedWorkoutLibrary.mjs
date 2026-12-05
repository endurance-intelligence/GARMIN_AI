/** One picker; never merge or delete original workout records.
 * Legacy archive rows have no source UUID. A unique normalized title may
 * organize them under an original, but does not establish identity.
 * Ambiguous matches stay separately selectable. Each imported ID is retained.
 */
export function workoutTitleKey(title){
 return String(title??'').normalize('NFKC').toLocaleLowerCase('de-DE').replace(/[–—−]/g,'-').replace(/\s+/g,' ').replace(/\s*-\s*/g,'-').trim()
}
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
// Photo review uses the same immutable client request UUID as the source import.
// Require both the source ID and verified image hash; titles and hash alone are not identities.
export function isReviewedPhotoOf(source,record){
 return !!source&&!!record&&record.source_kind==='trainer_photo'&&typeof source.id==='string'&&record.client_request_id===source.id&&sha(source.source_sha256)&&record.source_image_sha256===source.source_sha256
}
export function unifiedLibraryItems(sources,entries){
 const items=sources.map(source=>({key:'original:'+source.id,source,versions:[]}))
 const byTitle=new Map()
 for(const item of items){
  const key=workoutTitleKey(item.source.title)
  const matches=byTitle.get(key)||[]
  matches.push(item);byTitle.set(key,matches)
 }
 for(const record of entries){
  const confirmed=items.filter(item=>isReviewedPhotoOf(item.source,record))
  if(confirmed.length===1){confirmed[0].versions.push(record);continue}
  const key=workoutTitleKey(record.title)
  const exact=byTitle.get(key)||[]
  // Legacy reference titles may omit the descriptive suffix of an imported poster.
  // Only a unique full-title or delimiter-separated prefix match organizes versions.
  const matches=exact.length?exact:key.length>=12?items.filter(item=>item.source&&workoutTitleKey(item.source.title).startsWith(key+'-')):[]
  // Never hide an unrelated manual workout just because it has the same title.
  if(matches.length===1&&record.source_kind==='orc_reference')matches[0].versions.push(record)
  else items.push({key:'archive:'+record.id,source:null,versions:[record]})
 }
 return items
}
export function libraryItemMatches(item,query){
 const needle=workoutTitleKey(query)
 if(!needle)return true
 return [item.source?.title,...item.versions.flatMap(record=>[record.title,record.coach_name,record.source_label,...record.workout.groups.map(g=>g.name)])].some(v=>workoutTitleKey(v).includes(needle))
}
