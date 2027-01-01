/**
 * Finds the speed, the key and the chords of a finished song, free and on the device.
 *
 *  1. The beat: where the drums and strums hit, followed through the whole song.
 *  2. The notes that sound in every beat, low notes (bass) and the others apart.
 *  3. The chords that explain those notes best. A chord may change on any beat, but likes to change at the start of a bar.
 */
import { breathe, NOTE_NAMES, type NoteName } from "./pitchCorrect.ts";

export interface FoundChord {
  start: number;
  end: number;
  /** 0 = C ... 11 = B. */
  root: number;
  minor: boolean;
}
export interface SongMusic {
  bpm: number;
  root: NoteName;
  scale: "major" | "minor";
  beats: number[];
  /** Which beat (0 to 3) starts a bar. */
  firstBeat: number;
  chords: FoundChord[];
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Size of each frequency of one piece of sound. `re` holds the sound and is overwritten. */
function spectrum(re: Float32Array, im: Float32Array, out: Float32Array): void {
  const N = re.length;
  im.fill(0);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const t = re[i];
      re[i] = re[j];
      re[j] = t;
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    const sr = Math.cos(a);
    const si = Math.sin(a);
    const half = len >> 1;
    for (let i = 0; i < N; i += len) {
      let c = 1;
      let s = 0;
      for (let k = 0; k < half; k++) {
        const p = i + k;
        const q = p + half;
        const x = re[q] * c - im[q] * s;
        const y = re[q] * s + im[q] * c;
        re[q] = re[p] - x;
        im[q] = im[p] - y;
        re[p] += x;
        im[p] += y;
        const n = c * sr - s * si;
        s = c * si + s * sr;
        c = n;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i], im[i]);
}
const hann = (n: number) => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/** A smaller copy of the sound: about 11,000 values a second are enough to hear chords. */
function smaller(mono: Float32Array, rate: number): { x: Float32Array; rate: number } {
  const step = Math.max(1, Math.round(rate / 11025));
  const x = new Float32Array(Math.floor(mono.length / step));
  for (let i = 0; i < x.length; i++) {
    let s = 0;
    for (let j = 0; j < step; j++) s += mono[i * step + j];
    x[i] = s / step;
  }
  return { x, rate: rate / step };
}

/** How much new sound starts at every moment (about every 12 ms). */
async function hits(x: Float32Array, rate: number): Promise<{ flux: Float32Array; step: number }> {
  const N = 512;
  const hop = 128;
  const win = hann(N);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const now = new Float32Array(N / 2);
  const before = new Float32Array(N / 2);
  const frames = Math.max(1, Math.floor((x.length - N) / hop));
  const raw = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    if (f % 2000 === 1999) await breathe();
    for (let i = 0; i < N; i++) re[i] = x[f * hop + i] * win[i];
    spectrum(re, im, now);
    let sum = 0;
    for (let b = 1; b < now.length; b++) {
      const v = Math.log1p(now[b] * 20);
      if (v > before[b]) sum += v - before[b];
      before[b] = v;
    }
    raw[f] = sum;
  }
  // Only what stands out from the second around it counts.
  const wide = Math.round((0.5 * rate) / hop);
  const flux = new Float32Array(frames);
  let sum = 0;
  for (let i = 0; i < Math.min(wide, frames); i++) sum += raw[i];
  let n = Math.min(wide, frames);
  let size = 0;
  for (let f = 0; f < frames; f++) {
    if (f + wide < frames) (sum += raw[f + wide]), n++;
    if (f - wide - 1 >= 0) (sum -= raw[f - wide - 1]), n--;
    flux[f] = Math.max(0, raw[f] - sum / n);
    size += flux[f] ** 2;
  }
  size = Math.sqrt(size / frames) || 1;
  for (let f = 0; f < frames; f++) flux[f] /= size;
  return { flux, step: hop / rate };
}

/** Beats a minute. A speed that is already known is only made exact. */
function findSpeed(flux: Float32Array, step: number, known?: number): number {
  const at = (lag: number) => {
    const a = Math.floor(lag);
    const part = lag - a;
    let sum = 0;
    for (let i = 0; i + a + 1 < flux.length; i++) sum += flux[i] * (flux[i + a] * (1 - part) + flux[i + a + 1] * part);
    return sum / flux.length;
  };
  let best = known || 100;
  let most = -Infinity;
  const from = known ? known * 0.96 : 60;
  const to = known ? known * 1.04 : 170;
  for (let bpm = from; bpm <= to; bpm += known ? 0.1 : 0.5) {
    const lag = 60 / bpm / step;
    // People count most songs between 75 and 135.
    const usual = known ? 1 : Math.exp(-0.5 * (Math.log2(bpm / 102) / 0.55) ** 2);
    const score = (at(lag) + 0.6 * at(lag * 2) + 0.6 * at(lag * 4)) * usual;
    if (score > most) (most = score), (best = bpm);
  }
  return best;
}

/** Follows the beat through the song: each beat sits on a hit and about one beat after the last. */
function findBeats(flux: Float32Array, step: number, bpm: number): number[] {
  const period = 60 / bpm / step;
  const score = new Float32Array(flux.length);
  const from = new Int32Array(flux.length).fill(-1);
  const near = Math.round(period * 0.7);
  const far = Math.round(period * 1.4);
  for (let i = 0; i < flux.length; i++) {
    let best = 0;
    for (let d = near; d <= far && d <= i; d++) {
      const s = score[i - d] - 90 * Math.log(d / period) ** 2;
      if (s > best) (best = s), (from[i] = i - d);
    }
    const hit = Math.max(flux[i], 0.7 * (flux[i - 1] || 0), 0.7 * (flux[i + 1] || 0));
    score[i] = hit + best;
  }
  let end = flux.length - 1;
  for (let i = Math.max(0, flux.length - far); i < flux.length; i++) if (score[i] > score[end]) end = i;
  const beats: number[] = [];
  for (let i = end; i >= 0; i = from[i]) beats.unshift(i * step + 0.02);
  // Carry the beat back to the very start, where nothing may play yet.
  while (beats.length && beats[0] > 60 / bpm) beats.unshift(beats[0] - 60 / bpm);
  return beats;
}

/** What sounds in each beat: 12 low notes and 12 other notes. */
async function notesOfBeats(x: Float32Array, rate: number, beats: number[]): Promise<{ low: Float32Array[]; high: Float32Array[]; loud: number[] }> {
  const N = 4096;
  const win = hann(N);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const mag = new Float32Array(N / 2);
  const bins = Array.from({ length: 57 }, (_, k) => {
    const midi = 28 + k;
    const hz = (m: number) => (440 * 2 ** ((m - 69) / 12) * N) / rate;
    return { midi, a: Math.max(1, Math.round(hz(midi - 0.4))), b: Math.max(1, Math.round(hz(midi + 0.4))) };
  });
  const low: Float32Array[] = [];
  const high: Float32Array[] = [];
  const loud: number[] = [];
  const line = new Float32Array(bins.length);
  for (let n = 0; n < beats.length; n++) {
    if (n % 40 === 39) await breathe();
    const lo = new Float32Array(12);
    const hi = new Float32Array(12);
    const start = beats[n] * rate;
    const stop = (beats[n + 1] ?? beats[n] + (beats[n] - (beats[n - 1] ?? beats[n] - 0.5))) * rate;
    let sum = 0;
    // Three looks at every beat, a little after the hit, so the drum does not hide the notes.
    for (const part of [0.3, 0.55, 0.8]) {
      const at = Math.round(start + (stop - start) * part) - N / 2;
      for (let i = 0; i < N; i++) re[i] = (x[at + i] || 0) * win[i];
      spectrum(re, im, mag);
      for (let k = 0; k < bins.length; k++) {
        let v = 0;
        for (let b = bins[k].a; b <= bins[k].b; b++) v = Math.max(v, mag[b] || 0);
        line[k] = Math.log1p(v * 8);
        sum += line[k];
      }
      for (let k = 0; k < bins.length; k++) {
        // A note must be louder than the keys beside it. This removes drums and noise.
        let round = 0;
        let count = 0;
        for (let j = Math.max(0, k - 6); j <= Math.min(bins.length - 1, k + 6); j++) (round += line[j]), count++;
        const v = Math.max(0, line[k] - round / count);
        const { midi } = bins[k];
        if (midi < 50) lo[midi % 12] += v;
        else hi[midi % 12] += v * (midi > 76 ? 0.6 : 1);
      }
    }
    const even = (v: Float32Array) => {
      const size = Math.hypot(...v) || 1;
      return v.map((q) => q / size);
    };
    low.push(even(lo));
    high.push(even(hi));
    loud.push(sum);
  }
  return { low, high, loud };
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function fits(hist: number[], profile: number[], root: number): number {
  const a = hist.reduce((s, v) => s + v, 0) / 12;
  const b = profile.reduce((s, v) => s + v, 0) / 12;
  let top = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < 12; i++) {
    const p = hist[(root + i) % 12] - a;
    const q = profile[i] - b;
    top += p * q;
    x += p * p;
    y += q * q;
  }
  return top / (Math.sqrt(x * y) || 1);
}

/** The chords that belong to a key: 1 2m 3m 4 5 6m in major, and the same six for its minor twin. */
function belongs(root: number, minor: boolean, key: number, scale: "major" | "minor"): boolean {
  const step = mod12(root - (scale === "minor" ? key + 3 : key));
  return minor ? [2, 4, 9].includes(step) : [0, 5, 7].includes(step) || (scale === "minor" && step === 4);
}

/** Best chord for every beat. */
function follow(low: Float32Array[], high: Float32Array[], firstBeat: number, key: number | null, scale: "major" | "minor"): { names: number[]; score: number } {
  const size = 24;
  const score = (n: number, c: number) => {
    const root = c % 12;
    const minor = c >= 12;
    const third = mod12(root + (minor ? 3 : 4));
    const fifth = (root + 7) % 12;
    const h = high[n];
    const l = low[n];
    const wrongThird = mod12(root + (minor ? 4 : 3));
    return (
      h[root] * 0.58 + h[third] * 0.58 + h[fifth] * 0.5 - h[wrongThird] * 0.45 + l[root] * 0.75 + l[fifth] * 0.15 + l[third] * 0.15 +
      (key !== null && belongs(root, minor, key, scale) ? 0.16 : 0)
    );
  };
  let best = Array.from({ length: size }, (_, c) => (low.length ? score(0, c) : 0));
  const back: number[][] = [];
  for (let n = 1; n < low.length; n++) {
    const place = (((n - firstBeat) % 4) + 4) % 4;
    const change = [0.45, 1.5, 0.85, 1.5][place];
    let top = 0;
    for (let c = 1; c < size; c++) if (best[c] > best[top]) top = c;
    const from: number[] = [];
    const next = best.map((stay, c) => {
      const move = best[top] - change;
      from.push(stay >= move ? c : top);
      return Math.max(stay, move) + score(n, c);
    });
    back.push(from);
    best = next;
  }
  let c = 0;
  for (let k = 1; k < size; k++) if (best[k] > best[c]) c = k;
  const total = best[c];
  const out = [c];
  for (let n = back.length - 1; n >= 0; n--) out.unshift((c = back[n][c]));
  return { names: out, score: total };
}

export async function findMusic(mono: Float32Array, sampleRate: number, knownBpm?: number): Promise<SongMusic> {
  const { x, rate } = smaller(mono, sampleRate);
  const { flux, step } = await hits(x, rate);
  const speed = findSpeed(flux, step, knownBpm);
  const beats = findBeats(flux, step, speed);
  const { low, high, loud } = await notesOfBeats(x, rate, beats);

  const hist = new Array(12).fill(0);
  for (let n = 0; n < beats.length; n++) for (let p = 0; p < 12; p++) hist[p] += high[n][p] + 0.6 * low[n][p];
  let key = 0;
  let scale: "major" | "minor" = "major";
  let most = -Infinity;
  for (let r = 0; r < 12; r++)
    for (const [name, profile] of [["major", MAJOR], ["minor", MINOR]] as const) {
      const s = fits(hist, profile, r);
      if (s > most) (most = s), (key = r), (scale = name);
    }

  // The bar starts where the chords fall into place best.
  let firstBeat = 0;
  const findBar = () => {
    let top = -Infinity;
    for (let p = 0; p < 4; p++) {
      const { score } = follow(low, high, p, key, scale);
      if (score > top) (top = score), (firstBeat = p);
    }
  };
  findBar();

  const quiet = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.6)] * 0.25;
  const listen = (): FoundChord[] => {
    const { names } = follow(low, high, firstBeat, key, scale);
    const out: FoundChord[] = [];
    for (let n = 0; n < beats.length; n++) {
      if (loud[n] < quiet) continue;
      const end = beats[n + 1] ?? beats[n] + 60 / speed;
      const last = out[out.length - 1];
      const root = names[n] % 12;
      const minor = names[n] >= 12;
      if (last && last.root === root && last.minor === minor && Math.abs(last.end - beats[n]) < 0.01) last.end = end;
      else out.push({ start: beats[n], end, root, minor });
    }
    return out;
  };
  // The chords tell the key better than single notes do, so: listen, name the key from the chords, listen again.
  const nameKey = (found: FoundChord[]) => {
    const all = found.reduce((s, c) => s + c.end - c.start, 0) || 1;
    const time = (root: number, minor: boolean) => found.filter((c) => c.root === root && c.minor === minor).reduce((s, c) => s + c.end - c.start, 0) / all;
    const first = found[0];
    const last = found[found.length - 1];
    let top = -Infinity;
    for (let r = 0; r < 12; r++)
      for (const [name, profile] of [["major", MAJOR], ["minor", MINOR]] as const) {
        const minor = name === "minor";
        const home = (c?: FoundChord) => (c && c.root === r && c.minor === minor ? 1 : 0);
        const inside = found.reduce((s, c) => s + (belongs(c.root, c.minor, r, name) ? c.end - c.start : 0), 0) / all;
        const v = inside * 2 + time(r, minor) + 0.15 * home(first) + 0.25 * home(last) + 0.5 * fits(hist, profile, r);
        if (v > top) (top = v), (key = r), (scale = name);
      }
  };
  nameKey(listen());
  findBar();
  const chords = listen();
  const span = beats.length > 1 ? (60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]) : speed;
  return { bpm: Math.round(span * 10) / 10, root: NOTE_NAMES[key], scale, beats, firstBeat, chords };
}
