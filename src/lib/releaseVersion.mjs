export function releaseDisplayVersion(version){
 const m=/^(\d+\.\d+\.\d+)(?:\+hotfix\.([1-9]\d*))?$/.exec(version)
 if(!m)throw Error('Invalid GARMIN_AI release version')
 let n=Number(m[2]||0),suffix=''
 if(!Number.isSafeInteger(n))throw Error('Invalid GARMIN_AI revision')
 while(n>0){n--;suffix=String.fromCharCode(97+n%26)+suffix;n=Math.floor(n/26)}
 return m[1]+suffix
}
