// Jointed 3D models of the four characters, built from rounded primitives to match their painted
// sprite sheets (assets/*-atlas.webp), plus the procedural poses that animate them.
import * as THREE from 'three';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// ---------- shared geometry and textures ----------
const geoCache = new Map();
const G = (key, make) => { let g = geoCache.get(key); if (!g) geoCache.set(key, g = make()); return g; };
const ball = () => G('ball', () => new THREE.SphereGeometry(1, 32, 22));
// A limb that hangs down from its joint: total length len, radius r.
const limbGeo = (r, len) => G(`limb${r},${len}`, () => new THREE.CapsuleGeometry(r, Math.max(.001, len - 2 * r), 8, 16).translate(0, -len / 2 + r * .3, 0));
const capGeo = (r, len) => G(`cap${r},${len}`, () => new THREE.CapsuleGeometry(r, Math.max(.001, len - 2 * r), 6, 12));
const shellGeo = (thetaStart, thetaLen, phiStart = 0, phiLen = TAU) => G(`sh${thetaStart},${thetaLen},${phiStart},${phiLen}`, () => new THREE.SphereGeometry(1, 36, 20, phiStart, phiLen, thetaStart, thetaLen));

const texCache = {};
function canvasTexture(key, w, h, draw, rep = [1, 1]) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...rep);
  t.anisotropy = 4;
  return texCache[key] = t;
}
function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// Peanut shell: warm tan with rows of soft dimples and a few roasted flecks.
const shellTex = () => canvasTexture('shell', 256, 256, (c, s) => {
  const r = seeded(7);
  c.fillStyle = '#eda640'; c.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${r() > .5 ? '255,214,140' : '170,96,30'},${.03 + r() * .05})`; c.fillRect(r() * s, r() * s, 2 + r() * 6, 2 + r() * 6); }
  for (let y = 8; y < s; y += 18) for (let x = (y / 18 % 2) * 11; x < s; x += 22) {
    const g = c.createRadialGradient(x, y, 0, x, y, 9);
    g.addColorStop(0, 'rgba(160,84,20,.2)'); g.addColorStop(1, 'rgba(160,84,20,0)');
    c.fillStyle = g; c.beginPath(); c.ellipse(x + (r() - .5) * 4, y + (r() - .5) * 4, 9, 7, 0, 0, TAU); c.fill();
  }
  c.strokeStyle = 'rgba(160,90,30,.18)'; c.lineWidth = 2;
  for (let x = 0; x < s; x += 22) { c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 6, s * .3, x - 6, s * .7, x, s); c.stroke(); }
}, [3, 2]);
// Denim: blue twill with faint fades.
const denimTex = () => canvasTexture('denim', 128, 128, (c, s) => {
  const r = seeded(3);
  c.fillStyle = '#3f63a0'; c.fillRect(0, 0, s, s);
  c.lineWidth = 1;
  for (let i = -s; i < s * 2; i += 3) { c.strokeStyle = `rgba(${r() > .5 ? '120,150,200' : '30,45,80'},.35)`; c.beginPath(); c.moveTo(i, 0); c.lineTo(i + s, s); c.stroke(); }
  for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(160,185,225,.08)'; c.fillRect(r() * s, r() * s, 20, 3); }
}, [2, 2]);
// Sleeve tattoos on Hutch's forearms: dark ink swirls over skin.
const tattooTex = () => canvasTexture('tattoo', 256, 256, (c, s) => {
  const r = seeded(11);
  c.fillStyle = '#e2a07c'; c.fillRect(0, 0, s, s);
  c.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    c.strokeStyle = `rgba(${30 + r() * 30},${40 + r() * 30},${70 + r() * 30},${.55 + r() * .3})`;
    c.lineWidth = 3 + r() * 7;
    const x = r() * s, y = r() * s;
    c.beginPath(); c.moveTo(x, y);
    c.bezierCurveTo(x + (r() - .5) * 120, y + (r() - .5) * 120, x + (r() - .5) * 120, y + (r() - .5) * 120, x + (r() - .5) * 90, y + (r() - .5) * 90);
    c.stroke();
  }
  for (let i = 0; i < 8; i++) { c.fillStyle = 'rgba(40,50,80,.6)'; c.beginPath(); c.arc(r() * s, r() * s, 6 + r() * 12, 0, TAU); c.fill(); }
}, [1, 1]);
// Hair and beard strands.
const strandTex = (key, base, light, dark) => canvasTexture(key, 128, 128, (c, s) => {
  const r = seeded(5);
  c.fillStyle = base; c.fillRect(0, 0, s, s);
  for (let i = 0; i < 260; i++) {
    c.strokeStyle = r() > .5 ? light : dark; c.lineWidth = 1 + r() * 1.5;
    const x = r() * s, y = r() * s;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - .5) * 6, y + 10 + r() * 14); c.stroke();
  }
}, [2, 2]);

// ---------- building blocks ----------
class Kit {
  constructor() { this.mats = []; }
  mat(color, o = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: o.r ?? .62, metalness: o.m ?? 0, map: o.map ?? null, side: o.side ?? THREE.FrontSide });
    if (o.bump) { m.bumpMap = o.bump; m.bumpScale = o.bumpScale ?? 1; }
    m.userData.glow = new THREE.Color(o.glow ?? '#000');
    m.emissive.copy(m.userData.glow);
    this.mats.push(m);
    return m;
  }
}
function part(parent, geo, mat, pos = [0, 0, 0], scl = [1, 1, 1], rot = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scl); m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const ellipsoid = (parent, mat, pos, scl, rot) => part(parent, ball(), mat, pos, scl, rot);
function joint(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

// A point on a head of radius R centred at the origin, given yaw (around y, 0 = front) and pitch (up).
function onHead(R, yaw, pitch, lift = 0) {
  const r = R + lift;
  return [Math.sin(yaw) * Math.cos(pitch) * r, Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r];
}
// A cartoon eye on the head surface: white, iris, pupil and a catchlight.
function eye(head, k, R, yaw, pitch, o) {
  const g = joint(head, ...onHead(R, yaw, pitch, -.012));
  g.rotation.set(-pitch, yaw, 0);
  const [w, h] = o.size;
  ellipsoid(g, o.white ?? k.mat('#fbfbf6', { r: .25 }), [0, 0, 0], [w, h, w * .55]);
  if (o.iris) ellipsoid(g, k.mat(o.iris, { r: .3 }), [o.look ?? 0, -h * .08, w * .42], [w * .62, h * .66, w * .3]);
  ellipsoid(g, k.mat('#141018', { r: .2 }), [o.look ?? 0, -h * .1, w * (o.iris ? .62 : .45)], [w * .36, h * .4, w * .2]);
  const shine = new THREE.Mesh(ball(), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  shine.position.set(w * .22 + (o.look ?? 0), h * .22, w * .72); shine.scale.setScalar(w * .16);
  g.add(shine);
  return g;
}
function smile(head, mat, R, pitch, width, depth = .012, arc = Math.PI * .8) {
  const g = joint(head, ...onHead(R, 0, pitch, -.004));
  g.rotation.x = -pitch;
  const m = part(g, G(`smile${width},${depth},${arc}`, () => new THREE.TorusGeometry(width, depth, 8, 24, arc)), mat, [0, width * .55, 0], [1, .8, 1], [0, 0, Math.PI + (Math.PI - arc) / 2]);
  m.castShadow = false;
  return g;
}
// Sneaker on an ankle joint, toe toward +z. The sole bottom sits at y = -h.
function sneaker(ankle, k, o) {
  const s = o.size ?? 1, h = .085 * s;
  const foot = joint(ankle, 0, 0, 0);
  const upper = k.mat(o.upper, { r: .45 }), sole = k.mat(o.sole ?? '#f4f4f0', { r: .5 });
  ellipsoid(foot, upper, [0, -h * .45, .035 * s], [.072 * s, .06 * s, .115 * s]);
  ellipsoid(foot, sole, [0, -h * .82, .04 * s], [.08 * s, .028 * s, .135 * s]);
  ellipsoid(foot, o.toe ? k.mat(o.toe, { r: .45 }) : sole, [0, -h * .62, .12 * s], [.062 * s, .042 * s, .055 * s]);
  if (o.stripe) ellipsoid(foot, k.mat(o.stripe, { r: .4 }), [0, -h * .45, .03 * s], [.075 * s, .025 * s, .08 * s], [0, 0, .2]);
  ellipsoid(foot, k.mat(o.lace ?? '#ffffff', { r: .6 }), [0, -h * .1, .07 * s], [.035 * s, .018 * s, .05 * s], [.5, 0, 0]);
  return foot;
}

// The shared skeleton: root (feet on y=0, faces +z) → body (bob) → hips + torso → head, arms, legs.
function skeleton(o) {
  const root = new THREE.Group(), body = joint(root), hips = joint(body, 0, o.hipY, 0), torso = joint(hips);
  const rig = { root, body, hips, torso, arms: [], legs: [], extra: {}, ...o };
  for (const side of [1, -1]) {
    // side 1 = the character's left (+x when facing +z).
    const hip = joint(hips, side * o.legX, 0, 0), knee = joint(hip, 0, -o.thigh, 0), ankle = joint(knee, 0, -o.shin, 0);
    rig.legs.push({ hip, knee, ankle, side });
    const shoulder = joint(torso, side * o.shoulder[0], o.shoulder[1], o.shoulder[2] ?? 0), elbow = joint(shoulder, 0, -o.upper, 0), wrist = joint(elbow, 0, -o.fore, 0);
    rig.arms.push({ shoulder, elbow, wrist, side });
  }
  rig.neck = joint(torso, 0, o.neckY, 0);
  return rig;
}
function limbs(rig, k, o) {
  for (const L of rig.legs) {
    part(L.hip, limbGeo(o.legR, rig.thigh + o.legR * .5), o.thighMat);
    part(L.knee, limbGeo(o.legR * .92, rig.shin + o.legR * .4), o.shinMat ?? o.thighMat);
    sneaker(L.ankle, k, o.shoe);
  }
  for (const A of rig.arms) {
    part(A.shoulder, limbGeo(o.armR, rig.upper + o.armR * .5), o.upperMat);
    part(A.elbow, limbGeo(o.armR * .92, rig.fore + o.armR * .3), o.foreMat ?? o.upperMat);
    o.hand(A.wrist, A.side);
  }
}

// ---------- the cast ----------
function peanut() {
  const k = new Kit();
  const rig = skeleton({ hipY: .36, legX: .09, thigh: .14, shin: .135, shoulder: [.235, .43, .02], upper: .16, fore: .15, neckY: .58, height: 1.4, armRest: .42, lookUp: .06 });
  const shell = k.mat('#ffffff', { map: shellTex(), bump: shellTex(), bumpScale: .8, r: .6 });
  // Two-lobed shell from a lathe: the bigger lobe below, the head lobe above, a soft waist between.
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const y = -.01 + i / 40 * 1.0;
    const a = Math.sqrt(Math.max(0, .31 * .31 - (y - .3) ** 2)), b = Math.sqrt(Math.max(0, .27 * .27 - (y - .72) ** 2));
    pts.push(new THREE.Vector2(Math.max(.0001, (a ** 4 + b ** 4) ** .25), y));
  }
  pts[0].x = pts[40].x = .0001;
  const shellMesh = part(rig.torso, G('peanutShell', () => new THREE.LatheGeometry(pts, 40)), shell, [0, -.08, 0], [1, .92, .94]);
  const headY = -.08 + .72 * .92 - .58; // head lobe centre relative to the neck
  const head = joint(rig.neck, 0, headY, 0);
  rig.head = head;
  const R = .255;
  eye(head, k, R, -.31, .06, { size: [.082, .102], iris: '#6b3a16' });
  eye(head, k, R, .31, .06, { size: [.082, .102], iris: '#6b3a16' });
  smile(head, k.mat('#6a1f10', { r: .5 }), R, -.2, .065, .013);
  ellipsoid(head, k.mat('#ffb08a', { r: .8 }), [-.15, -.06, .19], [.035, .022, .01], [0, -.6, 0]).castShadow = false;
  ellipsoid(head, k.mat('#ffb08a', { r: .8 }), [.15, -.06, .19], [.035, .022, .01], [0, .6, 0]).castShadow = false;
  // Propeller beanie: red / yellow / blue panels, a blue peak, a spinning yellow propeller.
  const cap = joint(head, 0, .085, -.01);
  cap.rotation.x = -.3;
  const panel = ['#e0302a', '#f6c21c', '#2a5fd8', '#e0302a', '#f6c21c', '#2a5fd8'];
  panel.forEach((c, i) => part(cap, shellGeo(0, Math.PI * .5, i * TAU / 6 + Math.PI / 6, TAU / 6), k.mat(c, { r: .5 }), [0, 0, 0], [R * 1.07, R * 1.0, R * 1.07]));
  part(cap, G('peak', () => new THREE.CylinderGeometry(1, 1, 1, 28, 1, false, -Math.PI / 2, Math.PI)), k.mat('#2453c4', { r: .5 }), [0, -.005, .13], [.2, .03, .21], [.02, 0, 0]);
  ellipsoid(cap, k.mat('#2a5fd8', { r: .4 }), [0, R + .005, 0], [.03, .02, .03]);
  part(cap, capGeo(.011, .07), k.mat('#c9c9c9', { m: .6, r: .3 }), [0, R + .04, 0]);
  const prop = joint(cap, 0, R + .075, 0);
  for (const s of [-1, 1]) ellipsoid(prop, k.mat('#f7c51e', { r: .4 }), [s * .075, 0, 0], [.08, .009, .026], [s * .25, 0, 0]);
  rig.extra.prop = prop;
  // Thin brown limbs, big white gloves, blue sneakers.
  const limb = k.mat('#6a3b1a', { r: .7 });
  const glove = k.mat('#fbfbf7', { r: .45 });
  limbs(rig, k, {
    legR: .026, armR: .023, thighMat: limb, upperMat: limb,
    shoe: { upper: '#2a5fd8', toe: '#f4f4f0', size: 1.15 },
    hand: (w, side) => {
      ellipsoid(w, glove, [0, -.045, .005], [.068, .074, .062]);
      ellipsoid(w, glove, [-side * .05, -.025, .03], [.028, .036, .028], [0, 0, -side * .5]);
      part(w, G('cuff', () => new THREE.TorusGeometry(.045, .016, 8, 18)), glove, [0, .0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    },
  });
  return finish(rig, k);
}

function hutch() {
  const k = new Kit();
  const rig = skeleton({ hipY: .5, legX: .135, thigh: .2, shin: .19, shoulder: [.31, .45, 0], upper: .19, fore: .17, neckY: .6, height: 1.47, armRest: .28 });
  const shirt = k.mat('#1d1e22', { r: .85 }), skin = k.mat('#e8a882', { r: .6 }), jeans = k.mat('#ffffff', { map: denimTex(), r: .8 });
  // Jeans seat and a round belly under a black tee.
  ellipsoid(rig.hips, jeans, [0, .02, 0], [.255, .13, .2]);
  ellipsoid(rig.torso, shirt, [0, .2, .02], [.33, .29, .28]);
  ellipsoid(rig.torso, shirt, [0, .41, -.01], [.32, .19, .24]);
  ellipsoid(rig.torso, shirt, [0, .16, .1], [.28, .22, .22]);
  ellipsoid(rig.torso, skin, [0, .58, .01], [.11, .06, .1]);
  const head = joint(rig.neck, 0, .2, .02);
  rig.head = head;
  const R = .235;
  ellipsoid(head, skin, [0, 0, 0], [R, R * 1.06, R * .98]);
  for (const s of [-1, 1]) ellipsoid(head, skin, [s * R * .98, -.01, -.01], [.03, .05, .035]);
  ellipsoid(head, skin, [0, -.005, R * 1.08], [.042, .036, .04]);
  // Full brown beard and moustache.
  const beard = k.mat('#ffffff', { map: strandTex('beardBrown', '#6b3b20', '#8a5130', '#4a2512'), r: .9, side: THREE.DoubleSide });
  part(head, shellGeo(Math.PI * .55, Math.PI * .42, -Math.PI * .08, Math.PI * 1.16), beard, [0, .02, .01], [R * 1.07, R * 1.12, R * 1.15]);
  ellipsoid(head, beard, [0, -.09, .14], [.13, .1, .09]);
  ellipsoid(head, beard, [0, -.045, R * 1.12], [.075, .024, .03]);
  ellipsoid(head, k.mat('#5a1a14', { r: .5 }), [0, -.08, R * 1.14], [.032, .01, .01]).castShadow = false;
  for (const s of [-1, 1]) {
    eye(head, k, R, s * .3, .12, { size: [.032, .028], white: k.mat('#f4efe8') });
    part(head, capGeo(.012, .07), beard, [s * .07, .058, R * .94], [1, 1, 1], [0, 0, Math.PI / 2 + s * .12]);
  }
  part(head, shellGeo(Math.PI * .3, Math.PI * .32, Math.PI * 1.08, Math.PI * .84), k.mat('#ffffff', { map: strandTex('hairDark', '#2b1a10', '#3d2718', '#160c06'), r: .9, side: THREE.DoubleSide }), [0, 0, -.005], [R * 1.04, R * 1.06, R * 1.04]);
  // Backwards black cap.
  const cap = joint(head, 0, .05, -.015);
  cap.rotation.x = -.14;
  const black = k.mat('#18181b', { r: .6 });
  part(cap, shellGeo(0, Math.PI * .44), black, [0, 0, 0], [R * 1.08, R * 1.02, R * 1.1]);
  part(cap, G('brimBack', () => new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, Math.PI / 2, Math.PI)), black, [0, .045, -.17], [.15, .018, .16], [-.18, 0, 0]);
  part(cap, capGeo(.012, .06), k.mat('#d8d8d8'), [0, .13, -.19], [1, 1, 1], [0, 0, Math.PI / 2]);
  const tat = k.mat('#ffffff', { map: tattooTex(), r: .6 });
  limbs(rig, k, {
    legR: .095, armR: .074, thighMat: jeans, upperMat: tat, foreMat: tat,
    shoe: { upper: '#f2f2ee', sole: '#d9d9d4', size: 1.45, lace: '#e8e8e8' },
    hand: w => ellipsoid(w, skin, [0, -.045, .005], [.072, .075, .07]),
  });
  for (const A of rig.arms) ellipsoid(A.shoulder, shirt, [0, -.05, 0], [.1, .1, .1]);
  return finish(rig, k);
}

function ninja() {
  const k = new Kit();
  const rig = skeleton({ hipY: .38, legX: .085, thigh: .15, shin: .14, shoulder: [.2, .32, 0], upper: .15, fore: .14, neckY: .37, height: 1.4, armRest: .3 });
  const hoodie = k.mat('#2051d6', { r: .8 }), pants = k.mat('#1a2236', { r: .85 }), skin = k.mat('#f6c8a4', { r: .55 });
  ellipsoid(rig.hips, pants, [0, .02, 0], [.17, .1, .14]);
  ellipsoid(rig.torso, hoodie, [0, .14, 0], [.2, .19, .155]);
  ellipsoid(rig.torso, hoodie, [0, .27, -.005], [.21, .12, .15]);
  ellipsoid(rig.torso, k.mat('#1b45b8', { r: .85 }), [0, .07, .12], [.13, .055, .05]);
  part(rig.torso, G('hood', () => new THREE.TorusGeometry(.12, .05, 10, 24)), hoodie, [0, .35, -.04], [1, 1, 1], [Math.PI / 2 - .4, 0, 0]);
  for (const s of [-1, 1]) part(rig.torso, capGeo(.008, .09), k.mat('#f0f0f0'), [s * .04, .27, .145], [1, 1, 1], [.2, 0, 0]);
  const head = joint(rig.neck, 0, .23, 0);
  rig.head = head;
  const R = .25;
  ellipsoid(head, skin, [0, 0, 0], [R, R, R * .96]);
  for (const s of [-1, 1]) ellipsoid(head, skin, [s * R * .97, -.02, 0], [.035, .055, .04]);
  ellipsoid(head, skin, [0, -.035, R * .97], [.022, .018, .02]);
  eye(head, k, R, -.34, -.02, { size: [.058, .074], iris: '#1d8ad8' });
  eye(head, k, R, .34, -.02, { size: [.058, .074], iris: '#1d8ad8' });
  smile(head, k.mat('#8a2a1c', { r: .5 }), R, -.3, .045, .01);
  const hair = k.mat('#2a6cff', { r: .42 });
  for (const s of [-1, 1]) part(head, capGeo(.011, .07), k.mat('#163c9c'), [s * .09, .082, .232], [1, 1, 1], [0, 0, Math.PI / 2 - s * .2]);
  // Spiky blue hair: a dome plus cones fanned up and back, with bangs over the band.
  part(head, shellGeo(0, Math.PI * .4), hair, [0, .015, -.012], [R * 1.07, R * 1.08, R * 1.08]);
  part(head, shellGeo(0, Math.PI * .66, Math.PI, Math.PI), hair, [0, .015, -.012], [R * 1.07, R * 1.08, R * 1.08]);
  const spike = G('spike', () => new THREE.ConeGeometry(.075, .24, 10).translate(0, .12, 0));
  const r = seeded(21);
  const spikes = [[0, 1.2], [.5, 1.05], [-.5, 1.05], [1.0, .75], [-1.0, .75], [1.5, .5], [-1.5, .5], [2.1, .5], [-2.1, .5], [2.6, .6], [-2.6, .6], [Math.PI, .7], [2.9, .3], [-2.9, .3], [1.9, .15], [-1.9, .15]];
  for (const [yaw, pitch] of spikes) {
    const g = joint(head, ...onHead(R * .95, yaw, pitch));
    g.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...onHead(1, yaw, pitch + .3)).normalize());
    part(g, spike, hair, [0, 0, 0], [1, .8 + r() * .5, 1]);
  }
  for (const yaw of [-.45, -.15, .15, .45]) {
    const g = joint(head, ...onHead(R * .98, yaw, .48));
    g.rotation.set(1.9, yaw, 0);
    part(g, spike, hair, [0, 0, 0], [.75, .55, .6]);
  }
  // Yellow headband with two tails that flutter behind.
  const band = k.mat('#ffc61a', { r: .55 });
  part(head, G('band', () => new THREE.TorusGeometry(1, .11, 10, 40)), band, [0, .12, -.01], [R * 1.02, R * 1.02, R * 1.02], [Math.PI / 2 + .12, 0, 0]);
  ellipsoid(head, band, [0, .1, -R * 1.02], [.05, .045, .04]);
  rig.extra.tails = [-1, 1].map(s => {
    const g = joint(head, s * .025, .1, -R * 1.04);
    g.rotation.set(.65, s * .45, s * .25);
    ellipsoid(g, band, [0, -.15, 0], [.036, .16, .01]);
    return g;
  });
  limbs(rig, k, {
    legR: .055, armR: .052, thighMat: pants, upperMat: hoodie,
    shoe: { upper: '#f2f2f2', sole: '#ffffff', size: 1.15, stripe: '#9aa5b8', lace: '#dfe4ee' },
    hand: w => ellipsoid(w, skin, [0, -.04, .005], [.052, .055, .052]),
  });
  for (const A of rig.arms) part(A.elbow, G('ninjaCuff', () => new THREE.TorusGeometry(.05, .016, 8, 18)), k.mat('#1b45b8', { r: .85 }), [0, -rig.fore + .015, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  return finish(rig, k);
}

function tpain() {
  const k = new Kit();
  const rig = skeleton({ hipY: .42, legX: .1, thigh: .17, shin: .15, shoulder: [.25, .35, 0], upper: .17, fore: .15, neckY: .42, height: 1.4, armRest: .3 });
  const jacket = k.mat('#7d34d0', { r: .5 }), pants = k.mat('#18161c', { r: .8 }), skin = k.mat('#8d5a38', { r: .55 }), shirt = k.mat('#141216', { r: .8 });
  const gold = k.mat('#ffc23e', { m: .9, r: .25, glow: '#2a1800' });
  ellipsoid(rig.hips, pants, [0, .02, 0], [.2, .11, .16]);
  ellipsoid(rig.torso, jacket, [0, .14, 0], [.235, .19, .175]);
  ellipsoid(rig.torso, jacket, [0, .3, -.005], [.25, .13, .17]);
  ellipsoid(rig.torso, shirt, [0, .19, .1], [.075, .2, .09]);
  for (const s of [-1, 1]) ellipsoid(rig.torso, k.mat('#9450e6', { r: .45 }), [s * .085, .25, .14], [.04, .12, .03], [0, s * .2, s * .25]);
  part(rig.torso, G('chain', () => new THREE.TorusGeometry(.1, .011, 8, 30)), gold, [0, .32, .09], [1, 1.3, 1], [1.15, 0, 0]);
  part(rig.torso, G('medal', () => new THREE.CylinderGeometry(.042, .042, .014, 20)), gold, [0, .2, .2], [1, 1, 1], [Math.PI / 2 - .2, 0, 0]);
  const head = joint(rig.neck, 0, .2, .01);
  rig.head = head;
  const R = .2;
  ellipsoid(head, skin, [0, 0, 0], [R, R * 1.06, R * .98]);
  for (const s of [-1, 1]) ellipsoid(head, skin, [s * R * .98, -.01, 0], [.03, .05, .035]);
  ellipsoid(head, skin, [0, -.01, R * 1.06], [.04, .034, .038]);
  const beardMat = k.mat('#ffffff', { map: strandTex('beardBlack', '#19130f', '#2c221b', '#0b0806'), r: .85, side: THREE.DoubleSide });
  part(head, shellGeo(Math.PI * .55, Math.PI * .42, -Math.PI * .05, Math.PI * 1.1), beardMat, [0, .02, .01], [R * 1.06, R * 1.1, R * 1.12]);
  ellipsoid(head, beardMat, [0, -.12, .1], [.11, .09, .08]);
  ellipsoid(head, beardMat, [0, -.05, R * 1.1], [.07, .022, .03]);
  ellipsoid(head, k.mat('#4a1c18', { r: .5 }), [0, -.085, R * 1.12], [.032, .01, .01]).castShadow = false;
  // Shades: dark glossy lenses in a gold frame.
  const lens = k.mat('#0c0c12', { r: .08, m: .6 });
  for (const s of [-1, 1]) {
    const g = joint(head, ...onHead(R, s * .3, .1, .01));
    g.rotation.set(-.1, s * .3, 0);
    ellipsoid(g, lens, [0, 0, 0], [.058, .044, .02]);
    part(g, G('rim', () => new THREE.TorusGeometry(.055, .007, 6, 24)), gold, [0, 0, .006], [1, .78, 1]);
    part(head, G('temple', () => new THREE.BoxGeometry(.008, .01, .2)), gold, [s * R * .97, .03, -.03]);
  }
  part(head, capGeo(.006, .05), gold, [0, .035, R * 1.03], [1, 1, 1], [0, 0, Math.PI / 2]);
  // Dreadlocks fall from under the hat around the sides and back.
  const loc = k.mat('#ffffff', { map: strandTex('locs', '#1d1510', '#33261c', '#0d0907'), r: .9 });
  const r = seeded(4);
  part(head, shellGeo(0, Math.PI * .55, Math.PI / 2 + .75, TAU - 1.5), loc, [0, .01, -.005], [R * 1.05, R * 1.06, R * 1.05]);
  rig.extra.locks = [];
  for (let i = 0; i < 22; i++) {
    const a = 1.05 + i / 21 * (TAU - 2.1), row = i % 2;
    const g = joint(head, Math.sin(a) * (R * .97 + row * .02), .05 - row * .03, Math.cos(a) * (R * .97 + row * .02));
    g.userData.base = [Math.cos(a) * -.22, Math.sin(a) * .22];
    g.rotation.set(...[g.userData.base[0], 0, g.userData.base[1]]);
    part(g, limbGeo(.026, .3 + r() * .14), loc);
    rig.extra.locks.push(g);
  }
  // Top hat with a purple band.
  const hat = joint(head, 0, .16, -.01);
  hat.rotation.set(-.06, 0, .08);
  const felt = k.mat('#141217', { r: .45 });
  part(hat, G('hatBrim', () => new THREE.CylinderGeometry(1, 1, 1, 36)), felt, [0, 0, 0], [.29, .02, .27]);
  part(hat, G('crown', () => new THREE.CylinderGeometry(.16, .175, .26, 32)), felt, [0, .14, 0]);
  part(hat, G('crownTop', () => new THREE.CylinderGeometry(.16, .16, .01, 32)), felt, [0, .27, 0]);
  part(hat, G('band2', () => new THREE.CylinderGeometry(.178, .178, .055, 32, 1, true)), k.mat('#8c3ef0', { r: .35, glow: '#1a0630', side: THREE.DoubleSide }), [0, .045, 0]);
  limbs(rig, k, {
    legR: .07, armR: .065, thighMat: pants, upperMat: jacket,
    shoe: { upper: '#f4f4f4', sole: '#ffffff', toe: '#ededed', size: 1.3, stripe: '#8c3ef0' },
    hand: w => ellipsoid(w, skin, [0, -.045, .005], [.058, .062, .058]),
  });
  for (const A of rig.arms) part(A.wrist, G('ring', () => new THREE.TorusGeometry(.045, .01, 6, 16)), gold, [0, .005, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  return finish(rig, k);
}

// Scale each model to its sprite height (hat and propeller included), a little larger because the old
// cards were also stretched toward the camera.
const SIZE = 1.12;
const box = new THREE.Box3();
function finish(rig, k) {
  rig.mats = k.mats;
  rig.root.updateMatrixWorld(true);
  box.setFromObject(rig.root);
  rig.root.scale.setScalar(rig.height * SIZE / (box.max.y - box.min.y));
  rig.root.position.y = 0;
  rig.base = rig.root.scale.x;
  rig.lift = -box.min.y; // the sole bottoms sit a hair under y=0 in the raw build
  rig.body.position.y = 0;
  return rig;
}

const BUILD = { peanut, hutch, ninja, tpain };
export function buildCharacter(id) {
  const rig = (BUILD[id] ?? peanut)();
  rig.id = id;
  return rig;
}

// ---------- poses ----------
// s: { action: 'idle' | 'walk' | 'plant' | 'victory' | 'death', clock, walk (stride phase), plant 0..1,
//      hit 0..1 (recoil left), death 0..1, inv (spawn shield), dt }
export function pose(rig, s) {
  const { body, torso, hips, head, arms, legs } = rig;
  const t = s.clock;
  let bodyY = 0, lean = 0, twist = 0, roll = 0, headX = -(rig.lookUp ?? .2), headZ = 0, headY = 0, squash = 1;
  const arm = [{ x: 0, z: rig.armRest, el: -.25 }, { x: 0, z: rig.armRest, el: -.25 }];
  const leg = [{ x: 0, z: 0, kn: 0 }, { x: 0, z: 0, kn: 0 }];

  if (s.action === 'walk') {
    const p = s.walk;
    for (let i = 0; i < 2; i++) {
      const ph = p + i * Math.PI, sw = Math.sin(ph);
      leg[i].x = sw * .62;
      leg[i].kn = Math.max(0, Math.cos(ph)) * 1.0 + .08;
      arm[i].x = -sw * .65;
      arm[i].el = -.45 - Math.max(0, -sw) * .35;
      arm[i].z = rig.armRest * .55;
    }
    bodyY = Math.abs(Math.cos(p)) * .045 - .02;
    lean = .1; twist = Math.sin(p) * .16; roll = Math.sin(p) * .04;
    headX -= .05; headY = -twist * .6;
  } else if (s.action === 'plant') {
    const d = Math.sin(clamp(s.plant) * Math.PI);
    bodyY = -.13 * d;
    lean = .55 * d; headX -= .3 * d;
    for (let i = 0; i < 2; i++) { leg[i].x = .75 * d; leg[i].kn = 1.4 * d; arm[i].x = 1.25 * d; arm[i].el = -.2; arm[i].z = rig.armRest * (1 - d) + .12 * d; }
  } else if (s.action === 'victory') {
    const hop = Math.max(0, Math.sin(t * 7));
    bodyY = hop * .2;
    for (let i = 0; i < 2; i++) { arm[i].z = 2.5 + Math.sin(t * 14 + i * Math.PI) * .25; arm[i].el = -.3; leg[i].kn = hop * .7; leg[i].x = hop * .35; }
    headX -= .1; twist = Math.sin(t * 5) * .2;
  } else {
    // Idle: breathe, sway, glance around.
    const b = Math.sin(t * 2.4);
    bodyY = 0; squash = 1 + b * .012;
    arm[0].z += b * .04; arm[1].z += b * .04;
    headY = Math.sin(t * .7) * .25 * clamp(Math.sin(t * .31) * 3, -1, 1);
    headZ = Math.sin(t * 1.1) * .05;
    roll = Math.sin(t * 1.2) * .02;
  }
  if (s.hit > 0) { const h = Math.sin(s.hit * Math.PI); lean -= .5 * h; headX += .4 * h; for (const a of arm) { a.z += 1.0 * h; a.x -= .5 * h; } bodyY += .12 * h; }

  body.position.y = bodyY + rig.lift;
  body.scale.set(1, squash, 1);
  torso.rotation.set(lean, twist, roll);
  hips.rotation.set(0, -twist * .5, 0);
  head.rotation.set(headX, headY, headZ);
  for (let i = 0; i < 2; i++) {
    const A = arms[i], a = arm[i], L = legs[i], l = leg[i];
    A.shoulder.rotation.set(-a.x, 0, a.z * A.side);
    A.elbow.rotation.set(a.el, 0, 0);
    L.hip.rotation.set(-l.x, 0, l.z * L.side);
    L.knee.rotation.set(l.kn, 0, 0);
    L.ankle.rotation.set(-l.kn * .5 + l.x * .3, 0, 0);
  }
  // Death: spin, keel over and shrink away.
  const dk = clamp(s.death ?? 0);
  if (dk > 0) {
    body.rotation.set(-dk * 1.3, dk * 7, 0);
    rig.root.scale.setScalar(rig.base * Math.max(.001, 1 - dk ** 1.6));
  } else { body.rotation.set(0, 0, 0); rig.root.scale.setScalar(rig.base); }

  // Accessories.
  if (rig.extra.prop) rig.extra.prop.rotation.y += s.dt * (s.action === 'walk' ? 22 : s.action === 'victory' ? 30 : 7);
  if (rig.extra.tails) rig.extra.tails.forEach((g, i) => { g.rotation.x = .65 + (s.action === 'walk' ? .6 : 0) + Math.sin(t * (s.action === 'walk' ? 13 : 4) + i * 1.7) * .14; });
  if (rig.extra.locks) rig.extra.locks.forEach((g, i) => { const [bx, bz] = g.userData.base; g.rotation.x = bx - lean * .6 + (s.action === 'walk' ? .1 * Math.abs(Math.sin(s.walk)) : 0); g.rotation.z = bz + Math.sin(t * 3 + i) * .03 - roll; });

  // Hit flash white; the spawn shield shimmers cool blue.
  const flash = s.hit > 0 ? s.hit * .75 : 0, shield = s.inv > 0 ? (.25 + .25 * Math.sin(t * 12)) : 0;
  for (const m of rig.mats) m.emissive.copy(m.userData.glow).add(tmp.setRGB(flash + shield * .5, flash + shield * .75, flash + shield));
}
const tmp = new THREE.Color();
