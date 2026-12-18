const keys={ArrowUp:0,KeyW:0,ArrowRight:1,KeyD:1,ArrowDown:2,KeyS:2,ArrowLeft:3,KeyA:3}
export class Input{
 constructor(surface,state,control){
  const held=this.held=new Map(),ptr=this.ptr=new Map()
  const active=()=>['count','play'].includes(state())
  this.press=k=>{if(state()==='play')this[k]=true}
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return
    const k=e.code
    if(k==='Escape'){e.preventDefault();control('escape');return}
    if(e.target.matches('select,input')||e.target.matches('button:focus-visible')&&['Space','Enter'].includes(k))return
    if(k==='KeyM')return control('music')
    if(k==='KeyP')return control('pause')
    if(k==='KeyC')return control('camera')
    if(!active())return
    if(k in keys){held.set(k,keys[k]);e.preventDefault()}
    if(k==='Space'||k==='KeyE'){this.press(k==='Space'?'bomb':'fire');e.preventDefault()}
  })
  window.addEventListener('keyup',e=>held.delete(e.code))
  surface.addEventListener('pointerdown',e=>{
    if(!active()||e.button!==0)return
    e.preventDefault();surface.setPointerCapture(e.pointerId)
    const main=!ptr.size
    ptr.set(e.pointerId,{main,x:e.clientX,y:e.clientY,start:e.timeStamp,can:state()==='play',drag:false})
    if(!main)this.press('bomb')
  })
  surface.addEventListener('pointermove',e=>{
   const p=ptr.get(e.pointerId);if(!p?.main)return
   const x=e.clientX-p.x,y=e.clientY-p.y,d=Math.hypot(x,y),old=held.get('touch')
   if(d<14){held.delete('touch');return}
   p.drag=true
   const hor=Math.abs(x)>Math.abs(y)*(old==null?1:old%2?.78:1.28)
   held.set('touch',hor?(x<0?3:1):(y<0?0:2))
   const stick=document.getElementById('stick')
   if(stick){stick.hidden=false;stick.style.transform='translate('+p.x+'px,'+p.y+'px)';stick.firstChild.style.transform='translate('+x/Math.max(1,d/32)+'px,'+y/Math.max(1,d/32)+'px)'}
  })
  for(const event of ['pointercancel','pointerup','lostpointercapture'])surface.addEventListener(event,e=>{
   const p=ptr.get(e.pointerId);if(!p)return
   if(p.main){
    held.delete('touch');this.hide()
    if(event==='pointerup'&&p.can&&!p.drag&&e.timeStamp-p.start<350&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<14)this.press('bomb')
   }
   ptr.delete(e.pointerId)
  })
  this.surface=surface
 }
 hide(){const stick=document.getElementById('stick');if(stick)stick.hidden=true}
 clear(){
   for(const id of this.ptr.keys())if(this.surface.hasPointerCapture(id))this.surface.releasePointerCapture(id)
   this.held.clear();this.ptr.clear();this.bomb=this.fire=false;this.hide()
 }
 take(){
  const list=[...this.held.values()],input={dir:list.at(-1)??-1,old:list.at(-2)??-1,bomb:this.bomb,fire:this.fire}
  this.bomb=this.fire=false;return input
 }
}
