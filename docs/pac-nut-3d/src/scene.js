// 3D presentation of the Pac Nut rules: textured maze, billboarded art, lights, effects and cameras.
import * as THREE from '../vendor/three.module.js';
import { G, W, H, dirs, pos } from './rules.js';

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

// Two planes crossed along the facing direction: reads as a side view and a top view.
function crossed(map, w, h, opts = {}) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false, ...opts });
  const geo = new THREE.PlaneGeometry(w, h);
  const side = new THREE.Mesh(geo, mat), top = new THREE.Mesh(geo, mat);
  top.rotation.x = -Math.PI / 2;
  group.add(side, top);
  group.material = mat;
  return group;
}
const yawFor = d => { const v = dirs[d]; return Math.atan2(-v.y, v.x); };

// ---------- scene state ----------
let maze, floorMat, wallMat, edgeMat, glowMat, doorMat, hemi, sun;
let burgers, powerUps = new Map(), fruit, peanut, peanutShadow, peanutLight, gun, flash, flashLight;
const ghostViews = [], bulletPool = [], splatPool = [], sparkPool = [], popups = [];
let builtLevel = -1, shadowTex, glowTex;

export function init(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#100b08');
  scene.fog = new THREE.Fog('#100b08', 34, 80);
  camera = new THREE.PerspectiveCamera(42, 1, .1, 200);
  camera.position.set(0, 34, 18);

  ART.forEach(load);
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

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: '#0c0806', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -.02;
  scene.add(ground);

  // Pickups
  burgers = new THREE.InstancedMesh(new THREE.PlaneGeometry(.75, .69), new THREE.MeshBasicMaterial({ map: tex.burger, alphaTest: .5 }), W * H);
  burgers.frustumCulled = false;
  scene.add(burgers);
  fruit = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.fruit0, alphaTest: .4 }));
  fruit.scale.set(.97, .97, 1);
  scene.add(fruit);

  // Player
  peanut = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex['peanut-down-0'], alphaTest: .35 }));
  peanut.scale.set(1.05, 1.4, 1);
  peanutShadow = blob(.9);
  peanutLight = new THREE.PointLight('#ffd08a', 6, 7, 1.6);
  gun = crossed(tex.ak, 1.2, .35, { transparent: false, alphaTest: .4, depthWrite: true });
  flash = crossed(tex.flash, .9, .67, { blending: THREE.AdditiveBlending });
  flashLight = new THREE.PointLight('#ffb347', 0, 6, 1.5);
  scene.add(peanut, peanutLight, gun, flash, flashLight);

  // Ghosts
  for (let id = 0; id < 5; id++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: .4 }));
    const light = new THREE.PointLight('#ffffff', 2.2, 3.5, 1.6);
    const shadow = blob(.85);
    scene.add(s, light);
    ghostViews.push({ s, light, shadow });
  }

  for (let i = 0; i < 24; i++) { const b = crossed(tex.bullet, 1.07, .27, { blending: THREE.AdditiveBlending }); b.visible = false; scene.add(b); bulletPool.push(b); }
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

function blob(size) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size * .6), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = .015;
  scene.add(m);
  return m;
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
  const walls = new Builder(), edges = new Builder(), glow = new Builder();
  const e = .045, g = .11;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (G.map[y][x] !== '#') continue;
    const left = !isWall(x - 1, y), right = !isWall(x + 1, y), top = !isWall(x, y - 1), bottom = !isWall(x, y + 1);
    const x0 = wx(x) + (left ? INSET : 0), x1 = wx(x + 1) - (right ? INSET : 0), z0 = wz(y) + (top ? INSET : 0), z1 = wz(y + 1) - (bottom ? INSET : 0);
    walls.box(x0, x1, 0, WALL_H, z0, z1, classic ? 1 : 1 / 3);
    const edge = (b, w, h) => {
      if (top) b.box(x0 - w, x1 + w, WALL_H - h, WALL_H + h * .4, z0 - w, z0 + w);
      if (bottom) b.box(x0 - w, x1 + w, WALL_H - h, WALL_H + h * .4, z1 - w, z1 + w);
      if (left) b.box(x0 - w, x0 + w, WALL_H - h, WALL_H + h * .4, z0 - w, z1 + w);
      if (right) b.box(x1 - w, x1 + w, WALL_H - h, WALL_H + h * .4, z0 - w, z1 + w);
    };
    edge(edges, e, e);
    edge(glow, g, g * .6);
  }
  wallMat = new THREE.MeshStandardMaterial({
    map: themedTexture(classic ? 'wall' : th.id + '-wall'),
    color: new THREE.Color(classic ? '#8a7a6c' : '#c4c0cc'), roughness: .85,
  });
  const wallMesh = new THREE.Mesh(walls.geometry(), wallMat);
  wallMesh.castShadow = wallMesh.receiveShadow = true;
  edgeMat = new THREE.MeshBasicMaterial({ color: th.edge });
  glowMat = new THREE.MeshBasicMaterial({ color: th.glow, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false });
  maze.add(wallMesh, new THREE.Mesh(edges.geometry(), edgeMat), new THREE.Mesh(glow.geometry(), glowMat));

  // Ghost-house door
  doorMat = new THREE.MeshBasicMaterial({ color: th.accent, transparent: true, opacity: .85 });
  const door = new Builder();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (G.map[y][x] === '=') door.box(wx(x), wx(x + 1), 0, .5, wz(y) + .44, wz(y) + .56, 1, true);
  maze.add(new THREE.Mesh(door.geometry(), doorMat));

  // Tunnel mouths fade into the dark.
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 1), new THREE.MeshBasicMaterial({ color: '#100b08', transparent: true, opacity: .9, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(side * (W / 2 + 1.5), .02, wz(14) + .5);
    maze.add(m);
  }
  scene.add(maze);

  hemi.color.set('#ffe6c4').lerp(new THREE.Color(th.glow), classic ? 0 : .35);

  // Power pickups: spinning AKs with a pulsing glow.
  for (const p of powerUps.values()) scene.remove(p);
  powerUps.clear();
  for (const [k, v] of G.dots) if (v === 'power') {
    const [x, y] = k.split(',').map(Number);
    const grp = new THREE.Group();
    const ak = crossed(tex.ak, 1.3, .38, { transparent: false, alphaTest: .4, depthWrite: true });
    ak.children[1].visible = false;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb44f', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.set(1.6, 1.6, 1);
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

function updateCamera(dt, px, pz) {
  if (lastPX !== null && Math.abs(px - lastPX) > W / 2) { const jump = px - lastPX; camera.position.x += jump; look.x += jump; }
  lastPX = px;
  const aspect = camera.aspect;
  if (camMode === 'arcade') {
    const fit = Math.max(1, 1.18 / aspect);
    desired.set(0, 31 * fit, 15.5 * fit); desiredLook.set(0, 0, 1.2);
  } else if (camMode === 'follow') {
    const fit = Math.max(1, .95 / aspect);
    const tx = THREE.MathUtils.clamp(px, -W / 2 + 5.5, W / 2 - 5.5), tz = THREE.MathUtils.clamp(pz, -H / 2 + 4.5, H / 2 - 3.5);
    desired.set(tx, 11.5 * fit, tz + 6.8 * fit); desiredLook.set(tx, 0, tz - .3);
  } else {
    const target = yawFor(G.player.dir);
    let d = target - chaseYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    chaseYaw = snap ? target : chaseYaw + d * (1 - Math.exp(-dt * 7));
    const fx = Math.cos(chaseYaw), fz = -Math.sin(chaseYaw);
    desired.set(px - fx * 3.9, 4.4, pz - fz * 3.9); desiredLook.set(px + fx * 3.2, 0, pz + fz * 3.2);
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

  edgeMat.color.set(armed ? th.accent : th.edge);
  glowMat.color.set(armed ? th.accent : th.glow);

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
    ak.rotation.y = clock * 2.2;
    grp.position.y = .6 + Math.sin(clock * 3) * .08;
    halo.material.opacity = .45 + Math.sin(clock * 6) * .2;
  }

  fruit.visible = !!G.fruit;
  if (G.fruit) {
    fruit.material.map = tex['fruit' + G.fruit.index];
    fruit.position.set(wx(G.fruit.x + .5), .6 + Math.sin(clock * 3) * .08, wz(G.fruit.y + .5));
  }

  // Peanut
  const moving = G.mode === 'playing' && G.readyTimer <= 0 && G.freeze <= 0 && P.progress > 0;
  const frame = moving ? Math.floor(G.roundTime * 9) % 2 : 0;
  const starting = G.readyTimer > 0 || G.mode === 'ready';
  const dying = G.mode === 'dying';
  peanut.material.map = tex['peanut-' + (dying ? 'down' : facing(P.dir)) + '-' + (dying ? 0 : frame)];
  const bob = moving && frame ? .05 : 0;
  peanut.position.set(px, .7 + bob, pz);
  peanut.material.rotation = dying ? (1.4 - G.deathTimer) * 8 : 0;
  peanut.material.opacity = dying ? Math.max(0, G.deathTimer / 1.4) : 1;
  peanut.material.color.setScalar(starting ? 1.25 + Math.sin(clock * 6) * .08 : 1);
  peanut.visible = G.mode !== 'over' || G.deathTimer > 0;
  peanutShadow.position.set(px, .015, pz + .05);
  peanutLight.position.set(px, 1.4, pz + .3);
  peanutLight.intensity = starting ? 9 + Math.sin(clock * 6) * 2 : armed ? 8 : 5;
  peanutLight.color.set(armed ? th.accent : '#ffd08a');

  // Held AK and muzzle flash
  const v = dirs[P.dir], yaw = yawFor(P.dir);
  gun.visible = armed;
  if (armed) { gun.position.set(px + v.x * .4, .55, pz + v.y * .4); gun.rotation.y = yaw; }
  flash.visible = armed && G.flashTimer > 0;
  if (flash.visible) { flash.position.set(px + v.x * 1.07, .55, pz + v.y * 1.07); flash.rotation.y = yaw; }
  flashLight.position.set(px + v.x * 1.1, .8, pz + v.y * 1.1);
  flashLight.intensity = flash.visible ? 14 : 0;

  // Ghosts
  G.ghosts.forEach((g, i) => {
    const view = ghostViews[i], q = pos(g), gx = wx(q.x), gz = wz(q.y), mat = view.s.material;
    const eyes = g.state === 'eyes';
    if (eyes) { mat.map = tex.eyes; view.s.scale.set(.73, .46, 1); }
    else if (g.frightened) { mat.map = G.power < 1.5 && Math.floor(G.clock * 10) % 2 ? tex.whiteGhost : tex.ghost4; view.s.scale.set(1, 1.07, 1); }
    else { mat.map = tex['character-ghost' + { 0: 0, 2: 1, 1: 2, 3: 3, 4: 4 }[g.id]]; view.s.scale.set(g.id === 0 ? 1.2 : 1.07, 1.13, 1); }
    const hover = Math.sin(clock * 4 + i * 1.3) * .06;
    view.s.position.set(gx, (eyes ? .5 : .66) + hover, gz);
    view.shadow.position.set(gx, .015, gz + .05);
    view.shadow.visible = !eyes;
    view.light.position.set(gx, .9, gz);
    view.light.color.set(g.frightened ? '#4a6bff' : g.color);
    view.light.intensity = eyes ? 0 : 2.2;
  });

  // Bullets
  bulletPool.forEach((b, i) => {
    const bl = G.bullets[i];
    b.visible = !!bl;
    if (bl) { b.position.set(wx(bl.x), .55, wz(bl.y)); b.rotation.y = yawFor(bl.dir); }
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
