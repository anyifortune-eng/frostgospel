/**
 * Microphone recording that knows exactly when it started, so a take lands on the beat.
 * The timing test records its own clicks through this same path and measures how late they arrive.
 */
import type { StudioSettings } from "./studioSettings.ts";

/** Opens the microphone. Studio sound turns off the phone-call processing, which spoils singing. */
export async function openMic(settings: Pick<StudioSettings, "micId" | "micCleanup">): Promise<MediaStream> {
  const audio: MediaTrackConstraints = {
    echoCancellation: settings.micCleanup,
    noiseSuppression: settings.micCleanup,
    autoGainControl: settings.micCleanup,
  };
  if (!settings.micId) return navigator.mediaDevices.getUserMedia({ audio });
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: settings.micId } } });
  } catch (err) {
    // The chosen microphone was unplugged: use the normal one instead of failing.
    if (err instanceof DOMException && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
      return navigator.mediaDevices.getUserMedia({ audio });
    }
    throw err;
  }
}

export function micErrorText(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError") return "Microphone is blocked. Allow the microphone for this site in your browser, then try again.";
  if (name === "NotFoundError") return "No microphone found on this device.";
  if (name === "NotReadableError") return "Another app is using the microphone. Close it and try again.";
  if (name === "TimeoutError") return "The microphone gives no sound. Check that it is not muted or in use by a call, then try again.";
  return "Could not start the microphone.";
}

const START_LIMIT_MS = 4000;

export interface Take {
  /** Audio clock time when the recording began. */
  startedAt: number;
  /** Stops and returns the audio, or null when nothing was captured. Safe to call twice. */
  stop: () => Promise<AudioBuffer | null>;
}

/** Starts recording and waits until the recorder is really running. */
export async function startTake(ctx: AudioContext, stream: MediaStream): Promise<Take> {
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const finished = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  const startedAt = await new Promise<number>((resolve, reject) => {
    recorder.onstart = () => resolve(ctx.currentTime);
    recorder.onerror = () => reject(new Error("Recorder failed"));
    // A muted or broken microphone never starts. Do not wait for it forever.
    setTimeout(() => reject(new DOMException("The microphone gave no sound", "TimeoutError")), START_LIMIT_MS);
    // Small pieces, so a long take is never held in one buffer.
    recorder.start(1000);
  });
  let result: Promise<AudioBuffer | null> | null = null;
  return {
    startedAt,
    stop: () => {
      result ??= (async () => {
        if (recorder.state !== "inactive") recorder.stop();
        await finished;
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        return blob.size < 200 ? null : ctx.decodeAudioData(await blob.arrayBuffer());
      })();
      return result;
    },
  };
}

/** A guess at the delay when no timing test was done: what the browser reports for the speaker side. */
export function estimateLatencySec(ctx: AudioContext): number {
  const reported = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  return Math.max(0, Math.min(0.3, reported));
}

/** Cuts the first part (count-in and delay) off a take. Null when nothing is left. */
export function dropLeadIn(ctx: BaseAudioContext, buffer: AudioBuffer, leadSec: number): AudioBuffer | null {
  const skip = Math.max(0, Math.round(leadSec * buffer.sampleRate));
  const length = buffer.length - skip;
  if (length < buffer.sampleRate * 0.1) return null;
  if (skip === 0) return buffer;
  const out = ctx.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) out.copyToChannel(buffer.getChannelData(c).subarray(skip), c);
  return out;
}

export const TEST_TONE_HZ = 1500;
export const TEST_TONE_SEC = 0.012;
const TEST_CLICKS = 6;
const TEST_GAP_SEC = 0.75;

/**
 * Finds how late each test tone arrived (seconds). Null when the tones were not clearly heard.
 * Slides a tone-length window over the recording; the match is strongest exactly where the tone starts.
 */
export function measureDelay(samples: Float32Array, sampleRate: number, expectedSec: number[]): number | null {
  const len = Math.round(TEST_TONE_SEC * sampleRate);
  const n = samples.length;
  if (n <= len) return null;
  const re = new Float64Array(n + 1);
  const im = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * TEST_TONE_HZ * i) / sampleRate;
    re[i + 1] = re[i] + samples[i] * Math.cos(a);
    im[i + 1] = im[i] + samples[i] * Math.sin(a);
  }
  const match = (i: number) => Math.hypot(re[i + len] - re[i], im[i + len] - im[i]);
  const delays: number[] = [];
  for (const t of expectedSec) {
    const from = Math.max(0, Math.round((t - 0.02) * sampleRate));
    const to = Math.min(n - len, Math.round((t + MAX_SEARCH_SEC) * sampleRate));
    if (to <= from) continue;
    let best = 0;
    let at = from;
    let sum = 0;
    let count = 0;
    for (let i = from; i < to; i++) {
      const v = match(i);
      if (v > best) (best = v), (at = i);
      sum += v;
      count++;
    }
    // The tone must stand well clear of the room noise.
    if (best > (sum / count) * 6) delays.push(at / sampleRate - t);
  }
  if (delays.length < 3) return null;
  delays.sort((a, b) => a - b);
  const middle = delays[Math.floor(delays.length / 2)];
  const agreeing = delays.filter((d) => Math.abs(d - middle) < 0.015).length;
  return agreeing >= 3 ? Math.max(0, middle) : null;
}
const MAX_SEARCH_SEC = 0.6;

/** Plays tones from the speaker, records them, and returns the delay in ms. Null when they were not heard. */
export async function runTimingTest(ctx: AudioContext, micId: string): Promise<number | null> {
  const stream = await openMic({ micId, micCleanup: false });
  try {
    const take = await startTake(ctx, stream);
    const first = ctx.currentTime + 0.4;
    const times = Array.from({ length: TEST_CLICKS }, (_, i) => first + i * TEST_GAP_SEC);
    for (const t of times) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = TEST_TONE_HZ;
      gain.gain.value = 0.7;
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + TEST_TONE_SEC);
    }
    await new Promise((r) => setTimeout(r, (times[times.length - 1] - ctx.currentTime + 0.8) * 1000));
    const buffer = await take.stop();
    if (!buffer) return null;
    const delay = measureDelay(buffer.getChannelData(0), buffer.sampleRate, times.map((t) => t - take.startedAt));
    return delay === null ? null : Math.round(delay * 1000);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}
