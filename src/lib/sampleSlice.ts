/**
 * Sample & Mashup (like Suno's Sample and Mashup): cut a slice of a song, or
 * combine slices of two songs, into a clip that becomes the reference audio
 * for a new song. Everything runs on the device.
 */
import { audioBufferToWavBlob } from "./studioAudio.ts";

/** Reference uploads must be 3 s to 5 min; keep samples short and focused. */
export const SAMPLE_MIN_SEC = 3;
export const SAMPLE_MAX_SEC = 60;

export type MashupMode = "blend" | "sequence";

/** Keeps a slice inside the song and between the minimum and maximum length. */
export function clampSlice(start: number, end: number, duration: number): { start: number; end: number } {
  const total = Math.max(0, duration);
  if (total <= SAMPLE_MIN_SEC) return { start: 0, end: total };
  let s = Math.max(0, Math.min(start, total - SAMPLE_MIN_SEC));
  let e = Math.max(s + SAMPLE_MIN_SEC, Math.min(end, total));
  if (e - s > SAMPLE_MAX_SEC) e = s + SAMPLE_MAX_SEC;
  if (e > total) {
    e = total;
    s = Math.max(0, e - Math.max(SAMPLE_MIN_SEC, Math.min(SAMPLE_MAX_SEC, end - start)));
  }
  return { start: s, end: e };
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(1)}`;
}

/** Copies part of a channel, with 15 ms fades so the cut never clicks. */
export function sliceChannel(data: Float32Array, sampleRate: number, start: number, end: number): Float32Array {
  const a = Math.max(0, Math.floor(start * sampleRate));
  const b = Math.max(a, Math.min(data.length, Math.floor(end * sampleRate)));
  const out = data.slice(a, b);
  const fade = Math.min(Math.floor(sampleRate * 0.015), Math.floor(out.length / 2));
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    out[i] *= g;
    out[out.length - 1 - i] *= g;
  }
  return out;
}

/** Plays two clips at the same time; the shorter one repeats to fill the longer one. Levels are kept safe. */
export function blendChannels(a: Float32Array, b: Float32Array): Float32Array {
  const len = Math.max(a.length, b.length);
  const out = new Float32Array(len);
  if (len === 0) return out;
  for (let i = 0; i < len; i++) {
    const va = a.length ? a[i % a.length] : 0;
    const vb = b.length ? b[i % b.length] : 0;
    out[i] = 0.6 * va + 0.6 * vb;
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.98) for (let i = 0; i < len; i++) out[i] *= 0.98 / peak;
  return out;
}

/** Puts clip b after clip a with a smooth crossfade between them. */
export function sequenceChannels(a: Float32Array, b: Float32Array, fadeSamples: number): Float32Array {
  const f = Math.max(0, Math.min(fadeSamples, a.length, b.length));
  const out = new Float32Array(a.length + b.length - f);
  out.set(a.subarray(0, a.length - f), 0);
  for (let i = 0; i < f; i++) {
    const t = i / Math.max(1, f);
    out[a.length - f + i] = a[a.length - f + i] * (1 - t) + b[i] * t;
  }
  out.set(b.subarray(f), a.length);
  return out;
}

export interface SliceSource {
  buffer: AudioBuffer;
  start: number;
  end: number;
}

/** Builds the sample (one slice) or the mashup (two slices) as a WAV file ready for Reference mode. */
export function buildSampleFile(main: SliceSource, second: SliceSource | null, mode: MashupMode, fileName: string): File {
  const rate = main.buffer.sampleRate;
  const channels = 2;
  const pick = (src: SliceSource, c: number) => {
    const ch = src.buffer.getChannelData(Math.min(c, src.buffer.numberOfChannels - 1));
    return sliceChannel(ch, src.buffer.sampleRate, src.start, src.end);
  };
  const mixed: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    const a = pick(main, c);
    if (!second) {
      mixed.push(a);
      continue;
    }
    const b = pick(second, c);
    mixed.push(mode === "blend" ? blendChannels(a, b) : sequenceChannels(a, b, Math.floor(rate * 0.5)));
  }
  // Keep it within the reference limit.
  const maxLen = Math.floor(rate * 5 * 60);
  const len = Math.min(maxLen, Math.max(...mixed.map((m) => m.length)));
  const ctx = new OfflineAudioContext(channels, Math.max(1, len), rate);
  const out = ctx.createBuffer(channels, Math.max(1, len), rate);
  mixed.forEach((m, c) => out.copyToChannel(m.subarray(0, len) as Float32Array<ArrayBuffer>, c));
  return new File([audioBufferToWavBlob(out)], fileName, { type: "audio/wav" });
}

export async function decodeSongAudio(url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not load this song's audio.");
  const ctx = new OfflineAudioContext(2, 1, 44100);
  return ctx.decodeAudioData(await res.arrayBuffer());
}
