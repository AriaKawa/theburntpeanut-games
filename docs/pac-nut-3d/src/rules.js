// Pac Nut rules, ported 1:1 from the 2D engine (pac-nut-arcade-github/pac-nut/engine.js).
// Positions are in tile units: pos() returns tile centres (x + .5, y + .5). No DOM or drawing here;
// the page and the 3D scene listen through on(event, fn).
import { MAZES } from './mazes.js?v=20261210c';

export const W = 28, H = 31, TUNNEL_ROW = 14;
export const MAP_THEMES = [
  { id: 'classic', name: 'Original', floor: '#20170e', wall: '#392619', edge: '#c68b4b', glow: '#d77529', accent: '#ffe18c' },
  { id: 'neighborhood', name: 'Neighborhood', floor: '#182c34', wall: '#274f3b', edge: '#92d6ac', glow: '#62b58e', accent: '#ffb5a4' },
  { id: 'scifi', name: 'Sci-fi', floor: '#080e24', wall: '#201941', edge: '#43e5ef', glow: '#24bedc', accent: '#e18dff' },
  { id: 'fantasy', name: 'Fantasy', floor: '#21162e', wall: '#3d3050', edge: '#ba9ae7', glow: '#9b70dc', accent: '#85f2c5' },
];
export const ROLES = ['hunter', 'ambusher', 'flanker', 'sweeper', 'rightSweeper'];
export const GHOST_COLORS = ['#ff4040', '#ff80c0', '#43dcff', '#ff962f', '#b58aff'];
export const dirs = { up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, down: { x: 0, y: 1 }, right: { x: 1, y: 0 } };
export const reverse = { up: 'down', down: 'up', left: 'right', right: 'left' };
const BASES = [{ x: 13, y: 14, exitY: 11 }];
const CORNERS = [{ x: 26, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 29 }, { x: 26, y: 29 }, { x: 26, y: 26 }];

const listeners = {};
export const on = (event, fn) => (listeners[event] ??= []).push(fn);
const emit = (event, ...args) => listeners[event]?.forEach(fn => fn(...args));

export const G = {
  map: [], theme: MAP_THEMES[0], selectedMap: 'classic',
  mode: 'ready', score: 0, best: 0, level: 1, lives: 1, bonusLife: true,
  dots: new Map(), totalDots: 0, eaten: 0, player: null, ghosts: [],
  power: 0, weapon: 0, powerId: 0, combo: 0, clock: 0,
  phase: 0, phaseTime: 0, roundTime: 0, noDotTime: 0, deathTimer: 0, freeze: 0, readyTimer: 0,
  fruit: null, fruitTriggers: new Set(), bullets: [], fireHeld: false, fireCooldown: 0, flashTimer: 0,
  spawnHighlight: 0, levelId: 0,
};
try { G.best = Number(localStorage.getItem('pacnut3d-best')) || 0; } catch { }

export const wrap = x => (x + W) % W;

export function wall(x, y, actor) {
  if (y === TUNNEL_ROW && (x < 0 || x >= W)) return false;
  const c = G.map[y]?.[x];
  if (!c || c === '#' || c === '%') return true;
  if (c === '=') return !(actor && (actor.state === 'eyes' || actor.state === 'exiting'));
  return false;
}
const canGo = (a, d) => { const v = dirs[d]; return !wall(a.x + v.x, a.y + v.y, a); };
const actor = (x, y, dir) => ({ x, y, px: x, py: y, dir, next: dir, progress: 0, hold: 0, offsetX: 0, offsetY: 0, offsetRemaining: 0 });

function applyMap() {
  G.theme = MAP_THEMES.find(t => t.id === G.selectedMap) || MAP_THEMES[0];
  G.map = MAZES[G.theme.id].slice();
}

function positions() {
  G.player = actor(13, 23, 'left');
  G.ghosts = ROLES.map((role, id) => Object.assign(actor(11 + (id % 5), 14 + Math.floor(id / 5), 'up'), {
    id, base: 0, role, color: GHOST_COLORS[id], state: 'house', frightened: false, reversePending: false,
    releaseAt: G.roundTime + .5 + id * 4, revivedPower: -1, capturedPower: -1,
  }));
  G.power = G.weapon = 0; G.combo = 0; G.phase = G.phaseTime = 0; G.bullets = [];
  G.fireHeld = false; G.fireCooldown = 0; G.readyTimer = 2.5; G.spawnHighlight = 6; G.freeze = 0; G.noDotTime = 0;
}

export function makeLevel() {
  applyMap();
  G.dots.clear();
  G.map.forEach((row, y) => [...row].forEach((c, x) => { if (c === '.' || c === 'o') G.dots.set(x + ',' + y, c === 'o' ? 'power' : 'can'); }));
  G.dots.delete('13,23'); // the peanut's start tile is left empty
  G.totalDots = G.dots.size; G.eaten = 0; G.roundTime = 0; G.fruit = null; G.fruitTriggers.clear();
  G.levelId++;
  positions();
  emit('level');
}

function addScore(n, x, y) {
  G.score += n;
  if (!G.bonusLife && G.score >= 10000) { G.bonusLife = true; G.lives++; emit('beep', 1200, .4); }
  if (G.score > G.best) { G.best = G.score; try { localStorage.setItem('pacnut3d-best', G.best); } catch { } }
  if (x !== undefined) emit('popup', n, x, y);
  emit('ui');
}

export function resetRun() {
  G.score = 0; G.level = 1; G.lives = 1; G.bonusLife = true; G.powerId = 0; G.fireHeld = false;
}

export function start() {
  if (G.mode === 'playing') return;
  if (G.mode === 'paused') { pause(); return; }
  if (G.mode === 'ready' || G.mode === 'over') { resetRun(); makeLevel(); }
  else if (G.mode === 'clear') { G.level++; makeLevel(); }
  G.mode = 'playing';
  emit('start');
  emit('beep', 600, .15);
  emit('ui');
}

export function pause() {
  G.fireHeld = false;
  if (G.mode === 'playing') { G.mode = 'paused'; emit('overlay'); }
  else if (G.mode === 'paused') { G.mode = 'playing'; emit('resume'); }
  emit('ui');
}

export function toReady() {
  G.mode = 'ready'; resetRun(); makeLevel(); emit('overlay'); emit('ui');
}

function reverseActor(a) {
  if (a.progress > 0) { const x = a.x, y = a.y; a.x = a.px; a.y = a.py; a.px = x; a.py = y; a.progress = 1 - a.progress; }
  a.dir = reverse[a.dir];
}
export function setDirection(d) {
  if (G.mode !== 'playing') return;
  G.player.next = d;
  if (d === reverse[G.player.dir]) reverseActor(G.player);
}

const schedule = () => G.level === 1 ? [7, 20, 7, 20, 5, 20, 5, Infinity] : G.level < 5 ? [7, 20, 7, 20, 5, 1033, 1 / 60, Infinity] : [5, 20, 5, 20, 5, 1037, 1 / 60, Infinity];
const frightTime = () => [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1][G.level - 1] || 0;

function speed(a) {
  const base = 75.75757625 / 8, band = G.level === 1 ? 0 : G.level < 5 ? 1 : 2;
  if (a === G.player) return base * (G.power ? [.9, .95, 1][band] : G.level >= 21 ? .9 : [.8, .9, 1][band]) * (G.weapon > 0 ? 1.1 : 1);
  if (a.state === 'eyes') return base * 1.8;
  if (a.state === 'exiting') return base * .55;
  if (a.y === TUNNEL_ROW && (a.x < 6 || a.x > W - 7)) return base * [.4, .45, .5][band];
  if (a.frightened) return base * [.5, .55, .6][band];
  let scale = [.75, .85, .95][band];
  if (a.id === 0) {
    const L = G.level, limit = L === 1 ? 20 : L === 2 ? 30 : L < 6 ? 40 : L < 9 ? 50 : L < 12 ? 60 : L < 15 ? 80 : L < 19 ? 100 : 120;
    if (G.dots.size <= limit) scale = [.8, .9, 1][band];
    if (G.dots.size <= limit / 2) scale = [.85, .95, 1.05][band];
  }
  return base * scale;
}

export function pos(a) {
  const v = dirs[a.dir], p = a.progress, k = a.offsetRemaining / .25;
  // Through the side tunnel the step from tile 0 to 27 (or back) leaves by one edge at the halfway point
  // and enters by the other, so the crossing is continuous instead of jumping a whole tile inside.
  const wrapping = p && Math.abs(a.x - a.px) > 1;
  const x = !p ? a.x : wrapping && p >= .5 ? a.x - v.x * (1 - p) : a.px + v.x * p;
  return { x: x + a.offsetX * k + .5, y: (p ? a.py + v.y * p : a.y) + a.offsetY * k + .5 };
}
function playerTile() { const p = pos(G.player); return { x: wrap(Math.floor(p.x)), y: Math.floor(p.y) }; }

// Chase personalities are separate from the shared scatter/frightened schedule.
function target(g) {
  const p = playerTile(), v = dirs[G.player.dir], role = g.role || ROLES[g.id];
  if (G.phase % 2 === 0) return CORNERS[g.id];
  if (role === 'hunter') return p;
  if (role === 'ambusher') return { x: p.x + v.x * 4, y: p.y + v.y * 4 };
  if (role === 'flanker') { const lead = G.ghosts[0]; return { x: 2 * (p.x + v.x * 2) - lead.x, y: 2 * (p.y + v.y * 2) - lead.y }; }
  if (role === 'sweeper') { if (p.x < 14) return p; return [{ x: 1, y: 5 }, { x: 26, y: 5 }, { x: 26, y: 26 }, { x: 1, y: 29 }][Math.floor(G.roundTime / 6) % 4]; }
  if (role === 'rightSweeper') { if (p.x >= 14) return p; return [{ x: 26, y: 5 }, { x: 21, y: 8 }, { x: 26, y: 26 }, { x: 15, y: 29 }][Math.floor(G.roundTime / 6) % 4]; }
  return Math.hypot(g.x - p.x, g.y - p.y) >= 8 ? p : CORNERS[g.id];
}

function shortestDirection(g, tx, ty) {
  const q = [[g.x, g.y, null]], seen = new Set([g.x + ',' + g.y]);
  while (q.length) {
    const [x, y, first] = q.shift();
    if (x === tx && y === ty) return first || g.dir;
    for (const [d, v] of Object.entries(dirs)) {
      const nx = wrap(x + v.x), ny = y + v.y, k = nx + ',' + ny;
      if (!wall(x + v.x, ny, g) && !seen.has(k)) { seen.add(k); q.push([nx, ny, first || d]); }
    }
  }
  return g.dir;
}

// Tile set directly ahead of the gun; walls and the ghost-house door occlude it.
function firingLane() {
  const p = playerTile(), v = dirs[G.player.dir], set = new Set([p.x + ',' + p.y]);
  for (let i = 1; i <= W + H; i++) {
    const x = p.x + v.x * i, y = p.y + v.y * i;
    if (x < 0 || x >= W || wall(x, y)) break;
    set.add(x + ',' + y);
  }
  return set;
}
function escapeDistance(x, y, g, lane) {
  const q = [[x, y, 0]], seen = new Set();
  while (q.length) {
    const [a, b, n] = q.shift(), k = a + ',' + b;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!lane.has(k)) return n;
    if (n > W) break;
    for (const v of Object.values(dirs)) { const nx = wrap(a + v.x), ny = b + v.y; if (!wall(a + v.x, ny, g)) q.push([nx, ny, n + 1]); }
  }
  return 100;
}

function chooseGhost(g) {
  const home = BASES[g.base || 0];
  if (g.state === 'eyes') return shortestDirection(g, home.x, home.y);
  if (g.state === 'exiting') return shortestDirection(g, home.x, home.exitY);
  let options = Object.entries(dirs).filter(([d]) => canGo(g, d));
  if (g.reversePending) { g.reversePending = false; const d = reverse[g.dir]; if (canGo(g, d)) return d; }
  if (options.length > 1) options = options.filter(([d]) => d !== reverse[g.dir]);
  if (!options.length) return reverse[g.dir];
  if (G.weapon > 0 && g.capturedPower !== G.powerId) {
    const lane = firingLane(), threatened = lane.has(g.x + ',' + g.y);
    if (threatened || options.some(([, v]) => lane.has(wrap(g.x + v.x) + ',' + (g.y + v.y)))) {
      if (threatened) options = Object.entries(dirs).filter(([d]) => canGo(g, d));
      const p = playerTile();
      options.sort((a, b) => {
        const rank = ([, v]) => { const x = wrap(g.x + v.x), y = g.y + v.y; return (lane.has(x + ',' + y) ? 1000 : 0) + escapeDistance(x, y, g, lane) * 30 - Math.hypot(x - p.x, y - p.y); };
        return rank(a) - rank(b);
      });
      return options[0][0];
    }
  }
  if (g.frightened) return options[Math.floor(Math.random() * options.length)][0];
  if ((g.y === 11 || g.y === 23) && (g.x === 12 || g.x === 15)) { const restricted = options.filter(([d]) => d !== 'up'); if (restricted.length) options = restricted; }
  const t = target(g);
  options.sort((a, b) => { const dist = ([, v]) => (g.x + v.x - t.x) ** 2 + (g.y + v.y - t.y) ** 2; return dist(a) - dist(b); });
  return options[0][0];
}

function onCenter(a) {
  a.offsetX = a.offsetY = a.offsetRemaining = 0;
  if (a === G.player) { collect(); return; }
  const home = BASES[a.base || 0];
  if (a.state === 'eyes' && a.x === home.x && a.y === home.y) { a.state = 'exiting'; a.frightened = false; a.revivedPower = G.powerId; }
  else if (a.state === 'exiting' && a.x === home.x && a.y === home.exitY) { a.state = 'active'; a.frightened = G.power > 0 && a.revivedPower !== G.powerId; }
}

// Consume the whole step, including leftover distance after crossing tile centres.
function move(a, dt) {
  // Eating pauses (1/60 s a burger, 3/60 s an AK) are paid as a brief slowdown instead of a dead stop:
  // the same total delay, without the stop-go stutter a 3D follow camera makes obvious.
  if (a.hold > 0) { const used = Math.min(dt * .15, a.hold); a.hold -= used; dt -= used; }
  let remaining = dt * speed(a), guard = 0;
  while (remaining > 1e-9 && guard++ < 8) {
    if (a.progress === 0) {
      if (a === G.player) { if (canGo(a, a.next)) a.dir = a.next; } else a.dir = chooseGhost(a);
      if (!canGo(a, a.dir)) break;
      const v = dirs[a.dir];
      a.px = a.x; a.py = a.y; a.x = wrap(a.x + v.x); a.y += v.y; a.progress = 1e-10; a.ate = false;
    }
    const turn = a === G.player && a.next !== a.dir && a.next !== reverse[a.dir] && canGo(a, a.next) && a.progress < .7500001 && !a.offsetX && !a.offsetY;
    const end = turn ? .75 : 1;
    const step = Math.min(remaining, Math.max(0, end - a.progress));
    a.progress += step; remaining -= step;
    // Eat on entering the burger's tile, as the arcade does, not when reaching its centre.
    if (a === G.player && !a.ate && a.progress >= .4) { a.ate = true; collect(); }
    a.offsetRemaining = Math.max(0, a.offsetRemaining - step);
    if (a.progress + 1e-8 >= end) {
      if (turn) {
        // The next .25 tile follows both axes, matching arcade pre-turns.
        const v = dirs[a.dir];
        a.offsetX = -v.x * .25; a.offsetY = -v.y * .25; a.offsetRemaining = .25; a.progress = 0;
        collect(); a.dir = a.next;
      } else { a.progress = 0; a.px = a.x; a.py = a.y; onCenter(a); }
      if (a === G.player && G.mode !== 'playing') break;
    }
  }
}

function fruitSpec() {
  const index = G.level === 1 ? 0 : G.level === 2 ? 1 : Math.min(7, Math.floor((G.level - 1) / 2) + 1);
  return { index, value: [100, 300, 500, 700, 1000, 2000, 3000, 5000][index] };
}

function collect() {
  const P = G.player, k = P.x + ',' + P.y, value = G.dots.get(k);
  if (value) {
    G.dots.delete(k); G.eaten++; G.noDotTime = 0;
    emit('eat', P.x, P.y, value);
    addScore(value === 'power' ? 50 : 10);
    P.hold = value === 'power' ? 3 / 60 : 1 / 60;
    if (value === 'power') {
      G.power = frightTime(); G.weapon = Math.max(2, G.power); G.powerId++; G.combo = 0;
      G.ghosts.forEach(g => { if (g.state === 'active' || g.state === 'house' || g.state === 'exiting') { g.frightened = G.power > 0; g.reversePending = true; } });
      emit('beep', 160, .35, 'sawtooth');
    } else emit('beep', 250 + (G.eaten % 2) * 100, .035, 'triangle');
    for (const threshold of [70, 170]) if (G.eaten >= threshold && !G.fruitTriggers.has(threshold)) {
      G.fruitTriggers.add(threshold);
      G.fruit = { ...fruitSpec(), x: 13, y: 17, time: 9 + Math.random() };
    }
    if (!G.dots.size) { G.mode = 'clearing'; G.deathTimer = 1.5; G.weapon = G.power = 0; G.fireHeld = false; G.bullets = []; emit('ui'); }
  }
  if (G.fruit && P.x === G.fruit.x && P.y === G.fruit.y) {
    addScore(G.fruit.value, G.fruit.x + .5, G.fruit.y + .5);
    G.fruit = null;
    emit('beep', 1000, .18);
  }
}

function capture(g) {
  if (g.state !== 'active' || g.capturedPower === G.powerId) return false;
  const p = pos(g), value = 200 * 2 ** Math.min(G.combo, 3);
  G.combo = Math.min(4, G.combo + 1);
  addScore(value, p.x, p.y);
  g.capturedPower = G.powerId; g.state = 'eyes'; g.frightened = false; g.reversePending = false;
  emit('capture', g, p);
  return true;
}

export function fire() {
  if (G.mode !== 'playing' || G.weapon <= 0 || G.fireCooldown > 0 || G.readyTimer > 0 || G.freeze > 0) return;
  const p = pos(G.player);
  G.bullets.push({ x: p.x, y: p.y, dir: G.player.dir, life: 1.6 });
  G.fireCooldown = .15; G.flashTimer = .065;
  emit('shot');
}

function updateBullets(dt) {
  for (const b of G.bullets) {
    b.life -= dt;
    const v = dirs[b.dir];
    let travel = dt * 24;
    while (travel > 0 && b.life > 0) {
      const step = Math.min(.1, travel);
      travel -= step; b.x += v.x * step; b.y += v.y * step;
      const x = Math.floor(b.x), y = Math.floor(b.y);
      if (x < 0 || x >= W || wall(x, y)) { b.life = 0; break; }
      for (const g of G.ghosts) {
        if (g.state !== 'active' || g.capturedPower === G.powerId) continue;
        const p = pos(g);
        if (Math.hypot(p.x - b.x, p.y - b.y) < .43) { capture(g); b.life = 0; break; }
      }
    }
  }
  G.bullets = G.bullets.filter(b => b.life > 0);
}

export function update(dt) {
  if (G.mode === 'paused' || G.mode === 'ready' || G.mode === 'over' || G.mode === 'clear') return;
  G.clock += dt;
  if (G.mode === 'dying' || G.mode === 'clearing') {
    G.deathTimer -= dt;
    if (G.deathTimer <= 0) {
      if (G.mode === 'clearing') { G.level++; makeLevel(); G.mode = 'playing'; }
      else { G.mode = 'over'; emit('overlay'); }
      emit('ui');
    }
    return;
  }
  G.spawnHighlight = Math.max(0, G.spawnHighlight - dt);
  if (G.readyTimer > 0) { G.readyTimer = Math.max(0, G.readyTimer - dt); return; }
  if (G.freeze > 0) { G.freeze -= dt; return; }
  G.roundTime += dt; G.noDotTime += dt;
  G.fireCooldown = Math.max(0, G.fireCooldown - dt);
  G.flashTimer = Math.max(0, G.flashTimer - dt);
  const wasArmed = G.weapon > 0;
  G.weapon = Math.max(0, G.weapon - dt);
  if (G.weapon === 0) { G.bullets = []; G.fireHeld = false; if (wasArmed) emit('ui'); }
  if (G.power > 0) {
    G.power = Math.max(0, G.power - dt);
    if (!G.power) G.ghosts.forEach(g => g.frightened = false);
  } else {
    G.phaseTime += dt;
    const s = schedule();
    if (G.phaseTime >= s[G.phase]) { G.phaseTime -= s[G.phase]; G.phase++; G.ghosts.forEach(g => { if (g.state === 'active') g.reversePending = true; }); }
  }
  if (G.fruit) { G.fruit.time -= dt; if (G.fruit.time <= 0) G.fruit = null; }
  move(G.player, dt);
  if (G.mode !== 'playing') return;
  for (const g of G.ghosts) {
    if (g.state === 'house') {
      const slot = g.id % 5, threshold = g.id === 0 || slot === 1 ? 0 : (G.level === 1 ? 30 : 0);
      if (G.roundTime >= g.releaseAt && (G.eaten >= threshold || G.noDotTime >= (G.level < 5 ? 4 : 3))) { g.state = 'exiting'; G.noDotTime = 0; }
      else continue;
    }
    move(g, dt);
  }
  if (G.weapon > 0) fire();
  updateBullets(dt);
  const p = pos(G.player);
  for (const g of G.ghosts) {
    if (g.state !== 'active') continue;
    const q = pos(g);
    let dx = Math.abs(q.x - p.x);
    dx = Math.min(dx, W - dx);
    if (Math.hypot(dx, q.y - p.y) < .55) {
      if (g.frightened && g.capturedPower !== G.powerId) { capture(g); G.freeze = .35; }
      else {
        G.lives = 0; G.mode = 'dying'; G.deathTimer = 1.4;
        G.weapon = G.power = 0; G.fireHeld = false; G.bullets = []; G.fruit = null;
        emit('death');
        break;
      }
    }
  }
}
