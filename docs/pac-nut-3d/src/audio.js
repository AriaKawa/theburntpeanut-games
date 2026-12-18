// Synthesized effects and the looping track, carried over from the 2D Pac Nut (engine.js, song.js).
let audio, enabled = true;
try { enabled = localStorage.getItem('pacnut3d-sound') !== 'off'; } catch { }

const ctx = () => {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume().catch(() => { });
  return audio;
};

export const soundOn = () => enabled;
export function setSound(on) {
  enabled = on;
  try { localStorage.setItem('pacnut3d-sound', on ? 'on' : 'off'); } catch { }
  if (on) playMusic(); else track.pause();
  if (!on) stopGunSound();
}

export function beep(freq = 300, duration = .06, type = 'square', volume = .035) {
  if (!enabled) return;
  try {
    const a = ctx(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * .45, t + duration);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(.001, t + duration);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(t + duration);
  } catch { }
}

// A short, rounded bite with a soft crumb sound at the front. Reuse the
// waveform so a long row of burgers only needs one source node per bite.
let biteBuffer;
function makeBite(a) {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * .064), a.sampleRate);
  const data = buf.getChannelData(0);
  let phase = 0, crumb = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / a.sampleRate;
    phase += 2 * Math.PI * (245 + 435 * Math.exp(-t * 80)) / a.sampleRate;
    const body = Math.sin(phase) + .16 * Math.sin(phase * 2);
    crumb = .65 * crumb + .35 * (Math.random() * 2 - 1);
    const envelope = Math.min(1, t / .0025, (.064 - t) / .008);
    data[i] = envelope * (.033 * body * Math.exp(-t * 65) + .036 * crumb * Math.exp(-t * 142));
  }
  return buf;
}
export function burgerBite() {
  if (!enabled) return;
  try {
    const a = ctx(), bite = a.createBufferSource();
    biteBuffer ??= makeBite(a);
    bite.buffer = biteBuffer;
    bite.playbackRate.value = .95 + Math.random() * .1;
    bite.connect(a.destination);
    bite.start();
  } catch { }
}

export function deathSound() {
  if (!enabled) return;
  try {
    const a = ctx(), t = a.currentTime;
    for (const [f, delay] of [[330, 0], [220, .12], [110, .3]]) {
      const o = a.createOscillator(), g = a.createGain(), filter = a.createBiquadFilter();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t + delay);
      o.frequency.exponentialRampToValueAtTime(35, t + delay + .65);
      filter.type = 'lowpass'; filter.frequency.value = 1400;
      g.gain.setValueAtTime(.0001, t + delay);
      g.gain.exponentialRampToValueAtTime(.12, t + delay + .015);
      g.gain.exponentialRampToValueAtTime(.0001, t + delay + .8);
      o.connect(filter); filter.connect(g); g.connect(a.destination);
      o.start(t + delay); o.stop(t + delay + .85);
    }
  } catch { }
}

const lowNoise = (a, seconds) => {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate), data = buf.getChannelData(0);
  let low = 0;
  for (let i = 0; i < data.length; i++) { low = .65 * low + .35 * (Math.random() * 2 - 1); data[i] = low; }
  return buf;
};

// Wet impact: descending low body with a short filtered noise splash.
export function splatSound() {
  if (!enabled) return;
  try {
    const a = ctx(), now = a.currentTime;
    const splash = a.createBufferSource(), filter = a.createBiquadFilter(), gain = a.createGain(), body = a.createOscillator(), bodyGain = a.createGain();
    splash.buffer = lowNoise(a, .2);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + .19);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.linearRampToValueAtTime(.28, now + .006);
    gain.gain.exponentialRampToValueAtTime(.0001, now + .2);
    splash.connect(filter); filter.connect(gain); gain.connect(a.destination);
    body.type = 'sine';
    body.frequency.setValueAtTime(130, now);
    body.frequency.exponentialRampToValueAtTime(38, now + .16);
    bodyGain.gain.setValueAtTime(.16, now);
    bodyGain.gain.exponentialRampToValueAtTime(.0001, now + .19);
    body.connect(bodyGain); bodyGain.connect(a.destination);
    splash.start(now); splash.stop(now + .21); body.start(now); body.stop(now + .21);
  } catch { }
}

// Deep rifle pow: low noise burst, bass punch and a short mid body for small speakers.
let gunNoise, gunBus, lastGunShot = -Infinity;
const gunVoices = new Set();
export function stopGunSound() { for (const n of gunVoices) { try { n.stop(); } catch { } } gunVoices.clear(); }
export function gunShot() {
  if (!enabled) return;
  try {
    const a = ctx(), now = a.currentTime;
    if (now - lastGunShot < .09) return;
    lastGunShot = now;
    if (!gunBus) {
      gunBus = a.createDynamicsCompressor();
      gunBus.threshold.value = -12; gunBus.knee.value = 12; gunBus.ratio.value = 3; gunBus.attack.value = .006; gunBus.release.value = .12;
      const out = a.createGain(); out.gain.value = .6075;
      gunBus.connect(out); out.connect(a.destination);
    }
    gunNoise ??= lowNoise(a, .23);
    const crack = a.createBufferSource(), filter = a.createBiquadFilter(), gain = a.createGain();
    crack.buffer = gunNoise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + .2);
    filter.Q.value = .7;
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.linearRampToValueAtTime(.42, now + .003);
    gain.gain.exponentialRampToValueAtTime(.0001, now + .22);
    crack.connect(filter); filter.connect(gain); gain.connect(gunBus);
    const body = a.createOscillator(), bodyGain = a.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(140, now);
    body.frequency.exponentialRampToValueAtTime(48, now + .18);
    bodyGain.gain.setValueAtTime(.0001, now);
    bodyGain.gain.linearRampToValueAtTime(.38, now + .004);
    bodyGain.gain.exponentialRampToValueAtTime(.0001, now + .23);
    body.connect(bodyGain); bodyGain.connect(gunBus);
    const punch = a.createOscillator(), punchGain = a.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(260, now);
    punch.frequency.exponentialRampToValueAtTime(85, now + .09);
    punchGain.gain.setValueAtTime(.0001, now);
    punchGain.gain.linearRampToValueAtTime(.18, now + .003);
    punchGain.gain.exponentialRampToValueAtTime(.0001, now + .12);
    punch.connect(punchGain); punchGain.connect(gunBus);
    for (const [node, duration] of [[crack, .23], [body, .24], [punch, .13]]) {
      gunVoices.add(node);
      node.start(now); node.stop(now + duration);
      node.onended = () => { gunVoices.delete(node); node.disconnect(); };
    }
  } catch { }
}

// Music: same track, rate and level as the 2D game, muffled while the game-over screen is up.
const track = new Audio('assets/music.mp3');
track.loop = true; track.playbackRate = .9; track.preservesPitch = true; track.preload = 'auto'; track.volume = .19125;
let mix;
function connectMix() {
  if (mix) return;
  try {
    const a = ctx(), source = a.createMediaElementSource(track), filter = a.createBiquadFilter(), gain = a.createGain();
    filter.type = 'lowpass'; filter.frequency.value = 20000;
    source.connect(filter); filter.connect(gain); gain.connect(a.destination);
    mix = { filter, gain };
  } catch { }
}
export function playMusic() {
  if (!enabled) return;
  connectMix();
  track.play().catch(() => { });
}
export function deathMix(dead) {
  if (!mix) return;
  const t = audio.currentTime;
  mix.gain.gain.cancelScheduledValues(t); mix.gain.gain.setTargetAtTime(dead ? .16 : 1, t, .3);
  mix.filter.frequency.cancelScheduledValues(t); mix.filter.frequency.setTargetAtTime(dead ? 650 : 20000, t, .3);
}
