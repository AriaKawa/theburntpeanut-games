import {X,Y,dirs,cast,random,rays} from './rules.js'
import {fighter,clamp,bomb,icon} from './puppet.js'
import {star} from './stage.js'
const ink='#241831',gold='#ffca36',paper='#fff5d9'
export class Ink{
 constructor(canvas){
  this.ctx=canvas.getContext('2d')
  this.pool=Array.from({length:148},()=>({life:0}));this.reset()
 }
 reset(){this.at=0;this.rand=random(1031);this.kick=0;this.tokens=[];this.end=0;for(const q of this.pool)q.life=0}
 spawn(i,n,col,power=1,air=false){
  for(let j=0;j<n;j++){
   const q=this.pool[this.at++%this.pool.length],r=this.rand
   Object.assign(q,{x:X(i),y:Y(i),u:(r()-.5)*power*2,v:(r()-.5)*power*2,s:(.047+r()*.079)*power,age:0,life:.19+r()*.29+(air?.54:0),col:col[j%col.length],h:air?2.5:.16,up:1.6+r()*1.4})
  }
 }
 event(e,g){
  switch(e.type){
   case 'wood':case 'metal':case 'dent':this.spawn(e.i,e.type==='dent'?4:8,e.type==='wood'?['#b06127','#ffd88c',paper]:['#547291','#eeeeed','#a4bcc6']);break
   case 'land':case 'lost':this.spawn(e.i,5,[paper,'#efcf8d'],.59);break
   case 'out':this.spawn(e.i,10,[cast[e.kind].color,paper,ink],1.2);break
   case 'step':if(e.fast)this.spawn(e.i,3,[paper],.51);break
   case 'burst':case 'chain':case 'impact':
     if(Math.hypot(g.p.x-X(e.i),g.p.y-Y(e.i))<4)this.kick=.175
     this.spawn(e.i,7,['#ffe79a','#fff4ce']);break
   case 'item0':case 'item1':case 'item2':this.tokens.push({...e,age:0});break
   case 'clear':case 'win':for(let x=1;x<=11;x++)this.spawn(13+x,9,[paper,gold,'#fd5264','#5adcd3'],1.59,true);break
  }
 }
 advance(dt){
  this.kick=Math.max(0,this.kick-dt)
  for(const q of this.pool)if(q.life>0){q.life-=dt;q.age+=dt}
  for(const it of this.tokens)it.age+=dt
  if(this.tokens.length&&this.tokens[0].age>.33)this.tokens.shift()
 }
 render(stage,g,t,opt,alpha=1){
  const c=this.ctx,z=stage.zoom,w=stage.w,h=stage.h,project=(i,v=0)=>stage.project(X(i),Y(i),v),reduce=opt.reduce
  c.clearRect(0,0,w,h);c.lineJoin='round';c.lineCap='round'
  const shadow=(x,y,s,amp=1)=>{
    c.save();c.translate(x,y);c.scale(s,s*.34)
    c.globalAlpha=amp
    for(let j=1;j<=5;j++){c.beginPath();c.arc(0,0,j/5,0,Math.PI*2);c.fillStyle='#2d19381d';c.fill()}c.restore()
  }
  function tile(i,r,fill,line,thick=2,height=.035){
    c.beginPath()
    for(const [dx,dy] of [[-r,-r],[r,-r],[r,r],[-r,r]])c.lineTo(...stage.project(X(i)+dx,Y(i)+dy,height))
    c.closePath()
    if(fill){c.fillStyle=fill;c.fill()}
    if(line){c.strokeStyle=line;c.lineWidth=thick;c.stroke()}
  }
  if(!opt.menu){
   const [xx,yy]=project(g.p.i)
   c.lineWidth=Math.max(2,z*.049);c.strokeStyle='#2145ad'
   for(const u of [-1,1])for(const v of [-1,1]){
     c.beginPath();c.moveTo(xx+u*.223*z,yy+v*.194*z);c.lineTo(xx+u*.415*z,yy+v*.194*z);c.lineTo(xx+u*.415*z,yy+v*.087*z);c.stroke()
   }
   if(opt.debug)for(const a of g.actors)if(a.alive)tile(a.i,.46,null,'#f16de6')
  }
  for(const b of g.props.values())if(b.left<.67&&!opt.menu){
    for(const i of rays(g.board,b.i,b.range)){
      if(g.board[i]||g.hot.has(i))continue
      const [x,y]=project(i)
      c.fillStyle='#ab2629';c.fillRect(x-z*.132,y-z*.029,z*.264,z*.058)
      c.fillRect(x-z*.029,y-z*.132,z*.058,z*.264)
    }
  }
  for(const [i,d] of g.hot){
    const [x,y]=project(i),u=d.until-g.t
    tile(i,.484,'#e32a27','#72223a',2)
    tile(i,.41,'#ff8b16','#fff050',Math.max(1,z*.041))
    c.save();c.translate(x,y);c.scale(z,z*.79)
    if(i===d.from)star(c,0,0,.361,'#fffcaa',t*4)
    else{
     c.rotate(Math.atan2(Y(i)-Y(d.from),X(i)-X(d.from)))
     c.fillStyle='#fff7ab';c.beginPath();c.moveTo(-.32,-.24);c.lineTo(.12,-.21);c.lineTo(.05,-.34);c.lineTo(.39,0);c.lineTo(.05,.34);c.lineTo(.12,.21);c.lineTo(-.32,.24);c.lineTo(-.17,0);c.fill()
    }
    if(i===d.from&&u>.335&&!reduce)star(c,0,0,(u-.335)*2.91,'#fffbe1',1)
    c.restore()
  }
  for(const i of g.warn?.cells||[]){
   const h=.03
   tile(i,.491,'#ad2443c9',ink,2,h)
   c.save();c.clip()
   const [x,y]=project(i,h)
   c.strokeStyle=gold;c.lineWidth=z*.121
   for(let j=-3;j<4;j++){c.beginPath();c.moveTo(x+z*(j*.344+(reduce?0:t*1.6%.344)),y-z*.55);c.lineTo(x+z*(j*.344-.61+(reduce?0:t*1.6%.344)),y+z*.55);c.stroke()}
   const k=g.nextRing
   c.translate(x,y)
   c.rotate(Y(i)===k?Math.PI/2:Y(i)===10-k?-Math.PI/2:X(i)===k?0:Math.PI)
   c.translate((reduce?0:Math.sin(t*7.2))*z*.09,0)
   c.beginPath();c.moveTo(-z*.107,-z*.157);c.lineTo(z*.09,0);c.lineTo(-z*.107,z*.157)
   c.strokeStyle=ink;c.lineWidth=z*.126;c.stroke();c.strokeStyle=paper;c.lineWidth=z*.065;c.stroke()
   c.restore()
  }
  for(const [i,l] of g.loot){
   const [x,y]=project(i)
   shadow(x,y,z*.32);c.save();const age=g.t-l.at
   const size=(.837+(reduce?0:Math.max(0,1-age*3)*.163))*z
   c.translate(x,y-z*(.389+(reduce?0:Math.sin(t*3+i)*.044)))
   c.rotate(reduce?0:Math.sin(t*2+i)*.091);c.drawImage(icon(l.kind),-size/2,-size/2,size,size);c.restore()
  }
  const foreground=[],released=new Set()
  for(const b of g.props.values()){
    let [x,y]=project(b.i)
    shadow(x,y,z*.361,b.landed?1:.52)
    const carrying=!b.landed&&b.a.hand===b&&b.a.alive
    const owner=b.a.alive&&b.a.i===b.i
    if(carrying){
      const [ax,ay]=stage.project(b.a.x,b.a.y)
      const dist=Math.hypot(ax-x,ay-y)/z
      const release=clamp((b.startGap+.403)/b.rate,.077,.153)
      if(b.age<release||dist<.396)continue
      released.add(b.uid)
      const f=clamp((.158-b.age)/Math.max(.012,.158-release))
      x+=clamp(ax-x,-z*1.1,z*1.1)*.535*f
      y+=(ay-y-z*.094)*f*.7
    }
    const beat=b.left<.69?Math.sin(b.left*28)*.5+.5:0
    const r=z*(.23+beat*.039)
    if(owner||carrying){foreground.push([x,y,r,beat,b]);continue}
    c.save();c.translate(x,y-r);c.scale(1,b.age<.223?.83:1)
    bomb(c,0,0,r,beat);c.restore()
    c.fillStyle=ink;c.fillRect(x-r*.85,y+1,r*1.7,z*.067)
    c.fillStyle=b.left>.68?gold:'#ff4935';c.fillRect(x-r*.85,y+1,r*1.7*b.left/2.45,z*.048)
  }
  for(const s of g.shots){
    const [x,y]=stage.project(X(s.i)+(X(s.i+s.d)-X(s.i))*s.travel,Y(s.i)+(Y(s.i+s.d)-Y(s.i))*s.travel)
    c.save();c.translate(x,y-z*.22);c.rotate(Math.PI/4+(dirs.indexOf(s.d)-1)*Math.PI/2);c.drawImage(icon(2),-z*.44,-z*.44,z*.88,z*.88);c.restore()
  }
  for(const a of [...g.actors].sort((a,b)=>a.y-b.y)){
    const fallen=a.alive?0:g.t-a.down+this.end
    if(!a.alive&&fallen>.53)continue
    const [x,y]=stage.project(a.px+(a.x-a.px)*alpha,a.py+(a.y-a.py)*alpha)
    if(x<-z||x>w+z||y<-z||y>h+2*z)continue
    const H=z*(a.kind===1?1.185:1.259)*(opt.menu?1.07:1)
    const step=Math.cos(a.walk*Math.PI*2)*a.run
    shadow(x+z*.044,y-z*.016,H*(a.kind===1?.407:.345),.87)
    for(const f of [-1,1])shadow(x+f*H*(a.face%2?.116*step:a.kind===1?.187:.123),y-z*.014,H*.128,clamp(1.1-f*step))
    c.save();c.translate(x,y)
    if(opt.menu&&opt.opening>0&&!reduce){
      const rise=clamp((1-Math.sqrt(opt.opening))*1.8-a.id*.17)
      c.scale(1,.04+.96*rise+.17*Math.sin(rise*Math.PI))
    }
    if(!a.alive){
      const v=reduce?0:clamp((fallen-.1)/.43)
      c.translate(z*v*.72,-Math.sin(v*Math.PI)*z*.86);c.rotate(v*4);c.scale(1-v*.56,1-v*.91)
    }
    const b=a.hand,drop=b?.age??-1,hold=b&&!b.landed&&!released.has(b.uid),dir=a.face
    const props={k:a.kind,t:t+a.id*.731,dir,walk:a.walk,run:a.run,lag:reduce?0:Math.sin(clamp((g.t-a.turn)*4.6)*Math.PI)*.182,
      drop,hold,soft:opt.soft,hit:!a.alive?1:0,collect:clamp(1-(g.t-(a.collect??-4))*4),
      shoot:!b&&a.pose&&g.t-a.pose.at<.23?1:0,badge:a.id>3?a.id-3:0}
    if(hold){
     const [tx,ty]=project(b.i),q=clamp((drop-.031)/.097)
     props.gx=180+clamp((tx-x)/H*(dir===3?-1:1)*400,-122,122)*q
     props.gy=263+clamp(68+(ty-y)/H*400,8,102)*q
    }
    if(!a.id&&['clear','win'].includes(g.phase)){
      props.win=true;props.dir=2;props.walk=props.run=0
      if(!reduce&&a.kind===0)c.translate(0,-H*.21*Math.sin(clamp(this.end/.71)*Math.PI))
    }
    fighter(c,0,0,H,props)
    if(!a.alive)star(c,.28*H,-.86*H,H*.17,gold,1)
    c.restore()
    if(a.id>3&&a.alive)star(c,x+z*.381,y-H*.862,z*.125,a.id===4?'#fa3561':'#75e5ff')
    if(!a.id&&a.alive&&!opt.menu){
      const s=clamp(z*.48,19,32),dy=Math.max(4,y-H-s*1.06)
      c.save();c.translate(x,dy);c.fillStyle=ink;c.beginPath();c.roundRect(-s*.74,0,s*1.48,s*.817,4);c.fill()
      c.lineWidth=1.7;c.strokeStyle=paper;c.stroke();c.fillStyle=ink;c.beginPath();c.moveTo(-s*.28,s*.72);c.lineTo(0,s*1.08);c.lineTo(s*.28,s*.72);c.fill()
      c.fillStyle=gold;c.font=s*.68+'px Show';c.textAlign='center';c.fillText('P1',0,s*.642);c.restore()
    }
  }
  for(const [x,y,r,beat,b] of foreground){
    c.save();c.translate(x,y-r);c.scale(1,b.landed&&b.age<.216?.845:1)
    bomb(c,0,0,r,beat);c.restore()
    if(b.landed){
     c.fillStyle=ink;c.fillRect(x-r*.85,y+1,r*1.7,z*.067)
     c.fillStyle=b.left>.68?gold:'#ff4935';c.fillRect(x-r*.85,y+1,r*1.7*b.left/2.45,z*.048)
    }
  }
  for(const it of this.tokens){
    const a=g.actors[it.id],d=it.age/.33,[x,y]=stage.project(a.x,a.y),s=z*.68*(1-d)
    c.drawImage(icon(it.kind),x-s/2,y-z*(.68+d*.61),s,s)
  }
  if(!reduce)for(const q of this.pool)if(q.life>0){
    const u=1-Math.exp(-q.age*3),[x,y]=stage.project(q.x+q.u*u,q.y+q.v*u,Math.max(0,q.h+q.up*q.age-6*q.age*q.age))
    c.save();c.translate(x,y);c.rotate(q.age*11);c.globalAlpha=clamp(q.life*6);c.fillStyle=q.col;c.fillRect(0,0,q.s*z,q.s*z*.56);c.restore()
  }
  if(!reduce&&g.map===0&&['win','clear'].includes(g.phase)){
   for(let n=0;n<9;n++){
     const u=clamp(this.end*1.64-n*.024)
     const [x,y]=stage.project(1.8+n*.69+u*2.8,1.3+Math.sin(n*4),.45+u*4)
     const flap=Math.sin(u*15+n)*z*.19
     c.fillStyle=paper;c.strokeStyle='#773b45';c.lineWidth=1
     c.beginPath();c.moveTo(x-z*.31,y+flap);c.lineTo(x,y);c.lineTo(x+z*.28,y+flap);c.lineTo(x,y+z*.157);c.closePath();c.fill();c.stroke()
   }
  }
  if(!opt.menu)for(const b of g.props.values()){
    const [x,y]=project(b.i)
    if(b.left<1.3&&(x<0||y<0||x>w||y>h)&&rays(g.board,b.i,b.range).some(i=>Math.abs(X(i)-X(g.p.i))+Math.abs(Y(i)-Y(g.p.i))<3)){
      c.save();c.translate(clamp(x,15,w-15),clamp(y,96,h-80));c.rotate(Math.atan2(y-h*.5,x-w*.5))
      c.fillStyle='#f23839';c.beginPath();c.moveTo(-10,-10);c.lineTo(10,0);c.lineTo(-10,10);c.closePath();c.fill();c.strokeStyle=ink;c.lineWidth=2;c.stroke();c.restore()
    }
  }
 }
}
