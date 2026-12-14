import { createEffects, sampleRate } from './sounds.js?v=20261214-cutouts';

// UI and in-game effects share a limiter. Music has its own output and mute.
export class ArcadeAudio {
  constructor() {
    this.enabled = true;
    this.context = null;
    this.clips = createEffects();
    this.voices = new Set();
    this.last = new Map();
    this.hidden = document.hidden;
  }

  unlock() {
    if (!this.context) {
      try {
        const c = new (window.AudioContext || window.webkitAudioContext)({latencyHint:'interactive'});
        const limiter = c.createDynamicsCompressor();
        limiter.threshold.value = -8;
        limiter.knee.value = 5;
        limiter.ratio.value = 14;
        limiter.attack.value = .002;
        limiter.release.value = .11;
        limiter.connect(c.destination);
        this.output = limiter;
        this.context = c;
      } catch { return; } // A browser without web audio can still play.
    }
    const c = this.context;
    if (c.state === 'suspended' || c.state === 'interrupted') {
      this.gesture = performance.now();
      c.resume().catch(() => {});
    }
  }

  setEnabled(value, confirm = false) {
    if (this.enabled === value) return;
    this.stop();
    if (confirm && !value) this.play('off');
    this.enabled = value;
    if (confirm && value) this.play('on');
  }

  setHidden(value) {
    this.hidden = value;
    if (value) this.stop();
  }

  stop(worldOnly = false) {
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const {source, gain, world} of this.voices) {
      if (worldOnly && !world) continue;
      gain.gain.setTargetAtTime(0, now, .003);
      source.stop(now + .014);
    }
    if (!worldOnly) this.last.clear();
  }

  play(name, {volume=1, pan=0, rate=1, delay=0, world=false, gap=.04, key=name} = {}) {
    const c = this.context;
    if (!this.enabled || !c || this.hidden || !this.clips.has(name)) return;
    // A first tap can arrive while resume() is still pending. Schedule it on
    // the audio clock, but never accumulate idle game sounds in a blocked tab.
    if (c.state !== 'running' && !(performance.now() - this.gesture < 400)) return;
    const now = c.currentTime;
    if (now - (this.last.get(key) ?? -Infinity) < gap) return;
    if (this.voices.size >= (volume < .7 ? 16 : 24)) return;
    this.last.set(key, now);

    let clip = this.clips.get(name);
    if (clip instanceof Float32Array) {
      const buffer = c.createBuffer(1, clip.length, sampleRate);
      buffer.copyToChannel(clip, 0);
      this.clips.set(name, buffer);
      clip = buffer;
    }
    const source = c.createBufferSource();
    const gain = c.createGain();
    source.buffer = clip;
    source.playbackRate.value = rate;
    gain.gain.value = volume * .76;
    source.connect(gain);
    const panner = pan && c.createStereoPanner ? c.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(this.output);
    } else gain.connect(this.output);
    const voice = {source, gain, world};
    this.voices.add(voice);
    source.onended = () => {
      this.voices.delete(voice);
      source.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
    source.start(now + delay);
    return true;
  }

  step(surface, boosted) {
    this.play(surface, {world:true, gap:.095, volume:boosted ? .72 : .56, rate:.94 + Math.random()*.12});
  }

  onEvent(ev, game) {
    const p = game.player;
    const local = ev.player || ev.owner === p;
    const dx = (ev.x ?? p.rx) - p.rx, dy = (ev.y ?? p.ry) - p.ry;
    const distance = Math.hypot(dx,dy);
    const pan = local ? 0 : Math.max(-.68, Math.min(.68, dx*.12));
    const level = local ? 1 : Math.max(.31, 1-distance*.073);
    // Player cues stay centered and cannot be suppressed by the same event
    // on a rival. Group simultaneous debris so a busy board stays legible.
    const at = (name, volume=1, delay=0, rate=1, gap=.06) =>
      this.play(name, {world:true, volume:volume*level, pan, delay, rate, gap, key:local ? 'p-'+name : name});
    const vary = () => .93 + .14*Math.random();
    switch (ev.type) {
      case 'drop': at('drop',local ? 1 : .67); break;
      case 'tick': if (local || distance<3.5) at('tick', local ? .82 : .49, 0, ev.final ? 1.26 : 1, .12); break;
      case 'explosion': at(ev.kind==='rpg' ? 'impact' : 'explosion', .94, 0, vary()); break;
      case 'rpgFire': at('rpgFire', local ? 1 : .76); break;
      case 'crateDamage': at('crateDamage',1,.045,vary()); break;
      case 'crate': at(ev.reinforced ? 'crateMetal' : 'crate',1,.058,vary()); break;
      case 'reveal': at('reveal',.91,.235); break;
      case 'pickup': {
        const kind = ['range','speed','rpg'].includes(ev.pickupType) ? ev.pickupType : 'pickup';
        at(kind, local ? 1 : .42, 0, local ? 1 : .78);
        break;
      }
      case 'slow': at('slow'); break;
      case 'empty': case 'blocked': at(ev.type,.86,0,1,.15); break;
      case 'hit': at('hit',local ? 1.08 : .73,.035,local ? 1 : 1.22); break;
      case 'death': at('death',local ? 1 : .73,.145,local ? .92 : 1.28); break;
      case 'overtime': at('overtime'); break;
      case 'wallWarning': if (ev.ring>1) at('wallWarning'); break;
      case 'wallClose': at('wallClose'); break;
      case 'lost': at('lost',1,ev.reason==='timer' ? 0 : .38); break;
      case 'roundWon': case 'won': at(ev.type==='won' ? 'win' : 'roundWon',1,.32); break;
    }
  }
}
