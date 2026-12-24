import {Game} from './game.js'
import {cast,maps,rules,cell,ring} from './rules.js'
import {Stage} from './stage.js'
import {more} from './scenery.js'
import {Ink} from './fx.js'
import {prints,fighter,clamp,warmInk} from './puppet.js'
import {Band} from './audio.js'
import {Input} from './input.js'
import {artwork} from './lettering.js'
import {preferences,save} from './prefs.js'
import {OnlineRoom,members,SKINS} from '../../../bungerman-online/room.js?v=20261224-online'
import {OnlineGame,hydrate,glide} from './online.js?v=20261224-online'

const $=s=>document.getElementById(s),pref=preferences(),band=new Band(pref),surface=$('ink'),fx=new Ink(surface)
const panel=$('panel'),stage=new Stage(),opt={menu:true,mode:pref.camera,snap:true,reduce:pref.reduce,touch:matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0}
const current=()=>panel.open?'panel':opt.menu?'menu':g?.phase??'ready'
const input=new Input(surface,current,control)
let g,previous=0,clock=0,carry=0,fly=0,stamp=0,flash=0,which='',waitEnd=0,scale=1,raw=1,phaseStep=false
const newSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const text=(node,s)=>{if(node.textContent!==String(s))node.textContent=s}
const muteMap={music:'mCheck',sfx:'sCheck'}
const intro={a:0}
const stats=[]
function error(message){
 $('boot').hidden=false;$('boot').textContent=message
 const retry=document.createElement('button');retry.textContent='Reload game';retry.onclick=()=>location.reload();$('boot').append(retry)
}
function layout(){
 const w=innerWidth,h=innerHeight,portrait=h>w*1.13
 const short=h<=510&&!portrait
 let s=portrait?Math.min((w-22)/440,h*.52/480):short?Math.min(w*.356/503,(h-21)/654):Math.min(w*.328/440,(h-27)/711)
 const left=portrait?(w-440*s)/2:Math.max(13,w*.037),top=portrait?h-s*478-9:(h-(short?645:700)*s)/2+s*49
 const style=document.body.style
 for(const [k,v] of Object.entries({scale:s,tx:left+'px',ty:top+'px',logoY:(14-top)/s+'px'}))style.setProperty('--'+k,v)
 raw=Math.min(devicePixelRatio,2,Math.sqrt(2820000/(w*h)))
 stage.resize(w,h,scale*raw)
 surface.width=Math.round(w*raw);surface.height=Math.round(h*raw);fx.ctx.setTransform(raw,0,0,raw,0,0)
 opt.snap=true
}
function sync(){
 opt.mode=pref.camera;opt.reduce=pref.reduce;document.body.classList.toggle('reduce',pref.reduce)
 document.body.classList.toggle('touch',opt.touch)
 for(const [key,id] of Object.entries(muteMap)){
  $(id).checked=pref[key];$(key==='sfx'?'sound':'music').setAttribute('aria-pressed',pref[key])
 }
 for(const key of ['shake','reduce'])$(key).checked=pref[key]
 $('mVol').value=Math.round(pref.musicVol*100);$('sVol').value=Math.round(pref.fxVol*100)
 $('camera').selectedIndex=pref.camera;text($('cameraText'),$('camera').selectedOptions[0].text)
 save(pref)
}
function pick(){
 for(const [id,k] of [['fighters','fighter'],['maps','map']])Array.from($(id).children).forEach((btn,i)=>btn.setAttribute('aria-pressed',i===pref[k]))
 text($('heroName'),cast[pref.fighter].name)
 g=new Game(pref.fighter,pref.map,132)
 const last=g.actors[3]
 last.i=cell(3,9);last.x=last.px=3
 fx.reset();opt.snap=true;stamp=clock
}
function menu(){
 panel.close();which='';input.clear();opt.menu=true;waitEnd=0;carry=0
 document.body.classList.remove('playing');$('select').hidden=false;$('hud').hidden=$('pause').hidden=true
 $('select').style.removeProperty('opacity');$('select').style.removeProperty('transform')
 band.stop();band.sound('back');pick();fly=pref.reduce?0:.74
}
function begin(next=false,retry=false,given=null){
 panel.close();which='';input.clear();carry=0;waitEnd=0;previous=0
 g=given??(next?g.next(newSeed()):new Game(pref.fighter,pref.map,newSeed(),1))
 fx.reset();opt.menu=false;opt.snap=true;document.body.classList.add('playing')
 $('hud').hidden=$('pause').hidden=false
 $('notice').hidden=$('beat').hidden=true
 flash=0;fly=pref.reduce?0:retry?.09:.42
 $('select').hidden=retry||pref.reduce
 band.stop();band.sound('play',.86,next?1.45:retry?.87:1)
 $('faces').replaceChildren()
 for(const a of g.actors.slice(1)){
   const c=document.createElement('canvas');c.width=c.height=120
   c.title=cast[a.kind].name;fighter(c.getContext('2d'),60,144,144,{k:a.kind,t:.9,badge:a.id>3?a.id-3:0})
   $('faces').append(c)
 }
 $('play').blur();hud()
 if(!fly)g.start()
}
function hud(){
 const sec=Math.max(0,Math.ceil(g.time-1e-8))
 text($('round'),g.online?'LIVE':g.round+'/3');text($('clock'),Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'))
 $('clock').classList.toggle('urgent',sec<=25)
 text($('best'),Math.max(pref.best,g.score));text($('score'),g.online?(g.p.kos||0)+' KO':g.score)
 text($('remaining'),g.actors.filter(a=>a.alive&&a.id).length+' rivals')
 for(const a of g.actors.slice(1))$('faces').children[a.id-1]?.classList.toggle('out',!a.alive)
 const used=g.used(g.p)
 Array.from($('ready').querySelectorAll('i')).forEach((el,i)=>el.classList.toggle('used',i>=2-used))
 for(const [id,v] of [['range',g.p.range],['speed',Math.ceil(g.p.boost)],['rpg',g.p.ammo]]){
  const el=$(id);el.classList.toggle('empty',v===0);text(el.querySelector('strong'),id==='speed'?v+'s':v)
 }
 $('fire').disabled=!g.p.ammo||g.p.reload>0
}
function portrait(node,k,opts){
 const c=node.getContext('2d'),w=node.width,h=node.height
 c.clearRect(0,0,w,h)
 fighter(c,w/2,h-5,Math.min(h*.95,w*(k===1?.794:.961)),{k,t:clock,...opts})
}
function openPanel(kind){
 input.clear();which=kind
 if(['play','count'].includes(g.phase))g.pause()
 const labels={pause:['PAUSED','Resume'],clear:['CLEAR!','Next round'],win:['YOU WIN!','Replay'],loss:['COOKED.','Retry'],guide:['How to play','Got it'],settings:['Settings','Done']}
 const end=['loss','win','clear'].includes(kind),info=['guide','settings'].includes(kind)
 text($('title'),labels[kind][0]);text($('next'),labels[kind][1])
 for(const id of ['guide','settings'])$(id).hidden=kind!==id
 $('home').hidden=info;$('close').hidden=end;$('results').hidden=info
 if(kind==='guide')text($('instructions'),opt.touch?'Drag anywhere to move. Tap to place, or press Bomb with a second finger. Use RPG to fire.':'Move with WASD or arrows. Space places a bomb. E fires an RPG. C changes the camera. P pauses.')
 if(net.active&&end){
  text($('title'),kind==='win'?'YOU WIN!':g.winner===null?'DRAW!':'COOKED.')
  text($('next'),net.host?'Rematch':'Waiting for host');$('next').disabled=!net.host
  text($('home'),'Leave room');$('home').hidden=false
 }else{$('next').disabled=false;text($('home'),'Change fighter')}
 $('online').hidden=true;$('next').hidden=false
 if(!info){
  text($('reason'),net.active?g.reason:kind==='loss'?g.reason:kind==='clear'?'Round '+g.round+' complete':kind==='win'?'All three rounds cleared!':maps[g.map]+' · Round '+g.round)
  text($('total'),net.active?(g.p.kos||0)+((g.p.kos||0)===1?' knockout':' knockouts'):g.score+' points')
  portrait($('results').querySelector('canvas'),g.p.kind,{t:1.02,win:kind==='win'||kind==='clear',sad:kind==='loss',portrait:kind==='pause'})
 }
 if(!panel.open)panel.showModal()
 $('next').focus({preventScroll:true});panel.scrollTop=0
 if(!end){band.stop();band.sound(kind==='pause'?'pause':'open')}
}
function dismiss(){
 if(which==='online'){if(net.room)leaveRoom();panel.close();which='';input.clear();band.sound('back');return}
 if(['clear','win','loss'].includes(which))return
 panel.close();which='';input.clear();previous=0
 if(g.phase==='pause'){g.resume();band.sound('resume')}
 else band.sound('back')
}
function control(action){
 if(action==='escape'||action==='pause'){
   if(panel.open){dismiss();return}
   if(!opt.menu&&!net.active&&['count','play'].includes(g.phase))openPanel('pause')
 }else if(action==='music'||action==='sfx'){band.toggle(action);sync()}
 else if(action==='camera'&&!panel.open){pref.camera=(pref.camera+1)%3;band.sound('camera');sync();opt.snap=true}
}
function events(){
 for(const e of g.events){
   if(e.type==='over')continue
   band.event(e,g.map);fx.event(e,g)
   const k=e.type
   if(k==='count'||k==='go'){
     const beat=$('beat');text(beat,k==='count'?e.n:'GO!');beat.hidden=false;beat.classList.toggle('go',k==='go')
     if(!pref.reduce)beat.animate([{scale:1.66,rotate:'13deg'},{scale:.89,offset:.61},{scale:1,rotate:'0deg'}],{duration:196,easing:'ease-out'})
   }
   if(!g.online&&['out','item0','item1','item2','wood','metal'].includes(k)&&g.score>pref.best){pref.best=g.score;save(pref)}
   if(k.startsWith('item')&&!e.id&&!pref.reduce)$(['range','speed','rpg'][e.kind]).animate([{scale:1.23},{scale:1}],280)
   if(['full','blocked','empty','closing','warn'].includes(k)){
    text($('notice'),{full:'Both in play',blocked:'Tile taken',empty:g.p.ammo?'Cooling down':'No RPG',closing:'WALLS CLOSING',warn:'MOVE IN!'}[k])
    $('notice').hidden=false;flash=k==='closing'?1.26:.75
   }
   if(['win','loss','clear'].includes(k)){
    waitEnd=pref.reduce?.21:.73;if(!g.online){pref.best=Math.max(pref.best,g.score);save(pref)}input.clear();$('beat').hidden=true
   }
 }
 g.events.length=0
}
function frame(time){
 const gap=previous?time-previous:0,dt=Math.min(.1,gap/1000);previous=time
 if(gap>0&&gap<500&&g.phase==='play'){
  stats.push(gap)
  if(stats.length>=120){
   const ms=stats.sort((a,b)=>a-b)[60]
   if(ms>20&&scale>.72){scale=Math.max(.72,scale-.1);stage.resize(innerWidth,innerHeight,raw*scale)}
   stats.length=0
  }
 }
 const frozen=panel.open&&!net.active||phaseStep
 if(!frozen){
   clock+=dt
   opt.entry=0
   if(fly>0){
    fly=Math.max(0,fly-dt)
    if(!opt.menu){
      opt.entry=fly>.001&&!$('select').hidden?fly/.42:0
      $('select').style.opacity=fly/.42;$('select').style.transform='translateX('+(-32+fly/.42*32)+'%)'
      if(!fly){$('select').hidden=true;g.start();previous=time}
    }
   }
   if(!opt.menu){
    if(net.active&&!net.host){
      const take=current()==='panel'?{dir:-1,old:-1}:input.take()
      net.input={dir:take.dir,old:take.old};if(take.bomb)net.bombSeq++;if(take.fire)net.fireSeq++
      if(take.bomb||take.fire)net.sendClock=0
      glide(g,dt);sendInput(dt)
    }else if(g.phase==='count'||g.phase==='play'){
      carry+=dt*(1)
      if(net.host)hostInputs()
      while(carry>=rules.step){
        g.tick(current()==='panel'?{}:input.take());carry-=rules.step
      }
      if(net.host)publish(dt)
    }else if(net.host)publish(dt)
    events()
    if(g.t>.55)$('beat').hidden=true
    if(flash>0&&(flash-=dt)<=0)$('notice').hidden=true
    fx.advance(dt)
    if(waitEnd>0){
      fx.end+=dt;waitEnd-=dt
      if(waitEnd<=0)openPanel(g.phase)
    }
    hud()
   }
 }
 band.score(g.map,current(),g.time<=25)
 if(!frozen||opt.snap){
   const t=clock
   opt.opening=opt.menu?(fly/.74)**2:0
   opt.shake=pref.shake&&!pref.reduce?fx.kick*14*Math.sin(t*110):0
   stage.frame(g,t,opt,dt)
   fx.render(stage,g,t,opt,g.phase==='play'?carry/rules.step:1)
   if(opt.menu){
    const u=pref.reduce?1:clamp((clock-stamp)/.394)
    const node=$('hero').querySelector('canvas')
    if(node.offsetWidth>0&&(!intro.a||u<1||clock-intro.a>.05||opt.snap)){
      portrait(node,pref.fighter,{portrait:true,win:u<.7,run:0,t:clock,lag:Math.sin(u*Math.PI)*.12});intro.a=clock
    }
   }
   opt.snap=false;
 }
 requestAnimationFrame(frame)
}
function blur(){
 input.clear();previous=0
 if(!panel.open&&!opt.menu&&!net.active&&['count','play'].includes(g.phase))openPanel('pause')
 if(document.hidden)band.a?.suspend().catch(()=>{})
}
function bind(){
 for(const [id,k] of [['fighters','fighter'],['maps','map']]){
   $(id).onclick=e=>{
     const btn=e.target.closest('button');if(!btn)return
     pref[k]=+btn.dataset.key;band.sound(k==='fighter'?'select':'map',1,1+pref[k]*.122)
     pick();sync()
   }
 }
 for(const ev of ['pointerdown','keydown'])window.addEventListener(ev,()=>band.unlock(),{capture:true})
 window.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!opt.touch){opt.touch=true;sync()}},{capture:true})
 document.addEventListener('pointerover',e=>{if(e.pointerType==='mouse'&&e.target.closest('button')&&!e.target.closest('button').contains(e.relatedTarget))band.sound('hover')})
 document.addEventListener('focusin',e=>{if(e.target.matches('button:focus-visible'))band.sound('hover')})
 document.addEventListener('keydown',e=>{
   if(e.target.matches('select,input'))return
   if(e.key==='Enter'&&current()==='menu'&&!e.target.matches('button')){e.preventDefault();$('play').click()}
   if(!e.key.startsWith('Arrow')||!panel.open&&!opt.menu)return
   const list=[...(panel.open?panel:document).querySelectorAll('button:not([disabled]),select')].filter(n=>n.offsetWidth)
   const ix=list.indexOf(document.activeElement)
   list[(ix+list.length+(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1))%list.length]?.focus();e.preventDefault()
 })
 $('play').onclick=()=>begin()
 $('home').onclick=()=>{if(net.room)leaveRoom();else menu()};$('back').onclick=()=>{if(net.room)leaveRoom();else menu()}
 bindOnline()
 $('how').onclick=$('help').onclick=()=>openPanel('guide')
 $('options').onclick=()=>openPanel('settings')
 $('pause').onclick=()=>control('pause')
 $('close').onclick=dismiss
 panel.oncancel=e=>{e.preventDefault();dismiss()}
 $('next').onclick=()=>{
    if(net.active){if(net.host){band.sound('play');net.room.rematch(net.host.winner??null).catch(e=>text($('reason'),e.message))}return}
    if(which==='clear')begin(true,true)
    else if(which==='loss'||which==='win')begin(false,true)
    else dismiss()
 }
 $('music').onclick=$('mCheck').onchange=()=>control('music')
 $('sound').onclick=$('sCheck').onchange=()=>control('sfx')
 for(const name of ['shake','reduce'])$(name).onchange=()=>{pref[name]=$(name).checked;sync();band.sound('on')}
 for(const [id,key] of [['mVol','musicVol'],['sVol','fxVol']])$(id).oninput=()=>{pref[key]=+$(id).value/100;band.sync();save(pref)}
 $('camera').onpointerdown=()=>band.sound('open')
 $('camera').onchange=e=>{pref.camera=e.target.selectedIndex;opt.snap=true;sync();band.sound('camera');e.target.blur()}
 $('expand').hidden=$('full').hidden=!document.fullscreenEnabled
 $('expand').onclick=$('full').onclick=()=>{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>band.sound('blocked'))}
 document.onfullscreenchange=()=>{band.sound(document.fullscreenElement?'open':'back');text($('expand'),document.fullscreenElement?'Exit fullscreen':'Fullscreen')}
 for(const [id,k] of [['plant','bomb'],['fire','fire']]){
   $(id).onpointerdown=e=>{e.preventDefault();input.press(k)}
   $(id).onclick=e=>{if(e.detail===0)input.press(k)}
 }
 window.addEventListener('resize',layout)
 window.addEventListener('orientationchange',()=>input.clear())
 window.addEventListener('blur',blur)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)blur();else{previous=0;if(band.a&&!panel.open)band.unlock()}})
 $('world').addEventListener('webglcontextlost',e=>{e.preventDefault();blur();error('Graphics interrupted. Reload to restart.')})
}

// ---------- online rooms ----------
// The host's browser runs the match (OnlineGame) and publishes snapshots ten
// times a second; everyone else sends a held direction and press counters.
const net={room:null,host:null,active:false,bombSeq:0,fireSeq:0,sendClock:0,publishClock:0,phaseClock:0,lastSnapshot:0,lastReceived:0,timer:null,last:0,input:{dir:-1,old:-1},finalSent:false,ticket:0,seen:null,count:'',local:0}
window.__reOnline=net
const kindOf=skin=>Math.max(0,SKINS.indexOf(skin)),skinOf=k=>SKINS[k]??'peanut'
function openOnline(lobby){
 input.clear();which='online'
 text($('title'),lobby?'Room':'Play online')
 for(const id of ['guide','settings','results'])$(id).hidden=true
 $('online').hidden=false;$('online-start').hidden=lobby;$('online-lobby').hidden=!lobby
 $('next').hidden=true;$('home').hidden=true;$('close').hidden=false
 if(!panel.open){panel.showModal();band.sound('open')}
 panel.scrollTop=0
}
function busy(on){$('room-create').disabled=on;$('room-join').querySelector('button').disabled=on}
async function enterRoom(create){
 if(net.room)return
 const ticket=++net.ticket
 busy(true);text($('online-status'),'Connecting…')
 const room=new OnlineRoom('re3d',data=>{if(ticket===net.ticket)roomChanged(data)},error=>{if(ticket===net.ticket)onlineFail(error)})
 net.room=room;net.seen=null
 try{
  if(create)await room.create(skinOf(pref.fighter),pref.map);else await room.join($('room-code').value,skinOf(pref.fighter))
  if(ticket!==net.ticket){room.leave().catch(()=>{});return}
  net.last=performance.now();clearInterval(net.timer);net.timer=setInterval(netTick,50)
  text($('online-status'),'');openOnline(true);if(room.room)renderLobby(room.room)
 }catch(error){if(ticket===net.ticket)onlineFail(error)}
 finally{if(ticket===net.ticket)busy(false)}
}
function leaveRoom(){
 ++net.ticket;clearInterval(net.timer);net.timer=null
 const old=net.room
 Object.assign(net,{room:null,host:null,active:false,finalSent:false,seen:null})
 old?.leave().catch(()=>{})
 busy(false)
 if(panel.open)panel.close()
 which='';menu()
}
function onlineFail(error){
 if(!net.room)return
 leaveRoom();band.sound('blocked')
 openOnline(false);text($('online-status'),error?.message||'Connection lost. Please try again.')
}
function renderLobby(data){
 const room=net.room,list=members(data),me=list.find(p=>p.slot===room.slot)
 if(net.seen){if(list.length!==net.seen.length)band.sound(list.length>net.seen.length?'select':'back');for(const p of list){const old=net.seen.find(o=>o.uid===p.uid);if(old&&old.ready!==p.ready)band.sound(p.ready?'play':'back',.6)}}
 net.seen=list.map(p=>({...p}))
 text($('lobby-code'),room.code)
 for(const el of $('slots').children){
  const slot=+el.dataset.slot,p=list.find(p=>p.slot===slot)
  el.classList.toggle('occupied',!!p);el.classList.toggle('ready',!!p?.ready);el.classList.toggle('local',slot===room.slot)
  const c=el.querySelector('canvas');
  if(p&&c.dataset.k!==p.character){c.dataset.k=p.character;const x=c.getContext('2d');x.clearRect(0,0,120,120);fighter(x,60,118,112,{k:kindOf(p.character),t:.9,portrait:true})}
  text(el.querySelector('b'),p?cast[kindOf(p.character)].name.replace('Burnt ',''):'Open')
  const wins=p?data.wins?.[p.uid]||0:0
  text(el.querySelector('span'),p?(p.ready?'Ready':slot===room.slot?'You':'Choosing')+(wins?' · '+wins+(wins===1?' win':' wins'):''):'Waiting')
 }
 text($('lobby-fighter'),me?cast[kindOf(me.character)].name:'')
 text($('lobby-ready'),me?.ready?'Unready':'Ready');$('lobby-ready').setAttribute('aria-pressed',String(!!me?.ready))
 $('lobby-ready').disabled=data.phase.name==='playing'
 for(const id of ['lobby-prev','lobby-next'])$(id).disabled=!!me?.ready||data.phase.name!=='lobby'
 text($('lobby-arena'),'Arena · '+(maps[data.mapId]??maps[0])+(room.isHost?' (your pick)':''))
 text($('lobby-status'),list.length<2?'Share the code. Waiting for players…':me?.ready?'Waiting for everyone to ready up':'Pick a fighter, then ready up')
}
function roomChanged(data){
 const room=net.room;if(!room)return
 if(!data.players?.[room.slot]){onlineFail(new Error('You left the room.'));return}
 if(data.phase.name==='playing'){
  beginOnline(data)
  if(!room.isHost&&data.state?.json&&data.state.sentAt!==net.lastSnapshot){
   net.lastSnapshot=data.state.sentAt;net.lastReceived=performance.now()
   try{
    const first=!net.view
    net.view=hydrate(JSON.parse(data.state.json),net.local,net.view)
    if(first){fly=0;begin(false,true,net.view)}
   }catch(e){console.error(e);onlineFail(new Error('The match could not synchronize.'))}
  }
 }else{
  if(net.active){
   Object.assign(net,{active:false,host:null,view:null,lastSnapshot:0,finalSent:false})
   menu();openOnline(true)
  }
  renderLobby(data)
 }
}
function beginOnline(data){
 if(net.active)return
 const list=members(data)
 Object.assign(net,{active:true,bombSeq:0,fireSeq:0,sendClock:0,publishClock:0,lastReceived:performance.now(),finalSent:false,view:null,local:list.findIndex(p=>p.slot===net.room.slot)})
 $('lobby-count').hidden=true
 if(panel.open)panel.close();which=''
 if(net.room.isHost){
  net.host=new OnlineGame({players:list.map(p=>({slot:p.slot,uid:p.uid,kind:kindOf(p.character)})),seed:data.seed,map:+data.mapId||0})
  begin(false,true,net.host)
 }
}
function hostInputs(){
 const h=net.host,room=net.room,data=room?.room;if(!h||!data)return
 const list=members(data)
 for(const a of h.actors){
  const p=data.players?.[a.slot]
  if(!p||p.uid!==a.uid){if(a.alive&&h.phase==='play'){a.guard=0;h.out(a,null,'Disconnected')}continue}
  if(!a.id)continue
  const packet=data.inputs?.[a.slot]
  if(packet&&room.now()-packet.at<1500)h.setInput(a.id,{dir:packet.dx,old:packet.dy,bombSeq:packet.bombSeq,fireSeq:packet.rpgSeq})
 }
}
function publish(dt){
 net.publishClock-=dt
 if(net.publishClock<=0&&!net.finalSent){net.publishClock=.1;if(net.host.winner!==undefined)net.finalSent=true;net.room.publish(net.host.snapshot())}
}
function sendInput(dt){
 if(!net.active||net.host||!net.room)return
 net.sendClock-=dt
 const live=!net.view||['play','count','ready'].includes(net.view.phase)
 // The shared room format names these dx/dy; here they carry the held and previous direction.
 if(live&&net.sendClock<=0){net.sendClock=.09;net.room.sendInput({dx:net.input.dir,dy:net.input.old,bombSeq:net.bombSeq,rpgSeq:net.fireSeq})}
}
function netTick(){
 const room=net.room;if(!room?.room)return
 const now=performance.now(),dt=Math.min((now-net.last)/1000,.5);net.last=now
 const data=room.room
 net.phaseClock-=dt;if(net.phaseClock<=0){net.phaseClock=.15;room.tick()}
 const counting=data.phase.name==='countdown',count=counting?String(Math.max(1,Math.ceil((data.phase.startAt-room.now())/1000))):''
 $('lobby-count').hidden=!counting
 if(count!==net.count){net.count=count;text($('lobby-count'),count);if(count)band.sound('count')}
 if(!net.active)return
 if(net.host){
  // A hidden tab stops animation frames; keep the match moving for everyone else.
  if(document.hidden){hostInputs();if(net.host.phase==='ready')net.host.start();for(let left=dt;left>rules.step/2;left-=rules.step)net.host.tick({});net.host.events.length=0;publish(dt)}
 }else{
  sendInput(0)
  const live=!net.view||['play','count'].includes(net.view.phase)
  if(live&&performance.now()-net.lastReceived>10000)onlineFail(new Error('The host stopped responding. The match has ended.'))
 }
}
async function copy(textValue,done){try{await navigator.clipboard.writeText(textValue);text($('lobby-status'),done)}catch{text($('lobby-status'),textValue)}}
function bindOnline(){
 $('online-open').onclick=()=>{band.sound('open');text($('online-status'),'');openOnline(!!net.room)}
 $('room-create').onclick=()=>{band.sound('select');enterRoom(true)}
 $('room-join').onsubmit=e=>{e.preventDefault();band.sound('select');enterRoom(false)}
 $('room-code').oninput=e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z2-9]/g,'').slice(0,6)}
 $('lobby-leave').onclick=()=>{band.sound('back');leaveRoom()}
 $('lobby-ready').onclick=()=>{band.sound('select');net.room?.ready().catch(onlineFail)}
 for(const [id,step] of [['lobby-prev',-1],['lobby-next',1]])$(id).onclick=()=>{
  const current=net.room?.room?.players?.[net.room.slot]?.character;if(!current)return
  const next=SKINS[(SKINS.indexOf(current)+step+4)%4]
  band.sound('select');pref.fighter=kindOf(next);sync();net.room.select(next).catch(e=>text($('lobby-status'),e.message))
 }
 $('lobby-code').onclick=()=>{if(net.room){band.sound('select');copy(net.room.code,'Code copied!')}}
 $('lobby-link').onclick=()=>{if(!net.room)return;band.sound('select');const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('room',net.room.code);copy(url.href,'Invite link copied!')}
}

async function boot(){
 try{
   await Promise.all([prints(),document.fonts.load('22px Show'),stage.init($('world'),$('sky'))])
   stage.more=more;artwork();bind();layout();sync();menu()
   warmInk(fx.ctx,94)
   if(innerHeight>810)warmInk(fx.ctx,119)

   $('boot').hidden=true;$('tools').hidden=false;frame(performance.now());window.ready=true
   const invite=String(new URL(location.href).searchParams.get('room')||'').toUpperCase().replace(/[^A-Z2-9]/g,'').slice(0,6)
   if(invite){$('room-code').value=invite;openOnline(false);enterRoom(false)}
 }catch(e){console.error(e);error('Unable to open the stage. Check WebGL 2 and local game files.')}
}
boot()
