import * as T from '../vendor/three.module.js'
import {X,Y,ring,random} from './rules.js'
import {clamp} from './puppet.js'
const tau=2*Math.PI,rad=Math.PI/180
const theme=[
 ['#7fd7e3','#fff0bc','#91d9ac','#51b99d','#f6dd99','#d1ab64','#168777','#e44a31'],
 ['#4a5169','#ffc188','#ae6151','#693e50','#c7b39c','#85797d','#303d57','#bb4631'],
 ['#23144c','#d464ad','#6144b5','#392565','#81c2bf','#467c9d','#392571','#b9358c']
]
function paint(w,h,fn){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;fn(canvas.getContext('2d'),w,h)
 const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t
}
function poly(c,points,col){
 c.fillStyle=col;c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.closePath();c.fill()
}
export function star(c,x,y,r,color,rot=0){
 poly(c,Array.from({length:10},(_,j)=>[x+Math.sin(j*tau/10+rot)*r*(j%2?.46:1),y-Math.cos(j*tau/10+rot)*r*(j%2?.46:1)]),color)
}
export function sky(canvas,m){
 const w=canvas.width=1680,h=canvas.height=990,c=canvas.getContext('2d'),pal=theme[m],rng=random(19)
 const grad=c.createLinearGradient(0,0,0,h)
 grad.addColorStop(0,pal[0]);grad.addColorStop(.69,pal[1]);grad.addColorStop(1,pal[2])
 c.fillStyle=grad;c.fillRect(0,0,w,h)
 for(let j=0;j<42;j++){
  const t=j*tau/42;poly(c,[[997,438],[997+1900*Math.cos(t),438+1900*Math.sin(t)],[997+1900*Math.cos(t+.07),438+1900*Math.sin(t+.07)]],'#fffde614')
 }
 for(let j=0;j<70;j++){
   const x=rng()*w,y=rng()*h,s=rng()*8+1
   if(j%3)star(c,x,y,s,'#fffde69a',j)
   else{c.fillStyle='#fffbe5a8';c.beginPath();c.arc(x,y,s/2,0,tau);c.fill()}
 }
 for(let j=0;j<12;j++){
   const x=rng()*1920-160,y=76+rng()*580,s=.7+rng()*.48
   c.fillStyle=m?'#fff2cd22':'#fffbee90';c.beginPath()
   for(let k=0;k<5;k++)c.arc(x+k*46*s,y,s*(31+36*Math.sin(k*Math.PI/4)),Math.PI,tau)
   c.fill()
 }
 for(let j=0;j<2;j++){
   c.fillStyle=pal[2+j]
   for(let k=0;k<22;k++){
    const x=k*95-120;let y=827+j*117-rng()*172
    if(m){c.fillRect(x,y-100,99,590);c.fillRect(x+31,y-141,30,91)}
    else {c.beginPath();c.ellipse(x,y+133,210,215+85*rng(),.23,0,tau);c.fill()}
   }
 }
 const g=c.createRadialGradient(825,885,40,825,885,776);g.addColorStop(0,'#40234e9e');g.addColorStop(1,'#162b4100');c.save();c.scale(1,.25);c.translate(0,2655);c.fillStyle=g;c.fillRect(0,0,w,h*2);c.restore()
}
async function kit(){
 const data=await (await fetch(new URL('../assets/kit.glb',import.meta.url))).arrayBuffer()
 const size=new DataView(data).getUint32(12,true),json=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)))
 const read=i=>{
  const a=json.accessors[i],v=json.bufferViews[a.bufferView],n={VEC4:4,VEC3:3,SCALAR:1}[a.type]
  const ArrayType={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
  return new T.BufferAttribute(new ArrayType(data,size+28+(v.byteOffset||0)+(a.byteOffset||0),a.count*n),n,!!a.normalized)
 }
 const assets={}
 for(const mesh of json.meshes){
  const p=mesh.primitives[0],g=new T.BufferGeometry()
  for(const [attr,n] of Object.entries({position:'POSITION',normal:'NORMAL',color:'COLOR_0'}))g.setAttribute(attr,read(p.attributes[n]))
  g.setIndex(read(p.indices));assets[mesh.name]=g
 }
 return assets
}
const dummy=new T.Object3D(),V=new T.Vector3(),aim=new T.Vector3()
export class Stage{
 async init(canvas,back){
   this.back=back
   const r=this.r=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})
   r.setClearColor(0,0)
   this.kit=await kit();this.scene=new T.Scene()
   this.cam=new T.OrthographicCamera(-8,8,6,-6,.1,130)
   this.fill=new T.HemisphereLight(0xfff8ec,0xd8b4cd,1.92)
   this.key=new T.DirectionalLight(0xfff4d6,2.18);this.key.position.set(-6,10,6)
   this.rim=new T.DirectionalLight(0xb9ddff,1.13);this.rim.position.set(3,6,-7)
   this.scene.add(this.key,this.fill,this.rim)
   this.mat=new T.MeshLambertMaterial({vertexColors:true})
   this.boxG=new T.BoxGeometry();this.plane=new T.PlaneGeometry()
   this.flat=new Map();this.cx=6;this.cy=5
   return this
 }
 resize(w,h,scale){this.w=w;this.h=h;this.r.setPixelRatio(scale);this.r.setSize(w,h,false)}
 build(map,soft=false){
  if(this.island){
   this.scene.remove(this.island)
   for(const b of this.objs)b.dispose?.()
   for(const m of this.extras){m.map?.dispose();m.dispose()}
  }
  sky(this.back,map)
  this.map=map;this.soft=soft;this.island=new T.Group();this.scene.add(this.island)
  this.objs=[];this.extras=[];this.moving=[];this.batches={};this.before=''
  const root=this.island,Tone=theme[map],rand=random(882),batch=this.batches
  this.fill.intensity=soft?2.54:2.03;this.key.intensity=soft?1.32:2.14
  this.fill.color.set(['#fff7eb','#ffe8e4','#e7ebff'][map]);this.rim.color.set(['#b9ddff','#ffac7d','#ea93ff'][map])
  const put=(name,x,y,z,s=1,sy=s,sz=s,rot=0)=>{
    if(!batch[name]){
      const ob=new T.InstancedMesh(this.kit[name],this.mat,160);ob.count=0;ob.frustumCulled=false;batch[name]=ob;root.add(ob);this.objs.push(ob)
    }
    const ob=batch[name]
    dummy.position.set(x,y,z);dummy.rotation.set(0,rot,0);dummy.scale.set(s,sy,sz);dummy.updateMatrix()
    ob.setMatrixAt(ob.count++,dummy.matrix);ob.instanceMatrix.needsUpdate=true
  }
  this.put=put
  const box=(col,x,y,z,w,h,d,parent=root)=>{
    if(!this.flat.has(col))this.flat.set(col,new T.MeshLambertMaterial({color:col}))
    const m=new T.Mesh(this.boxG,this.flat.get(col));m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m
  }
  const tex=(t,x,y,z,w,h,rx=-Math.PI/2,parent=root)=>{
    const mat=new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,side:T.DoubleSide})
    this.extras.push(mat)
    const m=new T.Mesh(this.plane,mat);m.scale.set(w,h,1);m.position.set(x,y,z);m.rotation.x=rx;parent.add(m);return m
  }
  box('#36233d',6,-.83,5,13.88,.43,11.86)
  box(Tone[7],6,-.478,5,14.03,.68,11.97)
  box('#ffbd3d',6,-.215,5,14.11,.13,12.04)
  box(Tone[6],6,-.097,5,14.04,.186,11.99)
  const fascia=paint(2048,96,(c,w,h)=>{
    c.fillStyle=Tone[7];c.fillRect(0,0,w,h)
    for(let i=0;i<39;i++){
      const x=i*54
      poly(c,[[x,0],[x+29,0],[x,47],[x-29,47]],'#fff1bc')
      star(c,x,69,13,i%2?'#ffbf23':'#fff3bf')
    }
  })
  tex(fascia,6,-.536,10.993,14,.52,0)
  const tiles=paint(1664,1408,(c,w,h)=>{
    const unit=128
    c.fillStyle=Tone[5];c.fillRect(0,0,w,h)
    for(let x=0;x<13;x++)for(let y=0;y<11;y++){
      c.save();c.translate(x*unit,y*unit)
      c.fillStyle=Tone[4];c.beginPath();c.roundRect(.8,.8,126.4,125.5,8);c.fill()
      c.fillStyle=(x+y)%2?'#fff6d921':'#b1794b09';c.fill()
      c.fillStyle='#fffadd63';c.fillRect(7,2,114,2)
      c.fillStyle='#71483b36'
      if(map){for(const i of [9,117])for(const j of [9,117])c.fillRect(i,j,3,3)}
      else for(let i=0;i<10;i++)c.fillRect(10+rand()*100,7+rand()*110,1+rand()*6,1.1)
      c.restore()
    }
    const g=c.createRadialGradient(850,620,158,850,620,899);g.addColorStop(0,'#fffaca16');g.addColorStop(1,'#30314442');c.fillStyle=g;c.fillRect(0,0,w,h)
  })
  tex(tiles,6,.001,5,13,11).renderOrder=-4
  this.shadow=tex(paint(160,160,(c)=>{
    for(let j=0;j<9;j++){
     c.fillStyle='#3416280c';c.beginPath();c.roundRect(j*3+11,j*3+11,145-j*5,142-j*5,23);c.fill()
    }
  }),0,0,0,1,1)
  this.shadow.visible=false
  this.shades=new T.InstancedMesh(this.plane,this.shadow.material,145);root.add(this.shades);this.shades.renderOrder=-2
  this.shades.frustumCulled=false;this.objs.push(this.shades)
  const lid=this.lid=new T.Group();lid.position.set(6,-.01,-.907);root.add(lid)
  box(Tone[6],0,1.04,0,13.81,2.04,.15,lid)
  const backing=paint(2048,352,(c,w,h)=>{
    c.fillStyle=Tone[6];c.fillRect(0,0,w,h)
    c.lineWidth=12;c.strokeStyle='#ffe4a3';c.strokeRect(18,14,w-36,h-26)
    for(let i=0;i<96;i++){c.fillStyle='#ffffff0e';c.fillRect(i*22,0,10,h)}
    for(let i=0;i<27;i++){
      const x=50+i*76;const y=40+79*Math.sin(i*Math.PI/13)**2
      poly(c,[[x-36,y],[x+36,y],[x+7,y+103]],['#f84431','#ffd036','#fff3d4','#37c9ca'][i%4])
      star(c,x,y+32,14,'#ffffffaf')
    }
    for(let j=0;j<19;j++)star(c,57+j*107,h-58,24,'#fff4c7')
  })
  tex(backing,0,1.04,.081,13.7,2,0,lid).renderOrder=1
  const motion=(name,x,y,z,s=1)=>{
    const m=new T.Mesh(this.kit[name],this.mat);root.add(m);m.position.set(x,y,z);m.scale.setScalar(s);return m
  }
  this.animateLand=null
  if(!map){
    put('Mill',1.08,0,-.8,1.16)
    const sails=motion('Sails',1.08,2.23,.131,1.16)
    put('Booth',9.46,0,-.73,1.26)
    const flag=new T.Group();flag.position.set(10.11,1.12,-.36);root.add(flag)
    box('#613940',0,.772,0,.045,1.6,.045,flag);box('#ff4133',.35,1.34,0,.68,.44,.05,flag)
    box('#613940',4.24,.317,-.494,3.74,.341,.72)
    box('#ffc65b',4.24,.346,-.12,3.79,.089,.043)
    const sacks=[0,1,2,3].map(k=>motion('Sack',3+k,.5,-.4,.92))
    let gust=0,prior=0
    this.animateLand=(t,celebrate)=>{
      gust+=celebrate?Math.min(.05,t-prior)*2.3:0;prior=t
      sails.rotation.z=-t*.53-.48-gust
      flag.rotation.z=-.33-.22*Math.sin(t*2.2)+(celebrate?.68:0)
      sacks.forEach((ob,i)=>{ob.position.x=2.61+(i*.889+t*.35)%3.56})
    }
    for(let j=0;j<11;j++)for(const s of [-1,1]){
      const x=s<0?-.75:12.75
      if(j<9&&j%3===0)put('GardenTree',x,-.19,j-.52,.827+rand()*.41)
      if(j<10)put('Bush',x,0,j+.36,.81+rand()*.33)
      if(j>7)put('Fence',x,.02,j,.9,.84,1,Math.PI/2)
    }
    for(const x of [-.32,7.15,11.62,12.53])put('GardenTree',x,0,-.77,1.2+rand()*.41)
    for(const x of [0,1,10,11,12])put('Bush',x,.015,10.63,1)
    box('#39bacc',-.76,.012,8.65,.499,.021,3.84)
    for(let i=0;i<7;i++)box('#99fffb',-.8+rand()*.18,.031,7.02+i*.5,.044,.018,.341)
  }else this.more?.({map,put,box,motion,tex,root})
 }
 sync(g,low){
  const b=g.board,hash=String(low)+b.join('')
  if(this.before===hash)return
  this.before=hash
  const walls=['Mint','Iron','Button'][this.map],rails=['Rail','ForgeRail','ArcRail'][this.map]
  const prefix=this.soft?'Wash':['Crate','Copper','Prize'][this.map]
  for(const n of [walls,rails,prefix+0,prefix+1,prefix+2])if(this.batches[n])this.batches[n].count=0
  const s=this.shades;s.count=0
  for(let i=0;i<143;i++)if(b[i]){
    const x=X(i),z=Y(i)
    this.put(b[i]===1?(ring(i)?walls:rails):prefix+(b[i]-2),x,0,z,1,low?.61:1,1)
    dummy.position.set(x+.063,.014,z+.06);dummy.rotation.set(-Math.PI/2,0,0);dummy.scale.set(1.34,1.28,1);dummy.updateMatrix()
    s.setMatrixAt(s.count++,dummy.matrix)
  }
  s.instanceMatrix.needsUpdate=true
 }
 frame(g,t,opt,dt){
  const {menu=false,mode=0,soft=false,reduce=false,opening=0}=opt,w=this.w,h=this.h
  if(this.map!==g.map||this.soft!==soft)this.build(g.map,soft)
  const low=mode===2&&!menu,portrait=h>w*1.13,short=h<500&&!portrait
  this.sync(g,low)
  const slide=menu?1:opt.entry||0
  const a=this.cam,theta=rad*(39*slide+(low?38:mode===1?57:53)*(1-slide)),yaw=-.202*slide
  const top=menu?0:short?52:portrait?107:88,bottom=menu?0:short?16:portrait?(opt.touch?177:90):opt.touch?98:79
  const avail=h-top-bottom
  let z=mode===1?Math.min(w/13.18,avail/9.65):Math.min(w/(portrait?7.35:10),avail/(low?6.62:8.26))
  const preview=portrait?Math.min(w/16.52,h*.39/11):Math.min(w*.642/16.66,h/13.41)
  z=z*(1-slide)+preview*slide
  let ox=w*(.5+(portrait?0:.18)*slide),oy=(portrait?h*.335:h*.538)*slide+(top+avail*.5)*(1-slide)
  const lead=g.p.move>0?.62:0
  const dead=(curr,n,margin)=>curr+Math.sign(n-curr)*Math.max(0,Math.abs(n-curr)-margin)
  const limX=Math.max(0,6.57-w/z*.5),limY=Math.max(0,(short?6.53:6.08)-avail/z*.5/Math.sin(theta))
  const mx=menu||mode===1?6:clamp(dead(this.cx,g.p.x+lead*[0,1,0,-1][g.p.face],.61),6-limX,6+limX)
  const my=menu||mode===1?5:clamp(dead(this.cy,g.p.y+lead*[-1,0,1,0][g.p.face],.44),5-limY,5+limY)
  const f=opt.snap||menu||mode===1?1:1-Math.exp(-dt*10)
  this.cx+=(mx-this.cx)*f;this.cy+=(my-this.cy)*f
  if(opt.proof){z=Math.min(w/7.1,h/5.6);this.cx=4.34;this.cy=3.16;oy=h*.51}
  this.zoom=z
  ox+=opt.shake||0
  if(!menu&&!opt.proof){
   const y1=oy+(1-this.cy)*z*Math.sin(theta)
   const need=top+z*1.23+clamp(z*.48,20,32)*1.04
   // A constant off-centre lens keeps the near and far margins continuous.
   // Interpolating through the centre must never toggle a framing correction.
   if(mode===1)oy+=Math.min(Math.max(0,need-y1),Math.max(0,h-bottom-oy-4*z*Math.sin(theta)-z*.16))
   else if(!portrait)oy+=Math.min(z*(low?.68:.49),avail*.11)*(1-slide)
  }
  a.left=-ox/z;a.right=(w-ox)/z;a.top=oy/z;a.bottom=-(h-oy)/z
  aim.set(this.cx,0,this.cy)
  a.position.set(Math.sin(yaw)*Math.cos(theta),Math.sin(theta),Math.cos(yaw)*Math.cos(theta)).multiplyScalar(45).add(aim)
  a.lookAt(aim);a.updateProjectionMatrix();a.updateMatrixWorld()
  this.lid.rotation.x=-.31+(reduce?0:opening*1.88)
  this.animateLand?.(reduce?0:t,['clear','win'].includes(g.phase))
  this.r.render(this.scene,a)
 }
 project(x,z,y=0){V.set(x,y,z).project(this.cam);return [(V.x+1)*this.w*.5,(1-V.y)*this.h*.5]}
}
