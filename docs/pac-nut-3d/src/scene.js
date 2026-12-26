// 3D presentation of the Pac Nut rules: textured maze, billboarded art, lights, effects and cameras.
import * as THREE from '../vendor/three.module.js?v=20261212a';
import { G, W, H, TUNNEL_ROW, dirs, pos } from './rules.js?v=20261218b';
import { addNeighborhoodEggs, EGG_SPOTS } from './easter-eggs.js?v=20261226';

const WALL_H = .95, INSET = .2;
const wx = x => x - W / 2, wz = y => y - H / 2;

let renderer, scene, camera, clock = 0;
const loader = new THREE.TextureLoader();
const tex = {};
function load(name) {
  if (tex[name]) return tex[name];
  const t = loader.load('assets/' + name + '.webp');
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return tex[name] = t;
}
const ART = ['peanut-down-0', 'peanut-down-1', 'peanut-up-0', 'peanut-up-1', 'peanut-left-0', 'peanut-left-1', 'peanut-right-0', 'peanut-right-1',
  'character-ghost0', 'character-ghost1', 'character-ghost2', 'character-ghost3', 'character-ghost4', 'ghost4', 'eyes', 'burger', 'ak', 'bullet', 'flash', 'blood',
  'fruit0', 'fruit1', 'fruit2', 'fruit3', 'fruit4', 'fruit5', 'fruit6', 'fruit7'];

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const radial = (inner, outer) => canvasTexture(128, (c, s) => {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  c.fillStyle = g; c.fillRect(0, 0, s, s);
});

// Frightened ghosts flash white near the end, like the 2D filter brightness(2) saturate(0).
function whiteGhost() {
  const img = new Image();
  const t = new THREE.CanvasTexture(document.createElement('canvas'));
  t.colorSpace = THREE.SRGBColorSpace;
  img.onload = () => {
    const c = t.image; c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) { const l = Math.min(255, (p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11) * 2); p[i] = p[i + 1] = p[i + 2] = l; }
    x.putImageData(d, 0, 0); t.needsUpdate = true;
  };
  img.src = 'assets/ghost4.webp';
  return t;
}

// ---------- geometry helpers ----------
class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; }
  quad(a, b, c, d, normal, uvs) {
    const base = this.p.length / 3;
    for (const v of [a, b, c, d]) this.p.push(...v);
    for (let k = 0; k < 4; k++) this.n.push(...normal);
    this.uv.push(...uvs);
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  box(x0, x1, y0, y1, z0, z1, uvScale = 1, bottom = false) {
    const s = uvScale;
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 * s, -z1 * s, x1 * s, -z1 * s, x1 * s, -z0 * s, x0 * s, -z0 * s]);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [x0 * s, y0 * s, x1 * s, y0 * s, x1 * s, y1 * s, x0 * s, y1 * s]);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [-x1 * s, y0 * s, -x0 * s, y0 * s, -x0 * s, y1 * s, -x1 * s, y1 * s]);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [-z1 * s, y0 * s, -z0 * s, y0 * s, -z0 * s, y1 * s, -z1 * s, y1 * s]);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [z0 * s, y0 * s, z1 * s, y0 * s, z1 * s, y1 * s, z0 * s, y1 * s]);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    return g;
  }
}

// The actor is drawn in the camera plane. Keep one rifle profile in that plane
// too, pivoted at the receiver (40% across, 24% down the source artwork).
const receiver = .4;
const viewRight = new THREE.Vector3(), viewUp = new THREE.Vector3();
const aim = new THREE.Vector2();
function aimAlong(dir) {
  const {x, y} = dirs[dir];
  aim.set(x * viewRight.x + y * viewRight.z, x * viewUp.x + y * viewUp.z).normalize();
}
// One fixed, upright pose per facing art, in screen space, so the rifle always matches the
// drawn peanut whatever the camera does. Left is a mirror, never a half turn, so it can't
// end up upside down; on the vertical poses the magazine faces out, away from his body.
// dx, dy: barrel direction on screen. side: how far out to his side, in peanut widths.
const POSE = {
  right: { ang: 0, sx: 1, sy: 1, dx: 1, dy: 0, side: .2, len: 1.06 },
  left: { ang: 0, sx: -1, sy: 1, dx: -1, dy: 0, side: -.2, len: 1.06 },
  up: { ang: Math.PI / 2, sx: 1, sy: 1, dx: 0, dy: 1, side: .36, len: .92 },
  down: { ang: -Math.PI / 2, sx: 1, sy: -1, dx: 0, dy: -1, side: .36, len: .92 },
};

const yawFor = d => { const v = dirs[d]; return Math.atan2(-v.y, v.x); };

// ---------- scene state ----------
let maze, floorMat, wallMat, edgeMat, doorMat, hemi, sun;
let burgers, powerUps = new Map(), fruit, peanut, peanutHalo, peanutShadow, peanutLight, gun, flash, flashLight;
const ghostViews = [], bulletPool = [], splatPool = [], sparkPool = [], popups = [];
let builtLevel = -1, shadowTex, glowTex, lavaMat, muzzle = 0, wasFiring = false;
const walk = { x: 0, y: 0, amp: 0, phase: 0, target: '', shown: '', from: '', flip: 0 };

// Dynamic resolution: if the game keeps missing ~50 fps while playing, render fewer pixels.
// Browsers fall from 60 straight to 30 fps when a frame overruns, which feels far worse than a slightly softer image.
let baseRatio = 1, ratio = 1, slowTime = 0;
export function adapt(dt, active) {
  if (!active || dt > .1) { slowTime = 0; return; }
  if (dt > 1 / 48) slowTime += dt; else slowTime = Math.max(0, slowTime - dt * .5);
  const floor = Math.max(.6, baseRatio * .5);
  if (slowTime > .6 && ratio > floor + .01) {
    ratio = Math.max(floor, ratio - .2);
    renderer.setPixelRatio(ratio);
    slowTime = 0;
  }
}
export const renderScale = () => ratio;

export function init(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  ratio = baseRatio = Math.min(devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // only the static walls cast shadows: redrawn when the maze is built
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#100b08');
  scene.fog = new THREE.Fog('#100b08', 34, 80);
  camera = new THREE.PerspectiveCamera(42, 1, .1, 420);
  camera.position.set(0, 34, 18);

  ART.forEach(load);
  lavaNoiseTexture();
  tex.whiteGhost = whiteGhost();
  shadowTex = radial('rgba(0,0,0,.55)', 'rgba(0,0,0,0)');
  glowTex = radial('rgba(255,255,255,.9)', 'rgba(255,255,255,0)');

  hemi = new THREE.HemisphereLight('#ffe6c4', '#2a160a', 1.35);
  sun = new THREE.DirectionalLight('#fff0d8', 1.5);
  sun.position.set(-9, 22, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 });
  sun.shadow.bias = -.0008;
  scene.add(hemi, sun);

  // Pickups
  burgers = new THREE.InstancedMesh(new THREE.PlaneGeometry(.75, .69), new THREE.MeshBasicMaterial({ map: tex.burger, alphaTest: .5 }), W * H);
  burgers.frustumCulled = false;
  scene.add(burgers);
  fruit = new THREE.Sprite(pullDepth(new THREE.SpriteMaterial({ map: tex.fruit0, alphaTest: .4 })));
  fruit.scale.set(.97, .97, 1);
  scene.add(fruit);

  // Player
  peanut = new THREE.Sprite(pullDepth(new THREE.SpriteMaterial({ map: tex['peanut-down-0'], alphaTest: .35 })));
  peanut.scale.set(1.05, 1.4, 1);
  peanutShadow = blob(.9);
  // A soft warm halo behind him and a tight light pool on the floor, like the ghosts' coloured glow.
  peanutHalo = new THREE.Sprite(pullDepth(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb257', transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false })));
  peanutHalo.scale.set(2, 2.5, 1);
  scene.add(peanutHalo);
  peanutLight = new THREE.PointLight('#ffc27a', 3.4, 3.8, 1.6);
  const profile = new THREE.PlaneGeometry(1, .29).translate(.5 - receiver, -.26 * .29, 0);
  gun = new THREE.Mesh(profile, pullDepth(new THREE.MeshBasicMaterial({ map: tex.ak, alphaTest: .4 }), 1.37));
  flash = new THREE.Sprite(pullDepth(new THREE.SpriteMaterial({
    map: tex.flash, blending: THREE.AdditiveBlending, depthWrite: false
  }), 1.4));
  flash.center.set(.06, .5);
  flashLight = new THREE.PointLight('#ffb347', 0, 6, 1.5);
  scene.add(peanut, peanutLight, gun, flash, flashLight);

  // Ghosts
  for (let id = 0; id < 5; id++) {
    const s = new THREE.Sprite(pullDepth(new THREE.SpriteMaterial({ alphaTest: .4 })));
    const light = new THREE.PointLight('#ffffff', 2.2, 3.5, 1.6);
    const shadow = blob(.85);
    scene.add(s, light);
    ghostViews.push({ s, light, shadow });
  }

  for (let i = 0; i < 24; i++) {
    const b = new THREE.Sprite(pullDepth(new THREE.SpriteMaterial({
      map: tex.bullet, blending: THREE.AdditiveBlending, depthWrite: false
    })));
    b.center.set(.92, .5);
    b.visible = false; scene.add(b); bulletPool.push(b);
  }
  for (let i = 0; i < 25; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshBasicMaterial({ map: tex.blood, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.position.y = .012; m.visible = false; m.userData.life = 0;
    scene.add(m); splatPool.push(m);
  }
  for (let i = 0; i < 90; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.blood, transparent: true, depthWrite: false }));
    s.scale.set(.24, .24, 1); s.visible = false; s.userData = { life: 0, v: new THREE.Vector3() };
    scene.add(s); sparkPool.push(s);
  }
}

// Character sprites always face the camera, so from the steep overhead cameras their tops lean back into the
// wall behind them and get cut off. Their depth is pulled toward the camera (size unchanged) so walls only
// hide them when genuinely in front.
function pullDepth(mat, amount = 1.25) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <logdepthbuf_vertex>',
      `{ float L = length(mvPosition.xyz); vec4 pulled = projectionMatrix * vec4(mvPosition.xyz * max(1.0 - ${amount.toFixed(2)} / L, .05), 1.0);
         gl_Position.z = pulled.z / pulled.w * gl_Position.w; }
#include <logdepthbuf_vertex>`);
  };
  mat.customProgramCacheKey = () => 'pull' + amount;
  return mat;
}

function blob(size) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size * .6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = .015;
  scene.add(m);
  return m;
}

// ---------- world around the board ----------
// Classic trim is a clear gold; the other themes keep their 2D edge colours.
const trimColor = th => th.id === 'classic' ? '#f2b544' : th.edge;
const WORLD = {
  classic: { lava: true, zenith: '#0d0604', horizon: '#4a1a07', groundTex: 'lava-ground', groundTint: '#8a5a48', groundRepeat: 26, hemiGround: '#3a1406', motes: '#ff8a2a', moteRise: 1.4, stars: 0, prop: null },
  neighborhood: { zenith: '#081424', horizon: '#36605a', groundTex: 'neighborhood-floor', groundTint: '#8fb89a', groundRepeat: 34, hemiGround: '#12261c', motes: '#d8ff7a', moteRise: .25, stars: 500, prop: 'scenery-neighborhood' },
  scifi: { zenith: '#02030c', horizon: '#160f44', groundTex: 'scifi-floor', groundTint: '#7d88d0', groundRepeat: 34, hemiGround: '#0a0a30', motes: '#4ef0ff', moteRise: .6, stars: 1100, prop: 'scenery-scifi' },
  fantasy: { zenith: '#0b0416', horizon: '#3a1a4e', groundTex: 'fantasy-floor', groundTint: '#a888c0', groundRepeat: 34, hemiGround: '#1c0e26', motes: '#9cffd6', moteRise: .35, stars: 800, prop: 'scenery-fantasy' },
};
const BASE_DROP = 2.4;
let world, motes, moteData;
const rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

function skyDome(w) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zenith: { value: new THREE.Color(w.zenith) }, horizon: { value: new THREE.Color(w.horizon) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 zenith; uniform vec3 horizon; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.6 + .08, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, zenith, pow(h, .7)), 1.0);\n#include <colorspace_fragment>\n}',
  });
  return new THREE.Mesh(new THREE.SphereGeometry(160, 32, 16), mat);
}

// Loaded once at start-up and shared: reloading it per map showed flat orange lava until it arrived.
let lavaNoise;
function lavaNoiseTexture() {
  if (lavaNoise) return lavaNoise;
  lavaNoise = loader.load('assets/lava-noise.webp');
  lavaNoise.wrapS = lavaNoise.wrapT = THREE.RepeatWrapping;
  lavaNoise.colorSpace = THREE.NoColorSpace;
  lavaNoise.anisotropy = 8;
  return lavaNoise;
}
function lavaMaterial() {
  const noise = lavaNoiseTexture();
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, baseHalf: { value: new THREE.Vector2(W / 2 + .7, H / 2 + .7) } }]);
  uniforms.noise = { value: noise };
  return lavaMat = new THREE.ShaderMaterial({
    uniforms, fog: true,
    vertexShader: `varying vec2 vW;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xz;
  vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform sampler2D noise; uniform float time; uniform vec2 baseHalf; varying vec2 vW;
#include <fog_pars_fragment>
void main() {
  vec2 p = vW * .04;
  vec3 flow = texture2D(noise, p * .45 + vec2(time * .005, time * .003)).rgb;
  vec2 q = p + (flow.br - .5) * .22 + vec2(time * .010, -time * .006);
  float crack = texture2D(noise, q).g;
  float field = texture2D(noise, p * .3 - vec2(time * .004, time * .006)).r;
  vec2 e = abs(vW) - baseHalf;
  float db = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0);
  float shore = exp(-max(db, 0.0) * .45);
  float molten = smoothstep(.62, .86, field + shore * .35);
  float seam = 1.0 - smoothstep(0.0, .1 + molten * .6, crack);
  float heat = max(seam * (.45 + .55 * field), molten);
  heat *= .88 + .12 * sin(time * 1.6 + field * 14.0 + crack * 6.0);
  float grain = texture2D(noise, q * 3.7).r;
  vec3 col = mix(vec3(.012, .006, .004), vec3(.05, .02, .012), grain);
  col = mix(col, vec3(.55, .04, .005), smoothstep(.06, .4, heat));
  col = mix(col, vec3(1.0, .26, .02), smoothstep(.4, .75, heat));
  col = mix(col, vec3(1.0, .72, .25), smoothstep(.82, 1.0, heat));
  gl_FragColor = vec4(col, 1.0);
#include <colorspace_fragment>
#include <fog_fragment>
}`,
  });
}

function buildWorld(th) {
  lavaMat = null;
  if (world) { scene.remove(world); world.traverse(o => { o.geometry?.dispose(); if (o.material && o.material !== edgeMat) o.material.dispose?.(); }); }
  world = new THREE.Group();
  const w = WORLD[th.id];
  scene.background = new THREE.Color(w.horizon);
  scene.fog = new THREE.Fog(w.horizon, 60, 170);
  hemi.groundColor.set(w.hemiGround);
  world.add(skyDome(w));

  // Ground far below, and a raised base the board sits on.
  const gt = themedTexture(w.groundTex, [w.groundRepeat, w.groundRepeat]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), w.lava ? lavaMaterial() : new THREE.MeshLambertMaterial({ map: gt, color: w.groundTint }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -BASE_DROP;
  world.add(ground);
  const m = .7, base = new Builder();
  base.box(-W / 2 - m, W / 2 + m, -BASE_DROP, -.003, -H / 2 - m, H / 2 + m, 1 / 3);
  const baseMesh = new THREE.Mesh(base.geometry(), new THREE.MeshLambertMaterial({ map: themedTexture(th.id === 'classic' ? 'rock' : th.id + '-wall'), color: '#8c8088', emissive: w.lava ? '#3a0e02' : '#000000' }));
  baseMesh.receiveShadow = true;
  const rim = new Builder(), r = .09;
  rim.box(-W / 2 - m - .01, W / 2 + m + .01, -.16, 0, -H / 2 - m - .01, -H / 2 - m + r);
  rim.box(-W / 2 - m - .01, W / 2 + m + .01, -.16, 0, H / 2 + m - r, H / 2 + m + .01);
  rim.box(-W / 2 - m - .01, -W / 2 - m + r, -.16, 0, -H / 2 - m, H / 2 + m);
  rim.box(W / 2 + m - r, W / 2 + m + .01, -.16, 0, -H / 2 - m, H / 2 + m);
  world.add(baseMesh, new THREE.Mesh(rim.geometry(), edgeMat));

  // Scenery ring: the theme's prop art standing around the board, or lava spires for the Original map.
  // A near band hugging the base (seen from the Arcade and Follow cameras) and a far ring for the horizon.
  const spots = [], hw = W / 2 + 3, hh = H / 2 + 3, per = 2 * (hw + hh);
  for (let i = 0; i < 30; i++) {
    let t = ((i + rand() * .6) / 30) * per * 2, x, z;
    const out = 1.5 + rand() * 7;
    if (t < 2 * hw) { x = -hw + t; z = -hh - out; }
    else if ((t -= 2 * hw) < 2 * hh) { x = hw + out; z = -hh + t; }
    else if ((t -= 2 * hh) < 2 * hw) { x = hw - t; z = hh + out; }
    else { t -= 2 * hw; x = -hw - out; z = hh - t; }
    spots.push([x, z, .5 + rand() * .45, true]);
  }
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + rand() * .25, d = 40 + rand() * 30;
    spots.push([Math.cos(a) * d * 1.1, Math.sin(a) * d, .9 + rand() * .8, false]);
  }
  if (w.prop) {
    const map = load(w.prop);
    const eggs = th.id === 'neighborhood' ? Object.values(EGG_SPOTS) : [];
    for (const [x, z, s] of spots) {
      if (eggs.some(([ex, ez]) => Math.abs(x - ex) < 6 && Math.abs(z - ez) < 14)) continue; // keep the extras clear
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: .3, fog: true }));
      sp.center.set(.5, .04);
      const size = 7 * s;
      sp.scale.set(size, size, 1);
      sp.position.set(x, -BASE_DROP, z);
      world.add(sp);
    }
    if (th.id === 'neighborhood') addNeighborhoodEggs(world, -BASE_DROP);
  } else {
    // Basalt crags standing in the lava sea, lit from below by its glow.
    const heatMap = canvasTexture(64, (c, n) => {
      const g = c.createLinearGradient(0, n, 0, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(.07, '#707070'); g.addColorStop(.22, '#0c0c0c'); g.addColorStop(1, '#000000');
      c.fillStyle = g; c.fillRect(0, 0, n, n);
    });
    const rockMat = new THREE.MeshLambertMaterial({ map: themedTexture('rock', [3, 2]), color: '#a09088', emissive: '#ff5a14', emissiveMap: heatMap, emissiveIntensity: .7, flatShading: true });
    for (const [x, z, s, near] of spots) {
      // Low rocks beside the board so they never block the Chase view; tall crags out on the horizon.
      const h = near ? .8 + s * 2.2 : 4 + s * 6, r = near ? .7 + s * 1.4 : 1.4 + s * 1.6;
      const geo = new THREE.CylinderGeometry(r * (.25 + rand() * .3), r, h, 6 + Math.floor(rand() * 3), 3);
      const a = geo.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const j = 1 + (rand() - .5) * .35;
        a.setXYZ(i, a.getX(i) * j, a.getY(i) + (rand() - .5) * .3, a.getZ(i) * j);
      }
      geo.computeVertexNormals();
      const crag = new THREE.Mesh(geo, rockMat);
      crag.position.set(x, -BASE_DROP + h / 2 - .4, z); crag.rotation.set((rand() - .5) * .25, rand() * 6, (rand() - .5) * .25);
      world.add(crag);
    }
  }

  // Stars on the upper dome.
  if (w.stars) {
    const p = new Float32Array(w.stars * 3);
    for (let i = 0; i < w.stars; i++) {
      const a = rand() * Math.PI * 2, e = .12 + rand() * 1.3, R = 150;
      p.set([Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    world.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 1.1, sizeAttenuation: true, fog: false, transparent: true, opacity: .85 })));
  }

  // Drifting motes: embers, fireflies, data sparks or fairy dust.
  const N = 260, mp = new Float32Array(N * 3);
  moteData = [];
  for (let i = 0; i < N; i++) {
    const x = (rand() - .5) * 90, z = (rand() - .5) * 90, y = -BASE_DROP + rand() * 16;
    mp.set([x, y, z], i * 3);
    moteData.push({ x, z, y, phase: rand() * 6.28, speed: w.moteRise * (.5 + rand()) });
  }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  motes = new THREE.Points(mg, new THREE.PointsMaterial({ map: glowTex, color: w.motes, size: .55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  world.add(motes);
  scene.add(world);
}

function updateMotes(dt) {
  if (!motes) return;
  const p = motes.geometry.attributes.position.array;
  moteData.forEach((m, i) => {
    m.y += m.speed * dt;
    if (m.y > 14) m.y = -BASE_DROP;
    p[i * 3] = m.x + Math.sin(clock * .7 + m.phase) * .8;
    p[i * 3 + 1] = m.y;
    p[i * 3 + 2] = m.z + Math.cos(clock * .6 + m.phase) * .8;
  });
  motes.geometry.attributes.position.needsUpdate = true;
  motes.material.opacity = .6 + Math.sin(clock * 2) * .15;
}

// ---------- maze ----------
function themedTexture(name, repeat) {
  const t = load(name).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.needsUpdate = true;
  return t;
}
const isWall = (x, y) => { const c = G.map[y]?.[x]; return c === undefined ? !(y === 14) : c === '#'; };

let portals = [], portalPulse = 0;
const ARCH_H = 1.62; // the opening clears the peanut (1.4 tall) and his hop
function portalMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, pulse: { value: 0 }, color: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; uniform float pulse; uniform vec3 color; varying vec2 vUv;
void main() {
  vec2 c = vUv * 2.0 - 1.0; c.y *= .98;
  float r = length(c), a = atan(c.y, c.x);
  float swirl = sin(a * 3.0 - r * 10.0 + time * 5.0) * .5 + .5;
  float body = 1.0 - smoothstep(.62, 1.0, r);
  float rim = smoothstep(.72, .9, r) * (1.0 - smoothstep(.9, 1.0, r));
  float core = 1.0 - smoothstep(0.0, .5, r);
  vec3 col = color * (body * (.25 + .7 * swirl) + rim * 1.6 + core * .5) + vec3(1.0) * (core * .25 + pulse * body * .9);
  float alpha = clamp(body * (.55 + .35 * swirl) + rim, 0.0, 1.0);
  gl_FragColor = vec4(col * alpha, alpha);
#include <colorspace_fragment>
}`,
  });
}
// 1 inside the board, falling to 0 at the tunnel edge where characters step into a portal.
const portalFade = x => Math.min(1, Math.max(0, (W / 2 - Math.abs(x)) / .55));

function buildMaze() {
  if (maze) { scene.remove(maze); maze.traverse(o => { o.geometry?.dispose(); }); }
  maze = new THREE.Group();
  const th = G.theme, classic = th.id === 'classic';

  // Floor: the 2D pattern spans 256px (classic) or 120px (themes) at 30px per tile.
  const per = classic ? 256 / 30 : 4;
  floorMat = new THREE.MeshStandardMaterial({
    map: themedTexture(classic ? 'floor' : th.id + '-floor', [W / per, H / per]),
    color: new THREE.Color(classic ? '#9a9088' : '#d6d6dc'), roughness: .95,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  maze.add(floor);

  // Walls: one solid shape per wall run, inset only on faces that meet a corridor.
  // Trim: a thin cap hugging each exposed top edge (a rim on the top face and a band down the side),
  // flush with the block rather than a light floating above it.
  const walls = new Builder(), trim = new Builder();
  const tw = .075, tz = .004;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (G.map[y][x] !== '#') continue;
    const left = !isWall(x - 1, y), right = !isWall(x + 1, y), top = !isWall(x, y - 1), bottom = !isWall(x, y + 1);
    const x0 = wx(x) + (left ? INSET : 0), x1 = wx(x + 1) - (right ? INSET : 0), z0 = wz(y) + (top ? INSET : 0), z1 = wz(y + 1) - (bottom ? INSET : 0);
    walls.box(x0, x1, 0, WALL_H, z0, z1, classic ? 1 : 1 / 3);
    const yb = WALL_H - tw * 1.3, yt = WALL_H + tz;
    if (top) trim.box(x0 - tz, x1 + tz, yb, yt, z0 - tz, z0 + tw);
    if (bottom) trim.box(x0 - tz, x1 + tz, yb, yt, z1 - tw, z1 + tz);
    if (left) trim.box(x0 - tz, x0 + tw, yb, yt, z0 - tz, z1 + tz);
    if (right) trim.box(x1 - tw, x1 + tz, yb, yt, z0 - tz, z1 + tz);
  }
  wallMat = new THREE.MeshStandardMaterial({
    map: themedTexture(classic ? 'wall' : th.id + '-wall'),
    color: new THREE.Color(classic ? '#8a7a6c' : '#c4c0cc'), roughness: .85,
  });
  const wallMesh = new THREE.Mesh(walls.geometry(), wallMat);
  wallMesh.castShadow = wallMesh.receiveShadow = true;
  edgeMat = new THREE.MeshStandardMaterial({ color: trimColor(th), emissive: trimColor(th), emissiveIntensity: .45, roughness: .4, metalness: .35 });
  maze.add(wallMesh, new THREE.Mesh(trim.geometry(), edgeMat));

  // Ghost-house door
  doorMat = new THREE.MeshBasicMaterial({ color: th.accent, transparent: true, opacity: .85 });
  const door = new Builder();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (G.map[y][x] === '=') door.box(wx(x), wx(x + 1), 0, .5, wz(y) + .44, wz(y) + .56, 1, true);
  maze.add(new THREE.Mesh(door.geometry(), doorMat));

  // Tunnel portals: an arch at each end of the side tunnel with a swirling gate that characters step into
  // on one side and out of on the other.
  portals = [];
  const tunZ = wz(TUNNEL_ROW) + .5, arch = new Builder(), archTrim = new Builder();
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? -W / 2 - .45 : W / 2 - .05, x1 = side < 0 ? -W / 2 + .05 : W / 2 + .45;
    const top = ARCH_H + .26, za = tunZ - .92, zb = tunZ + .92, tw = .075, e = .004;
    arch.box(x0, x1, 0, top, za, tunZ - .64, 1 / 2);
    arch.box(x0, x1, 0, top, tunZ + .64, zb, 1 / 2);
    arch.box(x0, x1, ARCH_H, top, tunZ - .64, tunZ + .64, 1 / 2);
    // Trim rim along the top edges only, like the maze walls.
    const yb = top - tw * 1.3, yt = top + e;
    archTrim.box(x0 - e, x1 + e, yb, yt, za - e, za + tw);
    archTrim.box(x0 - e, x1 + e, yb, yt, zb - tw, zb + e);
    archTrim.box(x0 - e, x0 + tw, yb, yt, za - e, zb + e);
    archTrim.box(x1 - tw, x1 + e, yb, yt, za - e, zb + e);
    const gate = new THREE.Mesh(new THREE.PlaneGeometry(1.1, ARCH_H - .04), portalMaterial(th.accent));
    gate.rotation.y = side * -Math.PI / 2; gate.position.set(side * (W / 2 + .02), (ARCH_H - .04) / 2, tunZ);
    const glow = new THREE.PointLight(th.accent, 2.4, 3.2, 1.6);
    glow.position.set(side * (W / 2 - .45), .6, tunZ);
    maze.add(gate, glow);
    portals.push({ gate, glow });
  }
  const archMesh = new THREE.Mesh(arch.geometry(), wallMat);
  archMesh.castShadow = archMesh.receiveShadow = true;
  maze.add(archMesh, new THREE.Mesh(archTrim.geometry(), edgeMat));
  scene.add(maze);
  renderer.shadowMap.needsUpdate = true;
  buildWorld(th);

  hemi.color.set('#ffe6c4').lerp(new THREE.Color(th.glow), classic ? 0 : .35);

  // Power pickups: spinning AKs with a pulsing glow.
  for (const p of powerUps.values()) scene.remove(p);
  powerUps.clear();
  for (const [k, v] of G.dots) if (v === 'power') {
    const [x, y] = k.split(',').map(Number);
    const grp = new THREE.Group();
    const ak = new THREE.Mesh(new THREE.PlaneGeometry(1.12, .33),
      pullDepth(new THREE.MeshBasicMaterial({ map: tex.ak, alphaTest: .4 }), .6));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb44f', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.set(1.9, 1.9, 1);
    grp.add(ak, halo);
    grp.userData = { ak, halo, x, y };
    grp.position.set(wx(x + .5), .55, wz(y + .5));
    scene.add(grp);
    powerUps.set(k, grp);
  }
  for (const s of splatPool) { s.visible = false; s.userData.life = 0; }
  for (const s of sparkPool) { s.visible = false; s.userData.life = 0; }
  for (const p of popups) scene.remove(p);
  popups.length = 0;
  builtLevel = G.levelId;
}

// ---------- effects ----------
export function spawnCapture(p) {
  const s = splatPool.reduce((a, b) => (a.userData.life <= b.userData.life ? a : b));
  s.userData.life = 7; s.visible = true;
  s.position.set(wx(p.x), .012 + Math.random() * .002, wz(p.y));
  s.rotation.z = Math.random() * Math.PI * 2;
  let n = 0;
  for (const sp of sparkPool) {
    if (sp.userData.life > 0) continue;
    const a = Math.random() * Math.PI * 2, v = (40 + Math.random() * 150) / 30;
    sp.userData.life = .35 + Math.random() * .3;
    sp.userData.v.set(Math.cos(a) * v, 2 + Math.random() * 4, Math.sin(a) * v);
    sp.position.set(wx(p.x), .6, wz(p.y));
    sp.visible = true;
    if (++n >= 18) break;
  }
}
const popupTex = new Map();
export function spawnPopup(n, x, y) {
  let t = popupTex.get(n);
  if (!t) {
    const c = document.createElement('canvas'); c.width = 160; c.height = 64;
    const k = c.getContext('2d');
    k.font = 'bold 40px monospace'; k.textAlign = 'center'; k.textBaseline = 'middle';
    k.lineWidth = 7; k.strokeStyle = '#1a0f06'; k.strokeText(n, 80, 32);
    k.fillStyle = '#fff0b6'; k.fillText(n, 80, 32);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; popupTex.set(n, t);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
  s.scale.set(1.5, .6, 1); s.position.set(wx(x), 1.5, wz(y)); s.userData.life = 1.2; s.renderOrder = 10;
  scene.add(s); popups.push(s);
}

// ---------- cameras ----------
export const CAMERAS = ['follow', 'arcade', 'chase'];
let camMode = 'follow';
try { camMode = CAMERAS.includes(localStorage.getItem('pacnut3d-camera')) ? localStorage.getItem('pacnut3d-camera') : 'follow'; } catch { }
export const cameraMode = () => camMode;
export function setCameraMode(m) { camMode = m; snap = true; try { localStorage.setItem('pacnut3d-camera', m); } catch { } }
let snap = true, chaseYaw = 0, lastPX = null;
const look = new THREE.Vector3(), desired = new THREE.Vector3(), desiredLook = new THREE.Vector3();

// Chase view steers relative to the peanut: up = forward, left/right = turn, down = reverse.
export function relative(d) {
  if (camMode !== 'chase' || !G.player) return d;
  const order = ['up', 'right', 'down', 'left'], i = order.indexOf(G.player.dir);
  return order[(i + { up: 0, right: 1, down: 2, left: 3 }[d]) % 4];
}

const cameraDistance = 1.09; // Extra room around the player in the two moving views.
function updateCamera(dt, px, pz) {
  if (lastPX !== null && Math.abs(px - lastPX) > W / 2) { portalPulse = 1; if (camMode === 'chase') { const jump = px - lastPX; camera.position.x += jump; look.x += jump; } }
  lastPX = px;
  const aspect = camera.aspect;
  if (camMode === 'arcade') {
    const fit = Math.max(1.36, 1.62 / aspect);
    desired.set(0, 31 * fit, 15.5 * fit); desiredLook.set(0, 0, 1.6);
  } else if (camMode === 'follow') {
    const fit = cameraDistance * Math.max(1, .95 / aspect);
    const tx = THREE.MathUtils.clamp(px, -W / 2 + 6.5, W / 2 - 6.5), tz = THREE.MathUtils.clamp(pz, -H / 2 + 5, H / 2 - 4);
    desired.set(tx, 13.2 * fit, tz + 7.8 * fit); desiredLook.set(tx, 0, tz - .3);
  } else {
    const target = yawFor(G.player.dir);
    let d = target - chaseYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    chaseYaw = snap ? target : chaseYaw + d * (1 - Math.exp(-dt * 7));
    const fx = Math.cos(chaseYaw), fz = -Math.sin(chaseYaw);
    const back = 4.4 * cameraDistance;
    desired.set(px - fx * back, 4.9 * cameraDistance, pz - fz * back);
    desiredLook.set(px + fx * 3.4, 0, pz + fz * 3.4);
  }
  const k = snap ? 1 : 1 - Math.exp(-dt * (camMode === 'chase' ? 9 : 5));
  camera.position.lerp(desired, k); look.lerp(desiredLook, k);
  camera.lookAt(look);
  snap = false;
}

// Pick the art frame from the movement direction as seen by the camera.
const camFwd = new THREE.Vector3();
function facing(d) {
  camera.getWorldDirection(camFwd);
  const fl = Math.hypot(camFwd.x, camFwd.z) || 1, fx = camFwd.x / fl, fz = camFwd.z / fl;
  const v = dirs[d], fwd = v.x * fx + v.y * fz, side = v.x * -fz + v.y * fx;
  return Math.abs(fwd) >= Math.abs(side) ? (fwd > 0 ? 'up' : 'down') : (side > 0 ? 'right' : 'left');
}

// ---------- per-frame ----------
const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
export function resize(w, h) {
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  snap = true;
}

export function render(dt) {
  clock += dt;
  if (builtLevel !== G.levelId) { buildMaze(); snap = true; }
  const th = G.theme, armed = G.weapon > 0, P = G.player, pp = pos(P), px = wx(pp.x), pz = wz(pp.y);
  updateCamera(dt, px, pz);

  const trimNow = G.mode === 'clearing' && Math.floor(clock * 7) % 2 ? '#fff1c6' : armed ? th.accent : trimColor(th);
  edgeMat.color.set(trimNow); edgeMat.emissive.set(trimNow);
  updateMotes(dt);
  if (lavaMat) lavaMat.uniforms.time.value = clock;
  portalPulse *= Math.exp(-dt * 5);
  for (const p of portals) {
    p.gate.material.uniforms.time.value = clock;
    p.gate.material.uniforms.pulse.value = portalPulse;
    p.glow.intensity = 2.4 + portalPulse * 5 + Math.sin(clock * 3) * .4;
  }

  // Burgers: camera-facing instances.
  let n = 0;
  for (const [k, v] of G.dots) {
    if (v !== 'can') continue;
    const c = k.indexOf(','), x = +k.slice(0, c), y = +k.slice(c + 1);
    v3.set(wx(x + .5), .42 + Math.sin(clock * 3 + x * .7 + y * .5) * .03, wz(y + .5));
    m4.compose(v3, camera.quaternion, one);
    burgers.setMatrixAt(n++, m4);
  }
  burgers.count = n;
  burgers.instanceMatrix.needsUpdate = true;

  for (const [k, grp] of powerUps) {
    if (!G.dots.has(k)) { grp.visible = false; continue; }
    const { ak, halo } = grp.userData;
    // Face the camera with a gentle sway: a full spin showed the flat cut-out edge-on as a thin line.
    ak.quaternion.copy(camera.quaternion);
    ak.rotateY(Math.sin(clock * 2.2 + grp.userData.x) * .5);
    ak.rotateZ(Math.sin(clock * 1.6 + grp.userData.y) * .12);
    grp.position.y = .6 + Math.sin(clock * 3) * .08;
    halo.material.opacity = .75 + Math.sin(clock * 6) * .2;
  }

  fruit.visible = !!G.fruit;
  if (G.fruit) {
    fruit.material.map = tex['fruit' + G.fruit.index];
    fruit.position.set(wx(G.fruit.x + .5), .6 + Math.sin(clock * 3) * .08, wz(G.fruit.y + .5));
  }

  // Peanut
  // Walk: a continuous waddle driven by distance travelled (hop, squash and stretch, side-to-side lean),
  // instead of flipping between the standing and squashed frames on a timer.
  const starting = G.readyTimer > 0 || G.mode === 'ready';
  const dying = G.mode === 'dying';
  let moved = Math.hypot(pp.x - walk.x, pp.y - walk.y);
  if (moved > 2) moved = 0; // tunnel wrap
  walk.x = pp.x; walk.y = pp.y;
  const walking = G.mode === 'playing' && dt > 0 && moved / dt > .5;
  walk.amp += ((walking ? 1 : 0) - walk.amp) * (1 - Math.exp(-dt * (walking ? 14 : 8)));
  walk.phase += moved * Math.PI * .72;
  const face = dying ? 'down' : facing(P.dir);
  // Turning: a quick card flip, swapping to the new facing art at the thinnest point.
  if (face !== walk.target) {
    if (walk.target && !dying) { walk.from = walk.flip > .5 ? walk.from : walk.shown || face; walk.flip = 1; }
    walk.target = face;
  }
  walk.flip = dying ? 0 : Math.max(0, walk.flip - dt / .17);
  walk.shown = walk.flip > .5 ? walk.from : walk.target;
  const flipScale = walk.flip > 0 ? Math.max(.1, Math.abs(walk.flip * 2 - 1)) : 1;
  const fade = portalFade(px);
  peanut.material.map = tex['peanut-' + walk.shown + '-0'];
  if (dying) {
    peanut.center.set(.5, .5);
    peanut.scale.set(1.05, 1.4, 1);
    peanut.position.set(px, .7, pz);
    peanut.material.rotation = (1.4 - G.deathTimer) * 8;
  } else {
    const a = walk.amp, hop = Math.abs(Math.sin(walk.phase)), c = Math.cos(walk.phase * 2);
    const breathe = Math.sin(clock * 3) * .015 * (1 - a);
    const sy = 1 - .055 * a * c + breathe, sx = (1 + .045 * a * c - breathe * .6) * flipScale * (.6 + .4 * fade);
    peanut.center.set(.5, 0);
    peanut.scale.set(1.05 * sx, 1.4 * sy * (.75 + .25 * fade), 1);
    peanut.position.set(px, hop * .085 * a, pz);
    peanut.material.rotation = Math.sin(walk.phase) * .085 * a;
    peanutShadow.scale.setScalar(1 - hop * .18 * a);
  }
  peanut.material.opacity = dying ? Math.max(0, G.deathTimer / 1.4) : fade;
  peanut.material.color.setScalar(starting ? 1.25 + Math.sin(clock * 6) * .08 : 1);
  peanut.visible = (G.mode !== 'over' || G.deathTimer > 0) && (dying || fade > .02);
  peanutShadow.visible = peanut.visible;
  peanutShadow.position.set(px, .015, pz + .05);
  peanutLight.position.set(px, .9, pz);
  peanutLight.intensity = starting ? 4.5 + Math.sin(clock * 6) : armed ? 4.2 : 3.4;
  camera.getWorldDirection(camFwd);
  peanutHalo.position.set(px + camFwd.x * .3, peanut.position.y + (dying ? 0 : .7), pz + camFwd.z * .3);
  peanutHalo.material.color.set(armed ? th.accent : '#ffb257');
  peanutHalo.material.opacity = (starting ? .38 + Math.sin(clock * 6) * .06 : .3) * peanut.material.opacity;
  peanutHalo.visible = peanut.visible;
  peanutLight.color.set(armed ? th.accent : '#ffc27a');

  // Follow the waddle at the waist, posed from the art actually drawn (walk.shown) so it
  // turns with the card flip and squeezes with it.
  gun.visible = armed && fade > .5 && !dying;
  const pose = POSE[walk.shown] || POSE.down;
  // The muzzle flash only while the drawn facing matches the way the shots go.
  const firing = gun.visible && G.flashTimer > 0 && walk.shown === face && walk.flip === 0;
  if (firing && !wasFiring) muzzle = 1;
  wasFiring = firing;
  muzzle *= Math.exp(-dt * 14);
  flash.visible = firing;
  flashLight.intensity = gun.visible ? 9 * muzzle : 0;
  if (gun.visible) {
    viewRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    viewUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const length = pose.len;
    const x = pose.side * peanut.scale.x, y = (.46 - .045 * pose.dy) * peanut.scale.y;
    const tilt = peanut.material.rotation;
    gun.position.copy(peanut.position)
      .addScaledVector(viewRight, x * Math.cos(tilt) - y * Math.sin(tilt))
      .addScaledVector(viewUp, x * Math.sin(tilt) + y * Math.cos(tilt));
    gun.quaternion.copy(camera.quaternion);
    gun.rotateZ(pose.ang);
    // Squeeze the rifle's on-screen width with the card flip.
    const squeeze = flipScale;
    if (pose.dy === 0) gun.scale.set(length * pose.sx * squeeze, length * pose.sy, 1);
    else gun.scale.set(length * pose.sx, length * pose.sy * squeeze, 1);
    const tip = length * (1 - receiver) * (pose.dy === 0 ? squeeze : 1);
    flash.position.copy(gun.position).addScaledVector(viewRight, pose.dx * tip).addScaledVector(viewUp, pose.dy * tip);
    flash.material.rotation = Math.atan2(pose.dy, pose.dx);
    flash.scale.set(.66 * muzzle, .49 * muzzle, 1);
    flashLight.position.copy(flash.position);
  }

  // Ghosts
  G.ghosts.forEach((g, i) => {
    const view = ghostViews[i], q = pos(g), gx = wx(q.x), gz = wz(q.y), mat = view.s.material;
    const eyes = g.state === 'eyes';
    if (eyes) { mat.map = tex.eyes; view.s.scale.set(.73, .46, 1); }
    else if (g.frightened) { mat.map = G.power < 1.5 && Math.floor(G.clock * 10) % 2 ? tex.whiteGhost : tex.ghost4; view.s.scale.set(1, 1.07, 1); }
    else { mat.map = tex['character-ghost' + { 0: 0, 2: 1, 1: 2, 3: 3, 4: 4 }[g.id]]; view.s.scale.set(g.id === 0 ? 1.2 : 1.07, 1.13, 1); }
    const hover = Math.sin(clock * 4 + i * 1.3) * .06;
    const gf = portalFade(gx);
    view.s.scale.multiplyScalar(.6 + .4 * gf);
    mat.opacity = gf;
    view.s.visible = gf > .02;
    view.s.position.set(gx, (eyes ? .5 : .66) + hover, gz);
    view.shadow.position.set(gx, .015, gz + .05);
    view.shadow.visible = !eyes && view.s.visible;
    view.light.position.set(gx, .9, gz);
    view.light.color.set(g.frightened ? '#4a6bff' : g.color);
    view.light.intensity = eyes ? 0 : 2.2;
  });

  // Keep the tracer in the barrel's lane, including on downward shots.
  bulletPool.forEach((b, i) => {
    const bl = G.bullets[i];
    b.visible = !!bl;
    if (!bl) return;
    aimAlong(bl.dir);
    b.position.set(wx(bl.x), 0, wz(bl.y))
      .addScaledVector(viewRight, POSE.up.side * 1.05 * Math.abs(aim.y))
      .addScaledVector(viewUp, .64);
    b.material.rotation = Math.atan2(aim.y, aim.x);
    // Let the trail grow out of the muzzle instead of drawing through Peanut.
    const length = bl.dir === P.dir
      ? Math.min(1, v3.subVectors(b.position, flash.position).dot(viewRight) * aim.x + v3.dot(viewUp) * aim.y)
      : 1;
    b.visible = length > 0;
    if (b.visible) b.scale.set(.89 * length, .19, 1);
  });

  // Splats, sparks, popups
  for (const s of splatPool) {
    if (s.userData.life <= 0) continue;
    if (G.mode !== 'paused') s.userData.life -= dt;
    s.visible = s.userData.life > 0;
    s.material.opacity = Math.min(.8, s.userData.life / 2);
  }
  for (const s of sparkPool) {
    const u = s.userData;
    if (u.life <= 0) continue;
    u.life -= dt;
    u.v.x *= .96; u.v.z *= .96; u.v.y -= 18 * dt;
    s.position.addScaledVector(u.v, dt);
    if (s.position.y < .05) { s.position.y = .05; u.v.set(0, 0, 0); }
    s.material.opacity = Math.min(1, u.life * 3);
    s.visible = u.life > 0;
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    const s = popups[i];
    s.userData.life -= dt;
    s.position.y += dt * .6;
    s.material.opacity = Math.min(1, s.userData.life * 2);
    if (s.userData.life <= 0) { scene.remove(s); s.material.dispose(); popups.splice(i, 1); }
  }

  renderer.render(scene, camera);
}
