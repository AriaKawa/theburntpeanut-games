// 3D presentation of the Bungerman rules: the 2D tile art on real blocks, painted billboards, lit bombs and flames.
import * as THREE from '../vendor/three.module.js?v=20261210a';
import { COLS, ROWS, CAST, FLAME_DURATION } from './engine.js?v=20261210a';
import { CHARACTER_ATLASES } from '../assets/character-atlases.js?v=20261210a';
import { T, metal, floor, brick, reinforcedCrate } from './tiles.js?v=20261210a';

const wx = x => x - (COLS - 1) / 2, wz = y => y - (ROWS - 1) / 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2, BASE_DROP = 1.5;

let renderer, scene, camera, clock = 0, game = null, shake = 0;
let hemi, sun;
const loader = new THREE.TextureLoader();

// ---------- textures ----------
function loadTex(name, pixel = false) {
  const t = loader.load('assets/' + name + '.webp');
  t.colorSpace = THREE.SRGBColorSpace;
  if (pixel) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  else t.anisotropy = 8;
  return t;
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
// The 2D painters draw a 30 px tile; paint them four times larger for the blocks.
const S = 4;
const paintTile = (draw, base) => canvasTex(T * S, T * S, c => {
  if (base) { c.fillStyle = base; c.fillRect(0, 0, T * S, T * S); }
  c.scale(S, S); draw(c);
});

let glowTex, fireTex, smokeTex, shadowTex, scorchTex, hatchTex, sparkTex;
const ICONS = {};

// ---------- themes ----------
const WORLD = {
  garden: {
    zenith: '#2b78b4', horizon: '#bfe6d2', ground: '#4f8a3e', hemiSky: '#fff6e2', hemiGround: '#3c6a32', hemiI: 1.55, sun: '#fff1d6', sunI: 2.3,
    motes: '#f8ffa8', moteRise: .15, stars: 0, slab: ['#a4b5b0', '#334d5b', '#78908e'], accent: '#f05732', steelBase: '#123b31',
  },
  foundry: {
    zenith: '#170806', horizon: '#8a3c16', ground: '#2e2724', hemiSky: '#ffdcb6', hemiGround: '#40200e', hemiI: 1.3, sun: '#ffc48a', sunI: 2.1,
    motes: '#ff9a3a', moteRise: 1.3, stars: 0, slab: ['#ac825f', '#3e3635', '#88745f'], accent: '#eda445', steelBase: '#17191c',
  },
  neon: {
    zenith: '#05031a', horizon: '#3c1868', ground: '#0d0a22', hemiSky: '#e2d8ff', hemiGround: '#20134a', hemiI: 1.3, sun: '#d6dcff', sunI: 1.8,
    motes: '#5ef2ff', moteRise: .45, stars: 900, slab: ['#66809c', '#242d4c', '#486481'], accent: '#67d1eb', steelBase: '#101221',
  },
};

let seed = 11;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------- renderer ----------
let baseRatio = 1, ratio = 1, slowTime = 0;
export function adapt(dt, active) {
  if (!active || dt > .1) { slowTime = 0; return; }
  if (dt > 1 / 48) slowTime += dt; else slowTime = Math.max(0, slowTime - dt * .5);
  const lowest = Math.max(.6, baseRatio * .5);
  if (slowTime > .6 && ratio > lowest + .01) { ratio = Math.max(lowest, ratio - .2); renderer.setPixelRatio(ratio); slowTime = 0; }
}

const pools = { fire: [], glow: [], smoke: [], spark: [], debris: [], scorch: [], ring: [], flash: [] };
const views = { actors: [], bombs: [], rockets: [], pickups: [], warnings: [] };
const popups = [];
let planeGeo, debrisGeo, holderOfMarker, marker;

export function init(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  ratio = baseRatio = Math.min(devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // blocks are the only shadow casters: redrawn when the grid changes
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, .1, 400);
  camera.position.set(0, 16, 12);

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
  for (const k of ['range', 'rpg', 'speed']) ICONS[k] = loadTex(k + '-pixel', true);
  planeGeo = new THREE.PlaneGeometry(1, 1);
  debrisGeo = new THREE.BoxGeometry(.16, .12, .16);

  hemi = new THREE.HemisphereLight('#fff6e2', '#3c6a32', 1.4);
  sun = new THREE.DirectionalLight('#fff1d6', 2.2);
  sun.position.set(-7, 16, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
  sun.shadow.bias = -.0006;
  sun.shadow.normalBias = .02;
  scene.add(hemi, sun);

  // Explosion light pool: a fixed number of lights so shaders never recompile mid-match.
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight('#ff9a3a', 0, 6, 1.6);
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
    s.visible = false; s.userData = { life: 0, v: new THREE.Vector3() }; scene.add(s); pools.smoke.push(s);
  }
  for (let i = 0; i < 160; i++) {
    const s = new THREE.Sprite(additive(sparkTex));
    s.visible = false; s.userData = { life: 0, v: new THREE.Vector3() }; scene.add(s); pools.spark.push(s);
  }
  for (let i = 0; i < 90; i++) {
    const m = new THREE.Mesh(debrisGeo, new THREE.MeshLambertMaterial({ color: '#b07a45' }));
    m.visible = false; m.userData = { life: 0, v: new THREE.Vector3(), spin: new THREE.Vector3() }; scene.add(m); pools.debris.push(m);
  }
  for (let i = 0; i < 70; i++) {
    const m = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.life = 0; scene.add(m); pools.scorch.push(m);
  }
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(.7, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffd38a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.life = 0; scene.add(m); pools.ring.push(m);
  }
  for (let i = 0; i < 6; i++) views.actors.push(new ActorView());

  // Player marker: a gold chevron bobbing over the peanut you control.
  marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(64, 64, (c, s) => {
    c.fillStyle = '#ffcf4a'; c.strokeStyle = '#3a1d08'; c.lineWidth = 6; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(10, 14); c.lineTo(54, 14); c.lineTo(32, 50); c.closePath(); c.stroke(); c.fill();
  }), depthTest: false, transparent: true }));
  marker.scale.set(.34, .34, 1); marker.renderOrder = 9;
  scene.add(marker);
}

// ---------- board ----------
let board, world, floorMesh, mats = {}, cells = [], builtGrid = null, builtTheme = '', motes, moteData, lamps = [];
const geoSteel = new THREE.BoxGeometry(.995, .8, .995).translate(0, .4, 0);
const geoCrate = new THREE.BoxGeometry(.88, .7, .88).translate(0, .35, 0);

function kindOf(v, x, y) {
  if (v === 1) return x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1 ? 'edge' : 'steel';
  if (v === 2) return 'crate' + ((x * 7 + y * 3) % 3);
  if (v === 3) return 'rein';
  if (v === 4) return 'cracked';
  return null;
}

function themeMaterials(theme) {
  const w = WORLD[theme], out = {};
  const steel = edge => new THREE.MeshStandardMaterial({ map: paintTile(c => metal(c, 0, 0, edge, theme), w.steelBase), roughness: .5, metalness: .35 });
  out.steel = steel(false); out.edge = steel(true);
  for (let i = 0; i < 3; i++) out['crate' + i] = new THREE.MeshStandardMaterial({ map: paintTile(c => brick(c, 0, 0, i * 5 + 1), '#3a261d'), roughness: .9 });
  out.rein = new THREE.MeshStandardMaterial({ map: paintTile(c => reinforcedCrate(c, 0, 0, false), '#302922'), roughness: .75, metalness: .1 });
  out.cracked = new THREE.MeshStandardMaterial({ map: paintTile(c => reinforcedCrate(c, 0, 0, true), '#302922'), roughness: .85, metalness: .05 });
  out.ghost = new THREE.MeshStandardMaterial({ map: out.steel.map, roughness: .5, metalness: .35, emissive: '#ff5a1e', emissiveIntensity: .35 });
  return out;
}

function disposeGroup(g) {
  if (!g) return;
  scene.remove(g);
  g.traverse(o => {
    if (o.geometry && o.geometry !== geoSteel && o.geometry !== geoCrate && o.geometry !== planeGeo) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) if (!Object.values(mats).includes(m)) { m.map?.dispose(); m.dispose(); }
  });
}

function buildBoard() {
  disposeGroup(board);
  for (const m of Object.values(mats)) { m.map?.dispose(); m.dispose(); }
  const theme = game.mapId;
  mats = themeMaterials(theme);
  board = new THREE.Group();

  // Floor: the 2D floor painter, cell by cell, as one texture.
  const ftex = canvasTex(COLS * T * S, ROWS * T * S, c => {
    c.scale(S, S);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) floor(c, x * T, y * T, x, y, theme);
  });
  floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS), new THREE.MeshStandardMaterial({ map: ftex, roughness: .92 }));
  floorMesh.rotation.x = -Math.PI / 2; floorMesh.receiveShadow = true;
  board.add(floorMesh);

  cells = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  builtGrid = game.grid;
  syncCells(false);
  scene.add(board);
  if (builtTheme !== theme) buildWorld(theme);
  builtTheme = theme;
  renderer.shadowMap.needsUpdate = true;
}

function syncCells(animate = true) {
  let changed = false;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const k = kindOf(game.grid[y][x], x, y), cur = cells[y][x];
    if ((cur?.userData.kind ?? null) === k) continue;
    if (cur) board.remove(cur);
    cells[y][x] = null;
    changed = true;
    if (!k) continue;
    const steelish = k === 'steel' || k === 'edge';
    const m = new THREE.Mesh(steelish ? geoSteel : geoCrate, mats[k]);
    m.position.set(wx(x), 0, wz(y));
    if (!steelish) m.rotation.y = (((x * 37 + y * 17) % 9) - 4) * .012;
    m.castShadow = m.receiveShadow = true;
    m.userData.kind = k;
    // Closing steel lands with a short bounce; damaged crates jolt.
    if (animate && steelish) m.userData.land = .22;
    if (animate && k === 'cracked') m.userData.jolt = .25;
    board.add(m);
    cells[y][x] = m;
  }
  if (changed) renderer.shadowMap.needsUpdate = true;
}

function animateCells(dt) {
  for (const row of cells) for (const m of row) {
    if (!m) continue;
    const u = m.userData;
    if (u.land > 0) { u.land = Math.max(0, u.land - dt); const p = u.land / .22; m.scale.set(1 + p * .12, 1 - p * .2, 1 + p * .12); }
    if (u.jolt > 0) { u.jolt = Math.max(0, u.jolt - dt); const p = u.jolt / .25; m.position.y = Math.sin(p * Math.PI) * .08; m.rotation.z = Math.sin(p * 20) * .05 * p; }
  }
}

// ---------- world around the board ----------
function skyDome(w) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zenith: { value: new THREE.Color(w.zenith) }, horizon: { value: new THREE.Color(w.horizon) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 zenith; uniform vec3 horizon; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.5 + .06, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, zenith, pow(h, .65)), 1.0);\n#include <colorspace_fragment>\n}',
  });
  return new THREE.Mesh(new THREE.SphereGeometry(170, 32, 16), mat);
}

function groundTexture(theme) {
  if (theme === 'garden') return canvasTex(256, 256, (c, s) => {
    c.fillStyle = '#5d9a46'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) { const g = 90 + Math.random() * 90; c.fillStyle = `rgba(${g * .45 | 0},${g | 0},${g * .35 | 0},.5)`; c.fillRect(Math.random() * s, Math.random() * s, 2, 5); }
    for (let i = 0; i < 40; i++) { c.fillStyle = ['#ffe36b', '#ffffff', '#ff8fb0'][i % 3]; c.fillRect(Math.random() * s, Math.random() * s, 3, 3); }
  }, [30, 30]);
  if (theme === 'foundry') return canvasTex(256, 256, (c, s) => {
    c.fillStyle = '#3b3330'; c.fillRect(0, 0, s, s);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const g = c.createLinearGradient(0, y * 64, 0, y * 64 + 64); g.addColorStop(0, '#5a4c44'); g.addColorStop(1, '#2f2827');
      c.fillStyle = g; c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      c.fillStyle = '#c2a17b'; for (const [dx, dy] of [[6, 6], [56, 6], [6, 56], [56, 56]]) c.fillRect(x * 64 + dx, y * 64 + dy, 3, 3);
    }
  }, [36, 36]);
  return canvasTex(256, 256, (c, s) => {
    c.fillStyle = '#0d0a22'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#7a3fd8'; c.lineWidth = 3; c.shadowColor = '#b06cff'; c.shadowBlur = 8;
    c.strokeRect(0, 0, s, s);
    c.strokeStyle = '#2fd2e8'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(s / 2, 0); c.lineTo(s / 2, s); c.moveTo(0, s / 2); c.lineTo(s, s / 2); c.stroke();
  }, [40, 40]);
}

function slab(w, theme) {
  const g = new THREE.Group(), m = .55, sw = COLS + m * 2, sd = ROWS + m * 2;
  const side = canvasTex(256, 96, (c, W, H) => {
    const gr = c.createLinearGradient(0, 0, 0, H); w.slab.forEach((col, i) => gr.addColorStop(i / (w.slab.length - 1), col));
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 24) { c.fillStyle = '#d2b338'; c.fillRect(x, 0, 12, 12); c.fillStyle = '#243338'; c.fillRect(x + 12, 0, 12, 12); }
    c.fillStyle = '#00000055'; c.fillRect(0, 12, W, 3);
    for (let x = 12; x < W; x += 64) { c.fillStyle = '#1a2328'; c.fillRect(x, 36, 40, 34); c.fillStyle = '#ffffff22'; c.fillRect(x + 2, 38, 36, 2); }
  }, [6, 1]);
  const top = canvasTex(64, 64, (c, s) => {
    c.fillStyle = '#d2b338'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#243338'; c.lineWidth = 11;
    for (let o = -s; o < s * 2; o += 32) { c.beginPath(); c.moveTo(o, s); c.lineTo(o + s, 0); c.stroke(); }
  }, [sw * 1.5, sd * 1.5]);
  const sideMat = new THREE.MeshStandardMaterial({ map: side, roughness: .6, metalness: .3 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(sw, BASE_DROP, sd).translate(0, -BASE_DROP / 2 - .002, 0),
    [sideMat, sideMat, new THREE.MeshStandardMaterial({ map: top, roughness: .7 }), sideMat, sideMat, sideMat]);
  box.receiveShadow = true;
  g.add(box);
  // Status lamps along the rim, like the 2D cabinet's blinking rail lights.
  lamps = [];
  const lampGeo = new THREE.BoxGeometry(.32, .1, .12);
  const ring = [];
  for (let x = -5; x <= 5; x += 2.5) { ring.push([x, -sd / 2, 0]); ring.push([x, sd / 2, 0]); }
  for (let z = -3.75; z <= 3.75; z += 2.5) { ring.push([-sw / 2, z, Math.PI / 2]); ring.push([sw / 2, z, Math.PI / 2]); }
  for (const [x, z, r] of ring) {
    const lm = new THREE.MeshStandardMaterial({ color: '#222', emissive: w.accent, emissiveIntensity: 1 });
    const l = new THREE.Mesh(lampGeo, lm); l.position.set(x, -.32, z); l.rotation.y = r;
    l.userData.phase = rand() * 6; lamps.push(l); g.add(l);
  }
  return g;
}

function prop(theme) {
  const g = new THREE.Group();
  if (theme === 'garden') {
    if (rand() < .55) {
      const h = 1.4 + rand() * 1.6;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.12, .18, h * .45, 6), new THREE.MeshLambertMaterial({ color: '#6b4a2c' }));
      trunk.position.y = h * .22; g.add(trunk);
      const leaf = new THREE.MeshLambertMaterial({ color: ['#3f8f3a', '#4ea544', '#2f7a3a'][rand() * 3 | 0], flatShading: true });
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(.9 - i * .22, h * .45, 7), leaf);
        c.position.y = h * (.42 + i * .2); g.add(c);
      }
    } else {
      const leaf = new THREE.MeshLambertMaterial({ color: ['#4ea544', '#5cb84c', '#3a8a3c'][rand() * 3 | 0], flatShading: true });
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(.45 + rand() * .3, 0), leaf);
        b.position.set((rand() - .5) * .9, .3, (rand() - .5) * .9); g.add(b);
      }
      if (rand() < .6) {
        const fl = new THREE.Mesh(new THREE.SphereGeometry(.09, 6, 4), new THREE.MeshBasicMaterial({ color: ['#ffe36b', '#ff8fb0', '#ffffff'][rand() * 3 | 0] }));
        fl.position.set(0, .78, 0); g.add(fl);
      }
    }
  } else if (theme === 'foundry') {
    if (rand() < .5) {
      const h = 2.5 + rand() * 4;
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(.32, .45, h, 10), new THREE.MeshStandardMaterial({ color: '#5a3a2c', roughness: .9 }));
      stack.position.y = h / 2; g.add(stack);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(.34, .07, 6, 14), new THREE.MeshStandardMaterial({ color: '#331a10', emissive: '#ff6a1a', emissiveIntensity: 1.6 }));
      rim.rotation.x = Math.PI / 2; rim.position.y = h; g.add(rim);
      for (const b of [.3, .6]) { const band = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .1, 10), new THREE.MeshStandardMaterial({ color: '#b2723d', metalness: .6, roughness: .4 })); band.position.y = h * b; g.add(band); }
    } else {
      const w = 1.2 + rand(), h = .9 + rand() * .8;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), new THREE.MeshStandardMaterial({ color: '#4a3b34', roughness: .8, metalness: .2 }));
      box.position.y = h / 2; g.add(box);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w * .6, h * .35), new THREE.MeshBasicMaterial({ color: '#ff8a2a' }));
      win.position.set(0, h * .45, .501); g.add(win);
    }
  } else {
    const h = 1.5 + rand() * 6, w = .8 + rand() * .9, hue = rand() < .5 ? '#2fe0ff' : '#ff4fd8';
    const winTex = canvasTex(64, 128, (c, W, H) => {
      c.fillStyle = '#100c26'; c.fillRect(0, 0, W, H);
      for (let y = 4; y < H; y += 10) for (let x = 4; x < W; x += 12) if (Math.random() < .45) { c.fillStyle = Math.random() < .5 ? hue : '#fff2b0'; c.globalAlpha = .4 + Math.random() * .6; c.fillRect(x, y, 7, 5); }
      c.globalAlpha = 1;
    }, [1, Math.max(1, h / 3)]);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({ color: '#1a1638', emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: .8, roughness: .4, metalness: .5 }));
    tower.position.y = h / 2; g.add(tower);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + .06, .08, w + .06), new THREE.MeshBasicMaterial({ color: hue }));
    cap.position.y = h; g.add(cap);
  }
  return g;
}

function buildWorld(theme) {
  disposeGroup(world);
  world = new THREE.Group();
  const w = WORLD[theme];
  seed = { garden: 11, foundry: 29, neon: 53 }[theme];
  scene.background = new THREE.Color(w.horizon);
  scene.fog = new THREE.Fog(w.horizon, 45, 150);
  hemi.color.set(w.hemiSky); hemi.groundColor.set(w.hemiGround); hemi.intensity = w.hemiI;
  sun.color.set(w.sun); sun.intensity = w.sunI;
  world.add(skyDome(w));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), new THREE.MeshLambertMaterial({ map: groundTexture(theme), color: theme === 'neon' ? '#ffffff' : '#ffffff' }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -BASE_DROP; ground.receiveShadow = true;
  world.add(ground, slab(w, theme));

  // Props: a near band hugging the slab and a far ring to the horizon.
  const hw = COLS / 2 + 1.6, hh = ROWS / 2 + 1.6, per = 2 * (hw + hh);
  const spots = [];
  for (let i = 0; i < 34; i++) {
    let t = ((i + rand() * .6) / 34) * per * 2, x, z;
    const out = 1 + rand() * 6;
    if (t < 2 * hw) { x = -hw + t; z = -hh - out; }
    else if ((t -= 2 * hw) < 2 * hh) { x = hw + out; z = -hh + t; }
    else if ((t -= 2 * hh) < 2 * hw) { x = hw - t; z = hh + out + 1.5; }
    else { t -= 2 * hw; x = -hw - out; z = hh - t; }
    spots.push([x, z, .7 + rand() * .5]);
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU + rand() * .2, d = 22 + rand() * 30;
    spots.push([Math.cos(a) * d * 1.15, Math.sin(a) * d, 1.2 + rand() * 1.6]);
  }
  for (const [x, z, s] of spots) {
    const p = prop(theme);
    p.position.set(x, -BASE_DROP, z); p.scale.setScalar(s); p.rotation.y = rand() * TAU;
    world.add(p);
  }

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
  // Rim lamps chase around the board; in overtime they flash red together.
  const alarm = game?.overtime;
  for (const l of lamps) {
    if (alarm) { l.material.emissive.set('#ff3a1a'); l.material.emissiveIntensity = Math.sin(clock * 10) > 0 ? 2.2 : .15; }
    else { l.material.emissive.set(WORLD[builtTheme].accent); l.material.emissiveIntensity = Math.sin(clock * 2 + l.userData.phase) > .75 ? 2.4 : .6; }
  }
}

// ---------- actors: the 2D painted sheets on camera-facing cards ----------
const TAU2 = TAU;
const loopIndex = (phase, count) => Math.floor(((phase % TAU2 + TAU2) % TAU2) / TAU2 * count) % count;
const pingPong = (time, count, rate) => { const n = Math.floor(Math.max(0, time) * rate) % (count * 2 - 2); return n < count ? n : count * 2 - 2 - n; };
// Same frame choice as the 2D characters.js spriteFrame (rows: walk down 0-1, side 2-3, up 4-5, plant 6, idle 8-9).
function spriteFrame(action, dir, time, walk, actionTime) {
  let row = 8, column = 0;
  if (action === 'plant') { row = 6; column = [0, 1, 2, 1, 0][Math.min(4, Math.floor(clamp(actionTime / .34) * 5))]; }
  else if (action === 'victory') { row = 6; column = 5; }
  else if (action === 'walk') { const i = loopIndex(walk, 12); row = (dir === 'up' ? 4 : dir === 'left' || dir === 'right' ? 2 : 0) + Math.floor(i / 6); column = i % 6; }
  else if (dir === 'up') { row = 9; column = 3 + pingPong(time, 3, 2); }
  else if (dir === 'left' || dir === 'right') { row = 9; column = pingPong(time, 3, 2); }
  else { row = 8; column = Math.floor(Math.max(0, time) * 3) % 6; }
  return { row, column, flip: dir === 'left' };
}

const atlases = {};
const atlasTex = id => atlases[id] ??= loadTex(CHARACTER_ATLASES[id].file.replace(/\.webp$/, ''));
export const atlasImage = id => atlasTex(id).image;

class ActorView {
  constructor() {
    this.holder = new THREE.Group();
    this.pivot = new THREE.Group();
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: .3, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(planeGeo, this.mat);
    this.pivot.add(this.mesh); this.holder.add(this.pivot);
    this.tex = {};
    this.shadow = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.3, .38, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.boost = new THREE.Mesh(new THREE.RingGeometry(.42, .5, 48), new THREE.MeshBasicMaterial({ color: '#8cffaa', transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide }));
    this.boost.rotation.x = -Math.PI / 2;
    scene.add(this.holder, this.shadow, this.ring, this.boost);
    this.hide();
  }
  hide() { this.holder.visible = this.shadow.visible = this.ring.visible = this.boost.visible = false; }
  frame(char, f, height, flip) {
    const A = CHARACTER_ATLASES[char];
    const t = this.tex[char] ??= atlasTex(char).clone();
    if (this.mat.map !== t) { this.mat.map = t; this.mat.needsUpdate = true; }
    t.repeat.set(f.w / A.width, f.h / A.height);
    t.offset.set(f.sx / A.width, 1 - (f.sy + f.h) / A.height);
    const s = height / (f.referenceHeight || A.referenceHeight), k = flip ? -1 : 1;
    this.mesh.scale.set(f.w * s * k, f.h * s, 1);
    this.mesh.position.set(-(f.anchorX - f.w / 2) * s * k, -(f.h / 2 - f.anchorY) * s, 0);
  }
}

const anim = new WeakMap();
function stateFor(e) {
  let st = anim.get(e);
  if (!st) anim.set(e, st = { x: e.rx, y: e.ry, walk: 0, moving: 0, plant: 0, hit: 0, death: 0 });
  return st;
}

// Pick the art direction from the grid direction as seen by the camera (matters for the orbiting title view).
const camFwd = new THREE.Vector3();
const DV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
function facing(d) {
  camera.getWorldDirection(camFwd);
  const fl = Math.hypot(camFwd.x, camFwd.z) || 1, fx = camFwd.x / fl, fz = camFwd.z / fl;
  const v = DV[d] ?? DV.down, fwd = v[0] * fx + v[1] * fz, side = v[0] * -fz + v[1] * fx;
  return Math.abs(fwd) >= Math.abs(side) ? (fwd > 0 ? 'up' : 'down') : (side > 0 ? 'right' : 'left');
}

function updateActors(dt, stretch, live) {
  const actors = [game.player, ...game.bots];
  views.actors.forEach((v, i) => {
    const e = actors[i];
    if (!e) { v.hide(); return; }
    const st = stateFor(e);
    if (live) {
      const d = Math.hypot(e.rx - st.x, e.ry - st.y);
      st.walk += d * TAU * .32;
      const travelling = d > .001 || Math.hypot(e.x - e.rx, e.y - e.ry) > .02;
      st.moving += ((travelling ? 1 : 0) - st.moving) * Math.min(1, dt * 24);
      st.x = e.rx; st.y = e.ry;
      st.plant = Math.max(0, st.plant - dt);
      st.hit = Math.max(0, st.hit - dt);
      if (!e.alive) st.death += dt;
    }
    if (!e.alive && st.death > .8) { v.hide(); return; }
    const x = wx(e.rx), z = wz(e.ry), dir = facing(e.dir || 'down');
    const action = !e.alive ? 'death' : game.status === 'won' || (game.status === 'roundWon' && e === game.player) ? 'victory' : st.plant > 0 ? 'plant' : st.moving > .5 ? 'walk' : 'idle';
    const sel = spriteFrame(action === 'death' || action === 'hit' ? 'idle' : action, dir, clock, st.walk, .34 - st.plant);
    const A = CHARACTER_ATLASES[e.character], f = A.frames[sel.row * 6 + sel.column];
    const height = e.character === 'hutch' ? 1.47 : 1.4;
    v.frame(e.character, f, height, sel.flip);
    v.holder.visible = v.shadow.visible = true;
    v.holder.position.set(x, 0, z);
    v.holder.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z);
    v.holder.scale.set(1, stretch, 1);
    // Pivot poses: hop when walking, a recoil when hit, a topple when knocked out, a victory bounce.
    let bob = 0, rot = 0, squash = 1, alpha = 1;
    if (action === 'walk') bob = Math.abs(Math.sin(st.walk * .5)) * .04;
    if (st.hit > 0) { const kick = st.hit / .42; rot = -.2 * kick; bob += .16 * Math.sin(kick * Math.PI); }
    if (action === 'death') { const t = clamp(st.death / .75); rot = t * 1.5; squash = 1 - t * .65; alpha = 1 - t; }
    if (action === 'victory') { bob = Math.max(0, Math.sin(clock * 7)) * .18; rot = Math.sin(clock * 5) * .06; }
    if (e.inv > 0 && e.alive) alpha *= .65 + .35 * Math.abs(Math.sin(clock * 6));
    v.pivot.position.y = bob; v.pivot.rotation.z = rot; v.pivot.scale.y = squash;
    v.mat.opacity = alpha;
    v.mat.color.setScalar(st.hit > 0 ? 1 + st.hit * 2 : 1);
    v.shadow.position.set(x, .012, z + .04); v.shadow.scale.set(.85 - bob * .8, .5, 1);
    v.shadow.material.opacity = alpha;
    v.ring.visible = e.alive;
    v.ring.position.set(x, .015, z);
    v.ring.material.color.set(e === game.player ? '#ffcf4a' : CAST[e.character]?.color ?? '#fff');
    v.boost.visible = e.alive && e.speedBoost > 0;
    if (v.boost.visible) {
      v.boost.position.set(x, .018, z);
      v.boost.geometry.setDrawRange(0, Math.ceil(clamp(e.speedBoost / 10) * 48) * 6);
    }
  });
  const P = game.player;
  marker.visible = P.alive && game.status !== 'ready';
  marker.position.set(wx(P.rx), 1.45 * stretch + .25 + Math.sin(clock * 5) * .06, wz(P.ry));
}

// ---------- bombs, rockets, pickups, flames, closing walls ----------
const bombGeo = new THREE.SphereGeometry(.3, 24, 16), fuseGeo = new THREE.CylinderGeometry(.035, .035, .2, 6);
function makeBomb() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(bombGeo, new THREE.MeshStandardMaterial({ color: '#1e2636', roughness: .28, metalness: .55, emissive: '#ff2a10', emissiveIntensity: 0 }));
  body.castShadow = false; body.position.y = .3;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .07, 10), new THREE.MeshStandardMaterial({ color: '#8d97a3', metalness: .8, roughness: .3 }));
  cap.position.y = .6;
  const fuse = new THREE.Mesh(fuseGeo, new THREE.MeshStandardMaterial({ color: '#d6a455', roughness: .9 }));
  fuse.position.set(.04, .69, 0); fuse.rotation.z = -.5;
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: '#ffb347', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  spark.position.set(.1, .8, 0);
  const shadow = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .013; shadow.scale.set(.75, .75, 1);
  g.add(body, cap, fuse, spark);
  g.userData = { body, spark, shadow };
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
  g.add(body, nose, fins, flame);
  g.userData = { flame, trail: 0 };
  scene.add(g);
  return g;
}
function makePickup() {
  const g = new THREE.Group();
  const icon = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ transparent: true, alphaTest: .4, side: THREE.DoubleSide }));
  icon.scale.set(.62, .62, 1);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(1.2, 1.2, 1);
  const pad = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pad.rotation.x = -Math.PI / 2; pad.scale.set(1, 1, 1);
  g.add(icon, halo);
  g.userData = { icon, halo, pad };
  scene.add(g, pad);
  return g;
}
const PICKUP_COLOR = { range: '#5aa8ff', rpg: '#ffad42', speed: '#7dff8a' };
function makeWarning() {
  const decal = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: hatchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  decal.rotation.x = -Math.PI / 2;
  const ghost = new THREE.Mesh(geoSteel, mats.ghost);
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
  if (v.isObject3D) { v.visible = false; v.userData.shadow && (v.userData.shadow.visible = false); v.userData.pad && (v.userData.pad.visible = false); }
  else { v.decal.visible = false; v.ghost.visible = false; }
}
const stores = { bombs: { map: new Map(), free: [] }, rockets: { map: new Map(), free: [] }, pickups: { map: new Map(), free: [] }, warnings: { map: new Map(), free: [] } };

function updateBombs(dt) {
  for (const [b, g] of syncPool(game.bombs, stores.bombs, makeBomb)) {
    const { body, spark, shadow } = g.userData;
    const fuse = Math.max(0, b.fuse), max = b.maxFuse ?? 2.45, age = max - fuse, u = clamp(1 - fuse / max);
    const pulse = Math.pow((1 + Math.sin(clock * (8 + u * 22))) / 2, 3) * (.055 + u * .12);
    const bounce = Math.sin(clamp(age / .27) * Math.PI) * .14;
    const land = Math.sin(clamp(age / .36) * TAU) * Math.exp(-age * 10) * .2;
    g.visible = shadow.visible = true;
    g.position.set(wx(b.x), bounce, wz(b.y));
    g.scale.set(1 + pulse + land, 1 + pulse - land, 1 + pulse + land);
    body.material.emissiveIntensity = Math.pow((1 + Math.sin(clock * (6 + u * 26))) / 2, 2) * u * 1.4;
    spark.scale.setScalar(.32 * (1 + Math.sin(clock * 35) * .35));
    shadow.position.set(wx(b.x), .013, wz(b.y));
    if (Math.random() < dt * 22) emitSpark(wx(b.x) + .1, .8 + bounce, wz(b.y), .9, '#ffcf68', .35);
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
  for (const [p, g] of syncPool(game.pickups, stores.pickups, makePickup)) {
    const { icon, halo, pad } = g.userData, col = PICKUP_COLOR[p.type] ?? '#fff';
    if (icon.material.map !== ICONS[p.type]) { icon.material.map = ICONS[p.type]; icon.material.needsUpdate = true; }
    g.visible = pad.visible = true;
    g.position.set(wx(p.x), .5 + Math.sin(clock * 3 + p.x) * .08, wz(p.y));
    icon.rotation.y = clock * 2.2;
    halo.material.color.set(col); halo.material.opacity = .45 + Math.sin(clock * 6) * .15;
    pad.material.color.set(col); pad.material.opacity = .5;
    pad.position.set(wx(p.x), .014, wz(p.y));
  }
}

function updateWarnings() {
  for (const [w, v] of syncPool(game.wallWarnings ?? [], stores.warnings, makeWarning, o => o.x + ',' + o.y)) {
    const p = clamp(1 - w.delay / (w.maxDelay ?? 1.5));
    v.decal.visible = true;
    v.decal.position.set(wx(w.x), .016, wz(w.y));
    v.decal.material.opacity = .45 + p * .35 + Math.sin(clock * 14) * .15;
    // The steel drops in over the last fifth of the warning and slams onto the floor as the ring closes.
    const fall = clamp((p - .8) / .2);
    v.ghost.visible = fall > 0;
    v.ghost.material = mats.ghost;
    v.ghost.position.set(wx(w.x), 5 * (1 - fall * fall), wz(w.y));
  }
}

function updateFlames() {
  const map = new Map();
  for (const f of game.flames) { const k = f.x + ',' + f.y; if (!map.has(k) || map.get(k).life < f.life) map.set(k, f); }
  let n = 0, g = 0;
  const put = (x, y, z, size, op, tint) => {
    const s = pools.fire[n++]; if (!s) return;
    s.visible = true; s.position.set(x, y, z); s.scale.set(size, size, 1);
    s.material.opacity = op; s.material.rotation = (n * 1.7 + clock * 3) % TAU; s.material.color.set(tint);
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
    m.scale.setScalar(.3 + t * u.size); m.material.opacity = (1 - t) * .9; m.visible = u.life > 0;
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
  k.font = 'bold 38px monospace'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.lineWidth = 8; k.strokeStyle = '#1a0f06'; k.strokeText(text, 128, 32);
  k.fillStyle = color; k.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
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
      const l = take(pools.flash); l.userData.life = l.userData.max = .45; l.userData.power = ev.kind === 'rpg' ? 30 : 45;
      l.position.set(x, 1.2, z); l.color.set('#ff9a3a');
      const r = take(pools.ring); r.userData.life = r.userData.max = .45; r.userData.size = ev.kind === 'rpg' ? 1.8 : 1.4 + (ev.cells?.length ?? 4) * .12;
      r.position.set(x, .05, z); r.visible = true;
      for (const c of ev.cells ?? []) {
        const cx = wx(c.x), cz = wz(c.y);
        emitSmoke(cx, .5, cz, .7, 1 + Math.random() * .5, '#6e6660', 1.1);
        for (let i = 0; i < 3; i++) emitSpark(cx, .4, cz, 3.2, i % 2 ? '#fffac0' : '#ffae36', .6);
        const sc = take(pools.scorch); sc.userData.life = 7 + Math.random() * 2;
        sc.position.set(cx, .011 + Math.random() * .002, cz); sc.rotation.z = Math.random() * TAU; sc.scale.setScalar(.9 + Math.random() * .3); sc.visible = true;
      }
      shake = Math.max(shake, ev.kind === 'rpg' ? .14 : .22);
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
      shake = Math.max(shake, .3);
      break;
    case 'drop':
      for (let i = 0; i < 4; i++) emitSmoke(x + (Math.random() - .5) * .4, .08, z + (Math.random() - .5) * .4, .28, .45, '#c8c0b0', .3);
      if (ev.owner) stateFor(ev.owner).plant = .34;
      break;
    case 'rpgFire':
      for (let i = 0; i < 5; i++) emitSmoke(x, .55, z, .35, .6, '#d9d3c4', .5);
      for (let i = 0; i < 5; i++) emitSpark(x, .55, z, 2.4, '#ffcf68', .3);
      break;
    case 'hit': {
      const e = ev.player ? game.player : game.bots.find(b => b.x === ev.x && b.y === ev.y);
      if (e) stateFor(e).hit = .42;
      for (let i = 0; i < 12; i++) emitSpark(x, .7, z, 2.6, '#ff665e', .5);
      if (ev.player) shake = Math.max(shake, .35);
      break;
    }
    case 'death':
      for (let i = 0; i < 6; i++) emitSmoke(x, .5, z, .5, .8, '#d8913d', .7);
      if (!ev.player) popup('KO', ev.x, ev.y, '#ffe18c');
      break;
    case 'pickup': {
      const col = PICKUP_COLOR[ev.pickupType] ?? '#fff';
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
export function setCameraMode(m) { camMode = m; snap = true; try { localStorage.setItem('bungerman3d-camera', m); } catch { } }
let snap = true;
const look = new THREE.Vector3(), desired = new THREE.Vector3(), desiredLook = new THREE.Vector3();

function updateCamera(dt, attract) {
  const aspect = camera.aspect, P = game.player, px = wx(P.rx), pz = wz(P.ry);
  let rate = 5;
  if (attract) {
    const a = clock * .1, fit = Math.max(1, 1.25 / aspect);
    desired.set(Math.sin(a) * 15.5 * fit, 10.5 * fit, Math.cos(a) * 15.5 * fit); desiredLook.set(0, -.4, 0); rate = 2;
  } else if (camMode === 'arcade') {
    const fit = Math.max(1, 1.42 / aspect);
    desired.set(0, 15.2 * fit, 9.6 * fit); desiredLook.set(0, 0, .55);
  } else if (camMode === 'follow') {
    const fit = Math.max(1, 1.05 / aspect);
    const tx = THREE.MathUtils.clamp(px, -2.6, 2.6), tz = THREE.MathUtils.clamp(pz, -2.2, 2.4);
    desired.set(tx, 10 * fit, tz + 5.9 * fit); desiredLook.set(tx, 0, tz - .2);
  } else {
    const fit = Math.max(1, .9 / aspect);
    desired.set(px * .8, 6.2 * fit, pz + 7.6 * fit); desiredLook.set(px * .9, .2, pz - 1.6); rate = 4;
  }
  const k = snap ? 1 : 1 - Math.exp(-dt * rate);
  camera.position.lerp(desired, k); look.lerp(desiredLook, k);
  camera.lookAt(look);
  if (shake > 0) {
    camera.position.x += (Math.random() - .5) * shake; camera.position.y += (Math.random() - .5) * shake * .6;
    shake = Math.max(0, shake - dt * 1.4);
  }
  snap = false;
}

// ---------- per-frame ----------
export function setGame(g) { game = g; snap = true; }
export function resize(w, h) {
  renderer.setSize(w, h, false);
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
  camera.getWorldDirection(camFwd);
  const cosPitch = Math.sqrt(Math.max(0, 1 - camFwd.y * camFwd.y));
  const stretch = 1 + (1 / Math.max(cosPitch, .5) - 1) * .8;
  updateWorld(dt);
  updateActors(dt, stretch, live);
  updateBombs(dt);
  updateRockets(dt);
  updatePickups();
  updateWarnings();
  updateFlames();
  updateParticles(dt);
  renderer.render(scene, camera);
}
