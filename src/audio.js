// Procedural audio: public-domain carol arrangements, synthesized effects, and
// Elf Dispatch Radio with Animalese-style gibberish. No audio files are loaded.

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteMidi(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) return 60;
  let semi = SEMI[m[1]];
  if (m[2] === '#') semi += 1;
  if (m[2] === 'b') semi -= 1;
  return 12 * (parseInt(m[3], 10) + 1) + semi;
}

export function midiFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function noteFreq(name) {
  return midiFreq(noteMidi(name));
}

const CHORDS = {
  C: [60, 64, 67], F: [53, 57, 60], G: [55, 59, 62], Am: [57, 60, 64],
  E: [52, 56, 59], Dm: [50, 53, 57], Em: [52, 55, 59], D: [50, 54, 57],
  Gm: [55, 58, 62], Bb: [58, 62, 65], A: [57, 61, 64], Bm: [59, 62, 66],
};

/** Parse "E4:2 G4:2 ..." where the number is a duration in eighth-note steps. */
function parseLead(str) {
  const events = [];
  let step = 0;
  for (const token of str.trim().split(/\s+/)) {
    if (!token) continue;
    const [name, lenStr] = token.split(':');
    const len = lenStr ? parseFloat(lenStr) : 1;
    if (name !== '-') events.push({ step, note: name, len });
    step += len;
  }
  return { events, steps: step };
}

const JINGLE = `
  E4:2 E4:2 E4:4 E4:2 E4:2 E4:4 E4:2 G4:2 C4:2 D4:2 E4:8
  F4:2 F4:2 F4:4 F4:2 E4:2 E4:4 E4:2 D4:2 D4:2 E4:2 D4:4 G4:4
  E4:2 E4:2 E4:4 E4:2 E4:2 E4:4 E4:2 G4:2 C4:2 D4:2 E4:8
  F4:2 F4:2 F4:4 F4:2 E4:2 E4:4 E4:2 D4:2 D4:2 E4:2 D4:2 G4:2 C5:4
`;
const JINGLE_CHORDS = ['C', 'C', 'C', 'C', 'F', 'C', 'G', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C'];

const CAROL_CHORDS = ['Am', 'F', 'G', 'Em', 'F', 'Dm', 'Dm', 'E'];
const CAROL = `
  A4:2 A4:2 A4:2 A4:2 C5:2 C5:2 C5:2 C5:2 B4:2 B4:2 B4:2 B4:2 E4:2 E4:2 E4:2 E4:2
  F4:2 F4:2 F4:2 F4:2 D4:2 D4:2 D4:2 D4:2 D4:2 D4:2 D4:2 D4:2 E4:2 E4:2 E4:2 E4:2
`;

const FAIL_LEAD = `G4:2 F4:2 E4:2 D4:2 C4:4 G3:4 C4:4 -:4`;

// ---------------------------------------------------------------------------
// Public-domain carol catalog
// ---------------------------------------------------------------------------

const DECK_THE_HALLS_CHORDS = ['F', 'Dm', 'Gm', 'F', 'F', 'Dm', 'Gm', 'F', 'C', 'F', 'F', 'C', 'F', 'Dm', 'Bb', 'F'];
const DECK_THE_HALLS = `
  C5:3 Bb4:1 A4:2 G4:2 F4:2 G4:2 A4:2 F4:2 G4:1 A4:1 Bb4:1 G4:1 A4:3 G4:1 F4:2 E4:2 F4:4
  C5:3 Bb4:1 A4:2 G4:2 F4:2 G4:2 A4:2 F4:2 G4:1 A4:1 Bb4:1 G4:1 A4:3 G4:1 F4:2 E4:2 F4:4
  G4:3 A4:1 Bb4:2 G4:2 A4:3 Bb4:1 C5:2 G4:2 A4:1 Bb4:1 C5:2 D5:1 E5:1 F5:2 E5:2 D5:2 C5:4
  C5:3 Bb4:1 A4:2 G4:2 F4:2 G4:2 A4:2 F4:2 D5:1 D5:1 D5:1 D5:1 C5:3 Bb4:1 A4:2 G4:2 F4:4
`;

const JOY_CHORDS = ['C', 'G', 'G', 'C', 'F', 'C', 'G', 'F', 'G', 'C'];
const JOY = `
  C5:2 B4:1 A4:1 G4:3 F4:1 E4:2 D4:2 C4:3 G4:1
  A4:3 A4:1 B4:3 B4:1 C5:3 C5:1 C5:1 B4:1 A4:1 G4:1
  G4:1 F4:1 E4:1 C5:1 C5:1 B4:1 A4:1 G4:1 G4:1 F4:1 E4:1 E4:1 E4:1 E4:1 E4:1 F4:1
  G4:2 F4:1 E4:1 D4:1 D4:1 D4:1 E4:1 F4:2 E4:1 D4:1 C4:1 C5:2 A4:1
  G4:1 F4:1 E4:1 F4:1 E4:2 D4:2 C4:8
`;

const ANGELS_CHORDS = ['F', 'F', 'F', 'F', 'F', 'F', 'F', 'F', 'F', 'Bb', 'F', 'C', 'F', 'C', 'F', 'F'];
const ANGELS = `
  A4:2 A4:2 A4:2 C5:2 C5:3 Bb4:1 A4:4 A4:2 G4:2 A4:2 C5:2 A4:3 G4:1 F4:4
  A4:2 A4:2 A4:2 C5:2 C5:3 Bb4:1 A4:4 A4:2 G4:2 A4:2 C5:2 A4:3 G4:1 F4:4
  C5:4 D5:1 C5:1 Bb4:1 A4:1 Bb4:4 C5:1 Bb4:1 A4:1 G4:1 A4:4 Bb4:1 A4:1 G4:1 F4:1
  G4:3 C5:1 C5:4 F4:2 G4:2 A4:2 Bb4:2 A4:4 G4:2 -:2 F4:2 G4:2 A4:2 Bb4:2 A4:2 G4:2 F4:4
`;

const GOD_REST_CHORDS = ['Em', 'Em', 'G', 'Em', 'G', 'Em', 'G', 'Em', 'G', 'C', 'Em', 'Em', 'D', 'G', 'G', 'Em', 'D', 'G', 'G', 'Em'];
const GOD_REST = `
  -:6 E4:2 E4:2 B4:2 B4:2 A4:2 G4:2 F#4:2 E4:2 D4:2 E4:2 F#4:2 G4:2 A4:2
  B4:6 E4:2 E4:2 B4:2 B4:2 A4:2 G4:2 F#4:2 E4:2 D4:2 E4:2 F#4:2 G4:2 A4:2
  B4:4 -:2 B4:2 C5:2 A4:2 B4:2 C5:2 D5:2 E5:2 B4:2 A4:2 G4:2 E4:2 F#4:2 G4:2
  A4:4 G4:2 A4:2 B4:4 C5:2 B4:2 B4:2 A4:2 G4:2 F#4:2 E4:4 G4:1 F#4:1 E4:2
  A4:4 G4:2 A4:2 B4:2 C5:2 D5:2 E5:2 B4:2 A4:2 G4:2 F#4:2 E4:8
`;

const HARK_CHORDS = ['F', 'F', 'C', 'F', 'F', 'F', 'C', 'F', 'F', 'Bb', 'F', 'Bb', 'Dm', 'Bb', 'C', 'F', 'Dm', 'Bb', 'C', 'F'];
const HARK = `
  C4:2 F4:2 F4:3 E4:1 F4:2 A4:2 A4:2 G4:2 C5:2 C5:2 C5:3 Bb4:1 A4:2 G4:2 A4:4
  C4:2 F4:2 F4:3 E4:1 F4:2 A4:2 A4:2 G4:2 C5:2 G4:2 G4:3 E4:1 E4:2 D4:2 C4:4
  C5:2 C5:2 C5:2 F4:2 Bb4:2 A4:2 A4:2 G4:2 C5:2 C5:2 C5:2 F4:2 Bb4:2 A4:2 A4:2 G4:2
  D5:2 D5:2 D5:2 C5:2 Bb4:2 A4:2 Bb4:4 G4:2 A4:1 Bb4:1 C5:3 F4:1 F4:2 G4:2 A4:4
  D5:3 D5:1 D5:2 C5:2 Bb4:2 A4:2 Bb4:4 G4:2 A4:1 Bb4:1 C5:3 F4:1 F4:2 G4:2 F4:4
`;

const O_COME_CHORDS = ['G', 'G', 'D', 'G', 'G', 'Em', 'D', 'D', 'D', 'G', 'G', 'G', 'D', 'G', 'G', 'G', 'G', 'C', 'G', 'G', 'G'];
const O_COME = `
  -:6 G4:2 G4:4 D4:2 G4:2 A4:4 D4:4 B4:2 A4:2 B4:2 C5:2 B4:4 A4:2 G4:2
  G4:4 F#4:2 E4:2 F#4:2 G4:2 A4:2 B4:2 F#4:4 E4:3 D4:1 D4:6 -:2
  D5:4 C5:2 B4:2 C5:4 B4:4 A4:2 B4:2 G4:2 A4:2 F#4:3 E4:1 D4:2 G4:2 G4:2 F#4:2 G4:2 A4:2
  G4:4 D4:2 B4:2 B4:2 A4:2 B4:2 C5:2 B4:4 A4:2 B4:2 C5:2 B4:2 A4:2 G4:2 F#4:4 G4:2 C5:2
  B4:4 A4:3 G4:1 G4:6 -:2
`;

/** Catalog of public-domain carols, each written as 8-step bars. */
export const CAROLS = {
  carolOfTheBells: { name: 'Carol of the Bells', bars: 8, chords: CAROL_CHORDS, lead: CAROL },
  jingleBells: { name: 'Jingle Bells', bars: 16, chords: JINGLE_CHORDS, lead: JINGLE },
  deckTheHalls: { name: 'Deck the Halls', bars: 16, chords: DECK_THE_HALLS_CHORDS, lead: DECK_THE_HALLS },
  joyToTheWorld: { name: 'Joy to the World', bars: 10, chords: JOY_CHORDS, lead: JOY },
  angelsWeHaveHeard: { name: 'Angels We Have Heard on High', bars: 16, chords: ANGELS_CHORDS, lead: ANGELS },
  godRestYeMerry: { name: 'God Rest Ye Merry Gentlemen', bars: 20, chords: GOD_REST_CHORDS, lead: GOD_REST },
  harkHerald: { name: 'Hark! The Herald Angels Sing', bars: 20, chords: HARK_CHORDS, lead: HARK },
  oComeAllYeFaithful: { name: 'O Come, All Ye Faithful', bars: 21, chords: O_COME_CHORDS, lead: O_COME },
};

// Song mix for every looping cue: 40% Carol of the Bells, 20% Jingle Bells,
// and 40% shared evenly by the other carols.
const OTHER_CAROLS = ['deckTheHalls', 'joyToTheWorld', 'angelsWeHaveHeard', 'godRestYeMerry', 'harkHerald', 'oComeAllYeFaithful'];

export function pickCarolId(rng = Math.random) {
  const roll = Math.max(0, Math.min(0.999999, rng()));
  if (roll < 0.4) return 'carolOfTheBells';
  if (roll < 0.6) return 'jingleBells';
  const idx = Math.min(OTHER_CAROLS.length - 1, Math.floor(((roll - 0.6) / 0.4) * OTHER_CAROLS.length));
  return OTHER_CAROLS[Math.max(0, idx)];
}

/** Pick a carol for the next cue. Rerolls once if it matches the previous cue. */
export function pickCarol(rng = Math.random, lastId = null) {
  let id = pickCarolId(rng);
  if (id === lastId) id = pickCarolId(rng);
  return id;
}

// Instrument, tempo, and mix settings for each play context. The carol melody
// and chords come from the weighted catalog above.
const ARRANGEMENTS = {
  title: { bpm: 94, style: 'bell', drums: 'none', pad: true, bassPattern: 'half', bells: true, gain: 0.9, carol: 'weighted' },
  bifrost: { bpm: 128, style: 'bell', drums: 'none', pad: true, bassPattern: 'eighths', bells: true, gain: 0.85, carol: 'weighted' },
  baghdad: { bpm: 114, style: 'pluck', drums: 'light', pad: true, bassPattern: 'quarters', bells: true, gain: 0.8, carol: 'weighted' },
  fallujah: { bpm: 124, style: 'pluck', drums: 'medium', pad: true, bassPattern: 'eighths', bells: true, gain: 0.8, carol: 'weighted' },
  telAvivDome: { bpm: 136, style: 'brass', drums: 'driving', pad: true, bassPattern: 'eighths', bells: true, gain: 0.78, carol: 'weighted' },
  tunnel: { bpm: 144, style: 'arp', drums: 'driving', pad: false, bassPattern: 'eighths', bells: false, gain: 0.8, carol: 'weighted' },
  telAvivLift: { bpm: 108, style: 'bell', drums: 'light', pad: true, bassPattern: 'quarters', bells: true, gain: 0.85, carol: 'weighted' },
  iceDrift: { bpm: 126, style: 'pluck', drums: 'driving', pad: true, bassPattern: 'eighths', bells: true, gain: 0.82, carol: 'weighted' },
  victory: { bpm: 128, style: 'brass', drums: 'medium', pad: true, bassPattern: 'eighths', bells: true, gain: 0.9, carol: 'weighted' },
  result: { bpm: 100, style: 'bell', drums: 'none', pad: true, bassPattern: 'half', bells: true, gain: 0.8, carol: 'last', barsLimit: 4 },
  fail: { bpm: 84, bars: 3, chords: ['C', 'G', 'C'], lead: FAIL_LEAD, style: 'brass', drums: 'none', pad: true, bassPattern: 'half', bells: false, gain: 0.8, once: true },
};

function compileTrack(def) {
  const parsed = parseLead(def.lead);
  const totalSteps = def.bars * 8;
  const chords = def.chords.slice(0, def.bars);
  while (chords.length < def.bars) chords.push(chords[chords.length - 1] || 'C');
  return {
    ...def,
    events: parsed.events.filter((e) => e.step < totalSteps),
    stepsParsed: parsed.steps,
    totalSteps,
    chords,
  };
}

export function makeTrack(name, lastCarolId = null, rng = Math.random, forceCarolId = null) {
  const arr = ARRANGEMENTS[name];
  if (!arr) return null;
  if (!arr.carol) return compileTrack({ ...arr, trackName: name, carolId: null });
  let carolId;
  if (forceCarolId && CAROLS[forceCarolId]) carolId = forceCarolId;
  else if (arr.carol === 'last' && lastCarolId && CAROLS[lastCarolId]) carolId = lastCarolId;
  else carolId = pickCarol(rng, lastCarolId);
  const carol = CAROLS[carolId] || CAROLS.carolOfTheBells;
  const bars = arr.barsLimit ? Math.min(arr.barsLimit, carol.bars) : carol.bars;
  return compileTrack({
    ...arr,
    trackName: name,
    carolId,
    carolName: carol.name,
    bars,
    chords: carol.chords.slice(0, bars),
    lead: carol.lead,
  });
}

export const ARRANGEMENT_NAMES = Object.keys(ARRANGEMENTS);
export const TRACKS = {};
for (const key of ARRANGEMENT_NAMES) TRACKS[key] = makeTrack(key, null, () => 0);

// ---------------------------------------------------------------------------
// Music loop
// ---------------------------------------------------------------------------

export class MusicLoop {
  constructor(ctx, engine, track) {
    this.ctx = ctx;
    this.engine = engine;
    this.track = track;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0.0001;
    this.gain.connect(engine.musicBus);
    this.stepDur = 60 / track.bpm / 2;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.08;
    this.finished = false;
    this.stopping = false;
    this.gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.gain.gain.exponentialRampToValueAtTime(Math.max(0.001, track.gain ?? 0.8), ctx.currentTime + 0.6);
    this.byStep = new Map();
    for (const ev of track.events) {
      if (!this.byStep.has(ev.step)) this.byStep.set(ev.step, []);
      this.byStep.get(ev.step).push(ev);
    }
  }

  fadeOut(seconds = 0.5) {
    if (this.stopping) return;
    this.stopping = true;
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(Math.max(0.0001, this.gain.gain.value), now);
    this.gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    setTimeout(() => {
      try { this.finished = true; this.gain.disconnect(); } catch { /* already gone */ }
    }, seconds * 1000 + 80);
  }

  update() {
    if (this.finished || this.stopping) return;
    const now = this.ctx.currentTime;
    while (this.nextTime < now + 0.22) {
      if (this.step >= this.track.totalSteps) {
        if (this.track.once) {
          this.fadeOut(0.8);
          return;
        }
        this.step = 0;
      }
      this.scheduleStep(this.step, this.nextTime);
      this.step++;
      this.nextTime += this.stepDur;
    }
  }

  scheduleStep(step, time) {
    const t = this.track;
    const engine = this.engine;
    const stepInBar = step % 8;
    const bar = Math.floor(step / 8);
    const chordName = t.chords[bar] || 'C';
    const chord = CHORDS[chordName] || CHORDS.C;
    const leadEvents = this.byStep.get(step);
    const stepDur = this.stepDur;

    if (leadEvents) {
      for (const ev of leadEvents) {
        const dur = Math.max(0.11, ev.len * stepDur * (t.style === 'bell' ? 1.6 : 0.95));
        engine.synthLead(this.gain, ev.note, time, dur, t.style, 0.2);
      }
    }
    // Pad chord on bar starts
    if (stepInBar === 0 && t.pad) {
      for (const m of chord) engine.synthPad(this.gain, midiFreq(m), time, 8 * stepDur, 0.036);
    }
    // Bass
    const bp = t.bassPattern;
    const bassHit = bp === 'eighths' ? stepInBar % 2 === 0
      : bp === 'quarters' ? stepInBar % 2 === 0 && (stepInBar === 0 || stepInBar === 2 || stepInBar === 4 || stepInBar === 6)
        : stepInBar === 0 || stepInBar === 4;
    if (bassHit && bp !== 'none') {
      const root = chord[0] - (bp === 'half' ? 24 : 24);
      engine.synthBass(this.gain, midiFreq(root), time, stepDur * (bp === 'half' ? 3.2 : 1.7), bp === 'eighths' ? 0.13 : 0.15);
    }
    // Bells on beats 1 and 3, with a soft sleigh-bell shake between them
    if (t.bells && (stepInBar === 0 || stepInBar === 4)) {
      const top = chord[chord.length - 1] + 24;
      engine.synthBell(this.gain, midiFreq(top), time, 0.055);
      if (stepInBar === 0) engine.synthBell(this.gain, midiFreq(chord[0] + 36), time + stepDur, 0.03);
    }
    if (t.bells && (stepInBar === 2 || stepInBar === 6)) {
      engine.synthShake(this.gain, time, stepInBar === 6 ? 0.016 : 0.012);
    }
    // Drums
    if (t.drums !== 'none') {
      const d = t.drums;
      const kickSteps = d === 'light' ? [0, 4] : d === 'medium' ? [0, 3, 4, 6] : [0, 2, 3, 4, 6, 7];
      const snareSteps = [2, 6];
      if (kickSteps.includes(stepInBar)) engine.synthKick(this.gain, time, d === 'driving' ? 0.36 : 0.3);
      if (snareSteps.includes(stepInBar)) engine.synthSnare(this.gain, time, d === 'driving' ? 0.15 : 0.11);
      if (d !== 'light' || stepInBar % 2 === 1) engine.synthHat(this.gain, time, d === 'driving' ? 0.045 : 0.03);
      if (d === 'driving' && stepInBar % 2 === 0) engine.synthHat(this.gain, time + stepDur / 2, 0.025);
    }
  }
}

// ---------------------------------------------------------------------------
// Audio engine
// ---------------------------------------------------------------------------

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 70;
    this.currentLoop = null;
    this.currentTrack = null;
    this.currentCarol = null;
    this.lastCarolId = null;
    this.radioUntil = 0;
    this.paused = false;
    this.missileProx = 0;
    this.bellTimer = 0;
    this.ready = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try { ctx = new AC(); } catch { return; }
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume / 100;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.knee.value = 20;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.85;
    this.musicBus.connect(this.master);
    // Gentle feedback delay gives the carols room without dry oscillators.
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.24;
    const delayDamp = ctx.createBiquadFilter();
    delayDamp.type = 'lowpass';
    delayDamp.frequency.value = 2400;
    delayDamp.Q.value = 0.5;
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.24;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.18;
    this.musicBus.connect(delay);
    delay.connect(delayDamp);
    delayDamp.connect(delayFb);
    delayFb.connect(delay);
    delayDamp.connect(delayWet);
    delayWet.connect(this.master);
    this.musicDelay = delay;
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.95;
    this.sfxBus.connect(this.master);
    this.radioBus = ctx.createGain();
    this.radioBus.gain.value = 1.0;
    this.radioBus.connect(this.master);

    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.setupAmbience();
    this.ready = true;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  setupAmbience() {
    const ctx = this.ctx;
    this.windSrc = ctx.createBufferSource();
    this.windSrc.buffer = this.noiseBuf;
    this.windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0001;
    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxBus);
    this.windSrc.start();

    this.whineOsc = ctx.createOscillator();
    this.whineOsc.type = 'sawtooth';
    this.whineOsc.frequency.value = 480;
    this.whineFilter = ctx.createBiquadFilter();
    this.whineFilter.type = 'bandpass';
    this.whineFilter.frequency.value = 700;
    this.whineFilter.Q.value = 2.4;
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0.0001;
    this.whineOsc.connect(this.whineFilter);
    this.whineFilter.connect(this.whineGain);
    this.whineGain.connect(this.sfxBus);
    this.whineOsc.start();
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(100, v));
    if (this.ctx) this.master.gain.setTargetAtTime(this.volume / 100, this.ctx.currentTime, 0.03);
  }

  setPaused(p) {
    this.paused = !!p;
  }

  setMissileProximity(v) {
    this.missileProx = Math.max(0, Math.min(1, v));
  }

  playMusic(name, forceCarolId = null) {
    if (!this.ctx) return;
    const forced = forceCarolId && CAROLS[forceCarolId] ? forceCarolId : null;
    if (this.currentTrack === name && this.currentLoop && !this.currentLoop.stopping && (!forced || this.currentCarol === forced)) return;
    const track = makeTrack(name, this.lastCarolId, Math.random, forced);
    if (!track) { this.currentLoop = null; this.currentTrack = null; this.currentCarol = null; return; }
    if (this.currentLoop) this.currentLoop.fadeOut(0.7);
    this.currentLoop = new MusicLoop(this.ctx, this, track);
    this.currentTrack = name;
    this.currentCarol = track.carolId || null;
    if (track.carolId) this.lastCarolId = track.carolId;
    this.currentLoop.update();
  }

  stopMusic(fade = 0.4) {
    if (this.currentLoop) this.currentLoop.fadeOut(fade);
    this.currentLoop = null;
    this.currentTrack = null;
    this.currentCarol = null;
  }

  update(dt, info = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.currentLoop) this.currentLoop.update();
    const duck = this.paused ? 0.3 : (now < this.radioUntil ? 0.52 : 0.86);
    this.musicBus.gain.setTargetAtTime(duck, now, 0.09);
    const f01 = info.active ? Math.max(0, Math.min(1, info.flight01 || 0)) : 0;
    this.windGain.gain.setTargetAtTime(info.active ? 0.035 + f01 * 0.085 : 0.0001, now, 0.12);
    this.windFilter.frequency.setTargetAtTime(260 + f01 * 720, now, 0.12);
    if (info.active && f01 > 0.05) {
      this.bellTimer -= dt * (0.55 + f01 * 0.9);
      if (this.bellTimer <= 0) {
        this.bellTimer = 0.4;
        this.sleighBell(0.03 + f01 * 0.03);
      }
    } else {
      this.bellTimer = Math.min(this.bellTimer, 0.25);
    }
    const prox = this.missileProx;
    this.whineGain.gain.setTargetAtTime(prox > 0.01 ? 0.025 + prox * 0.075 : 0.0001, now, 0.05);
    this.whineOsc.frequency.setTargetAtTime(430 + prox * 520, now, 0.05);
    this.whineFilter.frequency.setTargetAtTime(620 + prox * 600, now, 0.05);
  }

  // --- Low-level synth helpers -------------------------------------------

  tone({ dest, freq, endFreq = null, type = 'sine', start = null, dur = 0.2, gain = 0.1, attack = 0.008, filterFreq = null, filterType = 'lowpass', q = 0.7, detune = 0 } = {}) {
    if (!this.ctx) return null;
    const ctx = this.ctx;
    const t = start ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(10, freq), t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(10, endFreq), t + dur);
    if (detune) osc.detune.value = detune;
    const env = ctx.createGain();
    const atk = Math.min(Math.max(0.002, attack), dur * 0.6);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0003, gain), t + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.setValueAtTime(filterFreq, t);
      f.Q.value = q;
      osc.connect(f);
      node = f;
    }
    node.connect(env);
    env.connect(dest || this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.06);
    return osc;
  }

  noise({ dest, start = null, dur = 0.2, gain = 0.08, type = 'lowpass', freq = 1200, endFreq = null, q = 0.8, attack = 0.004 } = {}) {
    if (!this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t = start ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    f.Q.value = q;
    const env = ctx.createGain();
    const atk = Math.min(Math.max(0.002, attack), dur * 0.5);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0003, gain), t + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(env);
    env.connect(dest || this.sfxBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  chimes(notes, gap = 0.06, gain = 0.05, start = null, dest = null) {
    if (!this.ctx) return;
    const t = start ?? this.ctx.currentTime;
    notes.forEach((n, i) => {
      const f = typeof n === 'number' ? n : noteFreq(n);
      this.tone({ dest: dest || this.sfxBus, freq: f, type: 'sine', start: t + i * gap, dur: 0.5, gain, attack: 0.004 });
      this.tone({ dest: dest || this.sfxBus, freq: f * 2, type: 'triangle', start: t + i * gap, dur: 0.25, gain: gain * 0.3, attack: 0.003 });
    });
  }

  // --- Instruments used by MusicLoop --------------------------------------

  synthLead(dest, note, time, dur, style, gain) {
    if (!this.ctx) return;
    const f = noteFreq(note);
    if (style === 'bell') {
      this.tone({ dest, freq: f, type: 'sine', start: time, dur, gain: gain * 0.95, attack: 0.004 });
      this.tone({ dest, freq: f * 2, type: 'triangle', start: time, dur: dur * 0.6, gain: gain * 0.24, attack: 0.004 });
      this.tone({ dest, freq: f * 3.01, type: 'sine', start: time, dur: dur * 0.36, gain: gain * 0.1, attack: 0.003 });
    } else if (style === 'brass') {
      this.tone({ dest, freq: f, type: 'sawtooth', start: time, dur, gain: gain * 0.5, attack: 0.03, filterFreq: 320 + f * 2.2, filterType: 'lowpass', q: 1.2 });
      this.tone({ dest, freq: f, type: 'square', start: time, dur, gain: gain * 0.2, attack: 0.03, filterFreq: 900, detune: 5 });
      this.tone({ dest, freq: f * 0.5, type: 'triangle', start: time, dur, gain: gain * 0.25, attack: 0.025 });
    } else if (style === 'arp') {
      const d = Math.min(dur, 0.17);
      this.tone({ dest, freq: f, type: 'triangle', start: time, dur: d, gain: gain * 0.85, attack: 0.004 });
      this.tone({ dest, freq: f * 2, type: 'triangle', start: time, dur: d * 0.55, gain: gain * 0.35, attack: 0.003 });
      this.tone({ dest, freq: f, type: 'square', start: time, dur: d * 0.7, gain: gain * 0.13, attack: 0.003, filterFreq: 2400 });
    } else {
      // pluck
      this.tone({ dest, freq: f, type: 'triangle', start: time, dur: dur * 0.9, gain: gain * 0.95, attack: 0.006 });
      this.tone({ dest, freq: f * 2, type: 'triangle', start: time, dur: dur * 0.35, gain: gain * 0.22, attack: 0.004 });
      this.tone({ dest, freq: f, type: 'sawtooth', start: time, dur: dur * 0.55, gain: gain * 0.14, attack: 0.006, filterFreq: 1700 });
    }
  }

  synthPad(dest, freq, time, dur, gain) {
    if (!this.ctx) return;
    this.tone({ dest, freq, type: 'sawtooth', start: time, dur, gain: gain * 0.55, attack: 0.28, filterFreq: 680, q: 0.8, detune: -5 });
    this.tone({ dest, freq: freq * 1.006, type: 'triangle', start: time, dur, gain: gain * 0.6, attack: 0.3 });
  }

  synthBass(dest, freq, time, dur, gain) {
    if (!this.ctx) return;
    this.tone({ dest, freq, type: 'triangle', start: time, dur, gain, attack: 0.008, filterFreq: 420 });
    this.tone({ dest, freq: freq * 0.5, type: 'sine', start: time, dur, gain: gain * 0.5, attack: 0.01 });
  }

  synthBell(dest, freq, time, gain) {
    if (!this.ctx) return;
    this.tone({ dest, freq, type: 'sine', start: time, dur: 1.1, gain, attack: 0.003 });
    this.tone({ dest, freq: freq * 2.01, type: 'sine', start: time, dur: 0.6, gain: gain * 0.35, attack: 0.003 });
    this.tone({ dest, freq: freq * 3.02, type: 'triangle', start: time, dur: 0.3, gain: gain * 0.12, attack: 0.002 });
  }

  synthShake(dest, time, gain) {
    if (!this.ctx) return;
    this.noise({ dest, start: time, dur: 0.065, gain, type: 'highpass', freq: 5600, q: 0.7 });
    this.tone({ dest, freq: 2637, type: 'sine', start: time, dur: 0.1, gain: gain * 0.85, attack: 0.002 });
    this.tone({ dest, freq: 3520, type: 'sine', start: time + 0.014, dur: 0.08, gain: gain * 0.45, attack: 0.002 });
  }

  synthKick(dest, time, gain) {
    this.tone({ dest, freq: 140, endFreq: 44, type: 'sine', start: time, dur: 0.18, gain, attack: 0.003 });
    this.noise({ dest, start: time, dur: 0.03, gain: gain * 0.25, type: 'lowpass', freq: 480 });
  }

  synthSnare(dest, time, gain) {
    this.noise({ dest, start: time, dur: 0.15, gain, type: 'bandpass', freq: 1800, q: 0.9 });
    this.tone({ dest, freq: 195, endFreq: 120, type: 'triangle', start: time, dur: 0.08, gain: gain * 0.5, attack: 0.003 });
  }

  synthHat(dest, time, gain) {
    this.noise({ dest, start: time, dur: 0.045, gain, type: 'highpass', freq: 6200, q: 0.6 });
  }

  // --- Sound effects ------------------------------------------------------

  sfx() {
    if (!this.ctx || this.ctx.state === 'suspended') { if (this.ctx) this.ctx.resume().catch(() => {}); }
    return !!this.ctx;
  }

  uiHover() { if (!this.sfx()) return; const now = this.ctx.currentTime; if (now - (this._lastHover || 0) < 0.05) return; this._lastHover = now; this.tone({ freq: 880, type: 'sine', dur: 0.035, gain: 0.025, attack: 0.004 }); }

  uiClick() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 660, type: 'triangle', dur: 0.07, gain: 0.06, start: t });
    this.tone({ freq: 990, type: 'sine', dur: 0.09, gain: 0.045, start: t + 0.035 });
  }

  blaster() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 780, endFreq: 230, type: 'square', start: t, dur: 0.075, gain: 0.055, filterFreq: 1800 });
    this.tone({ freq: 1260, endFreq: 520, type: 'triangle', start: t, dur: 0.06, gain: 0.035 });
    this.noise({ start: t, dur: 0.04, gain: 0.035, type: 'highpass', freq: 2400 });
  }

  overheat() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.5, gain: 0.075, type: 'highpass', freq: 2600 });
    this.tone({ freq: 420, endFreq: 180, type: 'sawtooth', start: t, dur: 0.28, gain: 0.04, filterFreq: 900 });
  }

  projectorOn() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 240, endFreq: 330, type: 'triangle', start: t, dur: 0.08, gain: 0.035 });
    this.noise({ start: t + 0.05, dur: 1.5, gain: 0.018, type: 'bandpass', freq: 900, endFreq: 700, q: 0.7, attack: 0.25 });
    this.tone({ freq: 118, type: 'sawtooth', start: t + 0.05, dur: 1.1, gain: 0.012, filterFreq: 280, attack: 0.2 });
  }

  projectorOff() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 330, endFreq: 140, type: 'triangle', start: t, dur: 0.14, gain: 0.035 });
    this.noise({ start: t, dur: 0.16, gain: 0.02, type: 'bandpass', freq: 820, q: 0.8 });
  }

  projectorSlide() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 190, endFreq: 120, type: 'square', start: t, dur: 0.05, gain: 0.026, filterFreq: 700 });
    this.noise({ start: t, dur: 0.07, gain: 0.028, type: 'bandpass', freq: 1500, q: 1.0 });
    this.tone({ freq: 260, type: 'triangle', start: t + 0.09, dur: 0.04, gain: 0.022 });
  }

  slideDing() {
    if (!this.sfx()) return;
    this.chimes(['E6', 'B6'], 0.06, 0.032, this.ctx.currentTime);
  }

  footstep() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.07, gain: 0.045, type: 'lowpass', freq: 220, endFreq: 90 });
    this.tone({ freq: 85, endFreq: 55, type: 'sine', start: t, dur: 0.07, gain: 0.05 });
  }

  readyClick() { if (!this.sfx()) return; this.tone({ freq: 980, type: 'triangle', dur: 0.05, gain: 0.03 }); }
  lockTick() { if (!this.sfx()) return; this.tone({ freq: 1250, type: 'sine', dur: 0.035, gain: 0.03 }); }
  lockOn() { if (!this.sfx()) return; const t = this.ctx.currentTime; this.tone({ freq: 1100, type: 'triangle', start: t, dur: 0.08, gain: 0.05 }); this.tone({ freq: 1650, type: 'triangle', start: t + 0.085, dur: 0.12, gain: 0.055 }); }
  lockLost() { if (!this.sfx()) return; this.tone({ freq: 640, endFreq: 280, type: 'triangle', dur: 0.16, gain: 0.04 }); }
  dryClick() { if (!this.sfx()) return; this.tone({ freq: 180, type: 'square', dur: 0.035, gain: 0.03 }); this.tone({ freq: 140, type: 'square', dur: 0.035, gain: 0.025, start: this.ctx.currentTime + 0.06 }); }

  rocketLaunch() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.55, gain: 0.12, type: 'lowpass', freq: 1400, endFreq: 300, q: 1.2 });
    this.tone({ freq: 180, endFreq: 80, type: 'sawtooth', start: t, dur: 0.4, gain: 0.055, filterFreq: 600 });
  }

  rocketImpact() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.26, gain: 0.13, type: 'lowpass', freq: 1500, endFreq: 300 });
    this.chimes(['C6', 'E6', 'G6'], 0.045, 0.04, t);
  }

  enemyShot(soft = 0.032) {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 280, endFreq: 120, type: 'square', start: t, dur: 0.045, gain: soft, filterFreq: 800 });
    this.noise({ start: t, dur: 0.03, gain: soft * 0.5, type: 'bandpass', freq: 1300, q: 1.2 });
  }

  rpgLaunch() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.5, gain: 0.09, type: 'bandpass', freq: 700, endFreq: 260, q: 1.1 });
    this.tone({ freq: 240, endFreq: 90, type: 'sawtooth', start: t, dur: 0.32, gain: 0.05, filterFreq: 700 });
  }

  mortarLaunch() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 125, endFreq: 46, type: 'sine', start: t, dur: 0.3, gain: 0.16, attack: 0.004 });
    this.noise({ start: t, dur: 0.2, gain: 0.07, type: 'lowpass', freq: 420 });
  }

  mortarWhistle(duration = 2.2) {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 1150, endFreq: 360, type: 'sine', start: t, dur: duration * 0.92, gain: 0.028, attack: 0.06 });
  }

  mortarBurst() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.55, gain: 0.2, type: 'lowpass', freq: 520, endFreq: 120, q: 0.7 });
    this.tone({ freq: 105, endFreq: 38, type: 'sine', start: t, dur: 0.34, gain: 0.2, attack: 0.004 });
    this.noise({ start: t + 0.04, dur: 0.5, gain: 0.035, type: 'bandpass', freq: 2600, q: 0.6 });
  }

  missileLaunch(interceptor = false) {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: interceptor ? 0.42 : 0.65, gain: interceptor ? 0.085 : 0.12, type: 'bandpass', freq: 900, endFreq: 300, q: 1.0 });
    this.tone({ freq: interceptor ? 420 : 190, endFreq: interceptor ? 900 : 90, type: 'sawtooth', start: t, dur: interceptor ? 0.34 : 0.5, gain: 0.045, filterFreq: 900 });
  }

  decoy() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 1500, endFreq: 360, type: 'triangle', start: t, dur: 0.3, gain: 0.06 });
    this.chimes(['E7', 'B6', 'G6', 'E6'], 0.045, 0.04, t + 0.04);
    this.noise({ start: t, dur: 0.35, gain: 0.035, type: 'highpass', freq: 4200 });
  }

  flareDust() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.55, gain: 0.06, type: 'highpass', freq: 3400 });
    this.chimes(['G6', 'B6', 'D7', 'G7'], 0.035, 0.03, t + 0.02);
  }

  enemyMissileHit() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.4, gain: 0.17, type: 'lowpass', freq: 700, endFreq: 160 });
    this.tone({ freq: 120, endFreq: 42, type: 'sine', start: t, dur: 0.32, gain: 0.17 });
  }

  droneRam() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.28, gain: 0.16, type: 'lowpass', freq: 1200, endFreq: 220 });
    this.tone({ freq: 220, endFreq: 70, type: 'sawtooth', start: t, dur: 0.22, gain: 0.07, filterFreq: 700 });
  }

  reindeerHit() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 620, endFreq: 340, type: 'triangle', start: t, dur: 0.14, gain: 0.055 });
    this.noise({ start: t, dur: 0.08, gain: 0.04, type: 'bandpass', freq: 1300, q: 1.0 });
    this.tone({ freq: 1400, type: 'sine', start: t, dur: 0.22, gain: 0.02 });
  }

  reindeerLost() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 560, endFreq: 170, type: 'triangle', start: t, dur: 0.55, gain: 0.08 });
    this.tone({ freq: 165, type: 'sine', start: t + 0.25, dur: 1.2, gain: 0.1, attack: 0.005 });
    this.tone({ freq: 247, type: 'sine', start: t + 0.25, dur: 0.8, gain: 0.04, attack: 0.005 });
    this.noise({ start: t + 0.25, dur: 0.3, gain: 0.03, type: 'highpass', freq: 3600 });
  }

  ringPass() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.chimes(['C6', 'E6', 'G6', 'C7'], 0.055, 0.05, t);
    this.noise({ start: t, dur: 0.22, gain: 0.04, type: 'bandpass', freq: 2400, q: 0.8 });
    this.noise({ start: t + 0.25, dur: 0.2, gain: 0.06, type: 'lowpass', freq: 260 });
  }

  pickup() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.chimes(['E6', 'G6', 'B6', 'E7'], 0.045, 0.04, t);
    this.noise({ start: t, dur: 0.25, gain: 0.02, type: 'highpass', freq: 5200 });
  }

  transform(kind) {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    switch (kind) {
      case 'fighter':
        this.tone({ freq: 420, endFreq: 880, type: 'triangle', start: t, dur: 0.38, gain: 0.09 });
        this.tone({ freq: 660, endFreq: 1320, type: 'sine', start: t + 0.1, dur: 0.32, gain: 0.05 });
        this.chimes(['E6', 'G6', 'B6', 'E7'], 0.07, 0.05, t + 0.12);
        this.noise({ start: t, dur: 0.35, gain: 0.04, type: 'highpass', freq: 3600 });
        break;
      case 'rpg':
        this.noise({ start: t, dur: 0.08, gain: 0.08, type: 'bandpass', freq: 1800, q: 1.2 });
        this.chimes(['G6', 'C7', 'E7', 'G7'], 0.055, 0.05, t + 0.04);
        break;
      case 'mortar':
        this.noise({ start: t, dur: 0.45, gain: 0.07, type: 'bandpass', freq: 2800, q: 0.7 });
        this.chimes(['C6', 'F6', 'A6', 'C7'], 0.065, 0.05, t + 0.06);
        break;
      case 'drone':
        this.tone({ freq: 560, endFreq: 1180, type: 'triangle', start: t, dur: 0.2, gain: 0.07 });
        this.tone({ freq: 1180, endFreq: 560, type: 'triangle', start: t + 0.2, dur: 0.25, gain: 0.06 });
        this.chimes(['D6', 'G6', 'B6', 'D7'], 0.055, 0.045, t + 0.25);
        break;
      case 'aa':
        for (let i = 0; i < 7; i++) this.tone({ freq: 360 + i * 22, type: 'square', start: t + i * 0.045, dur: 0.04, gain: 0.035, filterFreq: 1500 });
        this.chimes(['F6', 'A6', 'C7', 'F7'], 0.06, 0.05, t + 0.3);
        this.noise({ start: t + 0.37, dur: 0.3, gain: 0.05, type: 'highpass', freq: 4200 });
        break;
      case 'missile':
        this.tone({ freq: 200, endFreq: 120, type: 'square', start: t, dur: 0.12, gain: 0.06, filterFreq: 800 });
        this.noise({ start: t, dur: 0.1, gain: 0.07, type: 'bandpass', freq: 700, q: 1.0 });
        this.chimes(['G5', 'C6', 'E6', 'G6'], 0.07, 0.05, t + 0.1);
        break;
      case 'battery':
        this.tone({ freq: 140, endFreq: 340, type: 'sine', start: t, dur: 0.9, gain: 0.12, attack: 0.08 });
        this.noise({ start: t, dur: 1.0, gain: 0.04, type: 'highpass', freq: 3000 });
        this.chimes(['C6', 'E6', 'G6', 'C7', 'E7', 'G7'], 0.075, 0.05, t + 0.15);
        break;
      case 'interceptor':
        this.chimes(['E7', 'B7', 'E8'], 0.035, 0.045, t);
        this.noise({ start: t, dur: 0.28, gain: 0.035, type: 'highpass', freq: 5200 });
        break;
      default:
        this.chimes(['C6', 'E6', 'G6', 'C7'], 0.06, 0.05, t);
    }
  }

  // Rising rumble and electrical whine while the Iron Dome shell charges up.
  domeCharge(dur = 1.15) {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur, gain: 0.16, type: 'lowpass', freq: 140, endFreq: 3200, q: 1.4, attack: dur * 0.85 });
    this.tone({ freq: 55, endFreq: 240, type: 'sawtooth', start: t, dur, gain: 0.11, attack: dur * 0.8, filterFreq: 780 });
    this.tone({ freq: 520, endFreq: 1900, type: 'sine', start: t, dur, gain: 0.03, attack: dur * 0.9 });
  }

  // The Iron Dome bursts open into its cage with a boom and shimmering bells.
  domeBlast() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 1.1, gain: 0.24, type: 'lowpass', freq: 900, endFreq: 70, q: 0.7 });
    this.noise({ start: t, dur: 0.45, gain: 0.12, type: 'bandpass', freq: 2400, q: 0.5 });
    this.tone({ freq: 96, endFreq: 28, type: 'sine', start: t, dur: 0.9, gain: 0.26, attack: 0.005 });
    this.tone({ freq: 260, endFreq: 52, type: 'sawtooth', start: t, dur: 0.55, gain: 0.09, filterFreq: 720 });
    this.chimes(['C6', 'E6', 'G6', 'C7', 'E7', 'G7', 'B7', 'E8'], 0.07, 0.045, t + 0.35);
    this.chimes(['G6', 'C7', 'E7'], 0.09, 0.035, t + 1.1);
    this.noise({ start: t + 0.25, dur: 1.8, gain: 0.05, type: 'highpass', freq: 3600, attack: 0.1 });
  }

  // The three flags merge and become the Middle Pole flag.
  finaleReveal() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.5, gain: 0.05, type: 'highpass', freq: 3600, attack: 0.05 });
    this.tone({ freq: 160, endFreq: 340, type: 'triangle', start: t, dur: 0.42, gain: 0.06, attack: 0.03 });
    this.chimes(['G5', 'C6', 'E6', 'G6', 'C7', 'E7'], 0.06, 0.045, t + 0.05);
  }

  // The Bah Humbug cloud bursts into snow and the Christmas star.
  finaleBurst() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 1.2, gain: 0.22, type: 'lowpass', freq: 900, endFreq: 70, q: 0.7 });
    this.noise({ start: t, dur: 0.5, gain: 0.1, type: 'bandpass', freq: 2500, q: 0.5 });
    this.tone({ freq: 96, endFreq: 28, type: 'sine', start: t, dur: 0.95, gain: 0.24, attack: 0.005 });
    this.tone({ freq: 260, endFreq: 54, type: 'sawtooth', start: t, dur: 0.55, gain: 0.08, filterFreq: 720 });
    this.chimes(['C6', 'E6', 'G6', 'C7', 'E7', 'G7', 'B7', 'E8'], 0.07, 0.045, t + 0.28);
    this.chimes(['G6', 'C7', 'E7', 'G7', 'C8'], 0.085, 0.035, t + 0.95);
    this.noise({ start: t + 0.2, dur: 1.9, gain: 0.045, type: 'highpass', freq: 3600, attack: 0.1 });
  }

  crash() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.35, gain: 0.22, type: 'lowpass', freq: 420, endFreq: 90 });
    this.tone({ freq: 90, endFreq: 35, type: 'sine', start: t, dur: 0.3, gain: 0.22 });
    this.chimes(['G5', 'E5', 'C5'], 0.05, 0.03, t + 0.08);
  }

  iceCrack() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.24, gain: 0.09, type: 'highpass', freq: 2600, q: 0.8 });
    this.noise({ start: t + 0.03, dur: 0.32, gain: 0.07, type: 'bandpass', freq: 620, endFreq: 220, q: 1.1 });
    this.tone({ freq: 150, endFreq: 55, type: 'triangle', start: t, dur: 0.26, gain: 0.07 });
  }

  iceSpray() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.noise({ start: t, dur: 0.16, gain: 0.045, type: 'highpass', freq: 4200, q: 0.7 });
    this.noise({ start: t, dur: 0.2, gain: 0.03, type: 'bandpass', freq: 1600, q: 0.9 });
  }

  iceWin() {
    if (!this.sfx()) return;
    const t = this.ctx.currentTime;
    this.chimes(['C6', 'E6', 'G6', 'C7', 'E7', 'G7'], 0.085, 0.055, t);
    this.chimes(['E6', 'G6', 'C7'], 0.11, 0.04, t + 0.5);
    this.noise({ start: t, dur: 0.5, gain: 0.035, type: 'highpass', freq: 4200 });
  }

  sleighBell(vol = 0.05) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone({ freq: 2350, type: 'sine', start: t, dur: 0.18, gain: vol, attack: 0.003 });
    this.tone({ freq: 3140, type: 'sine', start: t + 0.045, dur: 0.2, gain: vol * 0.85, attack: 0.003 });
    this.tone({ freq: 3920, type: 'sine', start: t + 0.09, dur: 0.16, gain: vol * 0.6, attack: 0.003 });
  }

  // --- Elf Dispatch Radio -------------------------------------------------

  radioBlip(t, base, vowel, dur) {
    const ctx = this.ctx;
    const formants = { a: [820, 1250], e: [520, 1850], i: [330, 2350], o: [540, 960], u: [390, 860] }[vowel] || [600, 1400];
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(base * 0.94, t);
    osc1.frequency.linearRampToValueAtTime(base * (vowel === 'i' ? 1.13 : 0.93), t + dur);
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(base * 0.5, t);
    const g2 = ctx.createGain();
    g2.gain.value = 0.15;
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass'; f1.frequency.value = formants[0]; f1.Q.value = 2.6;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass'; f2.frequency.value = formants[1]; f2.Q.value = 3.6;
    const g1 = ctx.createGain(); g1.gain.value = 0.78;
    const gF2 = ctx.createGain(); gF2.gain.value = 0.32;
    const mix = ctx.createGain();
    osc1.connect(f1); f1.connect(g1); g1.connect(mix);
    osc1.connect(f2); f2.connect(gF2); gF2.connect(mix);
    osc2.connect(g2); g2.connect(mix);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.38, t + 0.012);
    env.gain.setValueAtTime(0.38, t + Math.max(0.014, dur - 0.02));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // Gentle radio band shaping
    const band = ctx.createBiquadFilter();
    band.type = 'highpass'; band.frequency.value = 260; band.Q.value = 0.5;
    const band2 = ctx.createBiquadFilter();
    band2.type = 'lowpass'; band2.frequency.value = 3600; band2.Q.value = 0.6;
    mix.connect(env); env.connect(band); band.connect(band2); band2.connect(this.radioBus);
    osc1.start(t); osc2.start(t);
    osc1.stop(t + dur + 0.04); osc2.stop(t + dur + 0.04);
  }

  /**
   * Speak a subtitle line in Animalese-style gibberish. Returns the voice
   * duration and the time each cue word starts, in seconds from the line
   * start. Pass silent to measure the timing without scheduling sound.
   */
  radioSpeech(text, cueWords = null, silent = false) {
    if (!silent && !this.sfx()) return { duration: 0, cues: {} };
    const ctx = this.ctx;
    const now = (ctx ? ctx.currentTime : 0) + 0.04;
    // Deterministic-ish PRNG seeded by the line so a line always babbles the same way.
    let seed = 2166136261;
    for (let i = 0; i < text.length; i++) { seed ^= text.charCodeAt(i); seed = Math.imul(seed, 16777619); }
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const cues = (cueWords || [])
      .map((word) => ({ word, index: text.indexOf(word), at: null }))
      .filter((c) => c.index >= 0);
    let t = now;
    let i = 0;
    let count = 0;
    const maxBlips = 90;
    while (i < text.length && count < maxBlips) {
      for (const c of cues) if (c.at === null && i >= c.index) c.at = Math.max(0, t - now);
      const ch = text[i];
      if (/\s/.test(ch)) { t += 0.05 + rnd() * 0.02; i++; continue; }
      if (/[.,!?;:]/.test(ch)) { t += 0.11 + rnd() * 0.06; i++; continue; }
      if (ch === '"') { i++; continue; }
      const chunk = 2 + Math.floor(rnd() * 2);
      i += chunk;
      const lower = ch.toLowerCase();
      const code = lower.charCodeAt(0) || 100;
      const vowel = 'aeiou'[(code + count) % 5];
      const base = 470 + rnd() * 130 + (vowel === 'i' || vowel === 'e' ? 55 : 0);
      const dur = 0.058 + rnd() * 0.03;
      if (!silent) this.radioBlip(t, base, vowel, dur);
      t += dur + 0.024 + (rnd() < 0.14 ? 0.055 : 0);
      count++;
    }
    const total = Math.max(0.4, t - now + 0.12);
    if (!silent && ctx) {
      this.noise({ dest: this.radioBus, start: now, dur: total, gain: 0.022, type: 'bandpass', freq: 1900, q: 0.6, attack: 0.05 });
      this.radioUntil = Math.max(this.radioUntil, ctx.currentTime + total + 0.15);
    }
    const marks = {};
    for (const c of cues) marks[c.word] = c.at === null ? total : c.at;
    return { duration: total, cues: marks };
  }

  /** Speak a subtitle line in Animalese-style gibberish. Returns duration in seconds. */
  radio(text) {
    return this.radioSpeech(text).duration;
  }
}

