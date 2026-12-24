// Motion for the flat paper cast. Distances are in tiles, time in seconds,
// and pose coordinates in illustration pixels from the middle of the soles.
import { beginPrint, place, unit } from './print.js?v=20261224-online';

export const placeDuration=.36, landingTime=.158;
const cycle = 2*Math.PI, {sin,cos,abs,max,min}=Math;
const clamp=x=>min(1,max(0,x));
const ease=x=>{ x=clamp(x); return x*x*(3-2*x); };
const mix=(a,b,t)=>a+(b-a)*t;
const approach=(x,y,k,dt)=>mix(x,y,1-Math.exp(-k*dt));
const pulse=(t,peak,end)=>ease(t/peak)*(1-ease((t-peak)/(end-peak)));
const reverse={up:'down',down:'up',left:'right',right:'left'};
const cast={
  peanut:{stride:1.83,hips:33,shoulders:59,bounce:1.04,head:1},
  hutch: {stride:2.02,hips:68,shoulders:124,bounce:.73,head:.92},
  ninja: {stride:1.91,hips:33,shoulders:62,bounce:.97,head:.91},
  tpain: {stride:1.95,hips:34,shoulders:64,bounce:.90,head:.94}
};

const states=new WeakMap();
export function stateFor(e) {
  let s=states.get(e);
  if(!s){
    s={x:e.rx,y:e.ry,cycle:.13,motion:0,plant:0,dropX:e.x,hit:0,death:0,pickup:0,recoil:0,
      spin:0,turn:0,facing:e.dir,from:e.dir,perch:0,step:false,
      lift:0,alpha:1,tilt:0,turnAngle:0,flash:0};
    states.set(e,s);
  }
  return s;
}

function advance(s,e,dt,time,reduced,celebrate,bombs) {
  const tune=cast[e.character];
  const distance=Math.hypot(e.rx-s.x,e.ry-s.y);
  const travel=distance<.45 ? distance : 0;
  const running=travel>.0001 && e.alive;
  s.x=e.rx; s.y=e.ry;
  // A stride is locked to travelled distance, including speed boosts.
  // After stopping, ease out the last foot swing rather than snap to rest.
  const old=s.cycle;
  s.cycle=(old+(running ? travel/tune.stride : dt*s.motion*1.6))%1;
  s.step=running && Math.floor(old*2)!==Math.floor(s.cycle*2);
  s.motion=reduced ? 0 : approach(s.motion,Number(running),running?37:24,dt);
  if (s.motion<.002) s.motion=0;
  s.spin=(s.spin+dt*(3.2+s.motion*8.7+(e.speedBoost>0?3:0)))%cycle;
  const direction=celebrate?'down':e.dir;
  if(direction!==s.facing) {
    s.from=s.facing; s.facing=direction;
    s.turnLength=reverse[s.from]===s.facing ? .145:.116;
    s.turn=s.turnLength;
  }
  s.turn=reduced||!e.alive ? 0 : max(0,s.turn-dt);
  const f=s.turn ? s.turn/s.turnLength : 0;
  const opening=f<=.5;
  const flip=reverse[s.from]===s.facing;
  s.dir=opening ? s.facing : s.from;
  s.turnAngle=(opening?1:-1)*(s.facing==='left'?-1:1)*sin(f*Math.PI)**2*(flip?1.24:1.16);

  s.plant=max(0,s.plant-dt);
  s.hit=max(0,s.hit-dt);
  s.pickup=max(0,s.pickup-dt);
  s.recoil=max(0,s.recoil-dt);
  if(!e.alive) s.death+=dt;
  let overlap=0;
  for(const b of bombs) {
    const d2=(e.rx-b.x)**2+(e.ry-b.y)**2;
    overlap=max(overlap,1-d2/.55);
  }
  // Leave the feet close to the floor. A placed prop occupies the foreground.
  s.perch=approach(s.perch,overlap,26,dt);
  const t=placeDuration-s.plant;
  // Give the wrists some of the lateral reach when moving past a drop.
  // The paper stays planted on the actor's path, including at a corner.
  s.aim=s.plant>0 ? Math.tanh((s.dropX-e.rx)*2.7)*38*(s.dir==='left'?-1:1) : 0;
  s.gather=e.alive ? pulse(t,.064,.21) : 0;
  s.reach=e.alive ? pulse(t,.146,.314) : 0;
  s.bend=e.alive ? pulse(t,.136,.27)-.24*pulse(t-.20,.068,.16) : 0;
  s.fire=pulse(.24-s.recoil,.038,.24);
  s.cheer=celebrate ? min(1,(s.cheer||0)+dt*5.7) : 0;
  const pickup=pulse(.36-s.pickup,.10,.36);
  const hit=pulse(s.death,.115,.35);
  const hop=s.cheer*max(0,sin(time*10.5));
  s.lift=reduced?0:17*s.perch+22*pickup+39*hit+42*hop;
  s.tilt=reduced?0:-.09*s.fire+.09*pickup-.28*hit-1.37*ease((s.death-.1)/.54)+.06*hop;
  s.flash=reduced?0:1.35*s.hit/.42+.52*pickup+.23*abs(s.turnAngle);
  s.alpha=1-ease((s.death-.16)/.52);
  if(reduced){s.gather=s.reach=s.bend=s.fire=0;}
}

// The shoe moves backwards at exactly ground speed while in contact. The
// returning foot follows a cubic arc with matching velocity at both ends.
function stride(phase,length,foot){
  const contact=.265;
  const swing=max(0,(phase-contact)/(1-contact));
  const arc=sin(swing*Math.PI);
  const half=contact*length*.5;
  foot.x=phase<contact ? half-phase*length :
    mix(-half,half,ease(swing))-length*(1-contact)*swing*(1-swing)*(1-2*swing);
  foot.y=arc*arc*(41+12*cos(swing*Math.PI));
  // Ease onto the toe, swing through and lead with the heel. Leave the
  // sole level throughout ground contact, including both transitions.
  foot.roll=-.60*sin(swing*cycle)*arc;
}
const shoes=[{},{}];
const reach={};

// Solve a pair of connected links, choosing the side the joint bends toward.
// The joint only needs to stretch in the fully extended part of a sprint.
function joint(x,y,tx,ty,length,bend) {
  const dx=tx-x,dy=ty-y,d=max(.01,Math.hypot(dx,dy));
  const h=Math.sqrt(max(0,length*length-d*d*.25))*bend;
  reach.x=(x+tx)*.5-dy*h/d;
  reach.y=(y+ty)*.5+dx*h/d;
}
function link(piece,x,y,tx,ty,shade,thick=1) {
  const dx=tx-x,dy=ty-y;
  place(piece,x,y,Math.atan2(dx,-dy),thick,Math.hypot(dx,dy)/50,shade);
}

function leg(p,sign){
  const {id,tune,side,back,s,hipX,hipY}=p;
  const foot=shoes[sign<0 ? 0 : 1];
  const strideX=s.motion*foot.x;
  const lift=s.motion*foot.y;
  const depth=side?0:strideX*(back?-1:1);
  const shade=side&&sign>0 ? .58 : 1;
  const hx=hipX+sign*tune.hips*(side ? .29:1);
  const hy=hipY-3;
  const stance=id==='hutch'?48:38;
  const tx=side ? sign*mix(stance,5,s.motion)+strideX : sign*(tune.hips+8+.105*lift);
  const size=(side ? .94:1)+depth*.0011;
  const roll=side ? foot.roll*s.motion : sign*.075*lift/41;
  const ty=32*size+.82*lift-depth*.155;
  // Centre the contact shadow under the outsole, ahead of the ankle.
  const soleX=tx+(side ? 16 : sign*(back ? 2:7))*size;
  const mirror=s.dir==='left'?-1:1;
  if(sign<0) {
    s.lx=mirror*soleX*unit; s.lz=depth*.18*unit; s.lw=1-clamp(lift/39);
  } else {
    s.rx=mirror*soleX*unit; s.rz=depth*.18*unit; s.rw=1-clamp(lift/39);
  }
  if(side){
    // While crouching the ankle can pass through hip height. A two-link
    // solve flips its bend there. Ease the knee forward as the foot passes
    // underneath and keep its clearance above the ankle through the lift.
    const dx=tx-hx;
    const lead=(30+.40*lift)*(1-ease(abs(dx)/132));
    reach.x=(hx+tx)*.5+lead;
    reach.y=ty+Math.hypot((hy-ty)*.45,18)+.007*lead*dx+.18*lift;
  } else {
    joint(hx,hy,tx,ty,55,sign*(back ? .2:.39));
  }
  // Left travel already mirrors the full print. Keep both profiles
  // pointing forward and pair only the toe and heel views at the ankle.
  const shoe=side ? (sign<0?'Shoe':'Inner') : (back?'Heel':'Toe');
  // The inside of the shoe goes down first, so the leg steps into it and
  // the padded collar closes over the ankle.
  place(id+shoe+'Well',tx,ty,roll,(side?1:sign)*size,size,shade);
  link(id+'Leg',hx,hy,reach.x,reach.y,shade);
  link(id+'Shin',reach.x,reach.y,tx,ty,shade);
  place(id+shoe,tx,ty,roll,(side?1:sign)*size,size,shade);
}

// Pendulum swing for running. Named wrist and elbow targets for actions
// are blended into the same chain so a drop can interrupt any stride.
const arms=[{},{}];
function armPose(p,sign) {
  const {s,id,tune,side,back,shoulderY,shoulderX,beat,idle}=p;
  const a=arms[sign<0?0:1];
  const forward=sign*beat;
  const sx=shoulderX+sign*tune.shoulders*(side ? (id==='hutch' ? .40 : .60) : .94);
  const sy=shoulderY+sign*beat*4;
  let ex,ey,tx,ty;
  if(side){
    // Drive the forearm slightly behind the shoulder on each change of direction.
    const follow=sign*cos((s.cycle+.032)*cycle)*s.motion;
    // Fold the elbow as the fist passes the hips so the wrist clears the
    // rising shoe. Preserve the backswing on both sides of the stride.
    const pass=s.motion*(1-follow*follow);
    const rest=1-s.motion;
    const theta=-.64+(.28+.34*sign)*rest+.93*forward+.055*idle;
    const phi=.78+(.29+.08*sign)*rest+1.39*follow+.36*pass+.045*idle;
    ex=sx+57*sin(theta); ey=sy-54*cos(theta)+22*pass+5+2*rest;
    tx=ex+55*sin(phi); ty=ey-51*cos(phi);
  } else {
    // A foreshortened swing still needs room for a cuff. Bend around the
    // elbow instead of pulling the fist straight through it on the upstroke.
    const sweep=back?-forward:forward;
    const towards=clamp(.45*s.motion+.55*sweep);
    ex=sx+sign*(35+10*s.motion+3*idle);
    ey=sy-40+11*s.motion-7*sweep;
    const phi=sign*(.14+.10*idle-(back?1.81:2.18)*towards);
    const length=46+4*towards-6*s.motion*(1-towards);
    tx=ex+length*sin(phi); ty=ey-length*cos(phi);
  }
  // Finish closing both hands around the prop before easing them apart.
  const reachWeight=1-(1-s.gather)*(1-s.reach);
  const action=1-(1-reachWeight)*(1-s.fire);
  // Measure the swing from the downward axis used in the drawings.
  // Blend directions and lengths separately so the forearm cannot collapse
  // and flip the fingers when a reach interrupts a stride.
  let angle=Math.atan2(tx-ex,ey-ty);
  let length=Math.hypot(tx-ex,ty-ey);
  if(action>.001){
    const handX=sign*(53+32*s.reach)+(side?13:0)+s.aim*s.reach;
    const targetX=mix(handX,side?113:sign*84,s.fire);
    const targetY=mix(128-82*s.reach,144,s.fire);
    joint(sx,sy,targetX,targetY,63,sign*.79);
    const dx=targetX-reach.x,dy=reach.y-targetY;
    angle=mix(angle,Math.atan2(dx,dy),action);
    length=mix(length,Math.hypot(dx,dy),action);
    tx=mix(tx,targetX,action); ty=mix(ty,targetY,action);
  }
  if(s.cheer){
    const lift=ease(s.cheer);
    // Lift outside the cheeks and keep both elbows clear of the eyes.
    const spread=side ? 142 : min(tune.shoulders+85,176);
    tx=mix(tx,sign*spread,lift);
    ty=mix(ty,269+idle*10,lift);
    angle=mix(angle,(side?1:-sign)*3.08,lift);
    length=mix(length,67,lift);
  }
  // The elbow leads the hand when the wrist rolls up. Limit its outward
  // travel to the edge of the shoulder arc and keep the forearm connected.
  const offset=length*sin(angle);
  ex=tx-offset;
  if(abs(ex)>176) ex=Math.sign(ex)*(176+10*Math.tanh((abs(ex)-176)/10));
  a.sx=sx; a.sy=sy; a.tx=ex+offset; a.ty=ty;
  a.ex=ex;
  a.ey=ty+length*cos(angle);
  a.shade=side&&sign>0 ? .64 : 1;
  a.angle=angle;
  a.size=(id==='peanut' ? .94 : id==='hutch' ? 1.09 : .97)+.048*forward;
  a.sign=sign;
  a.pose=reachWeight>.50?'Cup':back&&!s.cheer?'BackHand':'Fist';
}
function upper(id,a){
  link(id+'Sleeve',a.sx,a.sy,a.ex,a.ey,a.shade);
}
function fore(id,a){
  link(id+'Wrist',a.ex,a.ey,a.tx,a.ty,a.shade);
  place(id+a.pose,a.tx,a.ty,a.angle,-a.sign*a.size,a.size,a.shade);
}

// Locations on the torso rotate around its lower attachment point.
function chest(p){
  const {id,s,hipX:x,hipY:y,lean,neckX,neckY,side,back,tune,time}=p;
  const blink=(time+1.3)%3.85<.09 && !p.reduced;
  const nod=.035*p.beat-.10*s.reach+.09*s.gather;
  const tilt=lean*.64+nod;
  if(id==='peanut'){
    const width=side ? .91:1;
    place(back?'nutBack':'nut',x,y-8,lean,width,1);
    if(!back){
      const fx=side?26:-10;
      place(blink?'nutBlink':'nutFace',x+fx-lean*122,y+122,tilt,side ? .75:1,1);
    }
    const capX=x-21-lean*225,capY=y+225+3*p.idle;
    place(back?'nutCapBack':'nutCap',capX,capY,tilt,width,1);
    const propX=capX-2-tilt*16;
    const spin=p.reduced?0:s.spin;
    place('prop',propX,capY+16,tilt+.06*sin(spin),.18+.82*Math.sqrt(.015+.985*cos(spin)**2),1);
    place('pin',propX,capY+16,tilt,1,1);
    return;
  }
  if(id==='hutch'){
    // Give the broad hem room above the shoes on the way down to a drop.
    const shirt=side?'hutchSide':back?'hutchRear':'hutchBody';
    place(shirt,x,y-13+8*s.bend,lean*.58,1,1.01);
  }else{
    place(id+(back?'Rear':'Body'),x,y-13,lean,side ? .94:1,1.03);
  }
  if(id==='tpain'&&!back){
    place('chain',x+18-lean*84,y+80,lean+.17*p.beat+.06*p.idle,.99,.99);
  }
  const head=id+(back?'Back':blink&&id!=='tpain'?'Blink':'Face');
  const width=tune.head*(side ? .92:1);
  const hx=neckX+(side?16:-4),hy=neckY+(id==='hutch'?2:0);
  const scarf=.15+.38*s.motion+.14*sin(time*4.4)+p.beat*.15;
  if(id==='ninja'&&!back)place('tails',hx-73,hy+73,scarf,1,1);
  place(head,hx,hy,tilt,width,tune.head);
  if(id==='ninja'&&back)place('tails',hx-39,hy+73,scarf,.9,.93);
}

const pose = {};
export function drawFighter(slot,e,dt,time,reduced,celebrate,bombs){
  const s=stateFor(e);
  advance(s,e,dt,time,reduced,celebrate,bombs);
  if(s.alpha<=0) return s;
  const id=e.character,tune=cast[id],side=s.dir==='left'||s.dir==='right',back=s.dir==='up';
  const phase=s.cycle;
  const second=(phase+.5)%1;
  const length=tune.stride/unit;
  stride(phase,length,shoes[0]);
  stride(second,length,shoes[1]);
  const t=reduced?0:time;
  const beat=cos((phase+.069)*cycle)*s.motion;
  const land=cos((phase-.09)*cycle*2)*s.motion;
  const idle=sin(t*2.95)*(1-s.motion);
  const hipX=side?0:-beat*7;
  const hipY=(id==='peanut'?101:98)+idle*2-(7.4*land+2*s.motion)*tune.bounce-25*s.bend;
  const lean=(side?-.135*s.motion:.06*beat)+idle*.016-.075*s.reach;
  Object.assign(pose,{s,id,tune,side,back,time:t,reduced,hipX,hipY,lean,beat,idle,
    shoulderX:hipX-lean*69,shoulderY:hipY+(id==='peanut'?71:77)+idle*1.6,
    neckX:hipX-lean*114,neckY:hipY+83+2*idle+s.motion*2.5*sin(phase*cycle*2)-8*s.bend});
  beginPrint(slot,s.dir==='left');
  leg(pose,1);
  leg(pose,-1);
  armPose(pose,-1); armPose(pose,1);
  const behind=back&&!s.cheer&&(s.gather+s.reach<.08);
  if(!side) upper(id,arms[0]);
  upper(id,arms[1]);
  if(side||behind) fore(id,arms[1]);
  if(behind) fore(id,arms[0]);
  chest(pose);
  if(!side&&!behind) fore(id,arms[1]);
  if(side) upper(id,arms[0]);
  if(!behind) fore(id,arms[0]);
  return s;
}
