import { getConcertPitch } from "./concertPitch.ts";

export interface StudioTrackFx {
  eqLow: number; // -12 to +12 dB @ 120Hz
  eqMid: number; // -12 to +12 dB @ 1kHz
  eqHigh: number; // -12 to +12 dB @ 8kHz
  compThreshold: number; // -40 to 0 dB
  reverbMix: number; // 0 to 0.75
  delayMix: number; // 0 to 0.55
  delayTime: number; // seconds (0.08 - 0.65)
}

export interface StudioTrack {
  id: string;
  name: string;
  source: "library" | "upload" | "mic" | "drums" | "loop";
  color: string;
  gain: number; // 0 to 1.5
  pan: number; // -1 to 1
  muted: boolean;
  solo: boolean;
  armed: boolean;
  offsetSec: number; // timeline start offset
  trimStartSec: number; // offset inside AudioBuffer
  trimEndSec?: number; // optional end inside AudioBuffer
  durationSec: number; // visible clipped duration
  fadeInSec: number; // 0 to 5s smooth ramp in
  fadeOutSec: number; // 0 to 5s smooth ramp out
  semitones: number; // -12 to +12 pitch shift / playbackRate
  peaks: number[];
  buffer: AudioBuffer | null;
  fx: StudioTrackFx;
  presetName?: string;
  loopKind?: StudioLoopKind;
  sourceAudioUrl?: string;
  /** Keyboard tracks keep their notes so they can be edited again (Keys tab). */
  keysNotes?: Array<{ midi: number; start: number; duration: number; velocity: number }>;
  keysInstrument?: string;
}

export type MasterProfileId = "off" | "warm-gospel" | "clarity" | "fire" | "tape";

export interface MasterProfile {
  id: MasterProfileId;
  name: string;
  description: string;
  lowDb: number;
  midDb: number;
  highDb: number;
  compThreshold: number;
  compRatio: number;
  makeupGain: number;
}

export const MASTER_PROFILES: MasterProfile[] = [
  {
    id: "off",
    name: "Bypass",
    description: "Unprocessed stereo mix bus",
    lowDb: 0,
    midDb: 0,
    highDb: 0,
    compThreshold: -3,
    compRatio: 1.5,
    makeupGain: 1,
  },
  {
    id: "warm-gospel",
    name: "Warm Gospel",
    description: "Rich sub warmth, present choir mids & silky top",
    lowDb: 2.2,
    midDb: 1.2,
    highDb: 1.8,
    compThreshold: -14,
    compRatio: 3,
    makeupGain: 1.12,
  },
  {
    id: "clarity",
    name: "Clarity",
    description: "Open air sheen and tight low-mid focus",
    lowDb: 0.8,
    midDb: -1.0,
    highDb: 3.4,
    compThreshold: -16,
    compRatio: 3.2,
    makeupGain: 1.14,
  },
  {
    id: "fire",
    name: "Punchy Fire",
    description: "Forward punch and broadcast loudness polish",
    lowDb: 3.2,
    midDb: 0.8,
    highDb: 2.5,
    compThreshold: -18,
    compRatio: 4,
    makeupGain: 1.2,
  },
  {
    id: "tape",
    name: "Warm Tape",
    description: "Vintage analog weight with smooth high roll-off",
    lowDb: 2.5,
    midDb: 1.6,
    highDb: -2.2,
    compThreshold: -15,
    compRatio: 2.8,
    makeupGain: 1.1,
  },
];

export interface FxPreset {
  id: string;
  name: string;
  description: string;
  fx: StudioTrackFx;
}

export const TRACK_COLORS = [
  "#7DD3FC",
  "#34D399",
  "#FBBF24",
  "#F472B6",
  "#A78BFA",
  "#FB923C",
  "#60A5FA",
  "#2DD4BF",
];

export const DEFAULT_FX: StudioTrackFx = {
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  compThreshold: -18,
  reverbMix: 0.1,
  delayMix: 0,
  delayTime: 0.3,
};

export const FX_PRESETS: FxPreset[] = [
  {
    id: "clean",
    name: "Clean",
    description: "Transparent neutral studio channel",
    fx: { eqLow: 0, eqMid: 0, eqHigh: 0, compThreshold: -12, reverbMix: 0, delayMix: 0, delayTime: 0.25 },
  },
  {
    id: "gospel-vocal",
    name: "Warm Gospel Vocal",
    description: "Present mids, airy top, smooth compression & hall",
    fx: { eqLow: -2.5, eqMid: 2.5, eqHigh: 3.5, compThreshold: -24, reverbMix: 0.28, delayMix: 0.14, delayTime: 0.34 },
  },
  {
    id: "crisp-lead",
    name: "Crisp Lead",
    description: "Forward clarity with tight slapback echo",
    fx: { eqLow: -3, eqMid: 3, eqHigh: 4.5, compThreshold: -26, reverbMix: 0.16, delayMix: 0.22, delayTime: 0.22 },
  },
  {
    id: "choir-hall",
    name: "Wide Choir Hall",
    description: "Lush cathedral tail & gentle low-end cleanup",
    fx: { eqLow: -3.5, eqMid: 1, eqHigh: 2.5, compThreshold: -20, reverbMix: 0.52, delayMix: 0.12, delayTime: 0.38 },
  },
  {
    id: "punchy-drums",
    name: "Punchy Drums",
    description: "Thumping low shelf & snappy transients",
    fx: { eqLow: 4, eqMid: -2, eqHigh: 3, compThreshold: -20, reverbMix: 0.08, delayMix: 0, delayTime: 0.2 },
  },
  {
    id: "deep-bass",
    name: "Deep Bass",
    description: "Warm sub weight with tight dynamic control",
    fx: { eqLow: 5, eqMid: -2.5, eqHigh: -2, compThreshold: -22, reverbMix: 0, delayMix: 0, delayTime: 0.2 },
  },
  {
    id: "radio-ready",
    name: "Radio Ready",
    description: "Polished bright smile curve & glue compression",
    fx: { eqLow: 2.5, eqMid: 1, eqHigh: 3.5, compThreshold: -24, reverbMix: 0.18, delayMix: 0.08, delayTime: 0.28 },
  },
  {
    id: "lofi-tape",
    name: "Lo-Fi Tape",
    description: "Warm vintage roll-off with intimate echo",
    fx: { eqLow: 3, eqMid: 1.5, eqHigh: -6.5, compThreshold: -18, reverbMix: 0.26, delayMix: 0.2, delayTime: 0.36 },
  },
];

export type DrumRowId = "kick" | "snare" | "clap" | "hat";

export interface DrumPatternPreset {
  id: string;
  name: string;
  bpm: number;
  rows: Record<DrumRowId, number[]>;
}

export const DRUM_PRESETS: DrumPatternPreset[] = [
  {
    id: "gospel-bounce",
    name: "Gospel Bounce",
    bpm: 84,
    rows: {
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0],
    },
  },
  {
    id: "afrobeat",
    name: "Afrobeat",
    bpm: 108,
    rows: {
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0],
      hat: [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1],
    },
  },
  {
    id: "modern-trap",
    name: "Modern Trap",
    bpm: 132,
    rows: {
      kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      clap: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0],
      hat: [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1],
    },
  },
  {
    id: "four-floor",
    name: "Four-on-Floor",
    bpm: 120,
    rows: {
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    },
  },
];

export type MusicalKey = "C" | "Db" | "D" | "Eb" | "E" | "F" | "G" | "Ab" | "A" | "Bb";
export const MUSICAL_KEYS: MusicalKey[] = ["C", "Db", "D", "Eb", "E", "F", "G", "Ab", "A", "Bb"];

export type StudioLoopKind = "piano-chords" | "organ-pad" | "sub-bass" | "acoustic-arp";

export interface StudioLoopSpec {
  id: StudioLoopKind;
  name: string;
  description: string;
  color: string;
  presetId: string;
}

export const STUDIO_LOOPS: StudioLoopSpec[] = [
  {
    id: "piano-chords",
    name: "Felt Gospel Piano",
    description: "Warm I-V-vi-IV voicings locked to BPM & key",
    color: "#7DD3FC",
    presetId: "clean",
  },
  {
    id: "organ-pad",
    name: "Hammond Organ Pad",
    description: "Lush cathedral drawbar swells",
    color: "#A78BFA",
    presetId: "choir-hall",
  },
  {
    id: "sub-bass",
    name: "Warm 808 Sub Bass",
    description: "Deep root-fifth pocket bassline",
    color: "#34D399",
    presetId: "deep-bass",
  },
  {
    id: "acoustic-arp",
    name: "Plucked Arpeggio",
    description: "Intimate rhythmic chord arpeggio",
    color: "#FB923C",
    presetId: "radio-ready",
  },
];

const KEY_ROOT_MIDI: Record<MusicalKey, number> = {
  C: 60,
  Db: 61,
  D: 62,
  Eb: 63,
  E: 64,
  F: 65,
  G: 67,
  Ab: 68,
  A: 69,
  Bb: 70,
};

function midiToHz(midi: number): number {
  return getConcertPitch() * Math.pow(2, (midi - 69) / 12);
}

export function extractPeaksFromRange(
  buffer: AudioBuffer,
  trimStartSec = 0,
  trimEndSec?: number,
  count = 140
): number[] {
  const channel = buffer.getChannelData(0);
  const startSample = Math.max(0, Math.min(channel.length - 1, Math.floor(trimStartSec * buffer.sampleRate)));
  const endSample = Math.max(
    startSample + 1,
    Math.min(channel.length, Math.floor((trimEndSec ?? buffer.duration) * buffer.sampleRate))
  );
  const span = Math.max(1, endSample - startSample);
  const blockSize = Math.max(1, Math.floor(span / count));
  const out: number[] = [];
  let max = 0.01;
  for (let i = 0; i < count; i++) {
    let peak = 0;
    const s = startSample + i * blockSize;
    for (let j = 0; j < blockSize && s + j < endSample; j += 2) {
      const v = Math.abs(channel[s + j]);
      if (v > peak) peak = v;
    }
    if (peak > max) max = peak;
    out.push(peak);
  }
  return out.map((p) => Math.max(0.08, p / max));
}

export function extractPeaks(buffer: AudioBuffer, count = 140): number[] {
  return extractPeaksFromRange(buffer, 0, buffer.duration, count);
}

export function sliceTrackAtPlayhead(
  track: StudioTrack,
  playheadSec: number
): [StudioTrack, StudioTrack] | null {
  const clipStart = track.offsetSec;
  const clipEnd = track.offsetSec + track.durationSec;
  if (playheadSec <= clipStart + 0.15 || playheadSec >= clipEnd - 0.15) {
    return null;
  }
  const splitRelSec = playheadSec - clipStart;
  const rate = Math.pow(2, (track.semitones || 0) / 12);
  const bufferSplitSec = track.trimStartSec + splitRelSec * rate;
  const origBufEnd = track.trimEndSec ?? track.buffer?.duration ?? (track.trimStartSec + track.durationSec * rate);

  const leftDur = splitRelSec;
  const rightDur = track.durationSec - splitRelSec;

  const leftPeaks = track.buffer
    ? extractPeaksFromRange(track.buffer, track.trimStartSec, bufferSplitSec, 120)
    : track.peaks.slice(0, Math.max(4, Math.floor(track.peaks.length * (leftDur / track.durationSec))));
  const rightPeaks = track.buffer
    ? extractPeaksFromRange(track.buffer, bufferSplitSec, origBufEnd, 120)
    : track.peaks.slice(Math.max(4, Math.floor(track.peaks.length * (leftDur / track.durationSec))));

  const left: StudioTrack = {
    ...track,
    trimEndSec: bufferSplitSec,
    durationSec: leftDur,
    fadeOutSec: Math.min(track.fadeOutSec, Math.max(0, leftDur * 0.2)),
    peaks: leftPeaks,
    fx: { ...track.fx },
  };

  const right: StudioTrack = {
    ...track,
    id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${track.name.slice(0, 26)} (Part 2)`,
    offsetSec: playheadSec,
    trimStartSec: bufferSplitSec,
    trimEndSec: origBufEnd,
    durationSec: rightDur,
    fadeInSec: 0.03,
    fadeOutSec: track.fadeOutSec,
    peaks: rightPeaks,
    fx: { ...track.fx },
  };

  return [left, right];
}

export function createHallImpulseResponse(
  ctx: BaseAudioContext,
  durationSec = 2.1,
  decay = 2.6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const n = i / length;
      const env = Math.pow(1 - n, decay);
      data[i] = (Math.random() * 2 - 1) * env * 0.65;
    }
  }
  return impulse;
}

export function playMetronomeClick(
  ctx: AudioContext,
  time: number,
  accent: boolean
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(accent ? 1320 : 880, time);
  gain.gain.setValueAtTime(accent ? 0.22 : 0.12, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.06);
}

export function previewDrumHit(ctx: AudioContext, row: DrumRowId): void {
  const t = ctx.currentTime + 0.01;
  if (row === "kick") {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    g.gain.setValueAtTime(0.85, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
    return;
  }

  const dur = row === "snare" ? 0.18 : row === "clap" ? 0.2 : 0.07;
  const noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = row === "hat" ? "highpass" : "bandpass";
  filter.frequency.value = row === "hat" ? 7200 : row === "clap" ? 1900 : 1400;
  const g = ctx.createGain();
  g.gain.setValueAtTime(row === "hat" ? 0.24 : 0.48, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(t);
  src.stop(t + dur);
}

export function reverseAudioBuffer(ctx: AudioContext, src: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const input = src.getChannelData(ch);
    const dest = out.getChannelData(ch);
    for (let i = 0, j = src.length - 1; i < src.length; i++, j--) {
      dest[i] = input[j];
    }
  }
  return out;
}

export function normalizeAudioBuffer(ctx: AudioContext, src: AudioBuffer, targetPeak = 0.92): AudioBuffer {
  let maxAmp = 0;
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const input = src.getChannelData(ch);
    for (let i = 0; i < input.length; i++) {
      const a = Math.abs(input[i]);
      if (a > maxAmp) maxAmp = a;
    }
  }
  const scale = maxAmp > 0.0005 ? targetPeak / maxAmp : 1;
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const input = src.getChannelData(ch);
    const dest = out.getChannelData(ch);
    for (let i = 0; i < input.length; i++) {
      dest[i] = Math.max(-1, Math.min(1, input[i] * scale));
    }
  }
  return out;
}

/** Mastering strength, like BandLab's intensity: 1 (a light touch) to 11 (strong). 6 = the preset as designed. */
export const MASTER_INTENSITY_MIN = 1;
export const MASTER_INTENSITY_MAX = 11;
export const MASTER_INTENSITY_DEFAULT = 6;

/** Returns the preset scaled to the chosen strength. */
export function scaleMasterProfile(profile: MasterProfile, intensity: number = MASTER_INTENSITY_DEFAULT): MasterProfile {
  const level = Math.max(MASTER_INTENSITY_MIN, Math.min(MASTER_INTENSITY_MAX, Math.round(Number(intensity) || MASTER_INTENSITY_DEFAULT)));
  const amount = 0.15 + ((level - 1) * 0.85) / (MASTER_INTENSITY_DEFAULT - 1); // 1 -> 0.15, 6 -> 1.0, 11 -> 1.85
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return {
    ...profile,
    lowDb: clamp(profile.lowDb * amount, -12, 12),
    midDb: clamp(profile.midDb * amount, -12, 12),
    highDb: clamp(profile.highDb * amount, -12, 12),
    compThreshold: clamp(profile.compThreshold * amount, -40, -1),
    compRatio: clamp(1 + (profile.compRatio - 1) * amount, 1, 12),
    makeupGain: clamp(1 + (profile.makeupGain - 1) * amount, 1, 2),
  };
}

export function buildMasteringBus(
  ctx: BaseAudioContext,
  destination: AudioNode,
  profileId: MasterProfileId,
  masterGainValue: number,
  intensity: number = MASTER_INTENSITY_DEFAULT
): {
  input: AudioNode;
  lowFilter: BiquadFilterNode;
  midFilter: BiquadFilterNode;
  highFilter: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  masterGain: GainNode;
} {
  const profile = scaleMasterProfile(
    MASTER_PROFILES.find((p) => p.id === profileId) || MASTER_PROFILES[0],
    intensity
  );

  const lowFilter = ctx.createBiquadFilter();
  lowFilter.type = "lowshelf";
  lowFilter.frequency.value = 110;
  lowFilter.gain.value = profile.lowDb;

  const midFilter = ctx.createBiquadFilter();
  midFilter.type = "peaking";
  midFilter.frequency.value = 1400;
  midFilter.Q.value = 0.9;
  midFilter.gain.value = profile.midDb;

  const highFilter = ctx.createBiquadFilter();
  highFilter.type = "highshelf";
  highFilter.frequency.value = 9000;
  highFilter.gain.value = profile.highDb;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = profile.compThreshold;
  comp.knee.value = 12;
  comp.ratio.value = profile.compRatio;
  comp.attack.value = 0.008;
  comp.release.value = 0.16;

  const masterGain = ctx.createGain();
  masterGain.gain.value = masterGainValue * profile.makeupGain;

  lowFilter.connect(midFilter);
  midFilter.connect(highFilter);
  highFilter.connect(comp);
  comp.connect(masterGain);
  masterGain.connect(destination);

  return { input: lowFilter, lowFilter, midFilter, highFilter, comp, masterGain };
}

export function connectTrackChain(
  ctx: BaseAudioContext,
  source: AudioNode,
  destination: AudioNode,
  reverbBus: AudioNode | null,
  track: StudioTrack
): {
  envNode: GainNode;
  gainNode: GainNode;
  panNode: StereoPannerNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  reverbSend: GainNode | null;
  delaySend: GainNode | null;
  delayNode: DelayNode | null;
} {
  const envNode = ctx.createGain();
  envNode.gain.value = 1;

  const eqLow = ctx.createBiquadFilter();
  eqLow.type = "lowshelf";
  eqLow.frequency.value = 120;
  eqLow.gain.value = track.fx.eqLow;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = "peaking";
  eqMid.frequency.value = 1000;
  eqMid.Q.value = 1.1;
  eqMid.gain.value = track.fx.eqMid;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = "highshelf";
  eqHigh.frequency.value = 8000;
  eqHigh.gain.value = track.fx.eqHigh;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = track.fx.compThreshold;
  comp.knee.value = 18;
  comp.ratio.value = 3.5;
  comp.attack.value = 0.01;
  comp.release.value = 0.18;

  const gainNode = ctx.createGain();
  gainNode.gain.value = track.gain;

  const panNode = ctx.createStereoPanner();
  panNode.pan.value = track.pan;

  source.connect(envNode);
  envNode.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(comp);
  comp.connect(gainNode);
  gainNode.connect(panNode);
  panNode.connect(destination);

  let reverbSend: GainNode | null = null;
  if (reverbBus) {
    reverbSend = ctx.createGain();
    reverbSend.gain.value = track.fx.reverbMix;
    panNode.connect(reverbSend);
    reverbSend.connect(reverbBus);
  }

  let delaySend: GainNode | null = null;
  let delayNode: DelayNode | null = null;
  if (track.fx.delayMix > 0.005 || typeof DelayNode !== "undefined") {
    delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.value = Math.max(0.06, Math.min(0.8, track.fx.delayTime || 0.3));
    const feedback = ctx.createGain();
    feedback.gain.value = 0.36;
    delaySend = ctx.createGain();
    delaySend.gain.value = track.fx.delayMix;

    panNode.connect(delaySend);
    delaySend.connect(delayNode);
    delayNode.connect(feedback);
    feedback.connect(delayNode);
    delayNode.connect(destination);
  }

  return { envNode, gainNode, panNode, eqLow, eqMid, eqHigh, comp, reverbSend, delaySend, delayNode };
}

export function applyClipFades(
  envGain: GainNode,
  scheduleStartCtxTime: number,
  clipStartTimelineSec: number,
  clipDurationSec: number,
  playbackOffsetIntoClipSec: number,
  fadeInSec: number,
  fadeOutSec: number
): void {
  const remaining = Math.max(0.01, clipDurationSec - playbackOffsetIntoClipSec);
  const fIn = Math.max(0, Math.min(fadeInSec, clipDurationSec * 0.45));
  const fOut = Math.max(0, Math.min(fadeOutSec, clipDurationSec * 0.45));

  envGain.gain.setValueAtTime(1, scheduleStartCtxTime);

  if (fIn > 0.01 && playbackOffsetIntoClipSec < fIn) {
    const startVal = Math.max(0.0001, playbackOffsetIntoClipSec / fIn);
    const fadeRemaining = fIn - playbackOffsetIntoClipSec;
    envGain.gain.setValueAtTime(startVal, scheduleStartCtxTime);
    envGain.gain.linearRampToValueAtTime(1, scheduleStartCtxTime + fadeRemaining);
  }

  if (fOut > 0.01) {
    const fadeOutTimelineStart = clipStartTimelineSec + clipDurationSec - fOut;
    const currentTimelinePos = clipStartTimelineSec + playbackOffsetIntoClipSec;
    const secUntilFadeOut = fadeOutTimelineStart - currentTimelinePos;
    const endTime = scheduleStartCtxTime + remaining;

    if (secUntilFadeOut >= 0) {
      envGain.gain.setValueAtTime(1, scheduleStartCtxTime + secUntilFadeOut);
      envGain.gain.linearRampToValueAtTime(0.0001, endTime);
    } else {
      const startVal = Math.max(0.0001, remaining / fOut);
      envGain.gain.setValueAtTime(startVal, scheduleStartCtxTime);
      envGain.gain.linearRampToValueAtTime(0.0001, endTime);
    }
  }
}

export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const bytesPerSample = 2;
  const dataLength = buffer.length * numChannels * bytesPerSample;
  const out = new DataView(new ArrayBuffer(44 + dataLength));

  let pos = 0;
  const writeStr = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      out.setUint8(pos++, s.charCodeAt(i));
    }
  };

  writeStr("RIFF");
  out.setUint32(pos, 36 + dataLength, true); pos += 4;
  writeStr("WAVE");
  writeStr("fmt ");
  out.setUint32(pos, 16, true); pos += 4;
  out.setUint16(pos, 1, true); pos += 2; // PCM
  out.setUint16(pos, numChannels, true); pos += 2;
  out.setUint32(pos, sampleRate, true); pos += 4;
  out.setUint32(pos, sampleRate * numChannels * bytesPerSample, true); pos += 4;
  out.setUint16(pos, numChannels * bytesPerSample, true); pos += 2;
  out.setUint16(pos, 16, true); pos += 2;
  writeStr("data");
  out.setUint32(pos, dataLength, true); pos += 4;

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      out.setInt16(pos, s < 0 ? s * 32768 : s * 32767, true);
      pos += 2;
    }
  }

  return new Blob([out.buffer], { type: "audio/wav" });
}

export async function renderMixdownToWav(
  tracks: StudioTrack[],
  masterGainValue: number,
  masterProfile: MasterProfileId = "warm-gospel"
): Promise<Blob> {
  const anySolo = tracks.some((t) => t.solo);
  const audible = tracks.filter(
    (t) => t.buffer && !t.muted && (!anySolo || t.solo)
  );
  if (audible.length === 0) {
    throw new Error("No audible tracks to export. Unmute or add an audio track first.");
  }

  const sampleRate = 44100;
  const maxEnd = Math.max(
    4,
    ...audible.map((t) => Math.max(0, t.offsetSec) + t.durationSec)
  );
  const totalSec = Math.min(360, maxEnd + 1.6);
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  const masterBus = buildMasteringBus(offline, offline.destination, masterProfile, masterGainValue);

  const reverb = offline.createConvolver();
  reverb.buffer = createHallImpulseResponse(offline, 2.0, 2.6);
  reverb.connect(masterBus.input);

  for (const track of audible) {
    if (!track.buffer) continue;
    const rate = Math.pow(2, (track.semitones || 0) / 12);
    const src = offline.createBufferSource();
    src.buffer = track.buffer;
    src.playbackRate.value = rate;

    const chain = connectTrackChain(offline, src, masterBus.input, reverb, track);
    const bufDur = Math.max(0.05, (track.trimEndSec ?? track.buffer.duration) - track.trimStartSec);
    const startAt = Math.max(0, track.offsetSec);
    applyClipFades(
      chain.envNode,
      startAt,
      startAt,
      track.durationSec,
      0,
      track.fadeInSec || 0,
      track.fadeOutSec || 0
    );
    src.start(startAt, track.trimStartSec, bufDur);
  }

  const rendered = await offline.startRendering();
  // Many tracks together can go over the limit. Lower the whole mix a little instead of cutting the tops off.
  const sides = [rendered.getChannelData(0), rendered.getChannelData(1)];
  let peak = 0;
  for (const d of sides) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0.98) for (const d of sides) for (let i = 0; i < d.length; i++) d[i] *= 0.98 / peak;
  return audioBufferToWavBlob(rendered);
}

export async function renderStudioLoopToBuffer(
  kind: StudioLoopKind,
  musicalKey: MusicalKey,
  bpm: number,
  bars = 4
): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;
  const totalSec = bars * barDur + 0.6;
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  const root = KEY_ROOT_MIDI[musicalKey] ?? 60;
  // I - V - vi - IV gospel progression intervals from root
  const progression = [
    [root, root + 4, root + 7, root + 11],       // Imaj7
    [root - 5, root - 1, root + 2, root + 7],   // V
    [root - 3, root, root + 4, root + 7],       // vi7
    [root + 5 - 12, root + 9 - 12, root, root + 4], // IVmaj7
  ];

  for (let b = 0; b < bars; b++) {
    const t0 = b * barDur;
    const chord = progression[b % progression.length];

    if (kind === "piano-chords") {
      // Rhythmic gospel piano hits: beat 1 and syncopated "and" of 2
      const hits = [0, beatDur * 1.5, beatDur * 3];
      hits.forEach((h, idx) => {
        const hitStart = t0 + h;
        const len = idx === 0 ? beatDur * 1.45 : beatDur * 1.25;
        chord.forEach((midi, voiceIdx) => {
          const osc = offline.createOscillator();
          const osc2 = offline.createOscillator();
          const filter = offline.createBiquadFilter();
          const g = offline.createGain();
          osc.type = "triangle";
          osc2.type = "sine";
          const hz = midiToHz(midi + (voiceIdx === 0 ? -12 : 0));
          osc.frequency.setValueAtTime(hz, hitStart);
          osc2.frequency.setValueAtTime(hz * 2, hitStart);
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(1900, hitStart);
          filter.frequency.exponentialRampToValueAtTime(620, hitStart + len);
          g.gain.setValueAtTime(0.001, hitStart);
          g.gain.linearRampToValueAtTime(0.14 / chord.length, hitStart + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, hitStart + len);
          osc.connect(filter);
          osc2.connect(filter);
          filter.connect(g);
          g.connect(offline.destination);
          osc.start(hitStart);
          osc2.start(hitStart);
          osc.stop(hitStart + len + 0.03);
          osc2.stop(hitStart + len + 0.03);
        });
      });
    } else if (kind === "organ-pad") {
      chord.forEach((midi) => {
        const osc = offline.createOscillator();
        const sub = offline.createOscillator();
        const filter = offline.createBiquadFilter();
        const g = offline.createGain();
        osc.type = "sawtooth";
        sub.type = "sine";
        const hz = midiToHz(midi);
        osc.frequency.setValueAtTime(hz, t0);
        sub.frequency.setValueAtTime(hz * 0.5, t0);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(980, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.11 / chord.length, t0 + 0.25);
        g.gain.setValueAtTime(0.1 / chord.length, t0 + barDur - 0.15);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + barDur + 0.1);
        osc.connect(filter);
        sub.connect(filter);
        filter.connect(g);
        g.connect(offline.destination);
        osc.start(t0);
        sub.start(t0);
        osc.stop(t0 + barDur + 0.15);
        sub.stop(t0 + barDur + 0.15);
      });
    } else if (kind === "sub-bass") {
      const rootBass = chord[0] - 24;
      const pattern = [
        { at: 0, note: rootBass, dur: beatDur * 1.3 },
        { at: beatDur * 1.5, note: rootBass + 7, dur: beatDur * 0.7 },
        { at: beatDur * 2.5, note: rootBass, dur: beatDur * 1.2 },
      ];
      pattern.forEach((p) => {
        const st = t0 + p.at;
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(midiToHz(p.note), st);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.45, st + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, st + p.dur);
        osc.connect(g);
        g.connect(offline.destination);
        osc.start(st);
        osc.stop(st + p.dur + 0.04);
      });
    } else if (kind === "acoustic-arp") {
      const step = beatDur / 2;
      for (let i = 0; i < 8; i++) {
        const st = t0 + i * step;
        const midi = chord[i % chord.length] + (i >= 4 ? 12 : 0);
        const osc = offline.createOscillator();
        const filter = offline.createBiquadFilter();
        const g = offline.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(midiToHz(midi), st);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2400, st);
        filter.frequency.exponentialRampToValueAtTime(750, st + step * 1.4);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.18, st + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, st + step * 1.4);
        osc.connect(filter);
        filter.connect(g);
        g.connect(offline.destination);
        osc.start(st);
        osc.stop(st + step * 1.5);
      }
    }
  }

  return offline.startRendering();
}

export async function renderDrumPatternToBuffer(
  rows: Record<DrumRowId, number[]>,
  bpm: number,
  bars = 4
): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const stepDur = 60 / bpm / 4; // 16th note
  const totalSteps = bars * 16;
  const totalSec = totalSteps * stepDur + 0.5;
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);

  const noiseBuf = offline.createBuffer(1, Math.floor(sampleRate * 0.4), sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  for (let s = 0; s < totalSteps; s++) {
    const idx = s % 16;
    const t = s * stepDur;

    if (rows.kick[idx]) {
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(0.85, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(offline.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    }

    if (rows.snare[idx]) {
      const n = offline.createBufferSource();
      n.buffer = noiseBuf;
      const bp = offline.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1800;
      const ng = offline.createGain();
      ng.gain.setValueAtTime(0.5, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(offline.destination);
      n.start(t);
      n.stop(t + 0.18);

      const body = offline.createOscillator();
      const bg = offline.createGain();
      body.frequency.setValueAtTime(190, t);
      body.frequency.exponentialRampToValueAtTime(110, t + 0.08);
      bg.gain.setValueAtTime(0.32, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      body.connect(bg);
      bg.connect(offline.destination);
      body.start(t);
      body.stop(t + 0.1);
    }

    if (rows.clap[idx]) {
      for (const d of [0, 0.011, 0.022]) {
        const n = offline.createBufferSource();
        n.buffer = noiseBuf;
        const hp = offline.createBiquadFilter();
        hp.type = "bandpass";
        hp.frequency.value = 1250;
        hp.Q.value = 1.4;
        const g = offline.createGain();
        g.gain.setValueAtTime(0.32, t + d);
        g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.09);
        n.connect(hp);
        hp.connect(g);
        g.connect(offline.destination);
        n.start(t + d);
        n.stop(t + d + 0.1);
      }
    }

    if (rows.hat[idx]) {
      const n = offline.createBufferSource();
      n.buffer = noiseBuf;
      const hp = offline.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7200;
      const g = offline.createGain();
      g.gain.setValueAtTime(idx % 4 === 0 ? 0.24 : 0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      n.connect(hp);
      hp.connect(g);
      g.connect(offline.destination);
      n.start(t);
      n.stop(t + 0.065);
    }
  }

  return offline.startRendering();
}

/**
 * Scales the audio so its loudest sample sits at `targetDb` (default -1 dBFS).
 * Returns the peak found before scaling (0..1) and the gain that was applied.
 * Works on plain arrays so it can be tested without a browser.
 */
export function peakNormalize(
  channels: Float32Array[],
  targetDb = -1
): { peakBefore: number; gain: number } {
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  if (peak < 1e-5) return { peakBefore: peak, gain: 1 };
  const gain = Math.pow(10, targetDb / 20) / peak;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) ch[i] = Math.max(-1, Math.min(1, ch[i] * gain));
  }
  return { peakBefore: peak, gain };
}

export const MASTER_MAX_SECONDS = 600;

/**
 * Masters a finished song: runs it through the same EQ + compressor chain the
 * Studio uses, then sets the peak to -1 dBFS so it is as loud as it can be
 * without clipping. Everything happens in the browser, so it costs nothing.
 */
export async function masterAudioBlob(
  source: ArrayBuffer,
  profileId: MasterProfileId,
  intensity: number = MASTER_INTENSITY_DEFAULT
): Promise<{ blob: Blob; peakBeforeDb: number; gainDb: number; seconds: number }> {
  const sampleRate = 44100;
  const decoder = new OfflineAudioContext(2, 1, sampleRate);
  const decoded = await decoder.decodeAudioData(source.slice(0));
  if (decoded.duration > MASTER_MAX_SECONDS) {
    throw new Error("This song is longer than 10 minutes. Mastering supports up to 10 minutes.");
  }
  const offline = new OfflineAudioContext(2, Math.ceil((decoded.duration + 0.4) * sampleRate), sampleRate);
  const bus = buildMasteringBus(offline, offline.destination, profileId, 1, intensity);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(bus.input);
  src.start(0);
  const rendered = await offline.startRendering();
  const channels = Array.from({ length: rendered.numberOfChannels }, (_, i) => rendered.getChannelData(i));
  const { peakBefore, gain } = peakNormalize(channels, -1);
  return {
    blob: audioBufferToWavBlob(rendered),
    peakBeforeDb: peakBefore > 0 ? 20 * Math.log10(peakBefore) : -Infinity,
    gainDb: 20 * Math.log10(gain),
    seconds: decoded.duration,
  };
}
