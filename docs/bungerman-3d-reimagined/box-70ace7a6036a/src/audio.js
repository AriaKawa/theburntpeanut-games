import {X,random} from './rules.js'
const cues={
 hover:[890,.046],select:[482,.13,1.52],back:[408,.11,.57],camera:[620,.15,1.51],map:[302,.18,2.04],
 open:[500,.12,1.76],on:[690,.09,1.5],off:[490,.11,.54],play:[328,.24,2],
 pause:[440,.21,.5],resume:[330,.17,2],count:[359,.18,.58,.095],go:[620,.3,1.99],
 plant:[296,.106,.37,.27],land:[136,.147,.5,.38],tick:[1310,.082,.77,.11],step:[156,.06,.39,.54],
 full:[166,.136,.91,.18],blocked:[93,.11,.36,.49],empty:[260,.105,.49,.29],
 burst:[128,.407,.14,.88],chain:[182,.34,.19,.84],impact:[249,.31,.17,.85],shoot:[1170,.209,.12,.29],
 wood:[202,.186,.31,.76],metal:[790,.22,.56,.57],dent:[612,.206,1.36,.22],reveal:[925,.112,1.8],
 item0:[580,.19,2],item1:[386,.26,3.22,.13],item2:[978,.211,.49,.09],expire:[450,.24,.51],
 out:[324,.32,.19,.22],warn:[494,.49,1.6,.1],closing:[295,.71,2,.09],slam:[105,.39,.4,.78],
 win:[660,.31,1.48],clear:[569,.32,1.53],loss:[220,.451,.42,.16]
}
const tune=[0,4,7,12,9,7,4,2,0,4,7,9,7,4,2,-3,5,9,12,16,14,12,9,7,4,7,11,14,12,7,2,4]
export class Band{
 constructor(pref){this.pref=pref;this.rng=random(51);this.active=[];this.when={};this.bank={};this.beat=0;this.quiet=false}
 unlock(){
  try{
   if(!this.a){
    const a=this.a=new AudioContext()
    this.master=a.createDynamicsCompressor();this.master.threshold.value=-12;this.master.ratio.value=5
    this.master.connect(a.destination)
    this.music=a.createGain();this.fx=a.createGain()
    this.music.connect(this.master);this.fx.connect(this.master)
    for(const [k,def] of Object.entries(cues))this.bank[k]=this.make(...def)
    this.keys=[0,1,2].map(k=>this.make(329.6276,.58,.999,.01,k))
    this.air=[this.make(930,.59,1.24,.15),this.make(89,.81,.36,.53),this.make(659,.69,.991,.04,2)]
    this.bass=this.make(164.8138,.4,.979,.008,2)
    this.hat=this.make(345,.07,.4,.96);this.drum=this.make(123,.137,.32,.105)
    this.sync();this.sound('on')
   }
   if(this.a.state==='suspended')this.a.resume().catch(()=>{})
  }catch{}
 }
 make(f,d,end=1,noise=0,voice=-1){
   const a=this.a,b=a.createBuffer(1,Math.floor(d*a.sampleRate),a.sampleRate),out=b.getChannelData(0)
   let ph=0,low=0
   for(let i=0;i<out.length;i++){
     const u=i/out.length
     ph+=Math.PI*2*f*(1+(end-1)*Math.pow(u,.71))/a.sampleRate
     low=.69*low+.31*(2*this.rng()-1)
     const tone=Math.sin(ph)+.26*Math.sin(ph*2.003)+.11*Math.sin(ph*3)+(voice===1?.43*Math.sin(ph*4.28)*Math.exp(-u*6):voice===2?.25*Math.sin(ph*.5):voice===0?.38*Math.sin(ph*3.991)*Math.exp(-u*10):0)
     out[i]=(tone*(1-noise)+noise*low*2)*Math.min(1,u*45)*Math.pow(1-u,voice>=0?3.5:2.4)*.58
   }
   return b
 }
 sync(){
  if(!this.a)return
  const t=this.a.currentTime,p=this.pref
  this.music.gain.setTargetAtTime(p.music&&!this.quiet?(p.musicVol??.64)*.42:0,t,.028)
  this.fx.gain.setTargetAtTime(p.sfx?(p.fxVol??.75)*.76:0,t,.009)
 }
 toggle(k){
  if(k==='sfx'&&this.pref.sfx){
   for(const v of this.active)if(v.bus===this.fx)try{v.src.stop(this.a.currentTime+.008)}catch{}
   this.sound('off',1,1,0,0,true)
   this.pref.sfx=false
  }else{this.pref[k]=!this.pref[k];this.sync();this.sound(this.pref[k]?'on':'off')}
 }
 voice(buf,bus,gain,rate=1,delay=0,pan=0,priority=false){
   const a=this.a
   if(!a||!buf)return
   const t=a.currentTime+delay
   this.active=this.active.filter(s=>s.end>a.currentTime)
   if(this.active.length>(priority?31:20))return
   const src=a.createBufferSource(),env=a.createGain()
   src.buffer=buf;src.playbackRate.value=rate;env.gain.value=gain;src.connect(env)
   if(pan&&a.createStereoPanner){const st=a.createStereoPanner();st.pan.value=pan;env.connect(st);st.connect(bus)}
   else env.connect(bus)
   src.start(t);this.active.push({src,bus,end:t+buf.duration/rate})
 }
 sound(key,gain=1,rate=1,delay=0,pan=0,hero=true){
   if(!this.a||!this.pref.sfx)return
   const t=this.a.currentTime,tag=key+hero
   if(!delay&&t-(this.when[tag]??-2)<(key==='hover'?.08:.025))return
   if(!delay)this.when[tag]=t
   this.voice(this.bank[key]||this.bank.select,this.fx,gain*(key==='step'?.5:key==='hover'?.29:.83),rate*(.978+.044*this.rng()),delay,pan,hero)
 }
 event(e,map){
   const {type:k,id}=e
   const rate=k==='step'?[1,1.73,2.1][map]*(e.kind===1?.69:1):k==='count'?1.03+(3-e.n)*.12:1
   const gain=(id?(k==='step'?.085:.47):1)*({wood:.61,metal:.65,burst:.81,chain:.72,item0:1.23,item1:1.18,item2:1.24}[k]??1)
   this.sound(k,gain,rate*(id?.91:1),0,id?(X(e.i)-6)/12:0,!id)
   if(k==='plant')this.sound('step',gain*.7,1.5,.046)
   if(k==='wood'||k==='metal')this.sound('land',.34,1.7,.102)
   if(k==='out'){
    this.sound('blocked',gain,.88)
    this.sound('back',gain*.89,id?1.47:.63,.115)
   }
   if(k==='item0')this.sound('reveal',gain*.62,1.17,.244)
   if(k==='item2')this.sound('dent',gain*.64,1.41,.202)
   if(['clear','win','loss','go','item0','item1','item2'].includes(k)){
     const notes=k==='win'?[0,4,7,12,9,12,16,19]:k==='loss'?[4,0,-3,-8]:k==='clear'?[0,4,7,12]:[0,7]
     notes.forEach((n,j)=>this.sound('select',gain*.77,2**(n/12),.045+j*.103))
   }
 }
 stop(){
   if(!this.a)return
   for(const s of this.active)try{s.src.stop(this.a.currentTime+.012)}catch{}
   this.active=[];this.next=0;this.beat=0
 }
 score(map,phase,urgent){
   if(!this.a)return
   const a=this.a,t=a.currentTime,pause=!['menu','play','count','ready'].includes(phase)
   if(pause!==this.quiet){this.quiet=pause;this.sync()}
   if(pause||!this.pref.music||a.state!=='running')return
   if(!this.next||this.next<t-.05)this.next=t
   if(this.next>t+.081)return
   const k=this.beat++%256,j=k%16,bar=Math.floor(k/16),delay=Math.max(0,this.next-t),v=phase==='menu'?0:map
   const play=(b,g,n=0)=>this.voice(b,this.music,g,2**(n/12),delay)
   const root=[0,0,5,7,0,-3,5,7][bar%8]
   if(j%4===0||j===11)play(this.bass,.73,root+(j===8?7:0)-5)
   if([0,3,6,10,12].includes(j)&&bar%4!==3||j%4===0&&bar%4===3){
      const pitch=tune[(bar*4+Math.floor(j/4)+Number(j===3))%32]-5+(bar%8>=4?12:0)
      if(bar%8!==6||j<7)play(this.keys[v],.52,pitch)
      if(j===0&&bar%2===0)play(this.keys[v],.25,pitch+7)
   }
   if(j%4===2||urgent&&j%2)play(this.hat,.36,v*2)
   if(j%8===0||j===13)play(this.drum,.51,map-2)
   if(j===5&&bar%4===1)play(this.air[map],.14,root)
   if(j===9&&bar%4===1&&map===0)play(this.air[0],.11,root+4)
   if(j===15&&bar%2===1)play(this.bank[map===0?'reveal':map===1?'metal':'tick'],.12,map===1?-9:3)
   this.next+=15/(urgent?149:phase==='menu'?101:[115,104,128][map])*(1+(k%2?-.083:.083))
 }
}
