import { G, on, start, pause, toReady, setDirection, fire, update, makeLevel } from './rules.js?v=20261218b';
import * as view from './scene.js?v=20261218b';
import * as sfx from './audio.js?v=20261218b';

const $ = s => document.querySelector(s);
const canvas = $('#game'), overlay = $('#overlay');

// ---------- local high scores (per map, this device only) ----------
const boardKey = map => 'pacnut3d-scores-' + map;
const readBoard = map => { try { return (JSON.parse(localStorage.getItem(boardKey(map))) || []).filter(r => !InitialsFilter.isBlocked(r.name)); } catch { return []; } };
const writeBoard = (map, rows) => { try { localStorage.setItem(boardKey(map), JSON.stringify(rows)); } catch { } };
let pendingRun = null;
function renderBoard(highlight) {
  const rows = readBoard(G.selectedMap), body = $('#score-rows');
  body.replaceChildren();
  rows.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (r === highlight || (highlight && r.id === highlight.id)) tr.className = 'fresh';
    for (const v of [String(i + 1).padStart(2, '0'), r.name, r.level, String(r.score).padStart(6, '0')]) {
      const td = document.createElement('td'); td.textContent = v; tr.append(td);
    }
    body.append(tr);
  });
  if (!rows.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 4; td.textContent = 'BE THE FIRST ON THIS MAP'; tr.append(td); body.append(tr); }
  $('#board-caption').textContent = $('#map-select').selectedOptions[0].text.toUpperCase() + ' · THIS DEVICE · TOP 10';
}
const qualifies = score => score > 0 && (readBoard(G.selectedMap).length < 10 || score > readBoard(G.selectedMap).at(-1).score);
$('#initials').value = (() => { try { const v = localStorage.getItem('pacnut3d-initials') || ''; return InitialsFilter.isBlocked(v) ? '' : v; } catch { return ''; } })();
$('#initials-form').onsubmit = e => {
  e.preventDefault();
  const name = $('#initials').value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  $('#initials').value = name;
  if (name.length !== 3) { $('#save-status').textContent = 'Enter three letters.'; return; }
  if (InitialsFilter.isBlocked(name)) { $('#save-status').textContent = InitialsFilter.message; $('#initials').select(); return; }
  if (!pendingRun) return;
  const entry = { id: Date.now() + '-' + Math.random(), name, score: pendingRun.score, level: pendingRun.level };
  const rows = [...readBoard(pendingRun.map), entry].sort((a, b) => b.score - a.score).slice(0, 10);
  writeBoard(pendingRun.map, rows);
  try { localStorage.setItem('pacnut3d-initials', name); } catch { }
  pendingRun = null;
  $('#initials-form').hidden = true;
  renderBoard(entry);
};

// ---------- overlay & HUD ----------
function show() {
  const dead = G.mode === 'over';
  document.body.classList.toggle('dead', dead);
  overlay.classList.toggle('over', dead);
  const paused = G.mode === 'paused';
  $('#death-score').hidden = !dead && !paused;
  $('#death-score').textContent = dead ? 'SCORE ' + G.score.toLocaleString() + ' · LEVEL ' + G.level : paused ? 'PAUSED' : '';
  $('#scoreboard').hidden = !dead;
  if (dead) {
    pendingRun = qualifies(G.score) ? { score: G.score, level: G.level, map: G.selectedMap } : null;
    $('#initials-form').hidden = !pendingRun;
    $('#save-status').textContent = '';
    renderBoard();
    if (pendingRun) setTimeout(() => $('#initials').focus({ preventScroll: true }), 50);
  }
  overlay.style.display = 'flex';
  document.body.classList.add('overlay-up');
  $('#start').className = 'icon ' + (dead ? 'restart' : 'play');
  $('#start').setAttribute('aria-label', dead ? 'Try again' : G.mode === 'paused' ? 'Resume' : "Let's Ride");
  $('.hero').style.filter = dead ? 'grayscale(1)' : 'none';
  sfx.deathMix(dead);
}
on('overlay', show);
on('start', () => { overlay.style.display = 'none'; document.body.classList.remove('overlay-up'); sfx.deathMix(false); sfx.playMusic(); canvas.focus({ preventScroll: true }); });
on('resume', () => { overlay.style.display = 'none'; document.body.classList.remove('overlay-up'); canvas.focus({ preventScroll: true }); });
on('beep', sfx.beep);
on('eat', (x, y, item) => { if (item === 'can') sfx.burgerBite(); });
on('shot', sfx.gunShot);
on('death', () => { sfx.deathSound(); sfx.stopGunSound(); });
on('capture', (g, p) => { view.spawnCapture(p); sfx.splatSound(); });
on('popup', view.spawnPopup);

let last = {};
function ui() {
  const set = (k, v, fn) => { if (last[k] !== v) { last[k] = v; fn(v); } };
  set('score', G.score, v => $('#score').textContent = String(v).padStart(6, '0'));
  set('best', G.best, v => $('#best').textContent = String(v).padStart(6, '0'));
  set('lives', G.lives, v => { $('#lives').innerHTML = '<img src="assets/peanut-down-0.webp" alt="">'.repeat(v); $('#lives').setAttribute('aria-label', v + (v === 1 ? ' life' : ' lives')); });
  set('mode', G.mode, m => {
    $('#pause').disabled = !['playing', 'paused'].includes(m);
    $('#pause').className = 'icon ' + (m === 'paused' ? 'play' : 'pause');
    $('#pause').setAttribute('aria-label', m === 'paused' ? 'Resume' : 'Pause');
  });
  const pct = G.totalDots ? 100 * G.eaten / G.totalDots : 0;
  set('progress', Math.round(pct * 10), () => { $('#progress').style.setProperty('--progress', pct + '%'); $('#progress').setAttribute('aria-valuenow', Math.round(pct)); });
  const armed = G.weapon > 0 && G.mode === 'playing';
  set('armed', armed, a => {
    $('#fire').disabled = !a; $('#fire').classList.toggle('armed', a);
    $('#fire').setAttribute('aria-label', a ? 'AK-47 automatic fire' : 'AK-47 pickup required');
    document.body.classList.toggle('armed', a);
  });
  const ready = G.mode === 'playing' && G.readyTimer > 0;
  set('ready', ready, r => $('#ready-banner').hidden = !r);
  set('level', G.level, () => { });
}
on('ui', ui);

// ---------- input ----------
const keys = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
const steer = d => setDirection(view.relative(d));
document.addEventListener('keydown', e => {
  if (e.target.closest?.('input,textarea,select')) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (keys[k]) { e.preventDefault(); if (!e.repeat || view.cameraMode() !== 'chase') steer(keys[k]); }
  else if (e.code === 'Space') { e.preventDefault(); G.fireHeld = true; fire(); }
  else if (e.key === 'Enter' && ['ready', 'over', 'clear', 'paused'].includes(G.mode)) { e.preventDefault(); start(); }
  else if (k === 'p') { e.preventDefault(); pause(); }
  else if (k === 'c') { e.preventDefault(); cycleCamera(); }
  else if (k === 'm') $('#music').click();
});
document.addEventListener('keyup', e => { if (e.code === 'Space') G.fireHeld = false; });

let touchStart;
canvas.addEventListener('pointerdown', e => { touchStart = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!touchStart) return;
  const dx = e.clientX - touchStart.x, dy = e.clientY - touchStart.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > 10) { steer(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up'); touchStart = { x: e.clientX, y: e.clientY }; }
});
canvas.addEventListener('pointerup', () => touchStart = null);
canvas.addEventListener('pointercancel', () => touchStart = null);
document.querySelectorAll('[data-dir]').forEach(b => b.onpointerdown = e => { e.preventDefault(); steer(b.dataset.dir); });

$('#start').onclick = start;
$('#pause').onclick = pause;
$('#restart').onclick = () => { G.mode = 'over'; start(); };
$('#fire').onpointerdown = e => { e.preventDefault(); G.fireHeld = true; fire(); };
$('#fire').onpointerup = $('#fire').onpointercancel = () => G.fireHeld = false;

$('#map-select').onchange = e => { G.selectedMap = e.target.value; toReady(); $('#scoreboard').hidden = true; e.target.blur(); };
const camSelect = $('#camera-select');
camSelect.value = view.cameraMode();
camSelect.onchange = e => { view.setCameraMode(e.target.value); e.target.blur(); canvas.focus({ preventScroll: true }); };
function cycleCamera() {
  const next = view.CAMERAS[(view.CAMERAS.indexOf(view.cameraMode()) + 1) % view.CAMERAS.length];
  view.setCameraMode(next); camSelect.value = next;
}

function syncSoundButton() {
  const on = sfx.soundOn();
  $('#music').className = 'icon ' + (on ? 'sound' : 'mute');
  $('#music').setAttribute('aria-pressed', on);
  $('#music').setAttribute('aria-label', on ? 'Mute sound' : 'Unmute sound');
}
$('#music').onclick = () => { sfx.setSound(!sfx.soundOn()); syncSoundButton(); };
syncSoundButton();

$('#board-open').onclick = () => {
  const panel = $('#scoreboard');
  if (G.mode === 'playing') pause();
  if (G.mode === 'over') return;
  const opening = panel.hidden;
  panel.hidden = !opening;
  $('#initials-form').hidden = true;
  if (opening) renderBoard();
};

// Back: from a run it returns to this game's start screen; from there it leaves for the gallery.
$('#game-back').addEventListener('click', e => {
  if (G.mode === 'ready') return;
  e.preventDefault();
  toReady();
  $('#scoreboard').hidden = true;
  $('#game-back').focus();
});

$('#fullscreen').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => { });
};
document.addEventListener('fullscreenchange', () => { if (G.mode === 'playing') canvas.focus({ preventScroll: true }); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'playing') pause(); });
let blurTimer;
window.addEventListener('blur', () => { G.fireHeld = false; clearTimeout(blurTimer); blurTimer = setTimeout(() => { if (!document.hasFocus() && G.mode === 'playing') pause(); }, 200); });
window.addEventListener('focus', () => clearTimeout(blurTimer));

// ---------- loop ----------
view.init(canvas);
const screen = $('.screen');
new ResizeObserver(() => view.resize(screen.clientWidth, screen.clientHeight)).observe(screen);
view.resize(screen.clientWidth, screen.clientHeight);
makeLevel();
ui();
show();

// The rules advance by exactly the frame's elapsed time, in steps of at most 1/120 s. A fixed-step
// accumulator moved actors in uneven 1-3 step jumps per frame while the camera moved smoothly, which
// read as stutter (worst with 24-tile/s bullets).
let prev = performance.now();
function frame(t) {
  const dt = Math.min((t - prev) / 1000, .05);
  prev = t;
  let left = dt;
  while (left > 1e-6) { const step = Math.min(left, 1 / 120); update(step); left -= step; }
  ui();
  view.render(G.mode === 'paused' ? 0 : dt);
  view.adapt(dt, G.mode === 'playing' && !document.hidden);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Dev/QA handle, like Crossroads' window.__cr.
window.__pacnut3d = {
  G, start, pause, setDirection, view,
  // Fast-forward the rules by `seconds` at the game's 120 Hz step, then draw one frame.
  sim(seconds) { for (let i = 0; i < seconds * 120; i++) { update(1 / 120); if (i % 4 === 0) view.render(1 / 30); } ui(); view.render(0); },
};
