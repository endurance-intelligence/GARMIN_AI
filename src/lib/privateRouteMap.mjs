/** Owner-confirmed geographic map. Tiles know the visible area, never a
 * route payload, activity ID, timestamp, health metrics or credentials. */
const finite=n=>typeof n==='number'&&Number.isFinite(n)
export function routeMapModel(paths){
 if(!Array.isArray(paths)||!paths.length||paths.length>64||paths.reduce((n,p)=>n+(Array.isArray(p)?p.length:10000),0)>330||paths.some(p=>!Array.isArray(p)||p.length<2||p.some(v=>!Array.isArray(v)||v.length!==2||!finite(v[0])||!finite(v[1])||Math.abs(v[0])>85.05112878||Math.abs(v[1])>180)))return null
 const first=paths[0][0],rad=Math.PI/180
 const project=([lat,lon])=>[(first[1]+(((lon-first[1]+540)%360)-180)+180)/360,(1-Math.asinh(Math.tan(lat*rad))/Math.PI)/2]
 const projected=paths.map(p=>p.map(project)),all=projected.flat()
 const xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys)
 if(maxX===minX&&maxY===minY)return null
 const width=640,height=360,pad=40
 const zoom=Math.max(0,Math.min(17,Math.floor(Math.log2(Math.min((width-2*pad)/Math.max(maxX-minX,1e-12),(height-2*pad)/Math.max(maxY-minY,1e-12))/256))))
 const n=2**zoom,size=n*256
 const left=(minX+maxX)*size/2-width/2,top=(minY+maxY)*size/2-height/2
 const tiles=[]
 for(let x=Math.floor(left/256);x<=Math.floor((left+width-1)/256);x++)for(let y=Math.floor(top/256);y<=Math.floor((top+height-1)/256);y++){
  if(y<0||y>=n)continue
  tiles.push({z:zoom,x:((x%n)+n)%n,y,left:x*256-left,top:y*256-top})
 }
 const lines=projected.map(p=>p.map(([x,y])=>[x*size-left,y*size-top]))
 return {width,height,zoom,tiles,lines,start:lines[0][0],finish:lines.at(-1).at(-1)}
}
