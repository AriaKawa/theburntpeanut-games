export const rules = Object.freeze({
  width:13,height:11,speed:5.4,boost:7.02,boostTime:10, capacity:2, fuse:2.45, fire:.46,
  range:2, maxRange:5, drop:.35, charge:3, ammo:6, shot:9, cooldown:.6, life:3,
  warning:1.5, rings:[25,20,15,10,5], guard:1.2, delay:1.5, times:[75,70,65],
  points:{crate:20,item:75,ko:350,out:150,clear:500,second:10},
  cover:.72,steel:.25, step:1/120, loot:[0,1,0,2]
})
export const cast=[
  {id:'peanut',name:'Burnt Peanut',stride:1.91,ink:'#e54134',color:'#ffbb29'},
  {id:'hutch',name:'Hutch',stride:2.04,ink:'#2e8067',color:'#66cfaa'},
  {id:'ninja',name:'Ninja',stride:1.82,ink:'#2360d7',color:'#60cfff'},
  {id:'tpain',name:'T-Pain',stride:1.96,ink:'#7d37be',color:'#c98af9'}]
export const maps=['Peanut Garden','Roast Foundry','Neon Arcade']
export const items=['range','speed','rpg']
export const spawns=[14,128,24,118,72,96], dirs=[-13,1,13,-1]
export const X=i=>i%13, Y=i=>Math.floor(i/13), cell=(x,y)=>x+y*13
export const dist=(a,b)=>Math.abs(X(a)-X(b))+Math.abs(Y(a)-Y(b))
export const ring=i=>Math.min(X(i),12-X(i),Y(i),10-Y(i))
export function random(n){
  return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0; return n/4294967296}
}
export function layout(map,round,seed){
  const rand=random(seed), open=[], b=new Uint8Array(143)
  for(let i=0;i<143;i++){
    const x=X(i),y=Y(i), near=spawns.some(s=>dist(i,s)<2)
    if(!ring(i)||(map===0?!(x%2||y%2):!near&&(map===1?
      [4,8].includes(x)&&[2,3,4,6,7,8].includes(y):
      [3,4,8,9].includes(x)&&[3,4,7,8].includes(y)))) b[i]=1
    else if(spawns.slice(0,round+3).every(s=>dist(i,s)>2)) open.push(i)
  }
  for(let i=open.length-1;i>0;i--){const j=Math.floor(rand()*(i+1)); [open[i],open[j]]=[open[j],open[i]]}
  const count=Math.round(open.length*rules.cover)
  open.slice(0,count).forEach((v,i)=>b[v]=i<Math.round(count*rules.steel)?3:2)
  // At a Garden corner both possible turns can fall one cell beyond
  // the exclusion radius. Swap a cover piece with a spare cell if needed.
  const routes=new Set()
  for(const s of spawns.slice(0,round+3)){
    const turns=[]
    for(const d of dirs)for(const e of dirs)if(d!==e&&d!==-e){
      for(const n of [1,2])if(!b[s+d]&&!b[s+n*d]&&b[s+n*d+e]!==1)turns.push(s+n*d+e)
    }
    const exit=turns.find(i=>!b[i])??turns[0]
    routes.add(exit)
    if(b[exit]){
      const spare=open.find(i=>!b[i]&&!routes.has(i))
      b[spare]=b[exit];b[exit]=0
    }
  }
  return b
}
export function rays(b,i,len){
  const cells=[i]
  for(const d of dirs) for(let k=1;k<=len;k++){
    const q=i+d*k
    if(b[q]===1||b[q]===undefined) break
    cells.push(q)
    if(b[q])break
  }
  return cells
}
export const speed=a=>a.boost>0?rules.boost:rules.speed
export const perimeter=(b,n)=>Array.from(b.keys()).filter(i=>ring(i)===n&&b[i]!==1)
