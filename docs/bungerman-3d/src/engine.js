export const COLS=13, ROWS=11;
export const CAST={peanut:{name:'Burnt Peanut',sprite:0,color:'#ed9853'},hutch:{name:'Hutch',sprite:1,color:'#b2b889'},ninja:{name:'Ninja',sprite:2,color:'#6cb9d5'},tpain:{name:'T-Pain',sprite:3,color:'#bd86eb'}};
export const MAPS=[{id:'garden',name:'Peanut Garden'},{id:'foundry',name:'Roast Foundry'},{id:'neon',name:'Neon Arcade'}];
export const FLAME_DURATION=.46;
const SPAWNS=[[1,1],[11,9],[11,1],[1,9],[7,5],[5,7]];
function steelAt(map,x,y){if(x===0||y===0||x===COLS-1||y===ROWS-1)return true;if(map==='garden')return x%2===0&&y%2===0;if(SPAWNS.some(([sx,sy])=>Math.abs(x-sx)+Math.abs(y-sy)<=1))return false;if(map==='foundry')return [4,8].includes(x)&&[2,3,4,6,7,8].includes(y);return [[3,3],[8,3],[3,7],[8,7]].some(([sx,sy])=>x>=sx&&x<=sx+1&&y>=sy&&y<=sy+1);}
export const DIRS=[[0,-1],[1,0],[0,1],[-1,0]];
export const key=(x,y)=>`${x},${y}`;
export function rayCells(grid,x,y,range){const out=[{x,y}];for(const [dx,dy]of DIRS){for(let i=1;i<=range;i++){const nx=x+dx*i,ny=y+dy*i;const tile=grid[ny]?.[nx];if(tile===undefined||tile===1)break;out.push({x:nx,y:ny});if(tile>=2)break;}}return out;}
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
export class Game{
 constructor(character='peanut',seed=9187,mapId='garden'){this.character=character;this.mapId=MAPS.some(m=>m.id===mapId)?mapId:'garden';this.random=rng(seed);this.score=0;this.round=1;this.status='ready';this.events=[];this.serial=0;this.setup();}
 emit(type,data={}){this.events.push({type,...data});}
 setup(){this.grid=Array.from({length:ROWS},(_,y)=>Array.from({length:COLS},(_,x)=>steelAt(this.mapId,x,y)?1:0));const spawns=SPAWNS.slice(0,4+(this.round>1?1:0)+(this.round>2?1:0));this.safeZones=spawns.map(([x,y])=>({x,y}));const eligible=[];for(let y=1;y<ROWS-1;y++)for(let x=1;x<COLS-1;x++)if(this.grid[y][x]===0&&!spawns.some(([sx,sy])=>Math.abs(sx-x)+Math.abs(sy-y)<=2))eligible.push({x,y});for(let i=eligible.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[eligible[i],eligible[j]]=[eligible[j],eligible[i]];}const filled=Math.round(eligible.length*.72);eligible.slice(0,filled).forEach((p,i)=>this.grid[p.y][p.x]=i<Math.round(filled*.25)?3:2);
 this.player={x:1,y:1,rx:1,ry:1,cooldown:0,hp:1,inv:1.2,alive:true,character:this.character,face:1,dir:'down',walk:0,rangeUp:0,rpgAmmo:0,rpgCooldown:0,speedBoost:0};const rivals=Object.keys(CAST).filter(c=>c!==this.character);this.bots=spawns.slice(1,4+(this.round>1?1:0)+(this.round>2?1:0)).map(([x,y],i)=>({x,y,rx:x,ry:y,cooldown:.45+i*.1,alive:true,character:rivals[i%rivals.length],hp:1,inv:0,face:-1,dir:'down',walk:0,rangeUp:0,rpgAmmo:0,rpgCooldown:0,speedBoost:0,personality:i%3,think:2+i*.7,decision:.25+i*.07,goal:null,goalUntil:0,previous:null}));this.bombs=[];this.rockets=[];this.wallWarnings=[];this.closedRing=0;this.nextWallAt=25;this.lootCount=0;this.rain=[];this.rainClock=0;this.overtime=false;this.rainOwner={environment:true};this.flames=[];this.pickups=[];this.time=80-this.round*5;this.elapsed=0;this.countdown=0;this.damageReason='';this.status='ready';}
 start(){
   if(this.status!=='ready')return;
   this.countdown=3;
   this.status='countdown';
 }
 next(){if(this.status!=='roundWon')return;this.round++;this.setup();this.start();}
 bombAt(x,y){return this.bombs.find(b=>b.x===x&&b.y===y);}
 walkable(x,y,entity){return this.grid[y]?.[x]===0&&!this.bombAt(x,y)&&!this.bots.some(b=>b!==entity&&b.alive&&b.x===x&&b.y===y)&&!(entity!==this.player&&this.player.alive&&this.player.x===x&&this.player.y===y);}
 speedFor(entity){const base=5.4;return base*(entity.speedBoost>0?1.3:1);}
 bombRange(owner){return Math.min(6,2+(owner.rangeUp??0));}
 // Reserve a tile immediately as before. Travel at the requested speed
 // through its centre, including the fraction of a frame left on arrival.
 move(entity,dx,dy){
   if(!entity.alive||entity.cooldown>0||!this.walkable(entity.x+dx,entity.y+dy,entity))return false;
   entity.x+=dx;entity.y+=dy;
   entity.dir=dy<0?'up':dy>0?'down':dx<0?'left':'right';
   if(dx)entity.face=dx;
   entity.walk+=1;
   this.travel(entity,entity.moveTime||0);
   entity.moveTime=0;
   return true;
 }
 travel(e,dt){
   const speed=this.speedFor(e),dx=e.x-e.rx,dy=e.y-e.ry;
   const distance=Math.hypot(dx,dy);
   if(distance===0){
     // Spawn delays apply to stationary bots as well.
     const wait=e.cooldown;
     e.cooldown=Math.max(0,wait-dt);
     return Math.max(0,dt-wait);
   }
   const remaining=distance/speed-dt;
   if(remaining<=1e-9){
     e.rx=e.x;e.ry=e.y;e.cooldown=0;
     return Math.max(0,-remaining);
   }
   const fraction=dt*speed/distance;
   e.rx+=dx*fraction;e.ry+=dy*fraction;
   e.cooldown=remaining;
   return 0;
 }
 plantBomb(owner=this.player){if(this.status!=='playing'||!owner.alive)return false;return this.drop(owner,2,2.45);}
 drop(owner,range=2,fuse=2.45){if(this.bombs.filter(b=>b.owner===owner).length>=2){if(owner===this.player)this.emit('empty');return false;}if(this.bombAt(owner.x,owner.y)||this.grid[owner.y]?.[owner.x]!==0){if(owner===this.player)this.emit('blocked');return false;}const bomb={id:++this.serial,x:owner.x,y:owner.y,owner,range:Math.min(6,range+(owner.rangeUp??0)),fuse,maxFuse:fuse,heat:0};this.bombs.push(bomb);this.emit('drop',{x:bomb.x,y:bomb.y,heat:0,owner});return true;}
 danger(extra){return new Set(this.hazards(extra).keys());}
 // Predict public bomb deadlines including chain reactions, without reading player input.
 hazards(extra,includeRockets=true){const map=new Map(),bombs=[...this.bombs,...(extra?[extra]:[])],times=bombs.map(b=>(b.fuse??2.45));let changed=true;for(let pass=0;pass<bombs.length&&changed;pass++){changed=false;for(let i=0;i<bombs.length;i++){const cells=rayCells(this.grid,bombs[i].x,bombs[i].y,bombs[i].range);for(let j=0;j<bombs.length;j++)if(i!==j&&times[j]>times[i]&&cells.some(p=>p.x===bombs[j].x&&p.y===bombs[j].y)){times[j]=times[i];changed=true;}}}const add=(x,y,start,end)=>{const k=key(x,y);if(!map.has(k))map.set(k,[]);map.get(k).push({start,end});};bombs.forEach((b,i)=>rayCells(this.grid,b.x,b.y,b.range).forEach(p=>add(p.x,p.y,times[i],times[i]+FLAME_DURATION)));for(const w of this.wallWarnings)add(w.x,w.y,w.delay,Infinity);for(const r of includeRockets?this.rockets:[]){let x=Math.round(r.x),y=Math.round(r.y),distance=0;for(let i=0;i<13;i++){const nx=x+r.dx,ny=y+r.dy;if(this.grid[ny]?.[nx]===1||this.grid[ny]?.[nx]===undefined||this.grid[ny]?.[nx]>=2)break;x=nx;y=ny;distance++;if(this.grid[y][x]>=2||this.bombAt(x,y)||[this.player,...this.bots].some(e=>e!==r.owner&&e.alive&&e.x===x&&e.y===y))break;}for(const p of rayCells(this.grid,x,y,1))add(p.x,p.y,distance/9,distance/9+FLAME_DURATION);}for(const f of this.flames)add(f.x,f.y,0,f.life);return map;}
 safeAt(hazards,x,y,arrival,leave=arrival+.2){return !(hazards.get(key(x,y))??[]).some(w=>arrival<w.end+.08&&leave>w.start-.12);}
 plan(bot,goal=null,extra=null){const hazards=this.hazards(extra),step=1/this.speedFor(bot)+.05,queue=[{x:bot.x,y:bot.y,path:[],t:Math.max(0,bot.cooldown,bot.decision??0)}],seen=new Set([key(bot.x,bot.y)]);while(queue.length){const q=queue.shift();if(q.path.length&&(goal?q.x===goal.x&&q.y===goal.y:!hazards.has(key(q.x,q.y))))return q.path;if(q.path.length>24)continue;for(const d of DIRS){const x=q.x+d[0],y=q.y+d[1],k=key(x,y),t=q.t+step;if(seen.has(k)||!this.walkable(x,y,bot)||(extra&&x===extra.x&&y===extra.y))continue;if((hazards.get(k)??[]).some(w=>w.start<=0&&w.end>0)||!this.safeAt(hazards,q.x,q.y,q.t,t)||!this.safeAt(hazards,x,y,t,t+step))continue;seen.add(k);queue.push({x,y,path:[...q.path,d],t});}}return null;}
 escape(bot,danger){const queue=[{x:bot.x,y:bot.y,first:null}],seen=new Set([key(bot.x,bot.y)]);while(queue.length){const q=queue.shift();if(q.first&&!danger.has(key(q.x,q.y)))return q.first;for(const d of DIRS){const nx=q.x+d[0],ny=q.y+d[1],k=key(nx,ny);if(seen.has(k)||!this.walkable(nx,ny,bot))continue;seen.add(k);queue.push({x:nx,y:ny,first:q.first??d});}}return null;}
 think(bot,dt){if(!bot.alive||this.elapsed<1.5)return;bot.think-=dt;bot.decision=(bot.decision??.2)-dt;if(bot.cooldown>0||bot.decision>0)return;bot.decision=.15+this.random()*.13;const incoming=this.rockets.find(r=>r.owner!==bot&&((r.dx&&Math.round(r.y)===bot.y&&(bot.x-r.x)*r.dx>0&&(bot.x-r.x)*r.dx<7)||(r.dy&&Math.round(r.x)===bot.x&&(bot.y-r.y)*r.dy>0&&(bot.y-r.y)*r.dy<7)));if(incoming){const otherHazards=this.hazards(null,false),sides=incoming.dx?[[0,-1],[0,1]]:[[1,0],[-1,0]];for(const d of sides){const x=bot.x+d[0],y=bot.y+d[1];if(this.walkable(x,y,bot)&&this.safeAt(otherHazards,x,y,0,.75)){bot.goal=null;this.move(bot,...d);return;}}}const hazards=this.hazards();if(hazards.has(key(bot.x,bot.y))){const path=this.plan(bot);if(path?.length){bot.goal=null;bot.previous={x:bot.x,y:bot.y};this.move(bot,...path[0]);return;}}
 if(bot.rpgAmmo>0&&bot.rpgCooldown<=0){const target=[this.player,...this.bots].find(e=>e!==bot&&e.alive&&(e.x===bot.x||e.y===bot.y)&&Math.abs(e.x-bot.x)+Math.abs(e.y-bot.y)>=3&&Math.abs(e.x-bot.x)+Math.abs(e.y-bot.y)<=7);if(target){const dx=Math.sign(target.x-bot.x),dy=Math.sign(target.y-bot.y),distance=Math.abs(target.x-bot.x)+Math.abs(target.y-bot.y);let clear=true;for(let i=1;i<distance;i++)if(this.grid[bot.y+dy*i][bot.x+dx*i]!==0||this.bombAt(bot.x+dx*i,bot.y+dy*i))clear=false;if(clear){bot.dir=dy<0?'up':dy>0?'down':dx<0?'left':'right';this.fireRpg(bot);return;}}}
 const aggressive=bot.personality===0,patient=bot.personality===1,target=this.player;
 if(bot.think<=0&&this.bombs.filter(b=>b.owner===bot).length<2){const bomb={x:bot.x,y:bot.y,range:this.bombRange(bot),fuse:2.45},cells=rayCells(this.grid,bomb.x,bomb.y,bomb.range),useful=cells.some(p=>this.grid[p.y][p.x]>=2||(p.x===target.x&&p.y===target.y)),escape=useful?this.plan(bot,null,bomb):null;if(escape?.length&&this.plantBomb(bot)){bot.think=(patient?3.7:2.5)+this.random()*1.3;bot.goal=null;this.move(bot,...escape[0]);return;}}
 if(bot.goal&&(this.elapsed>bot.goalUntil||(bot.x===bot.goal.x&&bot.y===bot.goal.y)))bot.goal=null;let path=bot.goal?this.plan(bot,bot.goal):null;
 if(!path?.length){bot.goal=null;const candidates=[];for(let y=1;y<ROWS-1;y++)for(let x=1;x<COLS-1;x++){if(!this.walkable(x,y,bot)||hazards.has(key(x,y))||(x===bot.x&&y===bot.y))continue;const pickup=this.pickups.some(p=>p.x===x&&p.y===y),crates=rayCells(this.grid,x,y,this.bombRange(bot)).filter(p=>this.grid[p.y][p.x]>=2).length,dist=Math.abs(x-target.x)+Math.abs(y-target.y),travel=Math.abs(x-bot.x)+Math.abs(y-bot.y),score=(pickup?10:0)+crates*(patient?2.3:1.5)-dist*(aggressive?.8:.4)-travel*.25+(bot.previous?.x===x&&bot.previous?.y===y?-2:0);candidates.push({x,y,score});}candidates.sort((a,b)=>b.score-a.score);for(const goal of candidates){const route=this.plan(bot,goal);if(route?.length){bot.goal={x:goal.x,y:goal.y};bot.goalUntil=this.elapsed+2.3+this.random();path=route;break;}}}if(path?.length){bot.previous={x:bot.x,y:bot.y};this.move(bot,...path[0]);}}
 blast(x,y,range,owner,heat=0,kind='bomb'){
   const cells=rayCells(this.grid,x,y,range);
   this.emit('explosion',{x,y,heat,cells,kind});
   for(const p of cells){
     const tile=this.grid[p.y][p.x];
     if(tile===3){
       this.grid[p.y][p.x]=4;
       this.emit('crateDamage',p);
     }else if(tile>=2){
       this.grid[p.y][p.x]=0;
       if(owner===this.player)this.score+=20;
       this.emit('crate',{...p,reinforced:tile===4});
       if(this.random()<.35){
         const type=['range','speed','range','rpg'][this.lootCount++%4];
         this.pickups.push({...p,type});
         this.emit('reveal',{...p,pickupType:type});
       }
     }
     this.flames.push({...p,life:FLAME_DURATION,max:FLAME_DURATION,owner});
     const chain=this.bombAt(p.x,p.y);
     if(chain)this.explode(chain);
   }
 }
 explode(bomb){if(!this.bombs.includes(bomb))return;this.bombs=this.bombs.filter(b=>b!==bomb);this.blast(bomb.x,bomb.y,bomb.range,bomb.owner,bomb.heat);}
 fireRpg(owner=this.player){if(this.status!=='playing'||!owner.alive||!owner.rpgAmmo||owner.rpgCooldown>0)return false;const [dx,dy]=DIRS[['up','right','down','left'].indexOf(owner.dir)]??DIRS[2];owner.rpgAmmo--;owner.rpgCooldown=.6;this.rockets.push({x:owner.x,y:owner.y,dx,dy,owner,life:3});this.emit('rpgFire',{owner,x:owner.x,y:owner.y,dir:owner.dir});return true;}
 updateRockets(dt){for(const r of [...this.rockets]){r.life-=dt;let impact=false;const steps=Math.ceil(dt*9/.15);for(let i=0;i<steps&&!impact;i++){const oldX=Math.round(r.x),oldY=Math.round(r.y);r.x+=r.dx*dt*9/steps;r.y+=r.dy*dt*9/steps;const x=Math.round(r.x),y=Math.round(r.y),tile=this.grid[y]?.[x];if(tile===1||tile===undefined||tile>=2){r.x=oldX;r.y=oldY;impact=true;}else if(this.bombAt(x,y)||[this.player,...this.bots].some(e=>e!==r.owner&&e.alive&&e.x===x&&e.y===y)){r.x=x;r.y=y;impact=true;}}if(impact||r.life<=0){this.rockets=this.rockets.filter(n=>n!==r);if(impact)this.blast(Math.round(r.x),Math.round(r.y),1,r.owner,.3,'rpg');}}}
 hit(entity,reason,owner){if(!entity.alive||entity.inv>0)return;entity.hp--;entity.inv=2.2;this.emit('hit',{x:entity.x,y:entity.y,player:entity===this.player,reason});if(entity.hp>0)return;entity.alive=false;this.emit('death',{x:entity.x,y:entity.y,character:entity.character,player:entity===this.player});if(entity===this.player){this.damageReason=reason;this.status='lost';this.emit('lost',{reason});}else{this.score+=owner===this.player?350:150;this.emit('rival',{remaining:this.bots.filter(b=>b.alive).length});}}
 updateWalls(dt){
 if(this.time>25)return;if(!this.overtime){this.overtime=true;this.emit('overtime');}
 if(this.wallWarnings.length){for(const w of this.wallWarnings)w.delay-=dt;if(this.wallWarnings[0].delay<=0){const cells=this.wallWarnings.map(({x,y})=>({x,y})),covered=new Set(cells.map(p=>key(p.x,p.y)));this.wallWarnings=[];this.closedRing++;for(const p of cells)this.grid[p.y][p.x]=1;this.bombs=this.bombs.filter(b=>!covered.has(key(b.x,b.y)));this.pickups=this.pickups.filter(p=>!covered.has(key(p.x,p.y)));this.flames=this.flames.filter(p=>!covered.has(key(p.x,p.y)));this.rockets=this.rockets.filter(p=>!covered.has(key(Math.round(p.x),Math.round(p.y))));for(const e of [this.player,...this.bots])if(e.alive&&covered.has(key(e.x,e.y))){e.inv=0;e.hp=1;this.hit(e,'wall',null);}this.emit('wallClose',{cells,ring:this.closedRing});}}
 if(!this.wallWarnings.length&&this.closedRing<5&&this.time<=this.nextWallAt){const ring=this.closedRing+1,cells=[];for(let y=ring;y<ROWS-ring;y++)for(let x=ring;x<COLS-ring;x++)if(Math.min(x,y,COLS-1-x,ROWS-1-y)===ring&&this.grid[y][x]!==1)cells.push({x,y,delay:1.5,maxDelay:1.5});this.wallWarnings=cells;this.nextWallAt-=5;this.emit('wallWarning',{cells:cells.map(p=>({...p})),ring});}
 }
 update(dt,input={}){
   // The count uses real foreground seconds. No part of the match, including
   // spawn protection or bot delays, advances before the first playable frame.
   if(this.status==='countdown'){
     this.countdown=Math.max(0,this.countdown-dt);
     if(this.countdown>1e-9)return;
     this.countdown=0;
     this.status='playing';
     dt=0;
   }
   if(this.status!=='playing')return;
   dt=Math.min(dt,.05);this.elapsed+=dt;this.time-=dt;for(const e of [this.player,...this.bots]){
   e.inv=Math.max(0,e.inv-dt);e.rpgCooldown=Math.max(0,(e.rpgCooldown??0)-dt);
   const boosted=e.speedBoost>0;
   e.speedBoost=Math.max(0,(e.speedBoost??0)-dt);
   if(boosted&&!e.speedBoost&&e===this.player&&e.alive)this.emit('slow',{player:true});
   e.moveTime=this.travel(e,dt);
 }
 if(input.dx||input.dy)this.move(this.player,input.dx||0,input.dy||0);
 this.updateWalls(dt);if(this.status!=='playing')return;this.updateRockets(dt);for(const b of this.bots)this.think(b,dt);
 for(const b of [...this.bombs]){
   const before=b.fuse;
   b.fuse-=dt;
   if(b.fuse<=0)this.explode(b);
   else if((before>.68&&b.fuse<=.68)||(before>.28&&b.fuse<=.28)){
     this.emit('tick',{owner:b.owner,x:b.x,y:b.y,final:b.fuse<=.28});
   }
 }
 for(const f of this.flames){f.life-=dt;for(const e of [this.player,...this.bots])if(e.x===f.x&&e.y===f.y)this.hit(e,'blast',f.owner);}this.flames=this.flames.filter(f=>f.life>0);this.pickups=this.pickups.filter(p=>{const collector=[this.player,...this.bots].find(e=>e.alive&&p.x===e.x&&p.y===e.y);if(collector){if(p.type==='range')collector.rangeUp=Math.min(3,(collector.rangeUp??0)+1);if(p.type==='speed')collector.speedBoost=10;if(p.type==='rpg')collector.rpgAmmo=Math.min(6,(collector.rpgAmmo??0)+3);if(collector===this.player)this.score+=75;else collector.think=Math.max(0,collector.think-.75);this.emit('pickup',{x:p.x,y:p.y,pickupType:p.type,player:collector===this.player,owner:collector,entity:collector});return false;}return true;});
 if(this.status!=='playing')return;if(this.time<=0){this.time=0;this.status='lost';this.damageReason='timer';this.emit('lost',{reason:'timer'});}else if(this.bots.every(b=>!b.alive)){this.score+=500+Math.ceil(this.time)*10;this.status=this.round===3?'won':'roundWon';this.emit(this.status);}}
}
