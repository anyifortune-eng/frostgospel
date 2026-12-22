// Free singing and free cover pictures, with no key and no card.
// The person's own browser asks public ACE-Step (song) and Z-Image / FLUX (picture) pages on Hugging Face.
// Hugging Face gives every visitor a small free amount a day, so nobody uses up another person's share.
// Without an account that is about ONE song and a cover a day: always start the cover AFTER the song, or the
// song is refused. "Connect Hugging Face" (hfSignIn.ts) gives a person more.
// These pages belong to other people and can change or close: keep more than one in each list.
import type { Client as GradioClient } from "@gradio/client";
import { hfToken } from "./hfSignIn.ts";

export class FreeLimitError extends Error {
  constructor(readonly wait: string) {
    super(
      `Today's free singing time is finished.${wait ? ` More in about ${wait}.` : ""} You can still make instant music now (1 credit).`
    );
  }
}

/** Reads Hugging Face's refusal. Returns "" when there is no time in it, null when it is another kind of error. */
export function limitWait(message: string): string | null {
  if (!/quota|runs limit/i.test(message)) return null;
  const m = message.match(/try again in (\d+):(\d\d):\d\d/i);
  if (!m || /in 0:00:00/.test(message)) return "";
  const hours = Number(m[1]);
  const mins = Number(m[2]);
  return hours ? `${hours} hour${hours === 1 ? "" : "s"}` : `${Math.max(1, mins)} minute${mins === 1 ? "" : "s"}`;
}

type Status = (text: string) => void;

/** Runs one job on a public page and gives back its first answer. */
async function ask(page: string, endpoint: string, input: Record<string, unknown>, limitMs: number, onStatus: Status): Promise<unknown> {
  const { Client } = await import("@gradio/client");
  let app: GradioClient | null = null;
  let timer = 0;
  const work = (async () => {
    app = await Client.connect(page, { events: ["data", "status"], token: (hfToken() ?? undefined) as `hf_${string}` | undefined });
    for await (const m of app.submit(endpoint, input)) {
      if (m.type === "data") return (m.data as unknown[])[0];
      if (m.type === "status") {
        if (m.stage === "error") throw new Error(String(m.message || "The free engine stopped."));
        if (typeof m.position === "number" && m.position > 0) onStatus(`Waiting in line: ${m.position} ahead of you`);
        else onStatus("");
      }
    }
    throw new Error("The free engine sent nothing back.");
  })();
  const late = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error("The free engine took too long.")), limitMs);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    window.clearTimeout(timer);
    work.catch(() => {});
    (app as GradioClient | null)?.close();
  }
}

const fileUrl = (v: unknown): string => {
  const f = Array.isArray(v) ? v[0] : v;
  if (typeof f === "string") return f;
  const o = (f ?? {}) as { url?: string; image?: { url?: string } };
  return o.url || o.image?.url || "";
};

export interface FreeSongRequest {
  style: string;
  lyrics: string;
  seconds: number;
  instrumental: boolean;
}

/** ACE-Step reads up to 512 letters of style and 4096 of lyrics. */
export function songInput(r: FreeSongRequest, vocal: string): { style: string; lyrics: string } {
  const voice = r.instrumental ? "instrumental, no vocals" : { female: "female lead singer", male: "male lead singer", choir: "full gospel choir singing" }[vocal] || "";
  const style = [voice, r.style.replace(/\s+/g, " ").trim()].filter(Boolean).join(", ");
  return { style: style.slice(0, 510), lyrics: r.instrumental ? "[Instrumental]" : r.lyrics.trim().slice(0, 4000) };
}

async function fetchAudioBytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith("data:")) {
    const comma = url.indexOf(",");
    if (comma === -1) throw new Error("The sound data was incomplete.");
    const b64 = url.slice(comma + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error("The sound could not be downloaded.");
  return res.arrayBuffer();
}

export async function makeFreeSong(r: FreeSongRequest, vocal: string, onStatus: Status): Promise<{ mp3: Blob; durationSec: number }> {
  const { style, lyrics } = songInput(r, vocal);
  const clampedSec = Math.max(15, Math.min(240, Math.round(r.seconds || 90)));
  const engines: Array<() => Promise<unknown>> = [
    () =>
      ask(
        "victor/ace-step-jam",
        "/generate",
        { prompt: style, lyrics, audio_duration: clampedSec, infer_step: 10 },
        240_000,
        onStatus
      ),
    () =>
      ask(
        "ACE-Music/Ace-Step-v1.5",
        "/generation_wrapper",
        { simple_query_input: "", param_4: style, param_5: lyrics, param_14: null, param_15: clampedSec, param_16: 1, param_17: null, param_18: "", param_30: "mp3", param_47: null },
        300_000,
        onStatus
      ),
    () =>
      ask(
        "ACE-Music/ACE-Step",
        "/__call__",
        { audio_duration: clampedSec, prompt: style, lyrics, infer_step: 40, guidance_scale: 15, manual_seeds: null },
        300_000,
        onStatus
      ),
  ];
  let wait: string | null = null;
  for (const engine of engines) {
    try {
      const url = fileUrl(await engine());
      if (!url) throw new Error("The free engine sent no sound.");
      onStatus("Saving the sound...");
      const data = await fetchAudioBytes(url);
      if (data.byteLength < 1024) throw new Error("The sound file came back empty.");
      const head = new Uint8Array(data, 0, 4);
      // "RIFF" is the start of a WAV file; MP3 engines already return MP3.
      if (head[0] !== 0x52) {
        return { mp3: new Blob([data], { type: "audio/mpeg" }), durationSec: await soundLength(data, clampedSec) };
      }
      return await wavToMp3(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn("Free singer:", message);
      wait = limitWait(message) || wait;
    }
  }
  if (wait !== null) throw new FreeLimitError(wait);
  throw new Error("The free singer is busy or out of daily free minutes right now. Connect a free Hugging Face account for more time, or make instant music.");
}

async function soundLength(data: ArrayBuffer, fallbackSec = 90): Promise<number> {
  if (typeof Audio !== "undefined" && typeof URL?.createObjectURL === "function") {
    const url = URL.createObjectURL(new Blob([data], { type: "audio/mpeg" }));
    try {
      const dur = await new Promise<number | null>((resolve) => {
        const audio = new Audio();
        const done = (v: number | null) => {
          audio.removeAttribute("src");
          resolve(v);
        };
        const timer = window.setTimeout(() => done(null), 1500);
        audio.onloadedmetadata = () => {
          window.clearTimeout(timer);
          done(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null);
        };
        audio.onerror = () => {
          window.clearTimeout(timer);
          done(null);
        };
        audio.src = url;
      });
      if (dur && dur > 0) return dur;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (typeof AudioContext !== "undefined") {
    const ctx = new AudioContext();
    try {
      const dur = (await ctx.decodeAudioData(data.slice(0))).duration;
      if (Number.isFinite(dur) && dur > 0) return dur;
    } catch {
      // Fallback below so we never discard an already-generated MP3
    } finally {
      void ctx.close().catch(() => {});
    }
  }
  const byBitrate = Math.round((data.byteLength * 8) / 192_000);
  return byBitrate > 5 ? byBitrate : fallbackSec;
}

/** Finds the sound inside a 16-bit WAV file. */
export function readWav(data: ArrayBuffer): { channels: number; rate: number; samples: Int16Array } {
  const v = new DataView(data);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (data.byteLength < 44 || tag(0) !== "RIFF") throw new Error("Not a WAV file.");
  let channels = 0;
  let rate = 0;
  let bits = 0;
  for (let o = 12; o + 8 <= data.byteLength; ) {
    const size = v.getUint32(o + 4, true);
    if (tag(o) === "fmt ") {
      channels = v.getUint16(o + 10, true);
      rate = v.getUint32(o + 12, true);
      bits = v.getUint16(o + 22, true);
    } else if (tag(o) === "data") {
      if (bits !== 16 || !channels) throw new Error("This WAV kind is not supported.");
      const end = Math.min(data.byteLength, o + 8 + size);
      return { channels, rate, samples: new Int16Array(data.slice(o + 8, end - ((end - o - 8) % (2 * channels)))) };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error("The WAV file has no sound.");
}

/** 192 kbit/s MP3: about 1.4 MB a minute instead of 11. */
export async function wavToMp3(data: ArrayBuffer): Promise<{ mp3: Blob; durationSec: number }> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const { channels, rate, samples } = readWav(data);
  const frames = Math.floor(samples.length / channels);
  const encoder = new Mp3Encoder(2, rate, 192);
  const parts: BlobPart[] = [];
  const step = 1152 * 40;
  for (let at = 0; at < frames; at += step) {
    const n = Math.min(step, frames - at);
    const left = new Int16Array(n);
    const right = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      left[i] = samples[(at + i) * channels];
      right[i] = samples[(at + i) * channels + (channels > 1 ? 1 : 0)];
    }
    parts.push(new Uint8Array(encoder.encodeBuffer(left, right)));
    await new Promise((done) => setTimeout(done)); // keeps the page responsive
  }
  parts.push(new Uint8Array(encoder.flush()));
  return { mp3: new Blob(parts, { type: "audio/mpeg" }), durationSec: frames / rate };
}

/** Draws a cover that fits the song. */
export async function makeFreeCover(song: { title: string; style: string; lyrics: string }): Promise<Blob> {
  const idea = await fetch("/api/cover/idea", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(song) });
  const { prompt } = (await idea.json()) as { prompt?: string };
  if (!idea.ok || !prompt) throw new Error("No picture idea came back.");
  const quiet = () => {};
  const engines: Array<() => Promise<unknown>> = [
    () => ask("Tongyi-MAI/Z-Image-Turbo", "/generate", { prompt }, 90_000, quiet),
    () => ask("black-forest-labs/FLUX.2-klein-4B", "/infer", { prompt, input_images: [] }, 90_000, quiet),
  ];
  let last: unknown;
  for (const engine of engines) {
    try {
      const url = fileUrl(await engine());
      const res = await fetch(url);
      if (!url || !res.ok) throw new Error("The picture could not be downloaded.");
      return await toJpeg(await res.blob());
    } catch (err) {
      last = err;
      console.warn("Free cover:", err instanceof Error ? err.message : err);
    }
  }
  throw limitWait(last instanceof Error ? last.message : "") !== null
    ? new Error("Today's free pictures are finished. Please try again later.")
    : new Error("The free picture engine is not answering right now. Please try again in a few minutes.");
}

async function toJpeg(picture: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(picture);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const side = Math.min(bitmap.width, bitmap.height);
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 1024, 1024);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture could not be saved."))), "image/jpeg", 0.88));
}
