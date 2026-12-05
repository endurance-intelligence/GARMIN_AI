// A deadline is not proof of failure: server mutations can finish after the client disconnects.
// Retry only the same frozen request identity via the existing idempotent archive endpoints.
export async function archiveDeadline(task,ms=25000){
 const controller=new AbortController()
 let timer
 try{
  return await Promise.race([
   new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error('Zeitlimit erreicht. Die Antwort konnte nicht bestätigt werden.'));controller.abort()},ms)}),
   Promise.resolve().then(()=>task(controller.signal))
  ])
 }finally{clearTimeout(timer)}
}
export async function runReviewedArchiveSave({phase,original,save}){
 if(original){phase('Originalbild wird gespeichert …');await archiveDeadline(original,60000)}
 phase('Geprüftes Training wird gespeichert …')
 const result=await archiveDeadline(save,30000)
 if(result?.saved!==true||typeof result.id!=='string'||!result.id)throw Error('Speichern nicht bestätigt.')
 return result
}
export async function refreshAfterArchiveSave(refresh){
 try{return await archiveDeadline(refresh,30000)===true}catch{return false}
}
