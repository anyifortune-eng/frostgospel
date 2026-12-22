/**
 * FrostGospel Sounds: a free library of original sounds (like BandLab Sounds).
 *
 * Every sound is synthesized in the browser from code, so there is nothing to
 * download or store, no license to check, and every sound is royalty-free for
 * anyone using FrostGospel. Random parts use a fixed seed, so a sound is the
 * same every time it is made.
 *
 * Loops follow the Studio's tempo (BPM) and key-based sounds follow its key.
 */
import { getConcertPitch } from "./concertPitch.ts";
import { peakNormalize, type MusicalKey } from "./studioAudio.ts";

export type SoundCategory = "Drums" | "Percussion" | "Keys & Bass" | "FX" | "Grooves";
export const SOUND_CATEGORIES: SoundCategory[] = ["Drums", "Percussion", "Keys & Bass", "FX", "Grooves"];

export interface SoundSpec {
  id: string;
  name: string;
  category: SoundCategory;
  tags: string[];
  /** Loops repeat for `bars` bars at the Studio's BPM. One-shots last `seconds`. */
  kind: "oneshot" | "loop";
  seconds?: number;
  bars?: number;
  /** Follows the Studio key. */
  keyed?: boolean;
  color: string;
}

export interface SoundOptions {
  bpm: number;
  key: MusicalKey;
}

const KEY_ROOT: Record<MusicalKey, number> = {
  C: 48, Db: 49, D: 50, Eb: 51, E: 52, F: 53, G: 55, Ab: 56, A: 57, Bb: 58,
};

export function keyRootMidi(key: MusicalKey): number {
  return KEY_ROOT[key] ?? 48;
}

export function midiHz(midi: number): number {
  return getConcertPitch() * Math.pow(2, (midi - 69) / 12);
}

/** Small seeded random generator (mulberry32), so sounds are repeatable. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

const C = { drum: "#F472B6", perc: "#FB923C", keys: "#7DD3FC", fx: "#A78BFA", groove: "#34D399" };

export const SOUNDS: SoundSpec[] = [
  // Drums
  { id: "kick-808-long", name: "808 Kick Long", category: "Drums", tags: ["kick", "808", "trap"], kind: "oneshot", seconds: 1.6, color: C.drum },
  { id: "kick-punch", name: "Punch Kick", category: "Drums", tags: ["kick", "afrobeats", "pop"], kind: "oneshot", seconds: 0.5, color: C.drum },
  { id: "kick-soft", name: "Soft Gospel Kick", category: "Drums", tags: ["kick", "worship", "soft"], kind: "oneshot", seconds: 0.6, color: C.drum },
  { id: "snare-crack", name: "Crack Snare", category: "Drums", tags: ["snare", "gospel", "bright"], kind: "oneshot", seconds: 0.45, color: C.drum },
  { id: "snare-tight", name: "Tight Snare", category: "Drums", tags: ["snare", "afrobeats"], kind: "oneshot", seconds: 0.3, color: C.drum },
  { id: "rim", name: "Rimshot", category: "Drums", tags: ["rim", "snare", "amapiano"], kind: "oneshot", seconds: 0.25, color: C.drum },
  { id: "clap-wide", name: "Wide Praise Clap", category: "Drums", tags: ["clap", "praise", "gospel"], kind: "oneshot", seconds: 0.6, color: C.drum },
  { id: "clap-tight", name: "Tight Clap", category: "Drums", tags: ["clap", "trap"], kind: "oneshot", seconds: 0.35, color: C.drum },
  { id: "snap", name: "Finger Snap", category: "Drums", tags: ["snap", "rnb"], kind: "oneshot", seconds: 0.3, color: C.drum },
  { id: "hat-closed", name: "Closed Hat", category: "Drums", tags: ["hat", "hihat"], kind: "oneshot", seconds: 0.12, color: C.drum },
  { id: "hat-open", name: "Open Hat", category: "Drums", tags: ["hat", "hihat", "open"], kind: "oneshot", seconds: 0.6, color: C.drum },
  { id: "ride", name: "Ride Bell", category: "Drums", tags: ["ride", "cymbal", "jazz"], kind: "oneshot", seconds: 1.6, color: C.drum },
  { id: "crash", name: "Crash Cymbal", category: "Drums", tags: ["crash", "cymbal"], kind: "oneshot", seconds: 2.4, color: C.drum },
  // Percussion
  { id: "shaker", name: "Shaker", category: "Percussion", tags: ["shaker", "afro"], kind: "oneshot", seconds: 0.2, color: C.perc },
  { id: "tambourine", name: "Tambourine Hit", category: "Percussion", tags: ["tambourine", "church", "praise"], kind: "oneshot", seconds: 0.5, color: C.perc },
  { id: "conga-high", name: "Conga High", category: "Percussion", tags: ["conga", "afro", "latin"], kind: "oneshot", seconds: 0.4, color: C.perc },
  { id: "conga-low", name: "Conga Low", category: "Percussion", tags: ["conga", "afro"], kind: "oneshot", seconds: 0.5, color: C.perc },
  { id: "talking-drum", name: "Talking Drum", category: "Percussion", tags: ["talking drum", "yoruba", "afro"], kind: "oneshot", seconds: 0.6, color: C.perc },
  { id: "cowbell", name: "Highlife Bell", category: "Percussion", tags: ["cowbell", "agogo", "highlife"], kind: "oneshot", seconds: 0.4, color: C.perc },
  { id: "clave", name: "Clave", category: "Percussion", tags: ["clave", "woodblock"], kind: "oneshot", seconds: 0.2, color: C.perc },
  { id: "log-drum", name: "Log Drum", category: "Percussion", tags: ["log drum", "amapiano"], kind: "oneshot", seconds: 0.7, keyed: true, color: C.perc },
  // Keys & Bass (follow the Studio key)
  { id: "piano-stab", name: "Gospel Piano Stab", category: "Keys & Bass", tags: ["piano", "chord", "maj7"], kind: "oneshot", seconds: 1.8, keyed: true, color: C.keys },
  { id: "organ-hit", name: "Organ Hit", category: "Keys & Bass", tags: ["organ", "hammond", "church"], kind: "oneshot", seconds: 1.6, keyed: true, color: C.keys },
  { id: "rhodes-chord", name: "Electric Piano Chord", category: "Keys & Bass", tags: ["rhodes", "rnb", "neo soul"], kind: "oneshot", seconds: 2.2, keyed: true, color: C.keys },
  { id: "brass-stab", name: "Brass Stab", category: "Keys & Bass", tags: ["brass", "horns", "highlife"], kind: "oneshot", seconds: 0.8, keyed: true, color: C.keys },
  { id: "bell-keys", name: "Bell Keys", category: "Keys & Bass", tags: ["bell", "vibes", "worship"], kind: "oneshot", seconds: 2.4, keyed: true, color: C.keys },
  { id: "pad-swell", name: "Worship Pad Swell", category: "Keys & Bass", tags: ["pad", "worship", "ambient"], kind: "oneshot", seconds: 5, keyed: true, color: C.keys },
  { id: "bass-808-note", name: "808 Bass Note", category: "Keys & Bass", tags: ["808", "bass", "trap"], kind: "oneshot", seconds: 1.8, keyed: true, color: C.keys },
  { id: "bass-pluck", name: "Plucked Bass", category: "Keys & Bass", tags: ["bass", "funk", "afro"], kind: "oneshot", seconds: 0.8, keyed: true, color: C.keys },
  // FX
  { id: "riser", name: "Noise Riser (2 bars)", category: "FX", tags: ["riser", "build", "transition"], kind: "loop", bars: 2, color: C.fx },
  { id: "downlifter", name: "Downlifter", category: "FX", tags: ["downlifter", "transition"], kind: "oneshot", seconds: 2.5, color: C.fx },
  { id: "impact", name: "Sub Impact", category: "FX", tags: ["impact", "boom", "drop"], kind: "oneshot", seconds: 2.5, color: C.fx },
  { id: "reverse-cymbal", name: "Reverse Cymbal", category: "FX", tags: ["reverse", "cymbal", "swell"], kind: "oneshot", seconds: 2, color: C.fx },
  { id: "tonal-sweep", name: "Tonal Sweep Up", category: "FX", tags: ["sweep", "build"], kind: "oneshot", seconds: 2, keyed: true, color: C.fx },
  // Grooves (tempo-synced loops)
  { id: "afro-perc", name: "Afro Percussion Groove", category: "Grooves", tags: ["afro", "conga", "shaker", "loop"], kind: "loop", bars: 2, color: C.groove },
  { id: "shaker-16", name: "Shaker 16ths", category: "Grooves", tags: ["shaker", "loop"], kind: "loop", bars: 2, color: C.groove },
  { id: "tambourine-groove", name: "Tambourine Groove", category: "Grooves", tags: ["tambourine", "church", "loop"], kind: "loop", bars: 2, color: C.groove },
  { id: "praise-break", name: "Praise Break Drums", category: "Grooves", tags: ["praise", "shout", "gospel", "loop"], kind: "loop", bars: 2, color: C.groove },
  { id: "highlife-bell", name: "Highlife Bell Pattern", category: "Grooves", tags: ["highlife", "bell", "loop"], kind: "loop", bars: 2, color: C.groove },
  { id: "amapiano-log", name: "Amapiano Log Drum Loop", category: "Grooves", tags: ["amapiano", "log drum", "loop"], kind: "loop", bars: 2, keyed: true, color: C.groove },
];

export function findSound(id: string): SoundSpec | undefined {
  return SOUNDS.find((s) => s.id === id);
}

/** Length in seconds (loops get a short tail so reverb-like decays are not cut). */
export function soundDurationSec(spec: SoundSpec, bpm: number): number {
  if (spec.kind === "loop") {
    const safeBpm = Math.max(40, Math.min(220, bpm || 90));
    return (spec.bars || 2) * 4 * (60 / safeBpm) + 0.4;
  }
  return spec.seconds || 1;
}

export function searchSounds(query: string, category: SoundCategory | "All"): SoundSpec[] {
  const q = query.trim().toLowerCase();
  return SOUNDS.filter(
    (s) =>
      (category === "All" || s.category === category) &&
      (!q || s.name.toLowerCase().includes(q) || s.tags.some((t) => t.includes(q)))
  );
}

// ---------------------------------------------------------------------------
// Synth voices (work on any BaseAudioContext, used with OfflineAudioContext)
// ---------------------------------------------------------------------------
type Ctx = BaseAudioContext;

function noiseBuffer(ctx: Ctx, seconds: number, rand: () => number): AudioBuffer {
  const len = Math.max(1, Math.floor(seconds * ctx.sampleRate));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = rand() * 2 - 1;
  return buf;
}

function envGain(ctx: Ctx, out: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + Math.max(0.001, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + Math.max(0.01, decay));
  g.connect(out);
  return g;
}

function tone(
  ctx: Ctx,
  out: AudioNode,
  t: number,
  hz: number,
  opts: { type?: OscillatorType; gain?: number; attack?: number; decay?: number; glideTo?: number; glideTime?: number; filterHz?: number; detune?: number }
) {
  const osc = ctx.createOscillator();
  osc.type = opts.type || "sine";
  osc.frequency.setValueAtTime(hz, t);
  if (opts.glideTo) osc.frequency.exponentialRampToValueAtTime(opts.glideTo, t + (opts.glideTime || 0.1));
  if (opts.detune) osc.detune.value = opts.detune;
  const attack = opts.attack ?? 0.003;
  const decay = opts.decay ?? 0.3;
  const g = envGain(ctx, out, t, opts.gain ?? 0.5, attack, decay);
  if (opts.filterHz) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = opts.filterHz;
    osc.connect(f);
    f.connect(g);
  } else osc.connect(g);
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
}

function noiseHit(
  ctx: Ctx,
  out: AudioNode,
  t: number,
  rand: () => number,
  opts: { type: BiquadFilterType; freq: number; q?: number; gain: number; attack?: number; decay: number }
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, (opts.attack ?? 0.001) + opts.decay + 0.05, rand);
  const f = ctx.createBiquadFilter();
  f.type = opts.type;
  f.frequency.value = opts.freq;
  f.Q.value = opts.q ?? 0.8;
  const g = envGain(ctx, out, t, opts.gain, opts.attack ?? 0.001, opts.decay);
  src.connect(f);
  f.connect(g);
  src.start(t);
}

const kick = (ctx: Ctx, out: AudioNode, t: number, from = 150, to = 45, decay = 0.35, gain = 0.95) =>
  tone(ctx, out, t, from, { glideTo: to, glideTime: 0.12, decay, gain });
const hat = (ctx: Ctx, out: AudioNode, t: number, rand: () => number, decay = 0.05, gain = 0.3) =>
  noiseHit(ctx, out, t, rand, { type: "highpass", freq: 7500, gain, decay });
const shake = (ctx: Ctx, out: AudioNode, t: number, rand: () => number, gain = 0.28) =>
  noiseHit(ctx, out, t, rand, { type: "bandpass", freq: 6000, q: 1.2, gain, attack: 0.012, decay: 0.07 });
function clap(ctx: Ctx, out: AudioNode, t: number, rand: () => number, gain = 0.55, tail = 0.18) {
  for (let i = 0; i < 3; i++) noiseHit(ctx, out, t + i * 0.011, rand, { type: "bandpass", freq: 1500, q: 1.1, gain: gain * 0.7, decay: 0.02 });
  noiseHit(ctx, out, t + 0.033, rand, { type: "bandpass", freq: 1300, q: 0.9, gain, decay: tail });
}
function snare(ctx: Ctx, out: AudioNode, t: number, rand: () => number, bright = 1, decay = 0.2) {
  tone(ctx, out, t, 220 * bright, { glideTo: 160, glideTime: 0.05, decay: 0.12, gain: 0.45 });
  noiseHit(ctx, out, t, rand, { type: "highpass", freq: 1800 * bright, gain: 0.55, decay });
}
const conga = (ctx: Ctx, out: AudioNode, t: number, hz: number, gain = 0.6) =>
  tone(ctx, out, t, hz * 1.15, { glideTo: hz, glideTime: 0.03, decay: 0.22, gain });
function bell(ctx: Ctx, out: AudioNode, t: number, gain = 0.35) {
  tone(ctx, out, t, 560, { type: "square", decay: 0.25, gain: gain * 0.5, filterHz: 3000 });
  tone(ctx, out, t, 845, { type: "square", decay: 0.2, gain: gain * 0.4, filterHz: 3000 });
}
function tamb(ctx: Ctx, out: AudioNode, t: number, rand: () => number, gain = 0.35) {
  noiseHit(ctx, out, t, rand, { type: "highpass", freq: 6500, gain, decay: 0.16 });
  tone(ctx, out, t, 4200, { type: "triangle", decay: 0.12, gain: gain * 0.25 });
}
function logDrum(ctx: Ctx, out: AudioNode, t: number, midi: number, gain = 0.7) {
  const hz = midiHz(midi);
  tone(ctx, out, t, hz * 1.5, { glideTo: hz, glideTime: 0.04, decay: 0.45, gain, filterHz: 1400 });
  tone(ctx, out, t, hz * 2, { type: "triangle", decay: 0.12, gain: gain * 0.3 });
}
function chord(ctx: Ctx, out: AudioNode, t: number, midis: number[], o: Parameters<typeof tone>[4]) {
  midis.forEach((m, i) => tone(ctx, out, t + i * 0.004, midiHz(m), { ...o, gain: (o.gain ?? 0.3) / Math.sqrt(midis.length) }));
}

/** Plays one hit of a sound at time t. Loops are built from these. */
function playSound(id: string, ctx: Ctx, out: AudioNode, t: number, opts: SoundOptions, rand: () => number, bars = 2) {
  const root = keyRootMidi(opts.key);
  const beat = 60 / Math.max(40, Math.min(220, opts.bpm || 90));
  const sixteenth = beat / 4;
  const steps = bars * 16;
  switch (id) {
    case "kick-808-long": return kick(ctx, out, t, 120, 42, 1.4, 1);
    case "kick-punch": kick(ctx, out, t, 180, 50, 0.32, 1); return noiseHit(ctx, out, t, rand, { type: "bandpass", freq: 3500, gain: 0.2, decay: 0.01 });
    case "kick-soft": return kick(ctx, out, t, 110, 48, 0.45, 0.8);
    case "snare-crack": return snare(ctx, out, t, rand, 1.2, 0.3);
    case "snare-tight": return snare(ctx, out, t, rand, 1, 0.14);
    case "rim": tone(ctx, out, t, 1700, { type: "triangle", decay: 0.05, gain: 0.5 }); return noiseHit(ctx, out, t, rand, { type: "bandpass", freq: 2500, gain: 0.3, decay: 0.03 });
    case "clap-wide": return clap(ctx, out, t, rand, 0.6, 0.35);
    case "clap-tight": return clap(ctx, out, t, rand, 0.55, 0.12);
    case "snap": return noiseHit(ctx, out, t, rand, { type: "bandpass", freq: 2800, q: 2, gain: 0.7, decay: 0.06 });
    case "hat-closed": return hat(ctx, out, t, rand, 0.05, 0.35);
    case "hat-open": return hat(ctx, out, t, rand, 0.45, 0.3);
    case "ride": tone(ctx, out, t, 3100, { type: "square", decay: 1.2, gain: 0.08, filterHz: 7000 }); return noiseHit(ctx, out, t, rand, { type: "highpass", freq: 5000, gain: 0.18, decay: 1.3 });
    case "crash": return noiseHit(ctx, out, t, rand, { type: "highpass", freq: 3500, gain: 0.45, decay: 2.2 });
    case "shaker": return shake(ctx, out, t, rand, 0.4);
    case "tambourine": return tamb(ctx, out, t, rand, 0.45);
    case "conga-high": return conga(ctx, out, t, 330);
    case "conga-low": return conga(ctx, out, t, 210);
    case "talking-drum": return tone(ctx, out, t, 180, { glideTo: 290, glideTime: 0.18, decay: 0.45, gain: 0.65, filterHz: 1800 });
    case "cowbell": return bell(ctx, out, t, 0.5);
    case "clave": return tone(ctx, out, t, 2500, { type: "sine", decay: 0.08, gain: 0.6 });
    case "log-drum": return logDrum(ctx, out, t, root - 12);
    case "piano-stab": return chord(ctx, out, t, [root, root + 4, root + 7, root + 11, root + 14], { type: "triangle", decay: 1.6, gain: 0.7, filterHz: 4200 });
    case "organ-hit":
      chord(ctx, out, t, [root, root + 4, root + 7, root + 12], { type: "sine", attack: 0.01, decay: 1.4, gain: 0.55 });
      return chord(ctx, out, t, [root + 12, root + 19, root + 24], { type: "square", attack: 0.01, decay: 1.2, gain: 0.12, filterHz: 2500 });
    case "rhodes-chord": return chord(ctx, out, t, [root, root + 3, root + 7, root + 10, root + 14], { type: "sine", decay: 2, gain: 0.75 });
    case "brass-stab": return chord(ctx, out, t, [root + 12, root + 16, root + 19], { type: "sawtooth", attack: 0.02, decay: 0.6, gain: 0.45, filterHz: 2200 });
    case "bell-keys":
      chord(ctx, out, t, [root + 24, root + 28, root + 31], { type: "sine", decay: 2.2, gain: 0.5 });
      return chord(ctx, out, t, [root + 36, root + 40], { type: "sine", decay: 0.8, gain: 0.15 });
    case "pad-swell": return chord(ctx, out, t, [root, root + 7, root + 12, root + 16, root + 19], { type: "sawtooth", attack: 2.2, decay: 2.6, gain: 0.35, filterHz: 1500, detune: 7 });
    case "bass-808-note": return tone(ctx, out, t, midiHz(root - 12) * 1.25, { glideTo: midiHz(root - 12), glideTime: 0.08, decay: 1.6, gain: 0.95 });
    case "bass-pluck": return tone(ctx, out, t, midiHz(root - 12), { type: "sawtooth", decay: 0.6, gain: 0.6, filterHz: 900 });
    case "riser": {
      const total = bars * 4 * beat;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, total + 0.1, rand);
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 2;
      f.frequency.setValueAtTime(300, t);
      f.frequency.exponentialRampToValueAtTime(9000, t + total);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.02, t);
      g.gain.exponentialRampToValueAtTime(0.7, t + total);
      g.gain.linearRampToValueAtTime(0, t + total + 0.05);
      src.connect(f); f.connect(g); g.connect(out);
      return src.start(t);
    }
    case "downlifter": {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, 2.5, rand);
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 2;
      f.frequency.setValueAtTime(8000, t);
      f.frequency.exponentialRampToValueAtTime(200, t + 2.3);
      const g = envGain(ctx, out, t, 0.6, 0.01, 2.3);
      src.connect(f); f.connect(g);
      return src.start(t);
    }
    case "impact":
      tone(ctx, out, t, 90, { glideTo: 30, glideTime: 1.2, decay: 2.2, gain: 1 });
      return noiseHit(ctx, out, t, rand, { type: "lowpass", freq: 1200, gain: 0.5, decay: 1.2 });
    case "reverse-cymbal": {
      const len = Math.floor(2 * ctx.sampleRate);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * Math.pow(i / len, 3);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 3000;
      const g = ctx.createGain();
      g.gain.value = 0.6;
      src.connect(f); f.connect(g); g.connect(out);
      return src.start(t);
    }
    case "tonal-sweep": return tone(ctx, out, t, midiHz(root), { type: "sawtooth", attack: 1.6, decay: 0.3, gain: 0.4, glideTo: midiHz(root + 24), glideTime: 1.8, filterHz: 3500 });
    // Grooves
    case "shaker-16": for (let s = 0; s < steps; s++) shake(ctx, out, t + s * sixteenth, rand, s % 2 ? 0.2 : 0.32); return;
    case "tambourine-groove":
      for (let s = 0; s < steps; s++) {
        if (s % 4 === 2) tamb(ctx, out, t + s * sixteenth, rand, 0.45);
        else if (s % 2 === 1) shake(ctx, out, t + s * sixteenth, rand, 0.18);
      }
      return;
    case "afro-perc": {
      const hi = [0, 3, 6, 10, 12];
      const lo = [8, 14];
      const clv = [0, 3, 6, 10, 12];
      for (let s = 0; s < steps; s++) {
        const p = s % 16;
        shake(ctx, out, t + s * sixteenth, rand, p % 2 ? 0.14 : 0.22);
        if (hi.includes(p)) conga(ctx, out, t + s * sixteenth, 330, 0.5);
        if (lo.includes(p)) conga(ctx, out, t + s * sixteenth, 210, 0.55);
        if (clv.includes(p) && Math.floor(s / 16) % 2 === 1) tone(ctx, out, t + s * sixteenth, 2500, { decay: 0.06, gain: 0.3 });
      }
      return;
    }
    case "praise-break":
      for (let s = 0; s < steps; s++) {
        const p = s % 16;
        const at = t + s * sixteenth;
        hat(ctx, out, at, rand, 0.04, p % 2 ? 0.16 : 0.26);
        if (p === 0 || p === 3 || p === 8 || p === 11) kick(ctx, out, at, 150, 48, 0.3, 0.85);
        if (p === 4 || p === 12) { snare(ctx, out, at, rand, 1.2, 0.2); clap(ctx, out, at, rand, 0.4, 0.15); }
        if (p === 14 || p === 15) snare(ctx, out, at, rand, 1.1, 0.1);
      }
      return;
    case "highlife-bell": {
      // West African bell timeline, fitted to a 16-step bar.
      const pattern = [0, 2, 4, 7, 9, 11, 14];
      for (let s = 0; s < steps; s++) {
        const p = s % 16;
        if (pattern.includes(p)) bell(ctx, out, t + s * sixteenth, 0.4);
        if (p % 4 === 0) shake(ctx, out, t + s * sixteenth, rand, 0.15);
      }
      return;
    }
    case "amapiano-log": {
      const notes = [0, 0, 7, 5];
      const hits = [0, 3, 6, 10, 13];
      for (let s = 0; s < steps; s++) {
        const p = s % 16;
        if (hits.includes(p)) logDrum(ctx, out, t + s * sixteenth, root - 12 + notes[(hits.indexOf(p) + Math.floor(s / 16)) % notes.length], 0.6);
        if (p === 4 || p === 12) noiseHit(ctx, out, t + s * sixteenth, rand, { type: "bandpass", freq: 2500, gain: 0.25, decay: 0.03 });
        if (p % 2 === 0) shake(ctx, out, t + s * sixteenth, rand, 0.12);
      }
      return;
    }
    default:
      throw new Error(`Unknown sound: ${id}`);
  }
}

/** Makes the sound as stereo audio, peak at -1 dB. Runs in the browser (needs OfflineAudioContext). */
export async function renderSound(id: string, opts: SoundOptions): Promise<AudioBuffer> {
  const spec = findSound(id);
  if (!spec) throw new Error(`Unknown sound: ${id}`);
  const sampleRate = 44100;
  const seconds = soundDurationSec(spec, opts.bpm);
  const offline = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const bus = offline.createGain();
  bus.gain.value = 0.8;
  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 3;
  bus.connect(comp);
  comp.connect(offline.destination);
  const rand = seededRandom(hashId(id));
  playSound(id, offline, bus, 0.01, opts, rand, spec.bars || 2);
  const rendered = await offline.startRendering();
  const channels = Array.from({ length: rendered.numberOfChannels }, (_, i) => rendered.getChannelData(i));
  peakNormalize(channels, -1);
  return rendered;
}
