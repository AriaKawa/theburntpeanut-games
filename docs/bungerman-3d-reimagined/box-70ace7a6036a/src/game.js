import {rules as R,cast,spawns,dirs,random,X,Y,layout,rays,speed,perimeter} from './rules.js'
import {decide} from './bots.js'
const eps=1e-8
export class Game{
  constructor(fighter=0,map=0,seed=1,round=1,score=0){
    this.map=map; this.round=round; this.seed=seed; this.score=score
    this.board=layout(map,round,seed); this.roll=random(seed^0xbadf00d); this.brain=random(seed^0x712071)
    this.count=3; this.time=R.times[round-1]; this.t=0; this.phase='ready'; this.reason=''
    this.nextRing=0; this.warn=null; this.drop=0; this.uid=0
    this.props=new Map();this.loot=new Map();this.hot=new Map();this.shots=[];this.events=[]
    const others=cast.map((_,i)=>i).filter(k=>k!==fighter)
    this.actors=spawns.slice(0,round+3).map((i,id)=>({
      id,kind:id?others[(id-1)%3]:fighter,alive:true,i,x:X(i),y:Y(i),px:X(i),py:Y(i),
      face:2,move:0,run:0,walk:0,prev:-1,turn:-1,guard:id?0:R.guard,
      boost:0,ammo:0,reload:0,range:R.range,pose:null,hand:null,think:R.delay+id*.041,plan:-1
    }))
    this.p=this.actors[0]
  }
  event(type,i,a,extra={}){this.events.push({type,i,id:a?.id??0,...extra})}
  start(){if(this.phase==='ready'){this.phase='count';this.event('count',this.p.i,this.p,{n:3})}}
  pause(){if(['play','count'].includes(this.phase)){this.paused=this.phase;this.phase='pause'}}
  resume(){if(this.phase==='pause')this.phase=this.paused}
  next(seed){if(this.phase==='clear')return new Game(this.p.kind,this.map,seed,this.round+1,this.score)}
  occupied(i){return this.actors.find(a=>a.i===i&&a.alive)}
  free(i){return !this.board[i]&&!this.occupied(i)&&!this.props.has(i)}
  used(a){let n=0; for(const b of this.props.values())if(b.a===a)n++;return n}
  place(a){
    if(!a.alive||this.phase!=='play')return false
    const i=a.i, fail=this.used(a)>=R.capacity?'full':this.props.has(i)||this.board[i]?'blocked':''
    if(fail){if(!a.id)this.event(fail,i,a);return false}
    if(a.hand)a.hand.landed=true
    const b={a,i,uid:++this.uid,range:a.range,age:0,left:R.fuse,landed:false,startGap:a.move,rate:speed(a)}
    this.props.set(i,b);a.hand=b;this.event('plant',i,a);return true
  }
  shoot(a){
    if(!a.alive||this.phase!=='play')return
    if(!a.ammo||a.reload>0){if(!a.id)this.event('empty',a.i,a);return}
    a.ammo--;a.reload=R.cooldown;a.pose={type:'shoot',at:this.t}
    this.shots.push({a,i:a.i,d:dirs[a.face],travel:0,age:0});this.event('shoot',a.i,a)
  }
  move(a,dt,dir,old=-1){
    let budget=dt*speed(a),step=0
    while(budget>eps){
      if(a.move<=eps){
        let d=dir
        if(a.id&&this.t>=a.think&&!this.scripted)d=decide(this,a)
        if(d<0)break
        if(!this.free(a.i+dirs[d])){
          if(old>=0&&this.free(a.i+dirs[old]))d=old
          else {a.face=d; break}
        }
        if(a.face!==d)a.turn=this.t
        a.face=d;a.prev=a.i;a.i+=dirs[d];a.move=1
      }
      const s=Math.min(a.move,budget)
      a.move-=s;budget-=s;step+=s
      a.x=X(a.i)+(X(a.prev)-X(a.i))*a.move;a.y=Y(a.i)+(Y(a.prev)-Y(a.i))*a.move
    }
    const f=Math.floor(a.walk*2)
    a.walk+=step/cast[a.kind].stride
    if(Math.floor(a.walk*2)!==f)this.event('step',a.i,a,{fast:a.boost>0,kind:a.kind})
    a.run=step?Math.min(1,a.run+dt*18):Math.max(0,a.run-dt*10)
  }
  collect(a){
    const k=this.loot.get(a.i)?.kind
    if(k==null)return
    this.loot.delete(a.i)
    if(k===0)a.range=Math.min(R.maxRange,a.range+1)
    if(k===1)a.boost=R.boostTime
    if(k===2)a.ammo=Math.min(R.ammo,a.ammo+R.charge)
    if(!a.id)this.score+=R.points.item
    a.collect=this.t;this.event('item'+k,a.i,a,{kind:k})
  }
  break(i,a){
    if(this.board[i]===3){this.board[i]=4;this.event('dent',i,a);return}
    this.event(this.board[i]===4?'metal':'wood',i,a)
    this.board[i]=0;if(!a.id)this.score+=R.points.crate
    if(this.roll()<R.drop){
      this.loot.set(i,{kind:R.loot[this.drop++%4],at:this.t});this.event('reveal',i,a)
    }
  }
  react(queue){
    for(let n=0;n<queue.length;n++){
      const b=queue[n]
      if(!b.impact){
        if(this.props.get(b.i)!==b)continue
        this.props.delete(b.i)
        if(b.a.hand===b)b.a.hand=null
      }
      this.event(b.impact?'impact':b.left>eps?'chain':'burst',b.i,b.a)
      for(const i of rays(this.board,b.i,b.range)){
        if(this.board[i]>=2)this.break(i,b.a)
        const prev=this.hot.get(i)
        this.hot.set(i,{a:prev?.a??b.a,from:b.i,until:this.t+R.fire})
        const q=this.props.get(i)
        if(q)queue.push(q)
      }
    }
  }
  updateProps(dt){
    const queue=[]
    for(const b of this.props.values()){
      const left=b.left; b.age+=dt;b.left-=dt
      if(!b.landed&&(b.age>=.158||b.a.hand!==b)){
        b.landed=true;this.event('land',b.i,b.a)
      }
      if(b.age>=.36&&b.a.hand===b)b.a.hand=null
      if(b.left<=eps||this.hot.has(b.i))queue.push(b)
      else for(const threshold of [.68,.28])if(left>threshold&&b.left<=threshold)this.event('tick',b.i,b.a)
    }
    for(let j=this.shots.length-1;j>=0;j--){
      const s=this.shots[j];s.age+=dt;s.travel+=R.shot*dt
      let end=false
      while(s.travel>=1-eps){
        s.travel--; const q=s.i+s.d
        if(this.board[q])end=true
        else {s.i=q;end=this.props.has(q)||!!this.occupied(q)||!!this.board[q+s.d]}
        if(end)break
      }
      if(end)queue.push({impact:true,i:s.i,a:s.a,range:1})
      if(end||s.age>=R.life)this.shots.splice(j,1)
    }
    this.react(queue)
  }
  out(a,by,reason){
    if(!a.alive)return
    a.alive=false;a.down=this.t;a.hand=null
    if(a.id)this.score+=by===this.p?R.points.ko:R.points.out
    else this.reason=reason
    this.event('out',a.i,a,{by:by?.id,kind:a.kind})
  }
  walls(){
    if(this.nextRing<5&&this.time<=R.rings[this.nextRing]+eps){
      const cells=perimeter(this.board,++this.nextRing)
      this.warn={cells,at:this.t+R.warning}
      this.event(this.nextRing===1?'closing':'warn',this.p.i)
    }
    if(this.warn&&this.t>=this.warn.at-eps){
      for(const i of this.warn.cells){
        const a=this.occupied(i)
        if(a)this.out(a,null,'Caught by the closing walls')
        const b=this.props.get(i)
        if(b&&b.a.hand===b)b.a.hand=null
        if(this.loot.has(i))this.event('lost',i)
        this.board[i]=1;this.props.delete(i);this.loot.delete(i);this.hot.delete(i)
      }
      this.shots=this.shots.filter(s=>!this.board[s.i]);this.warn=null;this.event('slam',this.p.i)
    }
  }
  result(){
    if(!this.p.alive||this.time<=eps){
      this.reason||='Time ran out';this.phase='loss'
    }else if(this.actors.every(a=>!a.id||!a.alive)){
      this.score+=R.points.clear+R.points.second*Math.ceil(this.time-eps)
      this.phase=this.round===3?'win':'clear'
    }else return
    this.event(this.phase,this.p.i)
  }
  tick(input={},dt=R.step){
    if(this.phase==='count'){
      const n=Math.ceil(this.count-eps)
      this.count=Math.max(0,this.count-dt)
      if(this.count<=eps){this.phase='play';this.count=0;this.event('go',this.p.i)}
      else if(n!==Math.ceil(this.count-eps))this.event('count',this.p.i,this.p,{n:n-1})
      return
    }
    if(this.phase!=='play')return
    this.t+=dt;this.time=Math.max(0,R.times[this.round-1]-this.t)
    for(const [i,h] of this.hot)if(h.until<=this.t+eps)this.hot.delete(i)
    this.walls()
    for(const a of this.actors){
      a.px=a.x;a.py=a.y
      if(!a.alive)continue
      a.guard=a.guard<=dt+eps?0:a.guard-dt;a.reload=a.reload<=dt+eps?0:a.reload-dt
      if(a.boost>0&&(a.boost-=dt)<=eps){a.boost=0;this.event('expire',a.i,a)}
      if(!a.id){if(input.bomb)this.place(a);if(input.fire)this.shoot(a)}
      this.move(a,dt,a.id?input.bots?.[a.id]??-1:input.dir??-1,a.id?-1:input.old)
      this.collect(a)
    }
    this.updateProps(dt)
    for(const a of this.actors)if(a.alive&&a.guard<=eps&&this.hot.has(a.i)){
      const by=this.hot.get(a.i).a
      this.out(a,by,by===a?'Caught in your own blast':'Caught by '+cast[by.kind].name)
    }
    this.result()
  }
}
