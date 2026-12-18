import {dirs,rays,dist,speed,ring,rules as R} from './rules.js'

// Predict the public timeline, including an optional placement under consideration.
// Ray tests and damage states use the same board representation as the match.
export function forecast(g,trial=null){
 const w=Array(143),map=g.board.slice(),props=new Map(g.props),q=[]
 const add=(i,t,end)=>{(w[i]??=[]).push([t,end])}
 if(trial)props.set(trial.i,trial)
 for(const [i,h] of g.hot)add(i,0,h.until-g.t)
 for(const b of props.values())q.push({t:g.hot.has(b.i)?0:b.left,b})
 for(let n=0;n<5;n++){
  const t=g.time-R.rings[n]+R.warning
  if(t>=0&&t<6)q.push({t,ring:n+1})
 }
 for(const s of g.shots){
   let i=s.i,k=1
   for(;k<=13;k++){
     const target=i+s.d
     if(map[target])break
     i=target
     if(map[i+s.d]||props.has(i)||g.occupied(i))break
   }
   q.push({t:(k-s.travel)/R.shot,b:{i,range:1,impact:true}})
 }
 while(q.length){
   q.sort((a,b)=>b.t-a.t)
   const {b,t,ring:n}=q.pop()
   if(n){
     for(let i=14;i<129;i++)if(ring(i)===n&&map[i]!==1){map[i]=1;props.delete(i);add(i,t,Infinity)}
     continue
   }
   if(!b.impact&&!props.delete(b.i)||map[b.i]===1)continue
   for(const i of rays(map,b.i,b.range)){
     add(i,t,t+R.fire)
     if(map[i]>=2)map[i]=map[i]===3?4:0
     if(props.has(i))q.push({t,b:props.get(i)})
   }
 }
 return w
}
export const risky=(w,i,a,b)=>w[i]?.some(([x,y])=>x<=b&&a<y)??false
function routes(g,a,w,max){
 const list=[{i:a.i,n:0,d:-1}],seen=new Set([a.i]),secs=1/speed(a)
 for(let j=0;j<list.length;j++){
  const here=list[j]
  if(here.n>=max)continue
  for(let d=0;d<4;d++){
    const q=here.i+dirs[d]
    if(seen.has(q)||!g.free(q)||risky(w,q,here.n*secs,(here.n+1)*secs+.097))continue
    seen.add(q);list.push({i:q,n:here.n+1,d:here.n?here.d:d})
  }
 }
 return list
}
function escape(g,a){
 const w=forecast(g,{i:a.i,range:a.range,left:R.fuse})
 if(risky(w,a.i,0,.22))return false
 return routes(g,a,w,8).find(r=>r.n&&!risky(w,r.i,(r.n-1)/speed(a),R.fuse+R.fire+.15))
}
export function decide(g,a){
 const role=(a.id-1)%3,w=forecast(g),urgent=risky(w,a.i,0,1.49)
 const enemies=g.actors.filter(b=>b!==a&&b.alive).sort((u,v)=>dist(a.i,u.i)-dist(a.i,v.i))
 if(!enemies.length)return -1
 const enemy=enemies[0]
 const line=rays(g.board,a.i,a.range),exposed=enemies.some(b=>line.includes(b.i))
 const beside=dirs.some(d=>g.board[a.i+d]>=2)
 const cooldown=!(a.again>g.t)
 if(!urgent&&cooldown&&g.used(a)<R.capacity&&!g.props.has(a.i)&&(beside||exposed)){
   const way=escape(g,a)
   if(way&&g.brain()<(exposed?.79:[.64,.93,.76][role])){
      g.place(a);a.again=g.t+.9+g.brain()*1.66;a.plan=way.i;a.until=g.t+.7
      return way.d
   }
 }
 if(!urgent&&a.ammo&&a.reload<=0&&dist(a.i,enemy.i)>1){
   for(let d=0;d<4;d++)for(let t=1;t<11;t++){
     const q=a.i+t*dirs[d]
     if(g.board[q]||g.props.has(q))break
     if(q===enemy.i){a.face=d;g.shoot(a);a.think=g.t+.16;return -1}
   }
 }
 let best=-Infinity,pick
 const late=g.time<29
 for(const r of routes(g,a,w,11)){
   if(!r.n)continue
   const eta=(r.n-1)/speed(a),safe=!risky(w,r.i,eta,eta+(urgent?2.8:1.58))
   const near=dist(enemy.i,r.i)
   const prize=g.loot.has(r.i)
   const crate=dirs.some(d=>g.board[r.i+d]>=2)
   const aligned=near<=a.range&&rays(g.board,r.i,a.range).includes(enemy.i)
   const score=(safe?0:-20)+(r.i===a.plan&&g.t<a.until?5:0)+(prize?[6,12,10][role]:0)
     +(aligned?[7,2,6][role]:0)+(crate?[2,5,3][role]:0)
     -near*[1.29,.55,1.1][role]-r.n*(urgent?1.66:.61)
     +(late?ring(r.i)*1.92:0)-(a.i+dirs[r.d]===a.prev?2.16:0)+g.brain()*.9
   if(score>best){best=score;pick=r}
 }
 a.think=g.t+(urgent?.04:.081+g.brain()*.16)
 if(!pick||best< -18&&!urgent){a.think=g.t+.083+g.brain()*.11;return -1}
 if(a.plan!==pick.i){a.plan=pick.i;a.until=g.t+.41+g.brain()*.33}
 return pick.d
}
