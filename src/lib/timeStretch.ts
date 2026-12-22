/**
 * Choir practice: play a whole song slower or in another key, on the device.
 * Speed changes without changing the notes, and notes change without changing the speed.
 *
 * WSOLA: the song is cut into short overlapping pieces, and each piece slides a few milliseconds
 * to where it fits the piece before it. Works on full songs, unlike the one-voice tuner.
 */

const WINDOW_SEC = 0.06;
const SEARCH_SEC = 0.012;

export interface PracticeOptions {
  /** 1 = normal, 0.75 = three quarters of the speed. */
  speed: number;
  /** Half steps up or down. */
  semitones: number;
}

export const semitoneRatio = (semitones: number) => Math.pow(2, semitones / 12);

const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** Makes audio `factor` times as long and keeps the notes the same. */
export async function stretchChannels(
  input: Float32Array[],
  sampleRate: number,
  factor: number,
  onProgress?: (done: number) => void,
  isCancelled?: () => boolean
): Promise<Float32Array<ArrayBuffer>[]> {
  const inLen = input[0].length;
  const outLen = Math.max(1, Math.round(inLen * factor));
  const out = input.map(() => new Float32Array(outLen));
  if (Math.abs(factor - 1) < 1e-4) {
    input.forEach((c, i) => out[i].set(c.subarray(0, outLen)));
    return out;
  }
  const hop = Math.round((WINDOW_SEC * sampleRate) / 2);
  const win = hop * 2;
  const search = Math.round(SEARCH_SEC * sampleRate);
  const fade = new Float32Array(win);
  for (let i = 0; i < win; i++) fade[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win);

  const mono = new Float32Array(inLen);
  for (const c of input) for (let i = 0; i < inLen; i++) mono[i] += c[i] / input.length;

  /** How badly the piece at `at` fits where the last piece would have carried on. */
  const misfit = (at: number, natural: number, step: number) => {
    let sum = 0;
    for (let i = 0; i < hop; i += step) {
      const d = (mono[at + i] || 0) - (mono[natural + i] || 0);
      sum += d * d;
    }
    return sum;
  };

  let natural = -1;
  let sinceBreath = 0;
  for (let outPos = -hop; outPos < outLen; outPos += hop) {
    const target = Math.round(outPos / factor);
    let best = target;
    if (natural >= 0 && natural + hop < inLen) {
      let bestCost = Infinity;
      for (let o = -search; o <= search; o += 8) {
        const cost = misfit(target + o, natural, 6);
        if (cost < bestCost) {
          bestCost = cost;
          best = target + o;
        }
      }
      const near = best;
      bestCost = Infinity;
      for (let o = -8; o <= 8; o++) {
        const cost = misfit(near + o, natural, 3);
        if (cost < bestCost) {
          bestCost = cost;
          best = near + o;
        }
      }
    }
    for (let c = 0; c < input.length; c++) {
      const src = input[c];
      const dst = out[c];
      for (let i = Math.max(0, -outPos, -best), end = Math.min(win, outLen - outPos, inLen - best); i < end; i++) {
        dst[outPos + i] += src[best + i] * fade[i];
      }
    }
    natural = best + hop;
    if (++sinceBreath >= 300) {
      sinceBreath = 0;
      onProgress?.(Math.max(0, outPos) / outLen);
      await breathe();
      if (isCancelled?.()) throw new DOMException("Cancelled", "AbortError");
    }
  }
  onProgress?.(1);
  return out;
}

/** Reads audio faster or slower, which raises or lowers the notes and changes the length. */
export function resampleChannel(input: Float32Array, ratio: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, Math.floor(input.length / ratio)));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio;
    const k = Math.floor(x);
    const t = x - k;
    const a = input[k - 1] ?? input[k];
    const b = input[k];
    const c = input[k + 1] ?? b;
    const d = input[k + 2] ?? c;
    out[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }
  return out;
}

export async function practiceChannels(
  input: Float32Array[],
  sampleRate: number,
  { speed, semitones }: PracticeOptions,
  onProgress?: (done: number) => void,
  isCancelled?: () => boolean
): Promise<Float32Array<ArrayBuffer>[]> {
  const ratio = semitoneRatio(semitones);
  const longer = await stretchChannels(input, sampleRate, ratio / speed, onProgress, isCancelled);
  const out = Math.abs(ratio - 1) < 1e-4 ? longer : longer.map((c) => resampleChannel(c, ratio));
  let peak = 0;
  for (const c of out) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  if (peak > 0.99) for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= 0.99 / peak;
  return out;
}
