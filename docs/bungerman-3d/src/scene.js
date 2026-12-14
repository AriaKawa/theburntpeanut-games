// Bungerman 3D • instanced Blender scenery and the original arcade rules.
import * as THREE from 'three';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js?v=20261214-stride';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js?v=20261214-stride';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js?v=20261214-stride';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js?v=20261214-stride';
import { COLS, ROWS, CAST, FLAME_DURATION } from './engine.js?v=20261214-stride';
import { PaperFighter, loadPaper, printCast, paperHeight, paperTone, unit, depthBias } from './print.js?v=20261214-stride';
import { stateFor, drawFighter, placeDuration, landingTime } from './paper.js?v=20261214-stride';
import { loadKit as loadIslands, kit, ownsGeometry, themes as WORLD, paintFloor, landscape } from './islands.js?v=20261214-stride';

const wx = x => x - (COLS - 1) / 2, wz = y => y - (ROWS - 1) / 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2, BASE_DROP = 1.5;

let renderer, scene, camera, clock = 0, game = null, shake = 0;
let hemi, sun, fill, rim, composer, bloom;
const loader = new THREE.TextureLoader();

// ---------- textures ----------
async function loadPickups() {
  await Promise.all(Object.keys(PICKUPS).map(async type => {
    const url = new URL(`../assets/art/${type}-print.svg`, import.meta.url);
    url.search = new URL(import.meta.url).search;
    const map = await loader.loadAsync(url.href);
    map.colorSpace = THREE.SRGBColorSpace;
    map.name = 'Paper ' + type;
    PICKUPS[type].map = map;
  }));
}
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const radial = (stops, size = 128) => canvasTex(size, size, (c, s) => {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  c.fillStyle = g; c.fillRect(0, 0, s, s);
});
let glowTex, fireTex, smokeTex, shadowTex, scorchTex, hatchTex, sparkTex, aoTex;

const SUN_DIR = new THREE.Vector3(-.51, 1, -.34).normalize(); // high enough that shadows sit beside the feet
const SKY_SUN = new THREE.Vector3(-.42, .2, -.88).normalize(); // the sun drawn low in the sky, behind the board
let seed = 11;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------- renderer ----------
let baseRatio = 1, ratio = 1, slowTime = 0, fastTime = 0;
export function adapt(dt, active) {
  if (!active || dt > .1) { slowTime = 0; return; }
  fastTime = dt < 1/54 ? fastTime + dt : Math.max(0,fastTime - 6*dt);
  if (fastTime > 6 && ratio < baseRatio-.01) {
    ratio=Math.min(baseRatio,ratio+.1);
    renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio); fastTime=0;
  }
  if (dt > 1 / 48) slowTime += dt; else slowTime = Math.max(0, slowTime - dt * .5);
  const lowest = Math.min(baseRatio,Math.max(.65,baseRatio*.58));
  if (slowTime > .6 && ratio > lowest + .01) { ratio = Math.max(lowest, ratio - .2); renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio); slowTime = 0; }
  else if (slowTime > 1.2 && bloom.enabled) { bloom.enabled = false; slowTime = 0; }
}

const pools = { fire: [], glow: [], smoke: [], spark: [], debris: [], scorch: [], ring: [], flash: [] };
const views = { actors: [], bombs: [], rockets: [], pickups: [], warnings: [] };
const popups = [];
let planeGeo, debrisGeo, marker, aboveTag, sideTag;

// The terrain and the cutouts share a depth contour. Lay the ink just
// outside the nearer surface to retain the fine cream border of each print.
// Pigment and grain are combined with the usual display pass, no extra blit.
class IllustratedOutput extends OutputPass {
  constructor(view) {
    super();
    this.needsSwap = false;
    const u = this.uniforms;
    u.paperDepth = { value:null };
    u.inkRange = { value:new THREE.Vector2() };
    u.stepUV = { value:new THREE.Vector2() };
    u.clipRange = { value:new THREE.Vector2(view.near,view.far) };
    this.material.fragmentShader = this.material.fragmentShader
      .replace('void main() {', `
        uniform highp sampler2D paperDepth;
        uniform vec2 stepUV;
        uniform vec2 clipRange;
        uniform vec2 inkRange;
        float zAt(vec2 uv) {
          float d = texture2D(paperDepth,uv).x;
          return clipRange.x * clipRange.y / mix(clipRange.y,clipRange.x,d);
        }
        void main() {`)
      .replace(/}\s*$/, `
        float center = zAt(vUv);
        vec2 h = vec2(stepUV.x,0.), v = vec2(0.,stepUV.y);
        vec4 nearby = vec4(zAt(vUv-h),zAt(vUv+h),zAt(vUv+v),zAt(vUv-v));
        vec4 lines = smoothstep(vec4(.125),vec4(.48),vec4(center)-nearby);
        float ink = min(1.,dot(lines,vec4(.65)));
        float nearZ = min(min(nearby.x,nearby.y),min(nearby.z,nearby.w));
        ink *= 1. - smoothstep(inkRange.x,inkRange.y,nearZ);
        float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        vec3 paint = gl_FragColor.rgb;
        float grey = dot(paint,vec3(.23,.64,.13));
        paint = mix(vec3(grey),paint,1.09);
        paint = mix(paint,vec3(.107,.074,.178),ink*.64);
        gl_FragColor.rgb = paint + grain*.022;
      }`);
  }
  render(renderer,write,read,dt,mask) {
    this.uniforms.paperDepth.value = read.depthTexture;
    const front = scene.fog?.near ?? 20;
    this.uniforms.inkRange.value.set(front,front+10);
    const width = Math.max(1,Math.floor(read.height / 640 + .42));
    this.uniforms.stepUV.value.set(width/read.width,width/read.height);
    super.render(renderer,write,read,dt,mask);
  }
}

export async function loadKit() {
  await Promise.all([loadIslands(),loadPaper(),loadPickups()]);
}
export function init(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  ratio = baseRatio = Math.min(devicePixelRatio || 1, 1.55, Math.sqrt(3200000 / (innerWidth * innerHeight)));
  renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // characters, bombs and debris cast shadows, so it updates every frame
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, .1, 400);
  camera.position.set(0, 16, 12);
  // HDR render target with MSAA, then bloom on anything brighter than white (flames, sparks, glow trim, the sun).
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: matchMedia('(pointer: coarse)').matches ? 0 : 4 }));
  composer.setPixelRatio(ratio);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .38, .4, 1.6);
  composer.addPass(bloom);
  composer.readBuffer.depthTexture = new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
  composer.addPass(new IllustratedOutput(camera));

  glowTex = radial([[0, 'rgba(255,255,255,.95)'], [.35, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
  fireTex = radial([[0, '#fffbe2'], [.18, '#fff1a0'], [.38, '#ffc23a'], [.6, 'rgba(255,110,24,.75)'], [.82, 'rgba(210,50,10,.25)'], [1, 'rgba(160,20,0,0)']]);
  smokeTex = canvasTex(128, 128, (c, s) => {
    for (let i = 0; i < 9; i++) {
      const x = s / 2 + (Math.random() - .5) * s * .35, y = s / 2 + (Math.random() - .5) * s * .35, r = s * (.22 + Math.random() * .16);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, s, s);
    }
  });
  shadowTex = radial([[0, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]);
  scorchTex = canvasTex(128, 128, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(14,8,4,.75)'); g.addColorStop(.55, 'rgba(20,12,6,.45)'); g.addColorStop(1, 'rgba(20,12,6,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(10,6,3,.5)'; c.lineWidth = 3;
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + Math.random() * .4; c.beginPath(); c.moveTo(s / 2, s / 2); c.lineTo(s / 2 + Math.cos(a) * s * .44, s / 2 + Math.sin(a) * s * .44); c.stroke(); }
  });
  hatchTex = canvasTex(64, 64, (c, s) => {
    c.fillStyle = 'rgba(255,101,42,.55)'; c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(255,225,165,.75)'; c.lineWidth = 5;
    for (let o = -s; o < s * 2; o += 16) { c.beginPath(); c.moveTo(o, s); c.lineTo(o + s, 0); c.stroke(); }
    c.strokeStyle = '#ffc75f'; c.lineWidth = 5; c.strokeRect(2.5, 2.5, s - 5, s - 5);
  });
  sparkTex = radial([[0, '#ffffff'], [.3, 'rgba(255,240,180,.9)'], [1, 'rgba(255,160,60,0)']], 32);
  // Contact shadow: a soft dark square that grounds each block on the floor.
  aoTex = canvasTex(128, 128, (c, s) => {
    c.filter = 'blur(8px)'; c.fillStyle = 'rgba(18,11,42,.72)';
    c.fillRect(s * .2, s * .2, s * .6, s * .6);
  });
  for (const art of Object.values(PICKUPS)) renderer.initTexture(art.map);
  planeGeo = new THREE.PlaneGeometry(1, 1);
  debrisGeo = new THREE.BoxGeometry(.16, .12, .16);

  // Soft key above the back left corner keeps the lane shadows short.
  hemi = new THREE.HemisphereLight('#e8f2ff', '#4a6a32', 1);
  sun = new THREE.DirectionalLight('#ffe2b0', 3);
  sun.position.copy(SUN_DIR).multiplyScalar(22);
  sun.castShadow = true;
  const mapSize = matchMedia('(pointer:coarse)').matches ? 1024 : 2048;
  sun.shadow.mapSize.set(mapSize,mapSize);
  Object.assign(sun.shadow.camera, { left: -9.5, right: 9.5, top: 9.5, bottom: -9.5, near: 2, far: 50 });
  sun.shadow.bias = -.00026;
  sun.shadow.normalBias = .025;
  sun.shadow.radius = mapSize===1024 ? 1.7 : 3.3;
  fill = new THREE.DirectionalLight('#cfe2ff', .55); // soft front fill so faces turned from the sun keep their paint
  fill.position.set(6, 9, 14);
  rim = new THREE.DirectionalLight('#9dfbff', .84);
  rim.position.set(4, 3, -7);
  scene.add(hemi, sun, fill, rim);

  // Explosion light pool: a fixed number of lights so shaders never recompile mid-match.
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight('#ff9a3a', 0, 4.5, 2);
    l.userData.life = 0;
    scene.add(l); pools.flash.push(l);
  }

  // Effect pools
  const additive = map => new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 260; i++) { const s = new THREE.Sprite(additive(fireTex)); s.visible = false; scene.add(s); pools.fire.push(s); }
  for (let i = 0; i < 90; i++) {
    const m = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#ff7a1e', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); pools.glow.push(m);
  }
  for (let i = 0; i < 110; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, color: '#8a8580' }));
    s.material.toneMapped = true;
    s.visible = false; s.userData = { life: 0, v: new THREE.Vector3() }; scene.add(s); pools.smoke.push(s);
  }
  for (let i = 0; i < 160; i++) {
    const s = new THREE.Sprite(additive(sparkTex));
    s.visible = false; s.userData = { life: 0, v: new THREE.Vector3() }; scene.add(s); pools.spark.push(s);
  }
  for (let i = 0; i < 90; i++) {
    const m = new THREE.Mesh(debrisGeo, new THREE.MeshLambertMaterial({ color: '#b07a45' }));
    m.castShadow = true; m.visible = false; m.userData = { life: 0, v: new THREE.Vector3(), spin: new THREE.Vector3() }; scene.add(m); pools.debris.push(m);
  }
  for (let i = 0; i < 70; i++) {
    const m = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.life = 0; scene.add(m); pools.scorch.push(m);
  }
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb35a').multiplyScalar(1.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.life = 0; scene.add(m); pools.ring.push(m);
  }
  for (let i = 0; i < 6; i++) views.actors.push(new ActorView(i));

  // Player marker remains legible in both the wide and close cameras.
  const playerTag = side => canvasTex(160,136,c=>{
    c.strokeStyle='#111733'; c.lineWidth=12; c.lineJoin='round';
    const gold=c.createLinearGradient(0,8,0,107);
    gold.addColorStop(0,'#fffa8b'); gold.addColorStop(1,'#ffac09');
    c.fillStyle=gold;
    const left = side ? 32 : 12;
    if (side) c.translate(0,15);
    c.beginPath(); c.moveTo(left+19,11); c.lineTo(129,11); c.quadraticCurveTo(148,11,148,32);
    c.lineTo(148,74); c.quadraticCurveTo(148,94,129,94);
    if (!side) { c.lineTo(103,94); c.lineTo(80,123); c.lineTo(57,94); }
    c.lineTo(left+19,94); c.quadraticCurveTo(left,94,left,74);
    if (side) { c.lineTo(left,72); c.lineTo(9,53); c.lineTo(left,34); }
    c.lineTo(left,32); c.quadraticCurveTo(left,11,left+19,11); c.stroke(); c.fill();
    c.fillStyle='#151538'; c.font='75px Lilita, sans-serif'; c.textAlign='center';
    c.fillText('P1',side ? 90 : 80,79);
  });
  aboveTag=playerTag(false); sideTag=playerTag(true);
  marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map:aboveTag, depthFunc:THREE.AlwaysDepth, depthWrite:true, alphaTest:.35, transparent:true, toneMapped:false
  }));
  marker.renderOrder=9;
  scene.add(marker);
}

// ---------- board ----------
// The collision grid is unchanged. Each category has its own sculpt and,
// where appropriate, a matching luminous insert that follows the same matrix.
let board, world, cellState = [], builtGrid = null, builtTheme = '', motes, moteData, scenery;
let inst = {}, aoInst, skyMat, mats = {};
const KINDS = ['steel','edge','crate','rein','cracked'];
const geoAO = new THREE.PlaneGeometry(1.64,1.64).rotateX(-Math.PI/2).translate(0,.006,0);
function kindOf(v,x,y) {
  if (v===1) return x===0 || y===0 || x===COLS-1 || y===ROWS-1 ? 'edge':'steel';
  return [null,null,'crate','rein','cracked'][v];
}
function disposeGroup(g) {
  if (!g) return;
  scene.remove(g);
  const materials = new Set(), textures = new Set();
  g.traverse(o=>{
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && o.geometry !== geoAO && o.geometry !== planeGeo && !ownsGeometry(o.geometry)) o.geometry.dispose();
    if (o.material) materials.add(o.material);
  });
  for (const m of materials) {
    if (m.map && ![glowTex,shadowTex,aoTex].includes(m.map)) textures.add(m.map);
    m.dispose();
  }
  for (const tex of textures) tex.dispose();
}

function buildBoard() {
  const theme = game.mapId;
  if (builtTheme !== theme) {
    disposeGroup(board);
    mats.ghost?.dispose();
    board = new THREE.Group();
    const enamel = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.54,metalness:.03});
    const wood = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.71});
    mats = {
      trim: new THREE.MeshBasicMaterial({vertexColors:true}),
      ghost: new THREE.MeshStandardMaterial({vertexColors:true,emissive:'#ff4c1b',emissiveIntensity:.68})
    };
    const size=96;
    const ftex = canvasTex(COLS*size,ROWS*size,c=>paintFloor(c,COLS,ROWS,theme,size));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(COLS,ROWS),
      new THREE.MeshStandardMaterial({map:ftex,roughness:theme==='neon'?.44:.89}));
    floor.rotation.x=-Math.PI/2; floor.receiveShadow=true;
    board.add(floor);
    function batch(geo,material,shadows=false) {
      const m=new THREE.InstancedMesh(geo,material,COLS*ROWS);
      m.castShadow=m.receiveShadow=shadows;
      m.frustumCulled=false; m.count=0;
      board.add(m);
      return m;
    }
    inst = {
      steel: [batch(kit[theme+'Block'],enamel,true),batch(kit[theme+'Light'],mats.trim)],
      edge: [batch(kit[theme+'Rim'],enamel,true),batch(kit[theme+'RimLight'],mats.trim)],
      crate: [batch(kit.crate,wood,true)],
      rein: [batch(kit.lockbox,wood,true)],
      cracked: [batch(kit.split,wood,true)]
    };
    aoInst=batch(geoAO,new THREE.MeshBasicMaterial({map:aoTex,transparent:true,depthWrite:false,opacity:.94}));
    aoInst.renderOrder=-1;
    scene.add(board);
    buildWorld(theme);
    builtTheme=theme;
  }
  cellState = Array.from({length:ROWS},()=>Array.from({length:COLS},()=>({kind:null,land:0,jolt:0})));
  builtGrid=game.grid;
  syncCells(false);
}

let dirty=false;
function syncCells(animate=true) {
  for (let y=0;y<ROWS;y++) for (let x=0;x<COLS;x++) {
    const k=kindOf(game.grid[y][x],x,y), st=cellState[y][x];
    if (st.kind===k) continue;
    st.kind=k; dirty=true;
    if (animate && k==='steel') st.land=.22;
    if (animate && k==='cracked') st.jolt=.25;
  }
}

const m4=new THREE.Matrix4(), q4=new THREE.Quaternion(), v4=new THREE.Vector3(), s4=new THREE.Vector3(), zAxis=new THREE.Vector3(0,0,1);
function animateCells(dt) {
  mats.trim.color.set(game.overtime ? '#ff2814':WORLD[builtTheme].glow)
    .multiplyScalar(game.overtime ? 2.55+Math.sin(clock*9)*1.34 : 1.69+Math.sin(clock*1.6)*.17);
  if (!dirty) return;
  dirty=false;
  for (const k of KINDS) for (const m of inst[k]) m.count=0;
  aoInst.count=0;
  for (let y=0;y<ROWS;y++) for (let x=0;x<COLS;x++) {
    const st=cellState[y][x];
    if (!st.kind) continue;
    let lift=0,tilt=0;
    s4.set(1,1,1);
    if (st.land>0) {
      st.land=Math.max(0,st.land-dt);
      const p=st.land/.22;
      s4.set(1+p*.1,1-p*.18,1+p*.1); dirty=true;
    }
    if (st.jolt>0) {
      st.jolt=Math.max(0,st.jolt-dt);
      const p=st.jolt/.25;
      lift=Math.sin(p*Math.PI)*.06; tilt=Math.sin(p*20)*.04*p; dirty=true;
    }
    v4.set(wx(x),lift,wz(y)); q4.setFromAxisAngle(zAxis,tilt);
    m4.compose(v4,q4,s4);
    for (const m of inst[st.kind]) m.setMatrixAt(m.count++,m4);
    m4.makeTranslation(wx(x),0,wz(y));
    aoInst.setMatrixAt(aoInst.count++,m4);
  }
  for (const k of KINDS) for (const m of inst[k]) m.instanceMatrix.needsUpdate=true;
  aoInst.instanceMatrix.needsUpdate=true;
}

// ---------- world around the board ----------
function skyDome(w) {
  skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(w.zenith) }, horizon: { value: new THREE.Color(w.horizon) },
      sunDir: { value: SKY_SUN.clone() }, sunColor: { value: new THREE.Color(w.sunSky) }, cloud: { value: new THREE.Color(w.cloud) },
      mode: { value: w.sky }, time: { value: 0 },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 zenith, horizon, sunDir, sunColor, cloud; uniform float mode, time; varying vec3 vP;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return v; }
void main(){
  vec3 d = normalize(vP);
  float h = clamp(d.y * 1.4 + .04, 0.0, 1.0);
  vec3 col = mix(horizon, zenith, pow(h, .6));
  float s = max(dot(d, sunDir), 0.0);
  col += sunColor * (pow(s, 900.0) * 6.0 + pow(s, 40.0) * .45 + pow(s, 5.0) * .22);
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + .15);
    if (mode < .5) {
      float c = fbm(uv * .9 + vec2(time * .012, time * .004));
      c = smoothstep(.52, .78, c) * smoothstep(0.0, .22, d.y);
      vec3 lit = cloud * (.82 + .35 * pow(s, 3.0)) + sunColor * pow(s, 8.0) * .5;
      col = mix(col, lit, c * .9);
    } else if (mode < 1.5) {
      float c = fbm(uv * .7 + vec2(time * .03, time * .008));
      col = mix(col, cloud, smoothstep(.3, .85, c) * .7 * smoothstep(0.0, .5, d.y));
      col += vec3(1.0, .35, .08) * pow(1.0 - h, 6.0) * .35;
    } else {
      float a = fbm(vec2(uv.x * .5 + time * .02, uv.y * .12 - time * .01));
      float band = smoothstep(.42, .7, a) * smoothstep(.04, .3, d.y) * (1.0 - smoothstep(.45, .85, d.y));
      col += mix(cloud, vec3(.9, .3, 1.0), smoothstep(.3, .8, fbm(uv * .3))) * band * 1.1;
    }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(170, 48, 24), skyMat);
}

function buildWorld(theme) {
  disposeGroup(world);
  world = new THREE.Group();
  const w = WORLD[theme];
  seed = { garden: 11, foundry: 29, neon: 53 }[theme];
  scene.background = new THREE.Color(w.horizon);
  scene.fog = new THREE.Fog(w.fog, 21, 54);
  rim.color.set(w.rim); rim.intensity = w.rimI;
  bloom.strength = w.bloom;
  hemi.color.set(w.hemiSky); hemi.groundColor.set(w.hemiGround); hemi.intensity = w.hemiI;
  sun.color.set(w.sun); sun.intensity = w.sunI;
  fill.color.set(w.fill); fill.intensity = w.fillI;
  renderer.toneMappingExposure = w.exposure;
  world.add(skyDome(w));
  scenery = landscape(world,theme,rand,shadowTex);

  if (w.stars) {
    const p = new Float32Array(w.stars * 3);
    for (let i = 0; i < w.stars; i++) {
      const a = rand() * TAU, e = .1 + rand() * 1.3, R = 160;
      p.set([Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    world.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 1.1, fog: false, transparent: true, opacity: .85 })));
  }

  const N = 220, mp = new Float32Array(N * 3);
  moteData = [];
  for (let i = 0; i < N; i++) {
    const x = (rand() - .5) * 60, z = (rand() - .5) * 60, y = -BASE_DROP + rand() * 12;
    mp.set([x, y, z], i * 3);
    moteData.push({ x, z, y, phase: rand() * TAU, speed: w.moteRise * (.5 + rand()) });
  }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  motes = new THREE.Points(mg, new THREE.PointsMaterial({ map: glowTex, color: w.motes, size: .4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  world.add(motes);
  scene.add(world);
}

function updateWorld(dt) {
  if (skyMat) skyMat.uniforms.time.value = reducedMotion ? 0 : clock;
  if (motes) {
    const p = motes.geometry.attributes.position.array;
    moteData.forEach((m, i) => {
      m.y += m.speed * dt;
      if (m.y > 11) m.y = -BASE_DROP;
      p[i * 3] = m.x + Math.sin(clock * .7 + m.phase) * .8;
      p[i * 3 + 1] = m.y + (m.speed < .3 ? Math.sin(clock * 1.3 + m.phase) * .4 : 0);
      p[i * 3 + 2] = m.z + Math.cos(clock * .6 + m.phase) * .8;
    });
    motes.geometry.attributes.position.needsUpdate = true;
    motes.material.opacity = .65 + Math.sin(clock * 2) * .2;
  }
  scenery(reducedMotion ? 0 : clock,scene.fog,camera);
}

// ---------- printed characters ----------
// Both soles and the ambient occlusion under the body share one decal.
function contactShadow(){
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{
      leftFoot:{value:new THREE.Vector3()},rightFoot:{value:new THREE.Vector3()},
      fade:{value:1}
    },
    vertexShader:`
      varying vec2 ground;
      void main(){
        ground=(uv-vec2(.5))*vec2(1.3,-.85);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 ground;
      uniform vec3 leftFoot, rightFoot;
      uniform float fade;
      float spot(vec2 v){
        return pow(max(0.,1.-dot(v,v)),2.);
      }
      float shadow(vec3 foot){
        return spot((ground-foot.xy)/vec2(.245,.132))*foot.z;
      }
      void main(){
        float shade=spot((ground-vec2(0.,.025))/vec2(.46,.29))*.43+
          max(shadow(leftFoot),shadow(rightFoot))*.49;
        gl_FragColor=vec4(.035,.016,.07,shade*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new THREE.Mesh(planeGeo,material);
  mesh.rotation.x=-Math.PI/2;
  mesh.scale.set(1.3,.85,1);
  return mesh;
}
class ActorView {
  constructor(slot) {
    this.print = new PaperFighter(slot);
    this.shadow = contactShadow();
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.342, .39, 48), new THREE.MeshBasicMaterial({ transparent: true, opacity: .72, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.boost = new THREE.Mesh(new THREE.RingGeometry(.42, .5, 48), new THREE.MeshBasicMaterial({ color: '#8cffaa', transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide }));
    this.boost.rotation.x = -Math.PI / 2;
    scene.add(this.print, this.shadow, this.ring, this.boost);
    this.hide();
  }
  hide() { this.print.visible = this.shadow.visible = this.ring.visible = this.boost.visible = false; }
}

const screenUp = new THREE.Vector3(), screenRight = new THREE.Vector3(), projected = new THREE.Vector3();

function updateActors(dt, live) {
  const actors = [game.player, ...game.bots];
  views.actors.forEach((v, i) => {
    const e = actors[i];
    if (!e) { v.hide(); return; }
    const x=wx(e.rx), z=wz(e.ry);
    const celebrate=e.alive && e===game.player && (game.status==='won'||game.status==='roundWon');
    const st=drawFighter(i,e,live||game.status==='ready'?dt:0,clock+i*1.37,reducedMotion,celebrate,game.bombs);
    if(st.alpha<=0) { v.hide(); return; }
    v.print.face(camera,e.character,game.mapId,x,z,st);
    v.shadow.visible = true;
    v.shadow.position.set(x,.022,z);
    const contact=v.shadow.material.uniforms;
    contact.leftFoot.value.set(st.lx,st.lz,st.lw);
    contact.rightFoot.value.set(st.rx,st.rz,st.rw);
    contact.fade.value=st.alpha*Math.max(.18,1-st.lift*.014);
    if(st.step && live && !reducedMotion && (e.speedBoost>0 || e===game.player)){
      const left=st.cycle<.5;
      emitSmoke(x+(left?st.lx:st.rx),.044,z+(left?st.lz:st.rz),.19,.20,
        e.speedBoost>0?'#88ffc9':'#fff2cf',.25);
    }
    v.ring.visible = e.alive;
    v.ring.position.set(x, .015, z);
    v.ring.material.color.set(e === game.player ? '#ffcf4a' : CAST[e.character]?.color ?? '#fff').multiplyScalar(e === game.player ? 2.2 : 1);
    // Signal spawn protection with the floor ring so the face stays visible.
    if (live && e.alive && e.inv>0) {
      v.ring.material.color.set('#71efff').multiplyScalar(reducedMotion?1.6:1.8+.64*Math.sin(clock*7));
    }
    v.boost.visible = e.alive && e.speedBoost > 0;
    if (v.boost.visible) {
      v.boost.position.set(x, .018, z);
      v.boost.geometry.setDrawRange(0, Math.ceil(clamp(e.speedBoost / 10) * 48) * 6);
    }
  });
  const P = game.player;
  marker.visible = P.alive && game.status !== 'ready';
  // Offset in the camera's up direction. A world-Y offset would make the
  // tag drift sideways at the edges of a perspective view.
  marker.position.set(wx(P.rx), .08, wz(P.ry));
  const span=clamp(camera.position.distanceTo(marker.position)*16/height,.53,.88);
  screenUp.setFromMatrixColumn(camera.matrixWorld,1);
  const pose = stateFor(P);
  marker.position.addScaledVector(screenUp,pose.lift*unit+paperHeight+.08+span*.47);
  // Reserve the score strip at the top. Near it the pointer sits beside
  // the head, even if a fighter is lifted by a prop on the top row.
  projected.copy(marker.position).project(camera);
  const side = projected.y > (height < 550 ? .66 : .75) && Math.abs(projected.x)<.71;
  marker.material.map = side ? sideTag : aboveTag;
  if (side) {
    screenRight.setFromMatrixColumn(camera.matrixWorld,0);
    // At the top of the board the tag sits beside the raised fist.
    const clearance = .42 + .40 * (pose.cheer || 0);
    marker.position.addScaledVector(screenUp,-.41-span*.48).addScaledVector(screenRight,clearance+span*.51);
  } else if (!reducedMotion) marker.position.addScaledVector(screenUp,Math.sin(clock*5)*.032);
  marker.scale.set(span,.85*span,1);
}

// ---------- bombs, rockets, pickups, flames, closing walls ----------
const bombGeo = new THREE.SphereGeometry(.3, 24, 16), fuseGeo = new THREE.CylinderGeometry(.035, .035, .2, 6);
function makeBomb() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(bombGeo, new THREE.MeshStandardMaterial({ color: '#29335c', roughness: .34, metalness: .22, emissive: '#f93421', emissiveIntensity: 0 }));
  body.castShadow = true; body.position.y = .3;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .07, 10), new THREE.MeshStandardMaterial({ color: '#8d97a3', metalness: .8, roughness: .3 }));
  cap.position.y = .6;
  const fuse = new THREE.Mesh(fuseGeo, new THREE.MeshStandardMaterial({ color: '#d6a455', roughness: .9 }));
  fuse.position.set(.04, .69, 0); fuse.rotation.z = -.5;
  const spark = new THREE.Mesh(planeGeo,new THREE.MeshBasicMaterial({
    map:sparkTex,color:'#ffbf45',transparent:true,depthWrite:false,blending:THREE.AdditiveBlending
  }));
  spark.renderOrder=3;
  spark.position.set(.1, .8, 0);
  const shadow = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .013; shadow.scale.set(.6, .6, 1); shadow.material.opacity = .6;
  g.add(body, cap, fuse, spark);
  const bias={value:0};
  for (const part of [cap,fuse,spark]) part.material.onBeforeCompile=shader=>depthBias(shader,bias);
  body.material.onBeforeCompile=shader=>{
    depthBias(shader,bias);
    // A small painted highlight keeps the prop legible in shadow.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float shine=length((normal.xy-vec2(-.38,.45))*vec2(1.,1.4));
      float rim=1.-smoothstep(.12,.46,normal.z);
      outgoingLight+=vec3(.46,.63,1.)*(.27*rim+1.32*(1.-smoothstep(.145,.24,shine)));
      #include <opaque_fragment>
    `);
  };
  g.userData = { body, spark, shadow, bias };
  scene.add(g, shadow);
  return g;
}
function makeRocket() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .42, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#9bab6e', roughness: .5, metalness: .3 }));
  const nose = new THREE.Mesh(new THREE.ConeGeometry(.08, .18, 10).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#bdcc87', roughness: .4 }));
  nose.position.x = .3;
  const fins = new THREE.Mesh(new THREE.BoxGeometry(.12, .2, .2), new THREE.MeshStandardMaterial({ color: '#556c64' }));
  fins.position.x = -.18;
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  flame.position.x = -.34; flame.scale.set(.42, .42, 1);
  for (const m of [body, nose, fins]) m.castShadow = true;
  g.add(body, nose, fins, flame);
  g.userData = { flame, trail: 0 };
  scene.add(g);
  return g;
}
// Measure the silhouettes by eye. The tall bottle and diagonal drawing need
// more of a tile than the square blue lozenge to carry the same visual weight.
const PICKUPS = {
  range: { size: .70, color: '#5aa8ff' },
  speed: { size: .88, color: '#7dff8a' },
  rpg:   { size: .94, color: '#ffad42' }
};
function makePickup() {
  const ink = new THREE.MeshBasicMaterial({
    map: PICKUPS.range.map, fog: false, transparent: true, alphaTest: .21
  });
  // Keep the lower edge clear of foreground crates, behind the fighters.
  ink.onBeforeCompile = shader => depthBias(shader, { value: 1.0 });
  ink.shadowSide = THREE.DoubleSide;
  const card = new THREE.Mesh(planeGeo, ink);
  card.name = 'Paper pickup';
  card.castShadow = true;
  card.renderOrder = 1;

  const shadow = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, depthWrite: false
  }));
  shadow.rotation.x = -Math.PI / 2;
  card.userData = { shadow, item: null, born: 0 };
  scene.add(card, shadow);
  return card;
}
function makeWarning() {
  const decal = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: hatchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  decal.rotation.x = -Math.PI / 2;
  const ghost = new THREE.Mesh(kit[builtTheme+'Block'], mats.ghost);
  scene.add(decal, ghost);
  return { decal, ghost };
}

// Keyed views: one pooled object per live engine object.
function syncPool(list, store, make, keyOf = o => o) {
  const used = new Set(), out = [];
  for (const o of list) {
    let v = store.map?.get(keyOf(o));
    if (!v) {
      v = store.free.pop() ?? make();
      store.map.set(keyOf(o), v);
    }
    used.add(v); out.push([o, v]);
  }
  for (const [k, v] of store.map) if (!used.has(v)) { store.map.delete(k); store.free.push(v); hideView(v); }
  return out;
}
function hideView(v) {
  if (v.isObject3D) { v.visible = false; v.userData.shadow && (v.userData.shadow.visible = false); }
  else { v.decal.visible = false; v.ghost.visible = false; }
}
const stores = { bombs: { map: new Map(), free: [] }, rockets: { map: new Map(), free: [] }, pickups: { map: new Map(), free: [] }, warnings: { map: new Map(), free: [] } };


// Prepare each material and shadow variant once, behind the loading screen.
// The first drop, sprint or burst can then reuse the programs and buffers.
let warmed=false;
function warmEffects() {
  const examples=[makeBomb(),makeRocket(),makePickup(),makeWarning()];
  const groupNames=['bombs','rockets','pickups','warnings'];
  const samples=[
    pools.fire[0],pools.spark[0],pools.smoke[0],pools.debris[0],
    pools.glow[0],pools.scorch[0],pools.ring[0],marker,views.actors[0].boost
  ];
  const hidden=samples.filter(o=>!o.visible);
  for(const o of hidden) o.visible=true;
  const previous=renderer.getRenderTarget();
  renderer.setRenderTarget(composer.readBuffer);
  renderer.render(scene,camera);
  renderer.setRenderTarget(previous);
  for(const o of hidden) o.visible=false;
  for(const [i,example] of examples.entries()) {
    hideView(example);
    stores[groupNames[i]].free.push(example);
  }
  warmed=true;
}

const releases=new WeakMap();
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
function updateBombs(dt) {
  for (const [b, g] of syncPool(game.bombs, stores.bombs, makeBomb)) {
    const { body, spark, shadow } = g.userData;
    const fuse = Math.max(0, b.fuse), max = b.maxFuse ?? 2.45, age = max - fuse, u = clamp(1 - fuse / max);
    const start=releases.get(b);
    const t=(!start || reducedMotion) ? 1 : clamp(age/landingTime);
    const progress=smooth(t);
    const active=Boolean(start && start.owner.alive);
    const overlap=active ? 1-smooth(Math.hypot(start.owner.rx-b.x,start.owner.ry-b.y)/.87) : 0;
    const land=Math.max(0,age-landingTime);
    const settle=Math.sin(land*38)*Math.exp(-land*13);
    // Using match time multiplied by a changing rate causes aliasing late
    // in a round. Integrate a gentle acceleration from each prop's own age.
    const pulsePhase=age*(5.9+4.65*u);
    const beat=reducedMotion ? .4 : (.5+.5*Math.sin(pulsePhase))**3;
    const pulse=reducedMotion ? 0 : beat*(.026+u*.07);
    const bounce=reducedMotion?0:.063*Math.max(0,-settle);
    const size=(start && !reducedMotion ? .21+.79*smooth(t*1.04) : 1)*(1-.13*overlap)+pulse;
    const press=reducedMotion?0:settle*.18;
    g.visible = shadow.visible = true;
    g.position.set(wx(b.x),bounce,wz(b.y));
    if(t<1){
      // Follow the moving hands at first. Ease that influence out before
      // contact so a reversal cannot drag a landed prop to the next tile.
      const grip=1-smooth((t-.30)/.70);
      const handX=start.x+(wx(start.owner.rx)-start.x)*grip;
      const handZ=start.z+(wz(start.owner.ry)-start.z)*grip;
      g.position.x+=(handX-wx(b.x))*(1-progress);
      g.position.z+=(handZ-wz(b.y))*(1-progress);
    }
    shadow.position.set(g.position.x,.013,g.position.z);
    if(t<1)g.position.addScaledVector(screenUp,(1-progress)*(.426-.3*size*screenUp.y));
    // Draw a single, uninterrupted prop from reach to release. A nearby
    // owner cannot hide the landing, even at the high arcade camera angle.
    g.userData.bias.value=1.15*Math.max(overlap,1-smooth((t-.42)/.58));
    g.scale.set(size*(1+press),size*(1-press),size*(1+press));
    shadow.material.opacity=.64*size*(1-bounce);
    if(start && !start.landed && t===1) {
      start.landed=true;
      if(!reducedMotion) for(const dir of [-1,1]) emitSmoke(wx(b.x)+dir*.23,.05,wz(b.y),.34,.24,'#f0dab2',.34);
    }
    body.material.emissiveIntensity=u*(.14+beat*1.16);
    spark.quaternion.copy(camera.quaternion);
    spark.scale.setScalar(reducedMotion ? .28 : .33+.11*Math.sin(age*28));
    if (t===1 && Math.random() < dt * 22) emitSpark(wx(b.x) + .1, .8 + bounce, wz(b.y), .9, '#ffcf68', .35);
  }
}

function updateRockets(dt) {
  for (const [r, g] of syncPool(game.rockets, stores.rockets, makeRocket)) {
    g.visible = true;
    g.position.set(wx(r.x), .55, wz(r.y));
    g.rotation.y = Math.atan2(-r.dy, r.dx);
    g.userData.flame.scale.setScalar(.36 + Math.random() * .16);
    g.userData.trail -= dt;
    if (g.userData.trail <= 0) { g.userData.trail = .025; emitSmoke(wx(r.x - r.dx * .35), .55, wz(r.y - r.dy * .35), .32, .55, '#cfcfc4'); }
  }
}

function updatePickups() {
  screenUp.setFromMatrixColumn(camera.matrixWorld, 1);
  // Shallower angles show more of the front wall above the floor.
  const extraLift = .155 * smooth((screenUp.y - .55) / .27);
  for (const [p, card] of syncPool(game.pickups, stores.pickups, makePickup)) {
    const data = card.userData, { shadow } = data;
    const art = PICKUPS[p.type];
    if (data.item !== p) {
      data.item = p;
      data.born = clock;
      card.material.map = art.map;
      card.material.color.set(paperTone[game.mapId]).multiplyScalar(1.15);
    }
    // Spring out of the broken box, then float at a steady height relative
    // to a fighter's soles, even in the overhead view. Keep the shadow planted.
    const phase = clock * 3.05 + p.x * 1.91 + p.y * 2.47;
    const wave = reducedMotion ? 0 : Math.sin(phase);
    const age = reducedMotion ? 1 : clock - data.born;
    const rise = smooth(age / .24);
    const hop = Math.sin(Math.PI * clamp(age / .44)) ** 2;
    const size = art.size * (.38 + .62 * rise + .09 * hop);
    const lift = .08 + (.42 + extraLift + .064 * wave) * rise + .16 * hop;
    const x = wx(p.x), z = wz(p.y);
    card.visible = shadow.visible = true;
    card.position.set(x, .10, z).addScaledVector(screenUp, lift);
    card.quaternion.copy(camera.quaternion);
    if (!reducedMotion) card.rotateZ(.072 * Math.cos(phase) - .15 * hop);
    card.scale.setScalar(size);

    shadow.position.set(x, .016, z);
    shadow.scale.set(size * (.94 - .09 * wave), size * .46, 1);
    shadow.material.opacity = .70 - .14 * wave - .26 * hop;
  }
}

function updateWarnings() {
  for (const [w, v] of syncPool(game.wallWarnings ?? [], stores.warnings, makeWarning, o => o.x + ',' + o.y)) {
    const p = clamp(1 - w.delay / (w.maxDelay ?? 1.5));
    v.decal.visible = true;
    v.decal.position.set(wx(w.x), game.grid[w.y][w.x] >= 2 ? .81 : .016, wz(w.y));
    v.decal.material.opacity = .45 + p * .35 + Math.sin(clock * 14) * .15;
    // The steel drops in over the last fifth of the warning and slams onto the floor as the ring closes.
    const fall = clamp((p - .82) / .18);
    v.ghost.visible = fall > 0;
    v.ghost.geometry=kit[builtTheme+'Block'];
    v.ghost.material = mats.ghost;
    v.ghost.position.set(wx(w.x), 2.2 * (1 - fall * fall), wz(w.y));
  }
}

function updateFlames() {
  const map = new Map();
  for (const f of game.flames) { const k = f.x + ',' + f.y; if (!map.has(k) || map.get(k).life < f.life) map.set(k, f); }
  let n = 0, g = 0;
  const put = (x, y, z, size, op, tint) => {
    const s = pools.fire[n++]; if (!s) return;
    s.visible = true; s.position.set(x, y, z); s.scale.set(size, size, 1);
    s.material.opacity = op; s.material.rotation = (n * 1.7 + clock * 3) % TAU; s.material.color.set(tint).multiplyScalar(.62); // additive sprites stack past white in HDR; keep the core orange
  };
  for (const f of map.values()) {
    const age = (f.max ?? FLAME_DURATION) - f.life, ign = clamp(age / .045), fade = clamp(f.life / .15);
    const ripple = Math.sin(clock * 34 + f.x * 2 + f.y * 3) * .08;
    const r = Math.max(.05, (1 + ripple) * ign * (.5 + .5 * fade));
    const x = wx(f.x), z = wz(f.y);
    put(x, .42, z, 1.45 * r, fade, '#ffffff');
    put(x, .85, z, 1.15 * r, fade * .85, '#ffd27a');
    put(x, 1.25, z, .75 * r * (.6 + .4 * fade), fade * .6, '#ff9a3a');
    put(x + Math.sin(clock * 19 + f.y) * .08, .3, z, .8 * r, fade, '#fff3c0');
    for (const [dx, dy] of [[1, 0], [0, 1]]) if (map.has((f.x + dx) + ',' + (f.y + dy))) put(x + dx * .5, .42, z + dy * .5, 1.15 * r, fade, '#ffffff');
    const gl = pools.glow[g++];
    if (gl) { gl.visible = true; gl.position.set(x, .02, z); gl.scale.set(1.5, 1.5, 1); gl.material.opacity = .85 * fade; }
  }
  for (; n < pools.fire.length; n++) pools.fire[n].visible = false;
  for (; g < pools.glow.length; g++) pools.glow[g].visible = false;
}

// ---------- particles ----------
function take(pool) { let best = pool[0]; for (const p of pool) { if (p.userData.life <= 0) return p; if (p.userData.life < best.userData.life) best = p; } return best; }
function emitSpark(x, y, z, speed, color, life = .5) {
  const s = take(pools.spark), a = Math.random() * TAU;
  s.userData.life = life * (.6 + Math.random() * .6); s.userData.max = s.userData.life;
  s.userData.v.set(Math.cos(a) * speed * Math.random(), speed * (.6 + Math.random()), Math.sin(a) * speed * Math.random());
  s.position.set(x, y, z); s.material.color.set(color); s.scale.setScalar(.12 + Math.random() * .08); s.visible = true;
}
function emitSmoke(x, y, z, size, life, color = '#8a8580', rise = .9) {
  const s = take(pools.smoke);
  s.userData.life = s.userData.max = life; s.userData.size = size;
  s.userData.v.set((Math.random() - .5) * .4, rise * (.5 + Math.random() * .5), (Math.random() - .5) * .4);
  s.position.set(x, y, z); s.material.color.set(color); s.material.rotation = Math.random() * TAU; s.visible = true;
}
function emitDebris(x, z, n, colors, power = 1) {
  for (let i = 0; i < n; i++) {
    const d = take(pools.debris), a = Math.random() * TAU, sp = (1.2 + Math.random() * 2.2) * power;
    d.userData.life = 1.4 + Math.random() * .8;
    d.userData.v.set(Math.cos(a) * sp, 2.5 + Math.random() * 3.5 * power, Math.sin(a) * sp);
    d.userData.spin.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
    d.position.set(x + (Math.random() - .5) * .5, .2 + Math.random() * .5, z + (Math.random() - .5) * .5);
    d.material.color.set(colors[i % colors.length]);
    d.scale.setScalar(.7 + Math.random() * .9);
    d.visible = true;
  }
}
function updateParticles(dt) {
  for (const s of pools.spark) {
    const u = s.userData; if (u.life <= 0) continue;
    u.life -= dt; u.v.y -= 6 * dt; s.position.addScaledVector(u.v, dt);
    s.material.opacity = clamp(u.life / u.max * 1.5); s.visible = u.life > 0;
  }
  for (const s of pools.smoke) {
    const u = s.userData; if (u.life <= 0) continue;
    u.life -= dt; s.position.addScaledVector(u.v, dt); u.v.multiplyScalar(1 - dt * 1.2);
    const t = 1 - u.life / u.max;
    s.scale.setScalar(u.size * (1 + t * 1.6)); s.material.opacity = .7 * Math.sin(Math.min(1, t * 1.2) * Math.PI) * clamp(u.life * 3);
    s.visible = u.life > 0;
  }
  for (const d of pools.debris) {
    const u = d.userData; if (u.life <= 0) continue;
    u.life -= dt; u.v.y -= 14 * dt; d.position.addScaledVector(u.v, dt);
    if (d.position.y < .06) { d.position.y = .06; u.v.y *= -.35; u.v.x *= .6; u.v.z *= .6; u.spin.multiplyScalar(.6); }
    d.rotation.x += u.spin.x * dt; d.rotation.y += u.spin.y * dt; d.rotation.z += u.spin.z * dt;
    d.visible = u.life > 0; if (u.life < .3) d.scale.setScalar(Math.max(.01, u.life / .3));
  }
  for (const m of pools.scorch) {
    if (m.userData.life <= 0) continue;
    m.userData.life -= dt; m.material.opacity = clamp(m.userData.life / 3) * .9; m.visible = m.userData.life > 0;
  }
  for (const m of pools.ring) {
    const u = m.userData; if (u.life <= 0) continue;
    u.life -= dt; const t = 1 - u.life / u.max;
    m.scale.setScalar(.4 + (1 - (1 - t) * (1 - t)) * u.size); m.material.opacity = (1 - t) * (1 - t) * .7; m.visible = u.life > 0;
  }
  for (const l of pools.flash) {
    const u = l.userData; if (u.life <= 0) { l.intensity = 0; continue; }
    u.life -= dt; l.intensity = Math.max(0, u.life / u.max) * u.power;
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    const s = popups[i];
    s.userData.life -= dt; s.position.y += dt * .7;
    s.material.opacity = Math.min(1, s.userData.life * 2);
    if (s.userData.life <= 0) { scene.remove(s); s.material.map.dispose(); s.material.dispose(); popups.splice(i, 1); }
  }
}

export function popup(text, x, y, color = '#fff0b6') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const k = c.getContext('2d');
  k.font = '39px Lilita, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.lineWidth = 9; k.lineJoin = 'round'; k.strokeStyle = '#101833'; k.strokeText(text, 128, 32);
  k.fillStyle = color; k.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false }));
  s.scale.set(2, .5, 1); s.position.set(wx(x), 1.9, wz(y)); s.userData.life = 1.3; s.renderOrder = 10;
  for (const o of popups) if (Math.abs(o.position.x - s.position.x) < 1 && Math.abs(o.position.z - s.position.z) < .6) s.position.y = Math.max(s.position.y, o.position.y + .45);
  scene.add(s); popups.push(s);
}

// Visual side of engine events; sound and HUD are handled by main.js.
export function onEvent(ev) {
  if (!game) return;
  const x = wx(ev.x ?? 0), z = wz(ev.y ?? 0);
  switch (ev.type) {
    case 'explosion': {
      const l = take(pools.flash); l.userData.life = l.userData.max = .45; l.userData.power = ev.kind === 'rpg' ? 7 : 10;
      l.position.set(x, 1.2, z); l.color.set('#ff9a3a');
      const r = take(pools.ring); r.userData.life = r.userData.max = .32; r.userData.size = ev.kind === 'rpg' ? 1.2 : 1.1 + Math.min(8, ev.cells?.length ?? 4) * .06;
      r.position.set(x, .05, z); r.visible = true;
      for (const c of ev.cells ?? []) {
        const cx = wx(c.x), cz = wz(c.y);
        emitSmoke(cx, .5, cz, .7, 1 + Math.random() * .5, '#6e6660', 1.1);
        for (let i = 0; i < 3; i++) emitSpark(cx, .4, cz, 3.2, i % 2 ? '#fffac0' : '#ffae36', .6);
        const sc = take(pools.scorch); sc.userData.life = 7 + Math.random() * 2;
        sc.position.set(cx, .011 + Math.random() * .002, cz); sc.rotation.z = Math.random() * TAU; sc.scale.setScalar(.9 + Math.random() * .3); sc.visible = true;
      }
      shake = Math.max(shake, ev.kind === 'rpg' ? .05 : .08);
      break;
    }
    case 'crate':
      emitDebris(x, z, 10, ['#c68d57', '#815034', '#e0aa75', '#563223'], 1);
      emitSmoke(x, .4, z, .6, .9, '#bd965b', .6);
      break;
    case 'crateDamage':
      emitDebris(x, z, 6, ['#c4d0bc', '#819991', '#9f703d'], .7);
      break;
    case 'wallClose':
      for (const c of ev.cells ?? []) { emitSmoke(wx(c.x), .15, wz(c.y), .8, .9, '#a8b4b6', .4); }
      shake = Math.max(shake, .1);
      break;
    case 'drop':
      if(ev.owner){
        const pose=stateFor(ev.owner);
        pose.plant=placeDuration;
        pose.dropX=ev.x;
        const b=game.bombs.find(b=>b.x===ev.x&&b.y===ev.y&&b.owner===ev.owner);
        if(b) releases.set(b,{owner:ev.owner,x:wx(ev.owner.rx),z:wz(ev.owner.ry)});
      }
      break;
    case 'rpgFire':
      if(ev.owner) stateFor(ev.owner).recoil=.24;
      for (let i = 0; i < 5; i++) emitSmoke(x, .55, z, .35, .6, '#d9d3c4', .5);
      for (let i = 0; i < 5; i++) emitSpark(x, .55, z, 2.4, '#ffcf68', .3);
      break;
    case 'hit': {
      const e = ev.player ? game.player : game.bots.find(b => b.x === ev.x && b.y === ev.y);
      if (e) stateFor(e).hit = .42;
      for (let i = 0; i < 12; i++) emitSpark(x, .7, z, 2.6, '#ff665e', .5);
      if (ev.player) shake = Math.max(shake, .12);
      break;
    }
    case 'death':
      for (let i = 0; i < 6; i++) emitSmoke(x, .5, z, .5, .8, '#d8913d', .7);
      if (!ev.player) popup('KO', ev.x, ev.y, '#ffe18c');
      break;
    case 'pickup': {
      if(ev.owner) stateFor(ev.owner).pickup=.36;
      const col = PICKUPS[ev.pickupType]?.color ?? '#fff';
      for (let i = 0; i < 14; i++) emitSpark(x, .5, z, 2, col, .5);
      popup({ range: 'Range Up', rpg: 'RPG +3', speed: 'Speed up' }[ev.pickupType] ?? '+75', ev.x, ev.y, col);
      break;
    }
  }
}

// ---------- cameras ----------
export const CAMERAS = ['follow', 'arcade', 'low'];
let camMode = 'follow';
try { const saved = localStorage.getItem('bungerman3d-camera'); if (CAMERAS.includes(saved)) camMode = saved; } catch { }
export const cameraMode = () => camMode;
export function setCameraMode(m) { camMode = m; blend = 1; try { localStorage.setItem('bungerman3d-camera', m); } catch { } }
let snap = true, blend = 0, width = 0, height = 0, offset = '';
const stacked = matchMedia('(max-aspect-ratio: 9/10)');
const look = new THREE.Vector3(), desired = new THREE.Vector3(), desiredLook = new THREE.Vector3(), target = new THREE.Vector3(), aim = new THREE.Vector3();
// Clamp the follow point so the ground the camera sees stays within the board plus a slim margin of slab.
// h/back: camera height and distance behind the aim point; ahead: how far past it the camera looks.
function clampAim(h, back, ahead, horizon = false) {
  const half = THREE.MathUtils.degToRad(camera.fov / 2), dz = back + ahead;
  const halfX = Math.hypot(h, dz) * Math.tan(half) * camera.aspect;
  const pitch = Math.atan2(h, dz);
  const far = pitch - half > .03 ? h / Math.tan(pitch - half) : 1e3, near = h / Math.tan(pitch + half);
  // Extra depth at the far and near edges: the HUD bars cover the top and bottom of the screen.
  const HX = COLS / 2 + 2, FAR = ROWS / 2 + 4.5, NEAR = ROWS / 2 + 1.7; // the far edge is foreshortened, so it gets more
  const fit = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
  // When the board is shallower than the view, centre it on screen (the look point is the screen centre).
  const lo = horizon ? -Infinity : -FAR - back + far, hi = NEAR - back + near; // a low camera sees the horizon anyway
  aim.set(fit(target.x, -HX + halfX, HX - halfX), 0, lo > hi ? ahead : Math.min(hi, Math.max(lo, target.z)));
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The follow and low cameras ride rigidly on one smoothed point that tracks your character, so the
// view stays centred and steady instead of the camera and its aim drifting separately.
function updateCamera(dt, attract) {
  const aspect = camera.aspect, P = game.player;
  const tk = snap ? 1 : 1 - Math.exp(-dt * 9);
  target.x += (wx(P.rx) - target.x) * tk; target.z += (wz(P.ry) - target.z) * tk; target.y = 0;
  if (attract) {
    // Use an off-centre projection instead of distorting the diorama with
    // a sideways camera aim. A phone places the board above the controls.
    const portrait = stacked.matches;
    const a = -.444 + (reducedMotion ? 0 : Math.sin(clock*.158)*.095);
    const distance = portrait ? Math.max(42.5,27.25/aspect) : Math.max(27.3,49.25/aspect);
    const tilt = portrait ? .65 : .61;
    const reach = Math.cos(tilt)*distance;
    desired.set(Math.sin(a)*reach, Math.sin(tilt)*distance+1, Math.cos(a)*reach);
    desiredLook.set(0,1,0);
    if (!offset || offset!== (portrait?'portrait':'wide')) {
      offset=portrait?'portrait':'wide';
      camera.setViewOffset(width,height,portrait?0:-.221*width,(portrait?.3:.048)*height,width,height);
    }
  } else if (camMode === 'arcade') {
    const fit = Math.max(1,(1.17+.22*clamp((aspect-.56)/.69))/aspect);
    desired.set(0,16.66*fit,9.05*fit); desiredLook.set(0,.16,.32);
  } else if (camMode === 'follow') {
    const fit = aspect < 1 ? Math.max(1,.77/aspect) : Math.max(1,1.02/aspect);
    clampAim(11.45*fit,6.84*fit,.25);
    desired.set(aim.x,11.45*fit,aim.z+6.84*fit); desiredLook.set(aim.x,0,aim.z-.25);
  } else {
    const fit = Math.max(1,.9/aspect);
    clampAim(6.6*fit,8.4*fit,1.4,true);
    desired.set(aim.x,6.8*fit,aim.z+8.4*fit); desiredLook.set(aim.x,.2,aim.z-1.4);
  }
  if (!attract && offset) { offset=''; camera.clearViewOffset(); }
  // Keep tracking rigid while playing. Only camera switches use a short glide.
  blend = attract ? 1 : Math.max(0, blend - dt * 1.4);
  const glide = 1 - Math.exp(-dt * (attract ? 2 : 5));
  const k = snap || reducedMotion ? 1 : 1 - (1 - glide) * Math.min(1, blend * 1.5); // eases from the glide into the rigid follow, no end snap
  camera.position.lerp(desired, k); look.lerp(desiredLook, k);
  camera.lookAt(look);
  // Fog starts past the board however far back the camera sits (tall phone screens pull it a long way out).
  if (scene.fog) { scene.fog.near = camera.position.distanceTo(look) + 4.7; scene.fog.far = scene.fog.near + WORLD[builtTheme].fogDepth; }
  // Shake: a small, smooth wobble that fades fast, never a per-frame jitter.
  if (shake > .002 && !reducedMotion) {
    const t = clock;
    camera.position.x += shake * (Math.sin(t * 43) + Math.sin(t * 29 + 1.3)) * .5;
    camera.position.y += shake * (Math.sin(t * 37 + 2.1) + Math.sin(t * 23)) * .3;
  }
  shake *= Math.exp(-dt * 7);
  snap = false;
}

// ---------- per-frame ----------
export function setGame(g) {
  game = g; snap = true; blend = 1;
  for (const pool of Object.values(pools)) for (const o of pool) { if (o.userData) o.userData.life = 0; if (o.isLight) o.intensity = 0; else o.visible = false; }
  for (const s of popups) { scene.remove(s); s.material.map.dispose(); s.material.dispose(); }
  popups.length = 0; shake = 0;
}
export function resize(w, h) {
  width=w; height=h; offset=''; camera.clearViewOffset();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  snap = true;
}

export function render(dt, { attract = false, live = true } = {}) {
  if (!game) return;
  clock += dt;
  if (builtGrid !== game.grid || builtTheme !== game.mapId) buildBoard();
  else syncCells(true);
  animateCells(dt);
  updateCamera(dt, attract);
  updateWorld(dt);
  camera.updateMatrixWorld();
  updateActors(dt, live);
  printCast(renderer);
  updateBombs(dt);
  updateRockets(dt);
  updatePickups();
  updateWarnings();
  updateFlames();
  updateParticles(dt);
  if (!warmed) warmEffects();
  if (bloom.enabled) composer.render(); else renderer.render(scene, camera);
}

// QA access to the live three.js objects.
export const debug = () => ({ scene, camera, renderer, sun, hemi, fill, bloom, composer });
