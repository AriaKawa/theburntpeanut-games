// Render the short effects once at load time. One clip is one playback voice,
// even for a scatter of splinters or a chord with several overlapping notes.
export const sampleRate = 32000;
export function createEffects() {
  const bank = new Map();
  const scratch = new Float32Array(sampleRate * 2);
  const tau = 2 * Math.PI;
  let end = 0, seed = 37627;

  function clip(name, build) {
    end = 0;
    build();
    if (!end || end > scratch.length) throw new Error('Invalid duration for ' + name);
    bank.set(name, scratch.slice(0, end));
    scratch.fill(0, 0, end);
  }

  // Pitch bends and tuned partials for the paper arcade instruments.
  function tone(at, duration, from, to, gain, overtone = .18) {
    const offset = Math.round(at * sampleRate), length = Math.round(duration * sampleRate);
    end = Math.max(end, offset + length);
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const tail = 1 - i / length;
      phase += (to + (from - to) * tail ** 3) * tau / sampleRate;
      const attack = Math.min(1, i / 72);
      const shape = Math.sin(phase) + overtone * tail * (Math.sin(phase*2) + .42*Math.sin(phase*3));
      scratch[offset+i] += shape * gain * attack * tail * tail;
    }
  }

  // Difference of two low-pass filters. A short bright band makes a crack,
  // a long low band supplies the rolling tail underneath an impact.
  function noise(at, duration, low, high, gain) {
    const offset = Math.round(at * sampleRate), length = Math.round(duration * sampleRate);
    end = Math.max(end, offset + length);
    const a = 1 - Math.exp(-tau*low/sampleRate), b = 1 - Math.exp(-tau*high/sampleRate);
    let lo = 0, hi = 0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      const n = seed / 2147483648 - 1;
      lo += a * (n - lo);
      hi += b * (n - hi);
      const tail = 1 - i / length;
      scratch[offset+i] += (hi - lo) * gain * Math.min(i/32,1) * tail * tail;
    }
  }

  function chime(at, hz, gain = .075, duration = .23) {
    tone(at, duration, hz, hz, gain, .13);
    tone(at, duration*.46, hz*2.51, hz*2.49, gain*.19, 0);
  }
  function notes(pitches, spacing = .065, gain = .072, length = .22) {
    pitches.forEach((hz,i) => chime(i*spacing,hz,gain,length));
  }
  function tap(at = 0, gain = .06) {
    tone(at,.054,480,205,gain,.38);
    noise(at,.027,1100,7200,gain*.48);
  }

  // Menus and settings. Short attacks keep rapid navigation responsive.
  clip('hover', () => tone(0,.043,730,915,.026,.05));
  clip('click', () => tap());
  clip('select', () => { tap(); notes([523,784],.055,.062,.16); });
  clip('map', () => { noise(0,.13,550,3500,.056); tone(0,.15,230,610,.08); chime(.07,880,.058); });
  clip('open', () => notes([392,587,784],.045,.058,.14));
  clip('close', () => notes([659,392],.05,.055,.14));
  clip('back', () => { tap(); tone(0,.14,460,176,.068); });
  clip('play', () => { tap(); tone(0,.115,165,392,.086,.27); });
  clip('retry', () => { tap(); tone(.01,.13,247,494,.077); });
  clip('next', () => { tap(); notes([392,523],.05,.07,.14); });
  clip('pause', () => notes([659,494],.075,.065,.18));
  clip('resume', () => notes([494,659],.065,.065,.17));
  clip('on', () => { tap(); chime(.025,988,.064,.125); });
  clip('off', () => { tap(0,.04); tone(0,.085,622,311,.062); });
  clip('camera', () => { noise(0,.045,820,6300,.08); tap(.035); chime(.046,880,.044,.095); });
  clip('fullscreen', () => { tone(0,.16,315,817,.065); chime(.08,988,.052,.125); });
  clip('windowed', () => tone(0,.15,785,345,.067));
  clip('countdown', () => { tap(); chime(0,660,.095,.155); });
  clip('start', () => { notes([392,523,659,1046],.058,.088,.26); tone(0,.135,165,73,.087); });

  // Light, surface-specific foot contacts.
  clip('garden', () => { noise(0,.065,450,5100,.032); tone(0,.074,162,70,.031); });
  clip('foundry', () => { tap(0,.03); chime(.01,530,.016,.086); });
  clip('neon', () => { tone(0,.066,243,100,.033); tone(.01,.05,652,370,.013); });

  // Revealing an item, collecting each kind, and losing the speed bonus.
  clip('reveal', () => { tone(0,.1,470,1150,.053); chime(.045,1568,.034,.155); });
  clip('range', () => notes([523,784,1046,1568],.062,.091,.235));
  clip('speed', () => {
    noise(0,.27,650,6100,.09);
    tone(0,.24,225,1180,.073,.25);
    notes([659,880,1319],.064,.075,.15);
  });
  clip('slow', () => { tone(0,.205,770,224,.043); noise(0,.14,780,3600,.035); });
  clip('rpg', () => {
    tap(0,.105); tap(.064,.084); noise(.048,.1,1700,7900,.085);
    chime(.09,659,.085); chime(.164,988,.09);
  });
  clip('pickup', () => notes([784,1175],.055,.07,.18));
  clip('empty', () => { tone(0,.092,184,146,.075,.57); tone(.086,.1,165,135,.068,.57); });
  clip('blocked', () => { tap(); tone(.015,.12,265,118,.064,.45); });
  clip('noAmmo', () => { tap(); noise(.035,.052,1300,5400,.067); tone(.035,.083,172,96,.055,.55); });

  // Lift, then land on the same beat as the paper fighter's hands.
  clip('drop', () => {
    tone(0,.085,190,445,.058);
    tone(.158,.142,226,57,.155,.29); noise(.158,.078,400,3500,.123);
    tone(.207,.07,302,173,.043);
  });
  clip('tick', () => { tone(0,.07,1060,855,.047,.22); noise(0,.044,2400,8100,.036); });
  clip('rpgFire', () => {
    noise(0,.085,280,7800,.18); noise(.025,.295,370,2500,.235);
    tone(0,.23,295,81,.11,.42); tone(.032,.16,555,1280,.034);
  });
  clip('explosion', () => {
    noise(0,.053,870,7800,.22); noise(0,.29,240,2150,.38); noise(.026,.52,44,540,.52);
    tone(0,.32,146,36,.233,.34); tone(.043,.32,86,29,.107);
  });
  clip('impact', () => {
    noise(0,.14,950,7200,.25); noise(.03,.36,150,1560,.43);
    tone(0,.22,305,45,.19,.38); tone(.04,.28,109,34,.133);
  });

  // Hollow knock and dry splinters for wood. A strapped box rings on the
  // first hit and scatters a handful of short metallic notes on the last.
  function splinters() {
    noise(0,.085,580,8700,.23);
    tone(0,.103,191,163,.138,.36);
    tone(.003,.065,328,294,.078,.23);
    // Overlapping dry snaps give the break a ragged edge. Lower resonances
    // continue as the larger wooden pieces tumble away.
    const times = [.009,.021,.029,.048,.071,.082,.107,.143,.196,.255,.302];
    const pitches = [1100,428,773,301,950,512,220,653,319,452,230];
    times.forEach((at,i) => {
      const hz = pitches[i], level = .17*Math.exp(-at*6);
      noise(at,.028+i*.002,420+hz,8500,level*1.62);
      tone(at,.047+at*.14,hz,hz*.88,level*.55,.28);
    });
  }
  clip('crate', splinters);
  clip('crateDamage', () => {
    noise(0,.078,900,6900,.16); tone(0,.124,280,133,.086);
    chime(0,732,.117,.35); chime(.002,1270,.07,.28); chime(.004,1920,.047,.15);
  });
  clip('crateMetal', () => {
    splinters(); chime(.011,954,.105,.28);
    chime(.055,1750,.08,.21); chime(.153,1230,.064,.225); chime(.226,810,.052,.18);
  });
  clip('hit', () => {
    noise(0,.1,620,8500,.23); tone(0,.132,310,71,.19,.52);
    tone(.016,.163,860,208,.102,.29);
  });
  clip('death', () => {
    tone(0,.27,550,91,.1,.46); tone(.044,.25,794,158,.049,.12);
    noise(.124,.158,430,4200,.09);
  });
  clip('overtime', () => notes([440,220,440,220],.145,.086,.22));
  clip('wallWarning', () => { tone(0,.17,290,576,.072,.5); tone(.22,.17,290,576,.062,.5); });
  clip('wallClose', () => {
    noise(0,.31,95,1240,.39); noise(.049,.18,1310,6200,.14);
    tone(0,.32,167,37,.19,.39); tone(.07,.18,296,74,.083);
  });
  clip('roundWon', () => notes([523,659,784,1046],.093,.094,.31));
  clip('win', () => {
    notes([523,659,784,1046,784,1046,1319],.11,.096,.34);
    chime(.66,523,.071,.56); chime(.66,784,.059,.57);
  });
  clip('lost', () => {
    notes([494,392,330,247],.138,.085,.305);
    tone(.412,.44,247,183,.064,.27);
  });
  return bank;
}
