// Bungerman 3D • arcade rules and a Three.js arena with a paper cast.
import { Game, CAST } from './engine.js?v=20261214-cutouts';
import * as view from './scene.js?v=20261214-cutouts';
import { ArcadeAudio } from './audio.js?v=20261214-cutouts';
import { ArcadeMusic } from './music.js?v=20261214-cutouts';
import { stateFor } from './paper.js?v=20261214-cutouts';

const $ = s => document.querySelector(s);
const canvas = $('#game');
const store = {
  get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { } },
};

let selected = store.get('bungerman3d-character', 'peanut'), selectedMap = store.get('bungerman3d-map', 'garden');
if (!CAST[selected]) selected = 'peanut';
if (!['garden', 'foundry', 'neon'].includes(selectedMap)) selectedMap = 'garden';
let game = new Game(selected, 9187, selectedMap);
let screen = 'menu'; // menu | playing | paused | state
let pendingState = null, stateDelay = 0, hurt = 0, toastTimer = 0;
let best = Number(store.get('bungerman3d-best', 0)) || 0;

// ---------- audio ----------
const audio = new ArcadeAudio(), music = new ArcadeMusic();
let sound = store.get('bungerman3d-sound', 'on') !== 'off', musicOn = store.get('bungerman3d-music', 'on') !== 'off';
audio.setEnabled(sound); music.setEnabled(musicOn);
const sfx = kind => audio.play(kind);
function unlockAudio() {
  audio.unlock();
  if (music.context !== audio.context) music.attach(audio.context);
}
// Touch browsers may only allow sound when the finger lifts.
for (const t of ['pointerdown', 'pointerup', 'keydown', 'click']) {
  document.addEventListener(t, unlockAudio, { capture:true });
}
document.addEventListener('visibilitychange', () => {
  audio.setHidden(document.hidden);
  music.setHidden(document.hidden);
});

// One light tick per new control, never per nested label or icon.
const controls = 'button:enabled, a[href], select';
function hover() { audio.play('hover', {gap:.085}); }
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const item = e.target.closest(controls);
  if (item && !item.contains(e.relatedTarget)) hover();
});
let tabbing = false;
document.addEventListener('keydown', e => { tabbing = e.key === 'Tab'; });
document.addEventListener('focusin', e => {
  if (tabbing && e.target.matches(controls)) hover();
  tabbing = false;
});

function syncAudioButtons() {
  $('#sound').setAttribute('aria-pressed', sound); $('#sound').setAttribute('aria-label', sound ? 'Mute sound effects' : 'Unmute sound effects');
  $('#music').setAttribute('aria-pressed', musicOn); $('#music').setAttribute('aria-label', musicOn ? 'Mute music' : 'Unmute music');
}
$('#sound').onclick = () => {
  sound = !sound;
  audio.setEnabled(sound, true);
  store.set('bungerman3d-sound', sound ? 'on' : 'off');
  syncAudioButtons();
};
$('#music').onclick = () => {
  musicOn = !musicOn;
  music.setEnabled(musicOn);
  sfx(musicOn ? 'on' : 'off');
  store.set('bungerman3d-music', musicOn ? 'on' : 'off');
  syncAudioButtons();
};
syncAudioButtons();

// ---------- menu ----------
const prints = Object.fromEntries([...document.querySelectorAll('.character')].map(b =>
  [b.dataset.character,b.querySelector('img').src]));
function selectCharacter(id,refresh=true) {
  $('#cutout').src = prints[id];
  $('#hero-name').textContent = CAST[id].name;
  selected = id; store.set('bungerman3d-character', id);
  for (const b of document.querySelectorAll('.character')) { const on = b.dataset.character === id; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }
  if (refresh) preview();
}
function selectMap(id,refresh=true) {
  selectedMap = id; store.set('bungerman3d-map', id);
  for (const b of document.querySelectorAll('.map')) { const on = b.dataset.map === id; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }
  if (refresh) preview();
}
// The title screen shows the chosen arena with the cast standing at their spawns.
function preview() { game = new Game(selected, 9187, selectedMap); view.setGame(game); }
document.querySelectorAll('.character').forEach(b => b.onclick = () => { sfx('select'); selectCharacter(b.dataset.character); });
document.querySelectorAll('.map').forEach(b => b.onclick = () => { sfx('map'); selectMap(b.dataset.map); });

const guide = $('#instructions');
$('#help').onclick = () => { sfx('open'); guide.showModal(); };
guide.addEventListener('close', () => { sfx('close'); $('#help').focus({preventScroll:true}); });
guide.addEventListener('click', e => {
  const rect = guide.getBoundingClientRect();
  if (e.target === guide && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) guide.close();
});

function showMenu() {
  audio.stop(true);
  screen = 'menu'; pendingState = null;
  document.body.classList.add('menu-up');
  $('#game-back').setAttribute('aria-label','Back to games');
  $('#toast').classList.remove('visible');
  toastTimer = hurt = 0;
  resetInput();
  $('#menu').hidden = false; $('#state').hidden = true;
  preview();
  if (!document.body.classList.contains('loading')) $('#play').focus({ preventScroll: true });
}
function play() {
  sfx(screen === 'state' && stateKind === 'lost' ? 'retry' : 'play');
  game = new Game(selected, Math.floor(Math.random() * 1e9), selectedMap);
  view.setGame(game);
  game.start();
  begin();
}
function begin() {
  audio.stop(true);
  screen = 'playing'; pendingState = null; resetInput();
  prev = null; // Start or resume with a fresh frame timestamp.
  document.body.classList.remove('menu-up');
  $('#game-back').setAttribute('aria-label','Back to match setup');
  $('#menu').hidden = true; $('#state').hidden = true;
  canvas.focus({ preventScroll: true });
}
$('#play').onclick = play;

// ---------- pause / round states ----------
const STATES = {
  paused: { title: 'PAUSED', go: 'RESUME' },
  roundWon: { title: 'CLEAR!', go: 'NEXT ROUND' },
  won: { title: 'YOU WIN!', go: 'REPLAY' },
  lost: { title: 'COOKED.', go: 'RETRY' },
};
let stateKind = null;
function showState(kind) {
  if (kind === 'paused') audio.stop(true);
  resetInput();
  stateKind = kind; screen = kind === 'paused' ? 'paused' : 'state';
  const s = STATES[kind];
  $('#state').dataset.kind = kind;
  $('#state-art').src = prints[game.character];
  $('#state-title').textContent = s.title;
  $('#state-go').textContent = s.go;
  const reason = { timer: 'Time ran out', wall: 'Crushed by the closing walls', blast: 'Caught in a blast' }[game.damageReason];
  $('#state-score').textContent = kind === 'paused' ? 'ROUND ' + game.round + ' / 3' : (kind === 'lost' && reason ? reason + ' · ' : '') + 'SCORE ' + game.score.toLocaleString();
  $('#state').hidden = false;
  $('#state-go').focus({ preventScroll: true });
}
$('#state-go').onclick = () => {
  if (stateKind === 'paused') { sfx('resume'); begin(); }
  else if (stateKind === 'roundWon') { sfx('next'); game.next(); view.setGame(game); begin(); }
  else play();
};
$('#state-menu').onclick = () => { sfx('back'); showMenu(); };
function pause() {
  if (screen === 'playing' && (game.status === 'playing' || game.status === 'countdown')) { sfx('pause'); showState('paused'); }
  else if (screen === 'paused') { sfx('resume'); begin(); }
}
$('#pause').onclick = pause;

// ---------- input ----------
const mapped = { KeyW: [0, -1], ArrowUp: [0, -1], KeyD: [1, 0], ArrowRight: [1, 0], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0] };
const keys = []; // held direction keys, newest last
let stickDir = null;
function plant() { if (screen === 'playing') game.plantBomb(); }
function fire() {
  if (screen !== 'playing' || game.status !== 'playing') return;
  if (!game.fireRpg()) audio.play('noAmmo', {gap:.15});
}
document.addEventListener('keydown', e => {
  if (document.body.classList.contains('loading') || guide.open || e.target.closest?.('select,input')) return;
  if (e.code === 'Enter' && e.target.closest?.('button,a')) return;
  if (e.code === 'Space' && e.target.matches?.('button:focus-visible')) return;
  if (e.code === 'Space' && screen === 'menu' && e.target === document.body && !e.repeat) { e.preventDefault(); play(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); if (!e.repeat) pause(); return; }
  if (e.code === 'KeyC') { e.preventDefault(); cycleCamera(); return; }
  if (e.code === 'KeyM') { if (!e.repeat) $('#music').click(); return; }
  if (e.code === 'Enter' && screen === 'menu') { e.preventDefault(); play(); return; }
  if (screen !== 'playing') return;
  if (mapped[e.code]) { e.preventDefault(); if (!keys.includes(e.code)) keys.push(e.code); return; }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) plant(); return; }
  if (e.code === 'KeyE') { e.preventDefault(); if (!e.repeat) fire(); }
});
document.addEventListener('keyup', e => { const i = keys.indexOf(e.code); if (i >= 0) keys.splice(i, 1); });
function heldDirection() {
  for (let i = keys.length - 1; i >= 0; i--) if (mapped[keys[i]]) return mapped[keys[i]];
  return stickDir;
}

// Touch: drag anywhere on the arena for a floating joystick; a quick tap plants a bomb.
const stick = $('#stick'), pointers = new Map();
let stickId = null;
function resetInput() {
  keys.length = 0; pointers.clear(); stickId = null; stickDir = null;
  stick.classList.remove('on'); stick.firstElementChild.style.transform = '';
}
canvas.addEventListener('pointerdown', e => {
  if (screen !== 'playing') return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, canTap: game.status === 'playing' });
  if (stickId === null && e.pointerType !== 'mouse') {
    stickId = e.pointerId;
    stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on');
  } else if (stickId !== null) { pointers.get(e.pointerId).moved = true; plant(); } // second finger plants while moving
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y, d = Math.hypot(dx, dy);
  if (d > 12) p.moved = true;
  if (e.pointerId !== stickId) return;
  const k = Math.min(1, d / 40);
  stick.firstElementChild.style.transform = `translate(${dx / (d || 1) * 32 * k}px, ${dy / (d || 1) * 32 * k}px)`;
  stickDir = d < 14 ? null : Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
});
function endPointer(e) {
  const p = pointers.get(e.pointerId); if (!p) return;
  pointers.delete(e.pointerId);
  if (e.type==='pointerup' && p.canTap && !p.moved && performance.now() - p.t < 350) plant();
  if (e.pointerId === stickId) { stickId = null; stickDir = null; stick.classList.remove('on'); stick.firstElementChild.style.transform = ''; }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
for (const [button, act] of [[$('#touch-bomb'),plant], [$('#touch-rpg'),fire]]) {
  button.addEventListener('pointerdown', e => { e.preventDefault(); act(); });
  // Keyboard and accessibility clicks have no preceding pointer press.
  button.addEventListener('click', e => { if (!e.detail && !e.pointerType) act(); });
}
$('#chip-rpg').onclick = () => { fire(); canvas.focus({ preventScroll: true }); };

// Camera
const camSelect = $('#camera-select');
camSelect.value = view.cameraMode();
camSelect.onpointerdown = () => sfx('click');
function changeCamera(mode) {
  view.setCameraMode(mode);
  camSelect.value = mode;
  sfx('camera');
}
camSelect.onchange = () => { changeCamera(camSelect.value); camSelect.blur(); canvas.focus({ preventScroll:true }); };
function cycleCamera() {
  const next = view.CAMERAS[(view.CAMERAS.indexOf(view.cameraMode()) + 1) % view.CAMERAS.length];
  changeCamera(next);
  toast(next.toUpperCase() + ' CAM', .9);
}

// Back: from a match it returns to character select; from there it leaves for the games page.
// A native navigation may unload the audio context at click time.
const back = $('#game-back');
back.onpointerdown = e => { if (screen === 'menu' && e.button === 0) sfx('back'); };
back.onkeydown = e => { if (screen === 'menu' && e.key === 'Enter') sfx('back'); };
back.onclick = e => {
  if (screen === 'menu') return;
  e.preventDefault();
  sfx('back');
  showMenu();
};
$('#fullscreen').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => { });
};
if (!document.fullscreenEnabled) $('#fullscreen').hidden=true;
document.addEventListener('fullscreenchange', () => {
  sfx(document.fullscreenElement ? 'fullscreen' : 'windowed');
  $('#fullscreen').setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Enter fullscreen');
});
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'playing') pause(); });
window.addEventListener('blur', () => { keys.length = 0; stickDir = null; if (screen === 'playing') pause(); });

// ---------- events from the rules ----------
function toast(text, time = 1.4) { $('#toast').textContent = text; $('#toast').classList.add('visible'); toastTimer = time; }
function updateBest() { if (game.score > best) { best = game.score; store.set('bungerman3d-best', String(best)); } }
function events() {
  for (const ev of game.events.splice(0)) {
    view.onEvent(ev);
    audio.onEvent(ev, game);
    if (ev.type === 'overtime') toast('WALLS CLOSING');
    if (ev.type === 'hit' && ev.player) hurt = .95;
    if (ev.type === 'empty') toast('WAIT!', .8);
    if (ev.type === 'blocked') toast('MOVE!', .8);
    if (['roundWon', 'won', 'lost'].includes(ev.type)) {
      updateBest();
      pendingState = ev.type; stateDelay = 1.1; keys.length = 0;
    }
  }
}

// ---------- HUD ----------
const countdown = $('#countdown');
const badge = $('.count-badge');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function announceBeat(beat) {
  if (!beat) return;
  const go = beat === 'GO!';
  $('#count-beat').textContent = beat;
  countdown.classList.toggle('go', go);
  sfx(go ? 'start' : 'countdown');
  if (reduceMotion.matches) return;
  badge.animate([
    { transform: 'scale(.72) rotate(-6deg)' },
    { transform: 'scale(1.08) rotate(2deg)', offset: .54 },
    { transform: 'none' }
  ], { duration: 235, easing: 'ease-out' });
}
const last = {};
const set = (k, v, fn) => { if (last[k] !== v) { last[k] = v; fn(v); } };
function hud() {
  const P = game.player;
  set('score', game.score, v => $('#score').textContent = String(v).padStart(5, '0'));
  set('best', Math.max(best, game.score), v => $('#best').textContent = String(v).padStart(5, '0'));
  set('round', game.round, v => {
    $('#round').textContent = v + '/3';
    $('#count-round').textContent = 'Round ' + v;
  });
  const beat = game.status === 'countdown' ? Math.ceil(game.countdown - 1e-9)
    : game.status === 'playing' && game.elapsed < .55 ? 'GO!' : '';
  // Pausing hides the cue without replaying the sound on resume.
  set('countVisible', screen === 'playing' && !!beat, v => countdown.hidden = !v);
  set('beat', beat, announceBeat);
  const t = Math.ceil(game.time);
  set('time', t, v => { $('#timer').textContent = v; $('#timer').classList.toggle('low', v <= 25); });
  const rivals = game.bots.map(b => b.character + (b.alive ? '' : '-out')).join();
  set('rivals', rivals, () => {
    $('#rivals').replaceChildren(...game.bots.map(b => {
      const item = document.createElement('i');
      item.style.color = CAST[b.character].color;
      item.style.backgroundImage = 'url("' + prints[b.character] + '")';
      item.title = CAST[b.character].name + (b.alive ? '' : ' · Out');
      if (!b.alive) item.className = 'out';
      return item;
    }));
    $('#rivals').setAttribute('aria-label', game.bots.filter(b => b.alive).length + ' rivals left');
  });
  set('range', game.bombRange(P), v => $('#range').textContent = v);
  set('ammo', P.rpgAmmo || 0, v => { $('#ammo').textContent = v; $('#chip-rpg').disabled = !v; $('#touch-rpg').disabled = !v; $('#chip-rpg').setAttribute('aria-label', 'Fire RPG, ' + v + ' shots'); });
  const sp = P.speedBoost > 0 ? Math.ceil(P.speedBoost) : 0;
  set('speed', sp, v => { $('#speed').textContent = v ? v + 's' : '–'; $('#chip-speed').classList.toggle('on', !!v); });
  const active = game.bombs.filter(b => b.owner === P).length;
  set('bombs', active, v => {
    $('#capacity').setAttribute('aria-label',(2-v)+' bombs available');
    document.querySelectorAll('.bomb-dot').forEach((d, i) => d.classList.toggle('used', i >= 2 - v));
  });
  set('pause', screen, s => {
    $('#pause').disabled = s!=='playing';
    $('#pause').hidden = s!=='playing';
  });
}

// ---------- loop ----------
try {
  await Promise.all([view.loadKit(),document.fonts.load('58px Lilita').catch(()=>{})]);
  view.init(canvas);
} catch (error) {
  const retry = $('#loading button');
  $('#loading span').textContent = 'Arena unavailable. Check your connection and WebGL support.';
  retry.hidden = false;
  retry.onpointerdown = () => sfx('retry');
  retry.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') sfx('retry'); };
  retry.onclick = () => location.reload();
  throw error;
}
const screenEl = $('.screen');
let redraw = true;
new ResizeObserver(() => {
  view.resize(screenEl.clientWidth, screenEl.clientHeight);
  redraw = true;
}).observe(screenEl);
view.resize(screenEl.clientWidth, screenEl.clientHeight);
selectCharacter(selected,false); selectMap(selectedMap,false);
showMenu();
view.render(0,{attract:true,live:false});
document.body.classList.remove('loading');

// The first RAF timestamp can predate shader compilation. Start with zero
// simulation time and let the GPU warm up before adapting the pixel ratio.
const warm = performance.now()+1600;
let prev = null, wasFrozen=false;
function frame(now) {
  const elapsed = prev === null ? 0 : Math.max(0, (now - prev) / 1000);
  const dt = Math.min(elapsed, .05);
  prev = now;
  const running = screen === 'playing' || screen === 'state';
  if (screen === 'playing') {
    const d = heldDirection();
    game.update(elapsed, d ? { dx: d[0], dy: d[1] } : {});
  }
  events();
  if (pendingState && screen === 'playing') { stateDelay -= dt; if (stateDelay <= 0) { const k = pendingState; pendingState = null; showState(k); } }
  hurt = Math.max(0, hurt - dt);
  $('#hit-feedback').style.opacity = String(hurt);
  toastTimer -= dt; if (toastTimer <= 0) $('#toast').classList.remove('visible');
  hud();
  const frozen = screen === 'paused' || guide.open;
  if (!frozen || !wasFrozen || redraw) {
    view.render(frozen ? 0 : dt, { attract: screen === 'menu', live: running });
    if (screen === 'playing' && game.status === 'playing' && stateFor(game.player).step) {
      audio.step(game.mapId, game.player.speedBoost > 0);
    }
    redraw=false;
  }
  wasFrozen=frozen;
  view.adapt(dt, now > warm && !frozen && (screen === 'playing' || screen === 'menu') && !document.hidden);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Dev/QA handle.
window.__bunger3d = {
  get game() { return game; }, view, play, pause, showMenu,
  sim(seconds, input = {}) { for (let i = 0; i < seconds * 60; i++) { game.update(1 / 60, input); events(); } hud(); view.render(1 / 60, { live: true }); },
};
