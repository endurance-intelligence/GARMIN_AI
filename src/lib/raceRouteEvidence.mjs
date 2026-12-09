/** Same validated geometry for the saved map, forecast and strategy.
 * A third-party embed or a start coordinate is not a GPS track. */
import {haversine} from './gpxRaceRoute.mjs'
import {komootEmbedFromTour} from './komootEmbed.mjs'
export function validRaceTrack(raw){
 if(!Array.isArray(raw)||raw.length<3||raw.length>1800)return null
 if(!raw.every(p=>Array.isArray(p)&&(p.length===2||p.length===3)&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180&&(p.length===2||p[2]>=-500&&p[2]<=9000)))return null
 let distance=0
 for(let i=1;i<raw.length;i++){
  const leg=haversine(raw[i-1],raw[i])
  if(!Number.isFinite(leg)||leg>20000)return null
  distance+=leg
 }
 return distance>=100&&distance<=1000000?raw:null
}
export function raceRouteEvidence(loaded,error=''){
 if(!loaded)return {status:error?'error':'loading',points:null}
 const points=validRaceTrack(loaded.route?.coordinates)
 if(points)return {status:'ready',points}
 if(loaded.route)return {status:'invalid',points:null}
 if(komootEmbedFromTour(loaded.routeUrl))return {status:'komoot_only',points:null}
 return {status:loaded.routeUrl?'link_only':'missing',points:null}
}
export function raceRouteNotice(status){
 switch(status){
  case 'loading':return 'Die gespeicherte Strecke wird geladen. Die Abschnittsanalyse folgt nach dem Laden.'
  case 'error':return 'Die gespeicherte Strecke konnte nicht geladen werden. Noch keine Aussage zur Verfügbarkeit der GPS-Daten möglich.'
  case 'invalid':return 'Gespeicherte GPS-Geometrie ist nicht plausibel. Bitte unter Goals prüfen; keine Steigungs- oder Windabschnitte daraus berechnen.'
  case 'komoot_only':return 'Komoot-Karte und Höhenprofil sind eingebunden. GARMIN_AI hat daraus keine GPS-Stützpunkte zum Berechnen einzelner Steigungs- und Windabschnitte. GPX unter Goals ist nur für diese zusätzliche Analyse nötig.'
  case 'link_only':return 'Ein Streckenlink ist gespeichert, aber keine eigene GPS-Geometrie. Die Originalkarte bleibt verfügbar. GPX unter Goals ist optional für die Abschnittsanalyse.'
  case 'missing':return 'Für dieses Event sind noch keine GPS-Stützpunkte gespeichert. Streckenlink oder optional GPX unter Goals ergänzen.'
  default:return null
 }
}
