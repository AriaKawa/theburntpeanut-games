import * as T from '../vendor/three.module.js'
export function more({map,put,box,motion,root}){
 if(map===1){
  put('Roaster',5.83,0,-.85,1.235)
  const wheel=motion('Drum',5.83,1.64,.216,1.215),gears=[]
  for(const x of [.31,1.74,9.62,11.49,12.35])put('Stack',x,0,-.77,.83+x%1*.74)
  for(let j=0;j<4;j++)gears.push(motion('Cog',1.11+j*1.021,.82,-.06,.92))
  for(const x of [-.76,12.76]){
    box('#222942',x,.19,5,.56,.39,11.6)
    for(let j=0;j<11;j++){
      if(j%3===0)put('Stack',x,.11,j,.62)
      else put('Cog',x,.41,j,.52,.51,.51,Math.PI/2)
    }
  }
  const chute=box('#be5a35',8.26,.922,-.472,1.36,.46,.71)
  const nuts=Array.from({length:14},()=>motion('Nut',6,1,-.41,.69))
  const steam=Array.from({length:6},()=>{const puff=box('#e9bbc0',0,0,0,.1,.1,.1);puff.rotation.z=.61;return puff})
  this.animateLand=(t,win)=>{
   wheel.rotation.z=t*.72
   gears.forEach((ob,j)=>ob.rotation.z=t*(j%2?-1:1)*.71)
   chute.rotation.z=Math.sin(t*2)*.26
   steam.forEach((m,i)=>{
     const k=(t*.65+i/6)%1;m.position.set(1.74+.2*Math.sin(t+i),3.16+k*1.61,-.63);m.scale.setScalar(Math.sin(k*Math.PI)*.29)
   })
   nuts.forEach((m,i)=>{
     m.visible=win;const u=(t+i/14)%1;m.position.set(6+2.41*u,1.96-1.81*u*u,-.247);m.rotation.z=t*2+i
   })
  }
 }else{
  put('Cabinet',6,0,-.848,1.19)
  const reels=[-1,0,1].map(k=>motion('Reel',6+k*1.563,1.799,.166,1.183))
  for(const x of [.437,2.14,9.88,11.74])put('PrizeShelf',x,0,-.694,.98)
  const bulbs=[]
  for(const x of [-.749,12.758]){
   box('#523177',x,.148,5,.45,.293,11.54)
   for(let i=0;i<19;i++)bulbs.push(motion('Bulb',x,.281,-.34+i*.59))
  }
  for(const x of [.2,11.8])put('PrizeShelf',x,-.36,10.739,.856)
  const ticket=Array.from({length:12},()=>box('#ffbe33',6,.833,-.393,.704,.038,.233))
  this.animateLand=(t,win)=>{
   reels.forEach((r,i)=>r.rotation.x=win?0:Math.PI*2*Math.min(1,Math.max(0,(t%9-i*.401)*1.25)))
   bulbs.forEach((b,j)=>b.scale.setScalar(.87+.26*Math.sin(j*.982+t*3.14)))
   ticket.forEach((m,i)=>{m.visible=win;m.position.set(6,.53+.45*Math.sin(t+i*.66),-.4+i*.226)})
  }
 }
}
