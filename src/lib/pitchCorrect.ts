/**
 * Tune voice (AutoPitch-style pitch correction), free and on the device.
 *
 *  1. Finds the sung note many times a second (YIN pitch detection).
 *  2. Picks the nearest note of the chosen key and scale.
 *  3. Moves the voice towards that note (PSOLA), keeping length, timing and voice character.
 *
 * Works on ONE voice at a time. A full song or a choir has many notes at once, so it cannot be tuned this way.
 */

import { getConcertPitch } from "./concertPitch.ts";

export const NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
export type NoteName = (typeof NOTE_NAMES)[number];

export const TUNE_SCALES = {
  major: { label: "Major (bright)", steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: "Minor (sad)", steps: [0, 2, 3, 5, 7, 8, 10] },
  chromatic: { label: "Any note", steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
} as const;
export type TuneScale = keyof typeof TUNE_SCALES;

export interface TuneOptions {
  root: NoteName;
  scale: TuneScale;
  /** 0 = leave the voice alone, 100 = move it all the way to the note. */
  strength: number;
  /** "natural" keeps vibrato and slides; "robot" snaps at once (the famous effect). */
  style: "natural" | "robot";
}

export interface PitchTrack {
  hop: number;
  sampleRate: number;
  /** Hz for each frame, 0 where nobody is singing a clear note. */
  hz: Float32Array;
}

const MIN_HZ = 70;
const MAX_HZ = 1000;
const HOP_SEC = 0.01;

export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / getConcertPitch());

/** Squared difference between the signal and itself `lag` samples later, centred on `mid`. */
function difference(x: Float32Array, mid: number, win: number, lag: number): number {
  const start = mid - ((win + lag) >> 1);
  let sum = 0;
  for (let i = Math.max(0, start), end = Math.min(x.length - lag, start + win); i < end; i++) {
    const d = x[i] - x[i + lag];
    sum += d * d;
  }
  return sum;
}

function parabolicOffset(a: number, b: number, c: number): number {
  const den = a - 2 * b + c;
  return den > 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
}

/** Finds the sung pitch every 10 ms. `pause` lets the page breathe during long clips. */
export async function detectPitch(
  mono: Float32Array,
  sampleRate: number,
  pause?: () => Promise<void>,
  /** The tuner uses a longer window so it can hear low bass strings. */
  { minHz = MIN_HZ, windowSec = 0.028, hopSec = HOP_SEC } = {}
): Promise<PitchTrack> {
  const hop = Math.round(sampleRate * hopSec);
  const frames = Math.ceil(mono.length / hop);
  const hz = new Float32Array(frames);

  // Coarse search on a smaller copy (about 11 kHz), then a fine search on the full signal.
  const dec = Math.max(1, Math.floor(sampleRate / 11025));
  const small = new Float32Array(Math.floor(mono.length / dec));
  for (let i = 0; i < small.length; i++) {
    let s = 0;
    for (let j = 0; j < dec; j++) s += mono[i * dec + j];
    small[i] = s / dec;
  }
  const smallRate = sampleRate / dec;
  const minLag = Math.max(2, Math.floor(smallRate / MAX_HZ));
  const maxLag = Math.ceil(smallRate / minHz);
  const win = Math.round(smallRate * windowSec);
  const fullWin = Math.round(sampleRate * windowSec);

  let peak = 0;
  for (let i = 0; i < mono.length; i++) peak = Math.max(peak, Math.abs(mono[i]));
  const quiet = Math.max(1e-4, peak * 0.01);

  const cmnd = new Float32Array(maxLag + 2);
  for (let f = 0; f < frames; f++) {
    if (pause && f > 0 && f % 400 === 0) await pause();
    const mid = Math.floor((f * hop) / dec);
    let energy = 0;
    let count = 0;
    for (let i = Math.max(0, mid - (win >> 1)), e = Math.min(small.length, mid + (win >> 1)); i < e; i++) {
      energy += small[i] * small[i];
      count++;
    }
    if (!count || Math.sqrt(energy / count) < quiet) continue;

    let running = 0;
    cmnd[0] = 1;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      const d = difference(small, mid, win, lag);
      running += d;
      cmnd[lag] = running > 0 ? (d * lag) / running : 1;
    }
    let best = -1;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (cmnd[lag] < 0.15) {
        while (lag < maxLag && cmnd[lag + 1] < cmnd[lag]) lag++;
        best = lag;
        break;
      }
    }
    if (best < 0) {
      let low = 0.3;
      for (let lag = minLag; lag <= maxLag; lag++) if (cmnd[lag] < low) (low = cmnd[lag]), (best = lag);
    }
    if (best < 0) continue;

    const coarse = (best + parabolicOffset(cmnd[best - 1], cmnd[best], cmnd[best + 1])) * dec;
    const from = Math.max(2, Math.floor(coarse - dec));
    const to = Math.ceil(coarse + dec);
    let fine = from;
    let fineValue = Infinity;
    for (let lag = from; lag <= to; lag++) {
      const d = difference(mono, f * hop, fullWin, lag);
      if (d < fineValue) (fineValue = d), (fine = lag);
    }
    const offset = parabolicOffset(
      difference(mono, f * hop, fullWin, fine - 1),
      fineValue,
      difference(mono, f * hop, fullWin, fine + 1)
    );
    hz[f] = sampleRate / (fine + offset);
  }

  // Drop blips shorter than 40 ms: they are consonants or noise, not notes.
  for (let f = 0; f < frames; ) {
    if (!hz[f]) {
      f++;
      continue;
    }
    let end = f;
    while (end < frames && hz[end]) end++;
    if (end - f < 4) hz.fill(0, f, end);
    f = end;
  }
  return { hop, sampleRate, hz };
}

/** Nearest note (MIDI number) that belongs to the key. */
export function nearestScaleNote(midi: number, root: NoteName, scale: TuneScale): number {
  const rootPc = NOTE_NAMES.indexOf(root);
  const steps: readonly number[] = TUNE_SCALES[scale].steps;
  let best = Math.round(midi);
  let bestDist = Infinity;
  for (let n = Math.floor(midi) - 2; n <= Math.ceil(midi) + 2; n++) {
    const inScale = steps.includes((((n - rootPc) % 12) + 12) % 12);
    if (inScale && Math.abs(n - midi) < bestDist) (bestDist = Math.abs(n - midi)), (best = n);
  }
  return best;
}

/**
 * How many semitones to move the voice at each frame.
 * `part` turns the sung note into the note of a harmony part. Without it the voice stays on its own melody.
 */
export function correctionCurve(
  track: PitchTrack,
  opts: TuneOptions,
  part: (note: number) => number = (note) => note
): Float32Array {
  const out = new Float32Array(track.hz.length);
  const amount = Math.max(0, Math.min(100, opts.strength)) / 100;
  const glide = opts.style === "robot" ? 0 : Math.exp(-(track.hop / track.sampleRate) / 0.06);
  let note = NaN;
  let smooth = 0;
  for (let f = 0; f < out.length; f++) {
    if (!track.hz[f]) {
      note = NaN;
      continue;
    }
    const midi = hzToMidi(track.hz[f]);
    const candidate = nearestScaleNote(midi, opts.root, opts.scale);
    const starting = Number.isNaN(note);
    // Stay on the current note until the voice is clearly closer to another, so it does not flutter.
    if (starting || Math.abs(candidate - midi) + 0.15 < Math.abs(note - midi)) note = candidate;
    const wanted = (note - midi) * amount + part(note) - note;
    smooth = starting ? wanted : wanted + (smooth - wanted) * glide;
    out[f] = smooth;
  }
  return out;
}

/**
 * Moves the pitch of every channel by the curve. Length and timing stay the same.
 * `size` is the size of the singer: above 1 sounds like a bigger person (a man), below 1 like a smaller one (a woman).
 */
export function shiftPitch(channels: Float32Array[], track: PitchTrack, semitones: Float32Array, size = 1): Float32Array[] {
  const length = channels[0].length;
  const { hop, sampleRate, hz } = track;
  const frameAt = (s: number) => Math.max(0, Math.min(hz.length - 1, Math.round(s / hop)));
  const idle = Math.round(sampleRate * 0.005);

  // Marks: one per vocal cord pulse while singing, evenly spaced elsewhere.
  const marks: number[] = [0];
  const ref = channels[0];
  while (marks[marks.length - 1] < length) {
    const last = marks[marks.length - 1];
    const f = hz[frameAt(last)];
    if (!f) {
      marks.push(last + idle);
      continue;
    }
    const period = sampleRate / f;
    const guess = last + period;
    const reach = Math.floor(period * 0.15);
    let bestAt = Math.round(guess);
    let bestVal = -Infinity;
    for (let i = Math.round(guess) - reach; i <= guess + reach; i++) {
      if (i > last && i < length && ref[i] > bestVal) (bestVal = ref[i]), (bestAt = i);
    }
    marks.push(bestAt);
  }

  const outs = channels.map(() => new Float32Array(length));
  const weight = new Float32Array(length);
  let m = 0;
  let at = 0;
  const end = marks[marks.length - 1]; // just past the clip, so the last milliseconds are kept
  while (at <= end) {
    while (m + 1 < marks.length && Math.abs(marks[m + 1] - at) <= Math.abs(marks[m] - at)) m++;
    const centre = marks[m];
    const left = m > 0 ? centre - marks[m - 1] : idle;
    const right = m + 1 < marks.length ? marks[m + 1] - centre : idle;
    const pos = Math.round(at);
    if (size !== 1 && hz[frameAt(at)]) {
      const wide = Math.floor(right * size);
      for (let k = -Math.floor(left * size) + 1; k < wide; k++) {
        const from = centre + k / size;
        const to = pos + k;
        if (from < 0 || from >= length - 1 || to < 0 || to >= length) continue;
        const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / (k < 0 ? left * size : right * size));
        const a = Math.floor(from);
        weight[to] += w;
        for (let c = 0; c < channels.length; c++) outs[c][to] += (channels[c][a] + (channels[c][a + 1] - channels[c][a]) * (from - a)) * w;
      }
    } else for (let k = -left + 1; k < right; k++) {
      const from = centre + k;
      const to = pos + k;
      if (from < 0 || from >= length || to < 0 || to >= length) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / (k < 0 ? left : right));
      weight[to] += w;
      for (let c = 0; c < channels.length; c++) outs[c][to] += channels[c][from] * w;
    }
    const f = frameAt(at);
    const shift = hz[f] ? semitones[f] : 0;
    if (Math.abs(shift) < 0.005) {
      // Not moving the pitch here: land exactly on the next mark, so the sound is copied unchanged.
      let next = m;
      while (next < marks.length && marks[next] <= at + 1) next++;
      at = next < marks.length ? marks[next] : end + 1;
    } else {
      // Use the measured pitch, not the distance between marks, which jitters by a few samples.
      at += sampleRate / hz[f] / Math.pow(2, shift / 12);
    }
  }
  for (let i = 0; i < length; i++) {
    // Only turn down where pieces pile up (higher notes). Filling the gaps of lower notes would
    // rebuild the original wave and put the voice back up an octave.
    const g = 1 / Math.max(1, weight[i]);
    for (const o of outs) o[i] *= g;
  }
  return outs;
}

// How strongly each step of a key is usually sung (Krumhansl-Kessler key profiles).
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Best guess of the key from the sung notes. Null when there is too little singing. */
export function guessKey(track: PitchTrack): { root: NoteName; scale: "major" | "minor" } | null {
  const hist = new Array(12).fill(0);
  let voiced = 0;
  for (const f of track.hz) {
    if (!f) continue;
    voiced++;
    hist[((Math.round(hzToMidi(f)) % 12) + 12) % 12]++;
  }
  if (voiced < 200) return null;
  const mean = voiced / 12;
  let best: { root: NoteName; scale: "major" | "minor" } | null = null;
  let bestScore = -Infinity;
  for (const [scale, profile] of [["major", MAJOR_PROFILE], ["minor", MINOR_PROFILE]] as const) {
    const pm = profile.reduce((a, b) => a + b, 0) / 12;
    const norm = Math.sqrt(profile.reduce((a, b) => a + (b - pm) ** 2, 0));
    for (let r = 0; r < 12; r++) {
      let score = 0;
      for (let i = 0; i < 12; i++) score += (hist[(r + i) % 12] - mean) * (profile[i] - pm);
      if (score / norm > bestScore) (bestScore = score / norm), (best = { root: NOTE_NAMES[r], scale });
    }
  }
  return best;
}

export interface TuneResult {
  buffer: AudioBuffer;
  /** Share of the clip where a clear sung note was found (0..1). */
  voicedShare: number;
  /** Average distance from the right notes before tuning, in cents (100 = one semitone). */
  averageOffCents: number;
}

export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

export function mixToMono(input: AudioBuffer): Float32Array {
  const mono = new Float32Array(input.length);
  for (let c = 0; c < input.numberOfChannels; c++) {
    const d = input.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / input.numberOfChannels;
  }
  return mono;
}

export async function guessKeyOfBuffer(input: AudioBuffer) {
  return guessKey(await detectPitch(mixToMono(input), input.sampleRate, breathe));
}

/** Tunes a vocal clip. Returns a new buffer; the original is untouched. */
export async function tuneVoiceBuffer(input: AudioBuffer, opts: TuneOptions): Promise<TuneResult> {
  const track = await detectPitch(mixToMono(input), input.sampleRate, breathe);
  let voiced = 0;
  let off = 0;
  for (const f of track.hz) {
    if (!f) continue;
    voiced++;
    const midi = hzToMidi(f);
    off += Math.abs(nearestScaleNote(midi, opts.root, opts.scale) - midi) * 100;
  }
  const channels: Float32Array[] = [];
  for (let c = 0; c < input.numberOfChannels; c++) channels.push(input.getChannelData(c));
  const tuned = shiftPitch(channels, track, correctionCurve(track, opts));
  // Moving notes can raise the peak a little. Never let that push the clip into distortion.
  let before = 1;
  let after = 0;
  for (const d of channels) for (let i = 0; i < d.length; i++) before = Math.max(before, Math.abs(d[i]));
  for (const d of tuned) for (let i = 0; i < d.length; i++) after = Math.max(after, Math.abs(d[i]));
  if (after > before) for (const d of tuned) for (let i = 0; i < d.length; i++) d[i] *= before / after;
  const buffer = new AudioBuffer({
    length: input.length,
    numberOfChannels: input.numberOfChannels,
    sampleRate: input.sampleRate,
  });
  tuned.forEach((d, c) => buffer.getChannelData(c).set(d));
  return {
    buffer,
    voicedShare: track.hz.length ? voiced / track.hz.length : 0,
    averageOffCents: voiced ? off / voiced : 0,
  };
}
