import {star} from './stage.js'
import {cast,maps} from './rules.js'
import {fighter,bomb} from './puppet.js'
const ink='#251834',paper='#fff5db',gold='#ffcb35',red='#f34938'
const paths={
 music:'M10 19V6L21 3V16 M10 10L21 7 M10 18A3.5 3 0 1 1 3 18A3.5 3 0 1 1 10 18 M21 15A3.5 3 0 1 1 14 15A3.5 3 0 1 1 21 15',
 sound:'M3 9H7L12 5V19L7 15H3Z M16 9Q19 12 16 15 M19 5Q25 12 19 19',
 cam:'M3 7H7L9 4H15L17 7H21V20H3Z M16 13A4 4 0 1 1 8 13A4 4 0 1 1 16 13',
 pause:'M7 5V19M17 5V19',back:'M12 5L5 12L12 19 M5 12H21',
 full:'M4 10V4H10 M14 4H20V10 M20 14V20H14 M10 20H4V14',
 close:'M5 5L19 19 M19 5L5 19',
 gear:'M3 7H8M14 7H21M3 17H11M17 17H21M14 7A3 3 0 1 1 8 7A3 3 0 1 1 14 7M17 17A3 3 0 1 1 11 17A3 3 0 1 1 17 17'
}
function logo(canvas){
 const c=canvas.getContext('2d')
 c.scale(2,2);c.lineJoin='round';c.lineCap='round';c.textAlign='center'
 const type=(s,x,y,ang,size)=>{
  c.save();c.translate(x,y);c.rotate(ang);c.font=size+'px Show';c.scale(1.04,1)
  const gradient=c.createLinearGradient(0,5-size*.75,0,0)
  gradient.addColorStop(0,'#fff399');gradient.addColorStop(.49,'#ffd633');gradient.addColorStop(.5,'#ffc024');gradient.addColorStop(1,'#ff991a')
  for(const [dy,color,w] of [[12,paper,26],[10,ink,19],[1,ink,18],[6,'#d94129',7],[0,ink,5],[-2,'#fffbc3',1],[1,gradient,0]]){
    c.fillStyle=color;c.strokeStyle=color;c.lineWidth=w
    if(w)c.strokeText(s,0,dy);c.fillText(s,0,dy)
  }
  c.restore()
 }
 const text='BUNGER'
 for(const j of [5,0,4,1,3,2])type(text[j],[74,151,228,311,385,461][j],127+Math.pow(j-2.5,2)*2.45,(j-2.5)*.062,123)
 for(const j of [0,2,1])type('MAN'[j],[149,236,317][j],219+(j===1?-3:0),[.04,-.035,-.086][j],130)
 c.save();c.translate(430,186);c.rotate(-.145)
 for(const [y,col,w] of [[5,paper,24],[5,ink,16],[0,ink,12],[0,red,2]]){
   c.beginPath();c.roundRect(-62,-38+y,124,78,13);c.fillStyle=col;c.strokeStyle=col;c.lineWidth=w;c.stroke();c.fill()
 }
 c.strokeStyle='#ffac64';c.setLineDash([5,5]);c.lineWidth=2;c.strokeRect(-55,-32,110,64)
 c.font='75px Show';c.fillStyle=ink;c.fillText('3D',0,29);c.fillStyle=paper;c.fillText('3D',0,24);c.restore()
 c.save();c.translate(267,31);c.rotate(-.09)
 for(const s of [-1,1]){
   c.scale(-1,1);c.beginPath();c.moveTo(0,2);c.bezierCurveTo(38,-15,91,-24,80,-3);c.quadraticCurveTo(74,13,0,6)
   c.strokeStyle=ink;c.lineWidth=9;c.stroke();c.fillStyle=red;c.fill()
 }
 c.beginPath();c.arc(0,12,13,0,Math.PI*2);c.fillStyle=gold;c.fill();c.stroke();c.restore()
 for(const [x,y,r] of [[51,199,19],[501,38,13],[117,46,10],[513,172,9]]){
   star(c,x,y,r+6,ink,.17);star(c,x,y,r,gold,.17)
 }
}
function postcard(canvas,k){
 const c=canvas.getContext('2d'),pal=[['#66d7ea','#fff7be','#178569'],['#d47261','#ffd27a','#51344c'],['#55309c','#cc81ff','#352452']][k]
 const bg=c.createLinearGradient(0,0,0,148);bg.addColorStop(0,pal[0]);bg.addColorStop(1,pal[1]);c.fillStyle=bg;c.fillRect(0,0,296,160)
 function disk(x,y,r,col){c.beginPath();c.arc(x,y,r,0,6.29);c.fillStyle=col;c.fill()}
 function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}
 disk(217,45,34,k===2?'#fe86ef':'#fff1af')
 for(let i=0;i<14;i++){
  const x=i*24,y=65+Math.sin(i*3)*26
  if(!k){disk(x,149,47+Math.sin(i*2)*24,'#4bb07a');disk(x,161,52,pal[2])}
  else {rect(x,y,25,149,pal[2]);for(let j=0;j<3;j++)rect(x+3,y+5+j*16,9,6,pal[1])}
 }
 if(!k){
  c.fillStyle=paper;c.fill(new Path2D('M107 154L119 51H164L177 154Z'))
  c.fillStyle=red;c.fill(new Path2D('M101 59L143 11L184 59Z'))
  disk(142,132,12,ink);rect(130,132,24,26,ink)
  c.translate(143,68);c.rotate(.64)
  for(let i=0;i<4;i++){c.rotate(Math.PI/2);rect(-4,0,8,73,'#954431');rect(-11,20,21,52,paper);rect(-11,56,21,10,red)}
  disk(0,0,10,red);disk(0,0,5,gold)
 }else if(k===1){
  for(let j=0;j<3;j++){rect(39+j*35,19+j*13,23,142,ink);rect(37+j*35,26+j*13,27,12,red)}
  disk(158,95,78,ink);disk(158,95,68,'#df5735');disk(158,95,55,'#713344')
  for(let i=0;i<10;i++){const x=158+Math.cos(i*1.89)*36,y=95+Math.sin(i*1.89)*34;disk(x,y,11,gold)}
 }else{
  rect(29,28,238,118,ink);rect(35,37,226,96,'#fb438a')
  for(let i=0;i<3;i++){rect(42+i*73,51,66,69,paper);star(c,75+i*73,84,29,'#ff9826')}
  for(let j=0;j<10;j++)disk(47+j*22,26,5,'#fff280')
 }
}
export function artwork(){
 for(const el of document.querySelectorAll('[data-icon]')){
   const k=el.dataset.icon
   el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(k==='pause'?5:2.6)+'" d="'+paths[k]+'"/></svg>'
 }
 logo(document.querySelector('#logo'))
 bomb(document.querySelector('#plant canvas').getContext('2d'),52,72,46)
 for(const [name,list] of [['fighters',cast],['maps',maps]])list.forEach((item,j)=>{
   const is=name==='fighters',btn=document.createElement('button'),title=item.name??item
   const canvas=document.createElement('canvas');canvas.width=296;canvas.height=is?292:160
   if(is)fighter(canvas.getContext('2d'),148,289,j===1?237:279,{k:j,t:.54,portrait:true})
   else postcard(canvas,j)
   btn.style.setProperty('--tint',is?item.color:['#21ab85','#eb793a','#9945d2'][j])
   const label=document.createElement('span');label.textContent=title;btn.append(canvas,label)
   btn.setAttribute('aria-label',title);btn.dataset.key=j;document.getElementById(name).append(btn)
 })
}
