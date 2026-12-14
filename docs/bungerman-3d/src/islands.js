// The same local-space meshes drive all views. Instances only store transforms.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js?v=20261214-countdown';

export const kit = Object.create(null);
const meshes = new Set();
export function ownsGeometry(g) { return meshes.has(g); }

export async function loadKit() {
  const src = new URL('../assets/art/islands.glb.gz', import.meta.url);
  src.search = new URL(import.meta.url).search;
  const res = await fetch(src);
  if (!res.ok) throw new Error('Scenery download failed (' + res.status + ')');
  let bytes = await res.arrayBuffer();
  // Some servers set Content-Encoding: gzip for .gz assets, others serve raw files.
  if (new Uint8Array(bytes)[0] === 31) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = await new Response(stream).arrayBuffer();
  }
  const gltf = await new GLTFLoader().parseAsync(bytes, '');
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    kit[o.name] = o.geometry;
    meshes.add(o.geometry);
    o.material.dispose();
  });
}

export const themes = {
  garden: {
    zenith: '#247cee', horizon: '#bdf9ff', fog: '#82d5ff', hemiSky: '#e1f3ff', hemiGround: '#ffd6a9',
    hemiI: 1.12, sun: '#fff0d0', sunI: 2.6, fillI: .67, fill: '#fff5e7', rim: '#9dfbff', rimI: 1.03,
    motes: '#ffffc1', moteRise: .28, stars: 0, glow: '#69ffd2', sky: 0, sunSky: '#ffefb0', cloud: '#ffffff',
    exposure: 1.07, bloom: .28, fogDepth: 27,
  },
  foundry: {
    zenith: '#49204b', horizon: '#ff8562', fog: '#f17352', hemiSky: '#f5ddff', hemiGround: '#ff7941',
    hemiI: 1.08, sun: '#ffe4b0', sunI: 2.47, fillI: .92, fill: '#cacfff', rim: '#ff6334', rimI: 1.82,
    motes: '#ffae39', moteRise: 1.8, stars: 0, glow: '#ff8620', sky: 1, sunSky: '#ff7a30', cloud: '#632048',
    exposure: 1.06, bloom: .42, fogDepth: 23,
  },
  neon: {
    zenith: '#070528', horizon: '#541295', fog: '#5713aa', hemiSky: '#bcceff', hemiGround: '#a352fa',
    hemiI: 1.01, sun: '#d9eaff', sunI: 2.05, fillI: .8, fill: '#f0bcff', rim: '#ff43e3', rimI: 2.14,
    motes: '#69edff', moteRise: .55, stars: 800, glow: '#35f6ff', sky: 2, sunSky: '#eb589b', cloud: '#3cffd0',
    exposure: 1.03, bloom: .51, fogDepth: 29,
  }
};

// Grass, cast iron and glass have different lane markings, all on the same grid.
export function paintFloor(ctx, cols, rows, theme, size) {
  const c = ctx;
  let seed = 369;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  c.scale(size / 128, size / 128);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    c.save(); c.translate(x*128,y*128);
    const odd = (x+y) % 2;
    function rect(a,b,w,h,color) { c.fillStyle=color; c.fillRect(a,b,w,h); }
    function disc(a,b,r,col) { c.fillStyle=col; c.beginPath(); c.arc(a,b,r,0,Math.PI*2); c.fill(); }
    if (theme === 'garden') {
      rect(0,0,128,128,odd ? '#5ab956' : '#75ca55');
      for (let k=0; k<120; k++) {
        const u=rand()*128,v=rand()*128;
        disc(u,v,rand()*4, k%2 ? '#10532f0d':'#ffff8e14');
      }
      for (let k=0; k<7; k++) {
        const u=rand()*111+9,v=rand()*110+9;
        c.fillStyle = k%2 ? '#3497517c' : '#dcfa7287';
        c.beginPath(); c.moveTo(u,v); c.lineTo(u-5,v-5); c.lineTo(u,v-3);
        c.lineTo(u+3,v-8); c.lineTo(u+5,v-1); c.fill();
        if (k===0 && rand()<.5) {
          disc(u,v-6,2.9,'#fffac7'); disc(u+3,v-7,2.3,'#fffac7'); disc(u,v-6,1.8,'#ffba25');
        }
      }
    } else if (theme === 'foundry') {
      rect(0,0,128,128,'#1c1e33');
      rect(2,2,124,124,'#9291a0');
      rect(2,4,124,122,odd ? '#56556a':'#656375');
      for (let k=0;k<240;k++) rect(rand()*124+2,rand()*120+4,rand()*9,1,'#251b381e');
      for (const i of [12,116]) for (const j of [12,116]) {
        disc(i,j,4,'#383449'); disc(i,j-1,2.4,'#9593a2');
      }
      if (x===1 || y===1 || x===cols-2 || y===rows-2) {
        for (let i=0;i<5;i++) {
          if (x===1 || x===cols-2) rect(x===1?7:116,27+i*16,5,10,'#ffb73c');
          if (y===1 || y===rows-2) rect(27+i*16,y===1?7:116,10,5,'#ffb73c');
        }
      }
    } else {
      rect(0,0,128,128,'#1a1951');
      rect(1,1,126,126,odd?'#40357a':'#332870');
      c.strokeStyle = odd ? '#6550ab' : '#4f4494';
      c.lineWidth=2; c.beginPath(); c.roundRect(4,4,120,120,12); c.stroke();
      for (let i=0;i<4;i++) {
        c.translate(128,0); c.rotate(Math.PI/2);
        rect(6,6,7,7,odd?'#54dafa':'#e55ccd');
        rect(54,4,20,2,'#a5b2ff');
      }
    }
    c.restore();
  }
}

// The board floats over shallow water, a lava field, or electric glass.
// Coordinates are world-space so the pattern stays anchored during camera moves.
function surface(w) {
  const material = new THREE.ShaderMaterial({
    uniforms: { mode:{value:w.sky}, t:{value:0}, haze:{value:new THREE.Color(w.fog)}, nearFog:{value:22}, farFog:{value:58} },
    vertexShader: 'varying vec3 v; void main(){vec4 p=modelMatrix*vec4(position,1.);v=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `
      uniform float mode,t,nearFog,farFog;
      uniform vec3 haze;
      varying vec3 v;
      vec2 hash(vec2 q) {
        vec3 p=fract(q.xyx*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.xx+p.yz)*p.zy);
      }
      float edge(vec2 p){
        vec2 i=floor(p),f=fract(p);
        float a=10.,b=10.;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
          vec2 cell=vec2(float(x),float(y));
          vec2 d=cell+.12+.76*hash(cell+i)-f;
          float k=dot(d,d);
          b=min(b,max(k,a)); a=min(a,k);
        }
        return sqrt(b)-sqrt(a);
      }
      void main(){
        vec2 p=v.xz;
        vec2 d=abs(p)-vec2(6.32,5.32);
        float coast=length(max(d,0.))-.4;
        float distanceToEye=length(cameraPosition-v);
        float k=smoothstep(nearFog,farFog,distanceToEye);
        vec2 s=p+sin(p.yx*1.9+t*.72)*.104+sin(p.yx*3.3-t*.75)*.047;
        float n=.5+.5*sin(s.x*.9+sin(s.y*1.2+t*.26)+s.y*.8+t*.28);
        vec3 color;
        if(mode<.5){
          float f=edge(s*.61);
          float ripple=length(max(abs(s)-vec2(6.24,5.24),0.))-.44;
          color=mix(vec3(.006,.18,.52),vec3(.012,.71,.84),.27+n*.216+.4*exp(-.24*max(0.,coast)));
          color+=vec3(.049,.15,.16)*(1.-smoothstep(.0,.065,f))*(.32+.68*n);
          color+=vec3(.11,.32,.23)*exp(-.93*max(0.,ripple));
          color+=vec3(.53,.67,.56)*(1.-smoothstep(.06,.172,abs(ripple-.21-.12*n)));
          color+=.27*(1.-smoothstep(.01,.05,abs(ripple-.69-.23*n)))*n;
          float glint=sin(p.y*12.+sin(p.x*7.+t)+p.x*2.+t*1.5);
          color+=vec3(.36,.43,.52)*smoothstep(.81,1.,glint)*smoothstep(.91,1.,n)*(1.-smoothstep(11.,31.,distanceToEye));
        } else if(mode<1.5){
          float f=edge(s*.76);
          color=mix(vec3(.066,.009,.024),vec3(.29,.025,.017),pow(1.-min(1.,f),3.));
          color+=vec3(1.01,.084,.009)*(1.-smoothstep(.038,.142,f))*(.55+.53*n);
          color+=vec3(1.29,.327,.016)*(1.-smoothstep(.0,.045,f))*n;
          color+=vec3(1.37,.08,.003)*exp(-1.9*max(0.,coast));
        } else {
          vec2 line=abs(fract(p*.42)-.5);
          float f=min(line.x,line.y);
          color=mix(vec3(.016,.009,.064),vec3(.074,.012,.16),n);
          vec3 accent=mix(vec3(.1,.32,1.),vec3(.67,.022,.57),.5+.5*sin(p.x*.45+t*.32));
          color+=accent*(.56*(1.-smoothstep(.0,.013,f))+.22*exp(-f*14.)+.68*exp(-1.2*max(0.,coast)));
        }
        color*=.34+.66*smoothstep(-.2,1.51,coast);
        gl_FragColor=vec4(mix(color,haze,k),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(330,330), material);
  plane.rotation.x = -Math.PI/2;
  plane.position.y = -1.4;
  return plane;
}

// Each batch uses one draw call per sculpt, even on the denser islands.
export function landscape(group, id, random, shadowTex) {
  const w = themes[id], sea = surface(w);
  group.add(sea);
  const enamel = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.58 });
  const lit = new THREE.MeshBasicMaterial({ vertexColors:true, color:new THREE.Color().setScalar(id==='neon'?2.4:2.9) });
  const gauze = new THREE.MeshLambertMaterial({vertexColors:true,emissive:'#8b99de'});
  const batches = new Map(), tmp = new THREE.Object3D(), moving=[];
  const shadeGeo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const shadeMat=new THREE.MeshBasicMaterial({map:shadowTex,color:'#10112c',transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const glow = name => /Glow|Band|marquee|windows/.test(name);
  function add(name,x,y,z,scale=1,angle=0,animation=null) {
    tmp.position.set(x,y,z); tmp.rotation.set(0,angle,0);
    if (typeof scale === 'number') tmp.scale.setScalar(scale);
    else tmp.scale.set(...scale);
    tmp.updateMatrix();
    if (animation) {
      const item = new THREE.Mesh(kit[name],glow(name)?lit:enamel);
      item.position.copy(tmp.position); item.rotation.copy(tmp.rotation); item.scale.copy(tmp.scale);
      moving.push(t=>animation(item,t)); group.add(item);
      return;
    }
    if (!batches.has(name)) batches.set(name,[]);
    batches.get(name).push(tmp.matrix.clone());
  }
  function shadow(x,z,r,y=-1.381,depth=r) {
    add('shade',x,y,z,[r,1,depth]);
  }
  function plant(name,x,y,z,s,angle=0) {
    add(name,x,y,z,s,angle);
    const radius=(name==='fir'?2.23:name==='toadstools'?.92:2.96)*s;
    shadow(x+.14*s,z+.075*s,radius,y+.011,radius*.87);
  }
  add(id+'Base',0,0,0);
  if (id!=='garden') add(id+'Band',0,0,0);
  const ring = (x,z,s) => {
    add('islet',x,-.71,z,s);
    shadow(x,z,8.5*s);
    return -.71+.28*s;
  };
  if (id==='garden') {
    for (let i=0;i<15;i++) {
      const a=(i+.14)*Math.PI*2/15, r=24+random()*19, s=1.1+random()*1.22;
      const x=r*Math.cos(a), z=r*Math.sin(a), y=ring(x,z,s);
      plant('fir',x-1.07*s,y,z,1.39*s);
      plant(i%2?'apple':'blossom',x+.85*s,y,z+.41*s,s*1.09,i);
      plant('fir',x,y,z-1.18*s,1.82*s,i);
      add('cloud',x*1.28,1+random()*9,z*1.28,1.5+random()*1.6,i*.53);
    }
    // The mill is outside the playable area. Sails rotate about the hub.
    const x=9.6, z=-9.3, s=1.21, y=ring(x,z,1.28), a=-.66;
    plant('mill',x,y,z,s,a);
    add('sails',x+1.37*s*Math.sin(a),y+2.36*s,z+1.37*s*Math.cos(a),s,a,
      (m,t)=>{m.rotation.z=t*.41+.53;});
    plant('fir',x-2.19,y,z-.66,1.21);
    plant('apple',x+2.01,y,z,.86);
    plant('toadstools',x-1.77,y,z+1.58,1.42);
    add('flags',x,y,z+2.18,1.26,a*.57);
    for (const [ix,iz,r,kind] of [[-9.73,-6.2,1.05,'blossom'],[.6,-12.5,1.22,'apple'],
      [-11.7,2.5,1.11,'apple'],[10.6,.73,1.09,'blossom'],[6.8,10.67,.94,'fir'],[-5,11,.95,'blossom']]) {
      const h=ring(ix,iz,r);
      plant(kind,ix-.39,h,iz-.42,1.11*r,ix);
      plant('fir',ix+1.52*r,h,iz+.26,.82*r,1.1);
      plant('toadstools',ix-.65,h,iz+1.48,r*1.32);
      add('daisies',ix-1.87*r,h,iz+.4,2.3*r);
    }
    for (let i=-6;i<=6;i++) for (const side of [-1,1]) {
      if (Math.abs(i)%3===1) add('daisies',i,.854,side*5,1.09,i);
      if (Math.abs(i)<=4 && i%2===0) add('daisies',side*6,.854,i,.91,i+side);
      if (Math.abs(i)===6) add('toadstools',i,.85,side*5,.61,side);
    }
    for (const [bx,bh,bz,s] of [[-2.35,1.66,-13.4,1.04],[13.8,5.1,-14.6,.86],[-14,3,2,.82]]) {
      add('balloon',bx,bh,bz,s,0,(m,t)=>{m.position.y=bh+.31*Math.sin(t*.66+bx);m.rotation.z=.073*Math.sin(t*.61+bx);});
    }
  } else if (id==='foundry') {
    for (let i=0;i<20;i++) {
      const a=i*.314, r=20+random()*18, s=1.18+random()*1.9;
      const x=r*Math.cos(a),z=r*Math.sin(a);
      add('chimney',x,-1.5,z,s,a); add('chimneyGlow',x,-1.5,z,s,a);
      add('pipes',x+1.9,-1.47,z-1.9,1.5,a);
    }
    for (const [x,z,s] of [[-10.6,-6,.92],[-2,-11,1.1],[5.1,-14.2,1.08],[10.2,-6.8,1.04],
      [-11,3,1.08],[11.36,3,.954],[-4,11,.77],[6,11,.8]]) {
      shadow(x,z,9*s);
      add('gear',x,-.953,z,s,0,(m,t)=>{m.rotation.y=t*.23+x;});
      const h=z>0?.56:1.04+.19*Math.sin(x);
      shadow(x,z,s*4.26,-.486);
      add('chimney',x,-.552,z,s*h,x); add('chimneyGlow',x,-.552,z,s*h,x);
      add('pipes',x,-.54,z+1.67*s,s,.12);
    }
    for (let i=0;i<74;i++) {
      const a=i*2.4, r=9.8+random()*14;
      add('basalt',Math.cos(a)*r,-2.37,Math.sin(a)*r,.68+random()*1.19,a);
    }
  } else {
    for (let i=0;i<50;i++) {
      const a=i*2.4, r=14.3+random()*21, s=1.23+random()*.83;
      const x=r*Math.cos(a), z=r*Math.sin(a);
      const scale = [s,s*(z>0?.4:.76+random()*.85),s];
      add('highrise'+i%2,x,-1.72,z,scale,.2); add('windows'+i%2,x,-1.72,z,scale,.2);
    }
    for (const [x,z,s] of [[-10.21,-3,1.1],[-3.9,-10.7,1.23],[10.29,-5.68,1.23],[10,4,.78],[-10,4,.73]]) {
      shadow(x,z,7.3,-1.38,5.73);
      add('joystick',x,-1.39,z,s,-.46); add('joystickGlow',x,-1.39,z,s,-.46);
    }
    for (const [x,z,h] of [[-10.2,-10,4.6],[7.66,-11,3.08],[13.1,-.32,4.46]]) {
      add('marquee',x,h,z,1.44,-.58,(m,t)=>{m.position.y=h+.28*Math.sin(t+x);m.rotation.y=-.58+.27*Math.sin(t*.5+x);});
    }
  }
  // Keep the falling petals and forge sparks outside the playable lanes.
  // One draw per theme, with positions computed from time instead of spawning
  // individual systems at each chimney or tree.
  if (id!=='neon') {
    const garden=id==='garden', count=garden?68:142;
    const flecks=new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1,0),
      new THREE.MeshBasicMaterial({color:new THREE.Color().setScalar(garden?1.13:3.3)}),count);
    const seeds=[];
    for (let i=0;i<count;i++) {
      const a=random()*Math.PI*2, radius=1+random()*1.46;
      seeds.push([Math.sin(a)*9.19*radius,Math.cos(a)*8.8*radius,
        random()*8,random()+.5,random()*6.28]);
      flecks.setColorAt(i,new THREE.Color(garden?['#ff86a3','#ffbfd3','#fff0b5'][i%3]:['#ff7b18','#ff4526','#ffb53d'][i%3]));
    }
    flecks.frustumCulled=false;
    group.add(flecks);
    moving.push(t=>{
      for(let i=0;i<count;i++){
        const [x,z,phase,speed,a]=seeds[i];
        const age=((t*speed*(garden?.12:.34)+phase)%1);
        const y=(garden ? 1-age : age)*7.68-1.18, r=(garden?.078:.032)*Math.sin(age*Math.PI);
        tmp.position.set(x+Math.sin(t*speed+a)*.77,y,z+Math.cos(t*.6+a)*.44);
        tmp.rotation.set(garden?.5*Math.sin(t+a):a*.034,garden?t+a:0,garden?a+t*.71:.11*Math.cos(t+a));
        tmp.scale.set(r,r*(garden?.39:2.71),r*.64);
        tmp.updateMatrix(); flecks.setMatrixAt(i,tmp.matrix);
      }
      flecks.instanceMatrix.needsUpdate=true;
    });
  }

  // A single InstancedMesh bound can cover an entire world. Only upload
  // the visible subset when the camera crosses an individual prop's bounds.
  const frustum=new THREE.Frustum(), projection=new THREE.Matrix4(), cull=[];
  for (const [name,matrices] of batches) {
    const material=name==='shade'?shadeMat:glow(name)?lit:name==='cloud'?gauze:enamel;
    const geometry=name==='shade'?shadeGeo:kit[name];
    const items=new THREE.InstancedMesh(geometry,material,matrices.length);
    if (matrices.length<4) {
      matrices.forEach((m,i)=>items.setMatrixAt(i,m));
    } else {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const bounds=matrices.map(m=>geometry.boundingSphere.clone().applyMatrix4(m));
      const indices=new Int16Array(matrices.length).fill(-1);
      items.frustumCulled=false;
      cull.push(()=>{
        let n=0,dirty=false;
        for(let i=0;i<bounds.length;i++) {
          if (!frustum.intersectsSphere(bounds[i])) continue;
          if(indices[n]!==i) { items.setMatrixAt(n,matrices[i]); indices[n]=i; dirty=true; }
          n++;
        }
        items.count=n;
        if (dirty) items.instanceMatrix.needsUpdate=true;
      });
    }
    items.receiveShadow=/Base|daisies|toadstools/.test(name);
    items.name=name;
    group.add(items);
  }
  return (time,fog,camera)=>{
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for (const update of cull) update();
    const u=sea.material.uniforms;
    u.t.value=time; u.nearFog.value=fog.near; u.farFog.value=fog.far;
    for (const move of moving) move(time);
  };
}
