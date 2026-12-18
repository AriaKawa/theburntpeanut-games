import layers from '../assets/layers.js'
import {cast,items} from './rules.js'
const pics={},ink='#241831', cream='#fff5d9', two=Math.PI*2
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b))
const mix=(a,b,v)=>a+(b-a)*v, ease=v=>v*v*(3-2*v)
export async function prints(){
 await Promise.all([...Object.entries(layers),...items.map(k=>[k,null])].map(async ([name,data])=>{
   const img=new Image()
   img.src=data?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data):new URL('../assets/'+name+'-print.svg',import.meta.url).href
   await img.decode();pics[name]=img
 }))
}
export const icon=k=>pics[items[k]]
const inks=['#894327','#ffae74','#ffb675','#b35a38']
const suits=['#904323','#47465e','#1264eb','#a83afa']
const pants=['#91402a','#387ab3','#2e4267','#48365a']
const shoes=[['#1376f5','#1844bc','#ffcd23'],['#708da9','#344a64','#ddf3f8'],['#293a68','#202047','#25dcec'],['#933be7','#57259b','#ffd454']]
const paths=new Map()
let c
function p(d,f=null,w=7,s=ink){
 if(!paths.has(d))paths.set(d,new Path2D(d))
 const q=paths.get(d)
 if(f){c.fillStyle=f;c.fill(q)}
 if(w){c.strokeStyle=s;c.lineWidth=w;c.stroke(q)}
}
function oval(x,y,w,h,f,l=0,s=ink){
 c.beginPath();c.ellipse(x,y,w,h,0,0,two);c.fillStyle=f;c.fill()
 if(l){c.strokeStyle=s;c.lineWidth=l;c.stroke()}
}
function at(x,y,angle,sx,sy,fn){c.save();c.translate(x,y);c.rotate(angle);c.scale(sx,sy);fn();c.restore()}
function print(key,x=0,y=0){c.drawImage(pics[key],x-64,y-40,512,480)}
function stroke(pts,col,w){
 c.beginPath();c.moveTo(...pts[0])
 for(let k=1;k<pts.length;k++)c.lineTo(...pts[k])
 c.strokeStyle=col;c.lineWidth=w;c.stroke()
}
function limb(pts,col,w){stroke(pts,ink,w+13);stroke(pts,col,w)}
function hand(grip,kind,flip,angle,x,y,scale=1){
 const hi=kind===0?'#fffefa':kind===2?'#27335e':inks[kind]
 const shade=['#b8d1f6','#dc774b','#12193c','#793242'][kind]
 at(x,y,angle,flip*scale,scale,()=>{
  p('M-23 -12 Q-34 -31 -23 -36 Q-4 -42 22 -37 Q32 -35 24 -14Z',kind===0?'#fffefa':kind===3?'#ffc82e':suits[kind],6)
  if(grip){
    p('M-20 -10 Q-23 -34 -10 -33 Q-2 -33 3 -20 Q27 -26 31 -13 Q34 -6 26 -1 Q39 10 27 16 Q32 29 10 32 Q-9 37 -24 21 Q-37 2 -20 -10Z',hi,6)
    p('M-26 -2Q-23 26 26 19Q22 31 7 29Q-26 29 -26 -2',shade,0)
    p('M25 -1L11 0 M25 15L12 16 M2 -20L-2 -10',null,4)
  }else{
    p('M-26 18Q-36 5 -27 -10Q-19 -27 8 -21Q31 -21 31 3L30 17Q28 33 15 27Q6 39 -5 30Q-25 38 -26 18Z',hi,7)
    p('M-27 3Q-15 24 27 13Q26 28 15 23Q5 34 -6 26Q-24 34 -27 3',shade,0)
    p('M-6 27L-6 16M14 26L14 16',null,4.4)
    if(kind!==2)p('M-16 -8Q-10 -13 1 -12',null,5,'#ffffff99')
  }
 })
}
function shoe(k,back,profile,far){
 const [col,shadow,accent]=shoes[k]
 if(back){
  p('M-34 18L-29 -18Q-27 -35 -11 -29L13 -29Q28 -32 31 -13L34 19Q34 28 26 28H-25Q-35 27 -34 18',col)
  p('M-30 7Q1 -9 30 7L31 20H-30Z',shadow,0)
  p('M-35 14Q0 20 35 14L34 24Q34 30 28 30H-29Q-34 29 -35 14Z','#fff5df',5)
  p('M-10 -29Q-11 -39 -6 -40L9 -40L10 -12H-9Z',accent,5);p('M-17 4L16 4',null,6,accent);return
 }
 if(profile){
  p('M-34 20Q-41 -28 -26 -28Q-15 -17 1 -21Q11 -39 24 -28L47 -10Q77 -4 74 20L61 26H-25Z',col)
  p('M-32 -13Q-12 0 8 -13L13 8L-34 19Z',shadow,0)
  p('M-29 -19L-14 -16L-17 4L-32 9Z',accent,0)
  p(far?'M-20 5L7 -4L13 3L-18 13Z':k===2?'M-25 3L14 -11L6 -2L25 -3L-13 16L-8 6Z':'M-24 5Q-8 7 12 -9L18 -2Q5 11 -20 13Z',accent,3.8)
  p('M46 -9Q35 1 43 16L73 14Q76 -3 46 -9Z','#fff9e8',5)
  p('M-35 11Q5 18 74 9Q77 29 61 30H-25Q-36 30 -35 11Z','#fff7e9',6)
  p('M-30 22Q-4 27 69 18L63 26H-28Z','#b7c9eb',0)
  p('M19 -23L12 -14M30 -16L23 -7',null,9)
  p('M19 -23L12 -14M30 -16L23 -7',null,4.5,'#fff')
 }else{
  p('M-31 15L-28 -21Q-25 -32 -12 -28Q-2 -18 11 -28Q24 -32 27 -15L39 0Q46 10 39 21Z',col)
  p('M-26 -17Q-14 -9 -14 11L-28 14Z',shadow,0)
  p('M-26 -12L-17 -10L-19 4L-30 8Z',accent,2)
  p('M-21 16C-20 -5 7 -7 22 -5Q43 -3 43 17Z','#fff9ef',5)
  p('M-34 12Q-9 19 43 13Q50 30 33 30H-23Q-35 30 -34 12Z','#fff6e0',6)
  p('M-7 -20L14 -20M-5 -11L16 -11',null,9);p('M-7 -20L14 -20M-5 -11L16 -11',null,4,'#fff')
 }
}
function eye(x,y,r,look,shut,hit,big){
 at(x,y,0,r,r,()=>{
   if(hit){p('M-9 -9L9 9M9 -9L-9 9',null,6);return}
   if(shut){p('M-13 3Q-2 -6 11 2',null,6);return}
   if(big)oval(0,0,19,26,'#fff',5)
   oval(look*5,big?2:0,11,17,ink)
   oval(look*5+3,-6,4.8,5.3,'white')
 })
}
function peanut(o){
 const {back,side,look,hit,blink,lean,t,win}=o
 print('peanutshell')
 if(back){
  p('M114 173L130 161L149 169M155 136L168 149L190 143M177 177L190 187L210 180M134 204L146 219L160 215M199 211L207 210L215 224',null,6,'#db7924')
 }else{
  at(side?24:0,o.bend*6,0,1,1,()=>{
   if(side){p('M215 128Q243 129 236 156Q232 178 212 175','#ffba2b',6);oval(218,150,10,18,ink);oval(221,144,4,5,'white')}
   eye(side?171:149,150,1.04,look,blink,hit,true)
   if(!side)eye(207,146,.94,look,blink,hit,true)
   p('M123 122Q135 111 146 115M188 110Q197 104 205 107',null,6)
   oval(124,175,13,6,'#ff854b')
   if(hit)oval(182,192,13,15,'#5d2739',5)
   else if(o.sad)p('M154 201Q172 179 198 195',null,6)
   else at(-19,0,0,1,1,()=>{print('peanutsmile');p('M174 183Q195 188 217 176',null,4)})
  })
 }
 at(146,78,lean-o.lag,.995,1,()=>{
   c.translate(-146,-78)
   print('peanutcap')
   if(back)p('M91 126Q143 92 223 95L226 106Q157 117 91 143Z','#1271d1',6)
   at(144,41,Math.sin(t*10)*.11,.22+.78*Math.abs(Math.cos(t*(win?18:5)+lean*4)),1,()=>print('peanutfan',-144,-41))
   oval(144,45,13,11,'#ffe42b',5)
 })
}
function hutch(o){
 const {side,back,blink,hit,look}=o
 at(180,177,o.lag*.12,side?.91:1,.93,()=>{
  c.translate(-180,-177);print('hutchshirt')
  if(!back)print('hutchcollar')
  else p('M64 216Q175 253 298 206M101 269Q141 287 202 281',null,7,'#56556f')
 })
 at(side?221:174,155,o.lean*.4,1,1,()=>{
  c.translate(-182,-151)
  if(back){
    p('M83 100Q78 221 171 218Q265 219 267 100Z','#84402a')
    p('M85 139L107 196L110 177L150 211L149 188L193 203L226 172L228 190L263 162L269 92Z','#552437',0)
  }else{
    print('hutchbeard')
    if(side)p('M255 107Q300 121 280 145L256 154','#ffbd81',6)
    eye(side?206:165,136,.83,look,blink,hit,false)
    if(!side)eye(238,130,.83,look,blink,hit,false)
    if(!hit&&!o.sad)print('hutchmouth',side?20:-5,0)
    else oval(204,182,21,11,'#581f34',6)
  }
  at(170,80,-o.lag*.65,1,1,()=>print('hutchhat',-170,-80))
  if(back)p('M78 109Q153 66 279 93L281 107Q199 126 86 129Z','#343249')
 })
}
function others(o){
 const ninja=o.k===2
 print(ninja?'ninjajacket':'tpainjacket')
 if(!ninja&&!o.back)at(188,208,Math.sin(o.t*5)*.12+o.lean*.5,1,1,()=>{
   p('M-34 1Q7 111 43 -3',null,13);p('M-34 1Q7 111 43 -3',null,8,'#ffbd21')
   oval(6,59,23,23,'#ffbc15',6);p('M6 42L11 53L24 54L14 63L16 74L6 68L-6 75L-3 62L-12 54L1 53Z','#fff39d',0)
 })
 at(o.side?204:178,154,-o.lag*.56,1,1,()=>{
   c.translate(-182,-154)
   if(ninja){
     print('ninjahair')
     if(o.back){
       p('M98 140Q148 116 282 110L275 169L245 148L253 187L211 165L194 202L149 171L134 190Z','#1148b9')
       p('M100 137L268 110',null,18,'#ffe238')
     }else if(o.blink||o.hit||o.sad){
       eye(179,164,.98,0,true,o.hit,false);eye(242,158,.89,0,true,o.hit,false)
       p('M190 197Q202 181 217 194',null,5)
     }else print('ninjaface',o.side?9:-18,o.bend*5)
   }else{
     print('tpainlocs')
     if(o.back)p('M103 102Q98 223 128 219L140 171L159 225L179 185L198 231L224 169L238 209L263 157L282 215L274 90Z','#39253b')
     else{
       if(!o.hit&&!o.sad)print('tpainsmile',o.side?22:-16,0)
       else oval(189,193,19,11,ink)
       print('tpainshades',o.side?19:-11,o.bend*4)
     }
     at(179,92,o.win?-.19:0,1,1,()=>print('tpainhat',-179,-92))
   }
 })
}
const mod=n=>(n%1+1)%1
export function skeleton(o){
 const {k,side,back,run,walk,bend,win,sad,hit,t}=o,heavy=k===1, slim=k>1
 const stride=cast[k].stride,scale= k===1?.88:1
 const phase=mod(walk), load=Math.sin(phase*two),push=Math.sin(phase*two*2)
 const center=180+(side?run*(k===2?24:13):run*load*5)
 const sway=Math.sin(t*3.6)*3
 const lift=run*(heavy?7:12)*(-push)+bend*(heavy||slim?22:36)+sway+o.hit*8+(sad?16:0)
 const top=lift-(heavy?17:0)+(win&&k===2?21:0)
 const pelvis=heavy?306:288
 const joints=[]
 for(const f of [-1,1]){
  const u=mod(phase+(f===1?.5:0)), down=u<=.38
  const travel=(down?.19-u:-.19+.38*ease((u-.38)/.62))*stride*run*292
  const flight=down?0:Math.sin(Math.PI*(u-.38)/.62)*run
  const legX=side?travel+(heavy?48:38)*f*(1-run):f*(heavy?74:47)
  const floor=366-flight*(heavy?40:61)+(side?0:travel*.13)*(back?-1:1)
  const ankle=[180+legX,floor],hip=[center+f*(side?14:heavy?56:30),pelvis+top]
  const knee=[(ankle[0]+hip[0])*.5+(side?1:f)*((heavy?15:7)+bend*15+flight*28),(ankle[1]+hip[1])*.5-10-flight*15]
  const theta=side?run*(u<.09?-.17*(1-u/.09):u>.29&&u<.56?.63*Math.sin((u-.29)*Math.PI/.27):0):0
  const heel=side?[-31,29]:[-26,29],toe=side?[66,29]:[34,29]
  ankle[1]-=Math.max(heel[0]*Math.sin(theta),toe[0]*Math.sin(theta))+29*Math.cos(theta)-29
  const sx=heavy?116:slim?60:55
  const shoulder=[center+(side?f*31-30:f*sx),top+(heavy?198:slim?211:201)]
  const extension=side?-travel*.85:f*(sx+53)+travel*.16
  const elbow=[side?center-48+extension*.78:shoulder[0]+f*(heavy?51:44),shoulder[1]+40+load*run*f*9]
  const wrist=[center+extension+(side?f*65*(1-run):0),top+264-(side?Math.abs(extension)*(heavy?.14:.23):travel*.43)]
  let turn=f*-.24-(side?extension*.009:0)
  if(heavy&&!side)wrist[0]+=f*22
  if(sad)wrist[1]+=24
  if(win||o.portrait&&f===1){
    const target=k===3&&f===1?[282,101]:k===2?[180+f*137,251+f*29]:[180+f*(heavy?190:129),top+125+Math.sin(t*8)*10]
    if(k!==3||f===1){wrist.splice(0,2,...target);elbow[0]=center+f*(heavy?198:127);elbow[1]=top+(k===3?150:190);turn=f*-2.81}
  }
  if(o.collect>0&&f===1)wrist[1]-=o.collect*73
  const grip=o.grip||o.shoot
  if(grip){
    wrist[0]=mix(wrist[0],o.gx+f*59,grip);wrist[1]=mix(wrist[1],o.gy+4,grip)
    elbow[0]=mix(elbow[0],(wrist[0]+shoulder[0])*.5+f*48,grip)
    elbow[1]=mix(elbow[1],wrist[1]-21,grip)
    turn=mix(turn,f*.74,grip)
  }
  joints.push({f,hip,knee,ankle,heel,toe,theta,shoulder,elbow,wrist,turn,down})
 }
 return {joints,center,top,scale}
}
export function bomb(ctx,x,y,r,pulse=0){
 c=ctx
 at(x,y,0,r/66,r/66,()=>{
   p('M10 -52Q9 -95 45 -89',null,12);p('M10 -52Q9 -95 45 -89',null,5,'#ffa534')
   p('M48 -108L51 -94L65 -98L58 -86L70 -78L54 -78L49 -63L42 -78L28 -81L38 -90L33 -100L45 -96Z','#ffbf27',5)
   p('M-11 -52L-9 -68L20 -68L24 -50Z','#eb5844',6)
   oval(0,0,61,58,pulse>.55?'#ea3444':'#282344',7)
   oval(-5,-7,51,46,pulse>.55?'#ff713e':'#494572')
   oval(-19,-31,15,8,'#fff4d6')
   p('M9 -18L17 -1L38 1L23 14L27 33L9 24L-9 33L-6 13L-20 1L0 -2Z','#ffc838',4)
 })
}
function draw(o){
 let {k,side,back,hit}=o
 const {joints,top,center,scale}=skeleton(o)
 c.lineJoin='round';c.lineCap='round'
 if(k===2)at(109,136,-o.lag-o.run*.29+Math.sin(o.t*6)*.09,1,1,()=>print('ninjaribbon',-109,-136))
 const arm=(j,late=false)=>{
   const {f,shoulder,elbow,wrist,turn}=j
   const width=k===1?46:k?33:21
   if(!late){
     limb([shoulder,elbow,wrist],k===2?suits[k]:inks[k],width)
     if(k){
       const sleeve=[shoulder,elbow.map((v,i)=>mix(shoulder[i],v,k===1?.66:.91))]
       if(k!==1)sleeve.push(wrist.map((v,i)=>mix(elbow[i],v,.63)))
       limb(sleeve,suits[k],width+13)
       stroke(sleeve.map(([x,y])=>[x-6,y-8]),['','#62627b','#328cff','#bd65ff'][k],9)
       if(k===1)at(...elbow,Math.atan2(wrist[1]-elbow[1],wrist[0]-elbow[0])-Math.PI/2,1,1,()=>p('M-22 6L-12 -6L-3 6L9 -5L20 5L12 18L0 10L-11 20Z','#3a2b47',2))
     }
   }
   if(late||!o.hold)hand(o.grip>.36||o.shoot||k===3&&o.win&&f===1,k,-f,turn,...wrist,k===1?1.12:.99)
 }
 const far=joints[side?1:0],near=joints[side?0:1]
 if(side&&!o.hold)arm(far)
 for(const j of [far,near]){
   const {hip,knee,ankle,theta,f}=j
   limb([hip,knee,ankle],pants[k],k===1?53:k?39:24)
   if(k===1)stroke([[knee[0]-16,knee[1]+4],[knee[0]+17,knee[1]+4]],'#6aa6d6',7)
   at(...ankle,theta,side?1:f,1,()=>shoe(k,back,side,j===far))
 }
 if(!side&&!o.hold&&!back&&k===1&&!o.win)arm(joints[1])
 at(center,top+272,o.lean,scale,scale,()=>{
   c.translate(-180,-272)
   if(!k)peanut(o);else if(k===1)hutch(o);else others(o)
   if(o.badge)p(o.badge===1?'M130 239L155 259L130 277L109 256Z':'M130 232L154 273H107Z',o.badge===1?'#ff4875':'#45f2dd',6)
 })
 if(o.hold||!side){
   for(const j of joints)if(o.hold||k!==1||j.f<0||back||o.win)arm(j)
 }else arm(near)
 if(o.hold){
   if(!o.shoot)bomb(c,o.gx,o.gy,64)
   else c.drawImage(icon(2),o.gx-72,o.gy-72,144,144)
   for(const j of joints)arm(j,true)
 }
}
const caches=new Map()
function buffer(n){
 if(!caches.has(n)){
   const layers=[0,1].map(()=>{const a=document.createElement('canvas');a.width=a.height=n;return a.getContext('2d')})
   caches.set(n,layers)
 }
 return caches.get(n)
}
export function pose(opts){
 const {k=0,dir=2,t=0,run=0,walk=0,drop=-1,hit=0,win=false,sad=false,shoot=0,lag=0,collect=0}=opts
 const bend=drop>=0?clamp(Math.min((drop+.014)/.15,(.355-drop)/.207)):0
 const grip=drop>=0?clamp(Math.min((drop+.029)/.054,(.25-drop)/.094)):0
 const side=dir===1||dir===3
 return {...opts,k,t,run,walk,hit,win,sad,bend,grip,shoot,collect,side,back:dir===0,look:side?1:0,lag,
   blink:t%3.39>3.26,lean:side?run*(k===2?.19:.112)+bend*.06+lag*.38:Math.sin(walk*two)*run*.045+(sad?-.102:0),
   gx:opts.gx??180+(shoot&&side?112:0),gy:opts.gy??(shoot?226:267+bend*61),hold:!!(shoot||opts.hold)}
}
// The entire print gets one cut edge. The two shared scratch surfaces never enter the scene.
export function warmInk(ctx,size){
 // Paint representative masks once on the live surface before starting the clock.
 for(const [k,id] of cast.entries()){
  for(const dir of [0,1,2,3]){
    fighter(ctx,130+k*150,170,size,{k,dir,t:.3,walk:.29,run:1})
  }
  for(const drop of [.056,.125,.255]){
    fighter(ctx,130+k*150,170,size,{k,dir:2,t:.3,drop,hold:drop<.158,walk:.33,run:1})
  }
 }
 for(const k of [0,1,2]){
   ctx.drawImage(icon(k),12+k*100,20,67,67)
   bomb(ctx,90+k*78,181,24,k*.4)
 }
 ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height)
}
export function fighter(ctx,x,y,h,opts={}){
 const o=pose(opts),n=h>200?768:h>105?320:176,[a,b]=buffer(n),s=n/540
 c=a;a.setTransform(1,0,0,1,0,0);a.clearRect(0,0,n,n)
 a.setTransform(s,0,0,s,s*90,s*75);draw(o)
 b.setTransform(1,0,0,1,0,0);b.clearRect(0,0,n,n)
 const rim=Math.ceil(s*(opts.soft?5:9))
 for(let j=0;j<8;j++)b.drawImage(a.canvas,Math.round(Math.cos(j*Math.PI/4)*rim),Math.round(Math.sin(j*Math.PI/4)*rim))
 b.globalCompositeOperation='source-in';b.fillStyle=opts.sil?ink:cream;b.fillRect(0,0,n,n)
 b.globalCompositeOperation='source-over'
 if(!opts.sil)b.drawImage(a.canvas,0,0)
 ctx.save();ctx.translate(x,y);ctx.scale((opts.dir===3?-1:1)*h/400,h/400)
 ctx.drawImage(b.canvas,-270,-479,540,540);ctx.restore()
}
