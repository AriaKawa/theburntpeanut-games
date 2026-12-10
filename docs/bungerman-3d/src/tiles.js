// Tile painters copied from the 2D game (bungerman/dist/arena.js) so the 3D arena wears the same art.
const T=30, OX=13, OY=11, W=416, H=352, TAU=Math.PI*2;
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
function oval(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fill();}
function gradient(c,x,y,h,colors){const g=c.createLinearGradient(x,y,x,y+h);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;}
function polygon(c,points,color){c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill();}
function metal(c,x,y,edge=false,theme='garden'){
 if(theme==='foundry'){
  rect(c,x+1,y+2,29,28,'#17191c');rect(c,x,y,29,28,gradient(c,x,y,28,['#e0a464','#a3663b','#503f34']));
  polygon(c,[[x,y],[x+29,y],[x+25,y+4],[x+4,y+4]],'#f6c28c');
  polygon(c,[[x+29,y],[x+25,y+4],[x+25,y+24],[x+29,y+28]],'#533c30');
  rect(c,x+4,y+4,21,20,'#31333b');rect(c,x+6,y+6,17,16,gradient(c,x,y,24,['#68676a','#353944']));
  for(let i=0;i<3;i++){rect(c,x+8,y+8+i*4,13,2,'#20272f');rect(c,x+8,y+10+i*4,13,1,'#8d8580');}
  for(const dx of [2,26])for(const dy of [3,24]){oval(c,x+dx,y+dy,1.2,1.2,'#342d29');rect(c,x+dx-.5,y+dy-1,1,1,'#ffe0b0');}
  rect(c,x+7,y+25,15,2,edge?'#bc7935':'#efb453');return;
 }
 if(theme==='neon'){
  rect(c,x+1,y+2,29,28,'#101221');
  polygon(c,[[x+4,y],[x+25,y],[x+29,y+4],[x+29,y+24],[x+25,y+28],[x+4,y+28],[x,y+24],[x,y+4]],'#45778e');
  polygon(c,[[x+4,y],[x+25,y],[x+29,y+4],[x+25,y+5],[x+4,y+5],[x,y+4]],'#a0e4e6');
  rect(c,x+4,y+5,21,19,gradient(c,x,y+5,19,['#476784','#25394f']));
  polygon(c,[[x+14,y+7],[x+22,y+14],[x+14,y+21],[x+7,y+14]],'#182939');
  polygon(c,[[x+14,y+9],[x+19,y+14],[x+14,y+19],[x+10,y+14]],'#335e72');
  rect(c,x+6,y+3,17,1,'#d4ffff');rect(c,x+4,y+24,21,2,'#5cc6d1');
  rect(c,x+1,y+7,1,14,'#72d1d7');rect(c,x+27,y+7,1,14,'#193545');return;
 }
 rect(c,x,y,30,30,'#123b31');rect(c,x+2,y+3,28,27,'#063c2bb3');
 rect(c,x+1,y,28,28,'#354d51');
 polygon(c,[[x+1,y],[x+29,y],[x+25,y+4],[x+5,y+4]],'#d2e2df');
 polygon(c,[[x+1,y],[x+5,y+4],[x+5,y+24],[x+1,y+28]],'#a4b7b8');
 polygon(c,[[x+29,y],[x+25,y+4],[x+25,y+24],[x+29,y+28]],'#556c71');
 polygon(c,[[x+1,y+28],[x+5,y+24],[x+25,y+24],[x+29,y+28]],'#789297');
 rect(c,x+5,y+4,20,20,gradient(c,x,y,24,['#526c71','#97adaf']));
 rect(c,x+7,y+6,16,16,gradient(c,x,y+6,16,['#172e38','#526e76']));
 polygon(c,[[x+7,y+6],[x+23,y+6],[x+19,y+10],[x+11,y+10],[x+11,y+18],[x+7,y+22]],'#30454d');
 rect(c,x+7,y+22,17,1,'#c1d0c6');rect(c,x+2,y+1,26,1,'#ecf6dd');
 if(edge){rect(c,x+10,y+10,10,7,'#18353b');rect(c,x+11,y+11,8,2,'#506970');}
}
function floor(c,x,y,gx,gy,theme){
 if(theme==='foundry'){
  rect(c,x,y,T,T,'#30272a');rect(c,x+1,y+1,28,28,gradient(c,x,y,30,['#655047','#3e383b']));
  if((gx+gy)%3===0){
   rect(c,x+4,y+4,22,22,'#272b32');
   for(let i=0;i<5;i++){rect(c,x+5,y+5+i*4,20,1,'#78716b');rect(c,x+5,y+6+i*4,20,2,'#191f28');}
   rect(c,x+3,y+3,24,1,'#9d7960');rect(c,x+3,y+4,1,23,'#8b6954');
  }else{
   for(let i=0;i<3;i++)for(let j=0;j<3;j++){const xx=x+6+i*8,yy=y+6+j*8;polygon(c,[[xx-2,yy],[xx,yy-2],[xx+2,yy],[xx,yy+2]],'#83705c');rect(c,xx-1,yy+2,2,1,'#252932');}
  }
  rect(c,x+2,y+2,26,1,'#997253');rect(c,x+27,y+3,1,25,'#272831');
  for(const dx of [3,26])for(const dy of [3,26])rect(c,x+dx,y+dy,1,1,'#c2a17b');
  return;
 }
 if(theme==='neon'){
  rect(c,x,y,T,T,'#18172d');rect(c,x+1,y+1,28,28,gradient(c,x,y,30,[(gx+gy)%2?'#30284c':'#362b50','#24223d']));
  rect(c,x+3,y+3,24,1,'#51466c');rect(c,x+3,y+4,1,23,'#41375d');rect(c,x+4,y+27,24,1,'#15192f');
  // Recessed circuit paths and junction pads give this arena a distinct material.
  c.strokeStyle=(gx+gy)%3?'#514275':'#477584';c.lineWidth=1;c.beginPath();
  if(gx%2){c.moveTo(x+15,y+2);c.lineTo(x+15,y+10);c.lineTo(x+22,y+17);c.lineTo(x+22,y+28);}
  else{c.moveTo(x+2,y+20);c.lineTo(x+10,y+20);c.lineTo(x+17,y+13);c.lineTo(x+28,y+13);}c.stroke();
  rect(c,x+13,y+13,4,4,'#65588a');rect(c,x+14,y+14,2,2,'#2a273f');
  if((gx+gy)%4===0){rect(c,x+5,y+5,5,1,'#a989bf');rect(c,x+5,y+6,1,3,'#a989bf');}
  return;
 }
 rect(c,x,y,T,T,'#08602c');
 rect(c,x+1,y+1,T-2,T-2,gradient(c,x,y,T,[(gx+gy)%2?'#139d43':'#12973e','#087a32']));
 rect(c,x+3,y+3,24,1,'#29b256');rect(c,x+3,y+4,1,22,'#1ca647');
 rect(c,x+5,y+5,21,1,'#0f8838');rect(c,x+26,y+4,1,23,'#075d2b');rect(c,x+4,y+26,22,1,'#07622b');
}
function brick(c,x,y,seed){
 rect(c,x+1,y+2,30,28,'#092d23aa');rect(c,x,y,29,28,'#442a22');
 for(let row=0;row<3;row++){
  const widths=row%2?[7,15,7]:[14,15];let bx=x;
  for(let j=0;j<widths.length;j++){
   const width=widths[j], yy=y+row*9;
   rect(c,bx+1,yy+1,width-1,8,gradient(c,bx,yy,9,[(seed+j+row)%3?'#c68d57':'#b67a47','#815034','#613a2a']));
   rect(c,bx+1,yy+1,width-2,1,'#e0aa75');rect(c,bx+1,yy+2,1,5,'#b48150');
   rect(c,bx+width-1,yy+3,1,5,'#472b22');rect(c,bx+2,yy+7,width-3,1,'#563223');
   bx+=width;
  }
 }
 rect(c,x,y+27,29,2,'#352921');
}
function reinforcedCrate(c,x,y,damaged=false){
 // Deep timber, two broad bolted straps, and a separate bevel read as two-hit cover.
 rect(c,x+2,y+3,28,27,'#082b22aa');rect(c,x,y,29,29,'#302922');
 rect(c,x+1,y+1,27,26,gradient(c,x,y,27,damaged?['#a87c4b','#6e4b30','#4b3226']:['#dbab67','#9f703d','#674527']));
 for(let row=0;row<3;row++){
  const yy=y+2+row*8;rect(c,x+2,yy,25,1,damaged?'#b49363':'#e4bb7b');
  rect(c,x+2,yy+7,25,1,'#4b3324');rect(c,x+4+(row%2)*5,yy+3,12,1,'#72502b70');
 }
 rect(c,x+1,y+1,1,25,'#edc58a');rect(c,x+27,y+2,1,25,'#473b2f');
 for(const dx of [5,20]){
  rect(c,x+dx,y,5,28,'#273b43');
  rect(c,x+dx+1,y+1,3,26,gradient(c,x,y,28,damaged?['#8b9690','#526363','#35434c']:['#c4d0bc','#819991','#3b5760']));
  rect(c,x+dx,y+1,1,26,'#cad4bc');rect(c,x+dx+4,y+2,1,26,'#1c343f');
  for(const dy of [4,23]){oval(c,x+dx+2.5,y+dy,1.7,1.7,'#243b43');rect(c,x+dx+2,y+dy-1,1,1,'#edf0c9');}
 }
 rect(c,x+11,y+11,7,7,'#493b29');rect(c,x+12,y+12,5,5,damaged?'#70604c':'#bbaa68');
 if(damaged){
  // Broken right band exposes a dark gouge; bright split edges distinguish damage at game size.
  polygon(c,[[x+18,y+8],[x+25,y+10],[x+23,y+13],[x+26,y+15],[x+20,y+18],[x+17,y+16],[x+20,y+13]],'#392b25');
  polygon(c,[[x+20,y+8],[x+25,y+10],[x+23,y+12],[x+20,y+11]],'#acb8a5');
  c.strokeStyle='#39271e';c.lineWidth=2;c.beginPath();c.moveTo(x+11,y+2);c.lineTo(x+14,y+8);c.lineTo(x+11,y+14);c.lineTo(x+16,y+20);c.lineTo(x+14,y+27);c.stroke();
  c.strokeStyle='#deb27a';c.lineWidth=.8;c.beginPath();c.moveTo(x+12,y+3);c.lineTo(x+15,y+8);c.lineTo(x+12,y+14);c.lineTo(x+17,y+20);c.stroke();
  polygon(c,[[x+1,y+20],[x+4,y+23],[x+2,y+27],[x+1,y+27]],'#35281f');
 }
 rect(c,x,y+28,29,1,'#24372f');
}

export { T, metal, floor, brick, reinforcedCrate };
