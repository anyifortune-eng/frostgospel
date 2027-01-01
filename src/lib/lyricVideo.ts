/**
 * Lyric video maker (like Suno Visuals), done entirely in the browser so it is free.
 *
 * The fast way draws every picture as quickly as the device can and packs it with the sound (WebCodecs + Mediabunny),
 * so a 3-minute song usually takes well under a minute. Browsers that cannot do that record the song in real time instead.
 */

import fixWebmDuration from "fix-webm-duration";
import { lineNow, litWords, sungLines } from "./lineTimes.ts";

export const LYRIC_VIDEO_MAX_SECONDS = 600;
export const VIDEO_WIDTH = 720;
export const VIDEO_HEIGHT = 1280; // 9:16, good for WhatsApp Status, TikTok, Reels, Shorts

/** Lyric lines to show: drops [Verse]/[Chorus] tags, blank lines and stage notes. */
export function lyricLines(lyrics: string | null | undefined): string[] {
  if (!lyrics) return [];
  return lyrics
    .split(/\r?\n/)
    .map((l) => l.replace(/\[[^\]]*\]/g, "").replace(/\([^)]*\)/g, "").trim())
    .filter((l) => l.length > 0 && !/^\(?instrumental\)?$/i.test(l));
}

/**
 * Spreads lines evenly over the song, leaving a short intro and outro.
 * Returns the index of the line to show at `t` seconds, or -1 for none.
 */
export function lineIndexAt(lineCount: number, t: number, duration: number): number {
  if (lineCount <= 0 || !(duration > 0)) return -1;
  const intro = Math.min(8, duration * 0.08);
  const outro = Math.min(6, duration * 0.06);
  const span = duration - intro - outro;
  if (span <= 0 || t < intro || t >= duration - outro) return -1;
  return Math.min(lineCount - 1, Math.floor(((t - intro) / span) * lineCount));
}

/** Breaks a line into rows that fit the given width. */
export function wrapText(
  measure: (s: string) => number,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const rows: string[] = [];
  let row = "";
  for (const w of words) {
    const next = row ? `${row} ${w}` : w;
    if (measure(next) <= maxWidth || !row) row = next;
    else {
      rows.push(row);
      row = w;
    }
  }
  if (row) rows.push(row);
  return rows;
}

export function pickVideoMimeType(): string {
  const options = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  if (typeof MediaRecorder === "undefined") return "";
  return options.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}

async function loadImage(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export interface LyricVideoOptions {
  audio: ArrayBuffer;
  title: string;
  lyrics: string;
  coverUrl?: string;
  /** When each sung line starts (lineTimes.ts). Without it the lines are spread evenly. */
  lineTimes?: number[];
  /** Only this part of the song. */
  clip?: { from: number; seconds: number };
  /** Called about 4 times a second with 0..1. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

interface Scene {
  title: string;
  lyrics: string;
  lineTimes?: number[];
  duration: number;
  cover: HTMLImageElement | null;
}

/** Everything that never changes is drawn once. Returns the painter of one moment of the video. */
function makePainter(g: CanvasRenderingContext2D, scene: Scene): (t: number, bins: ArrayLike<number>) => void {
  const { cover, duration } = scene;
  const lines = sungLines(scene.lyrics).map((l) => l.text).filter((l) => !/^\(?instrumental\)?$/i.test(l));
  const times = scene.lineTimes?.length === lines.length ? scene.lineTimes : null;
  const still = document.createElement("canvas");
  still.width = VIDEO_WIDTH;
  still.height = VIDEO_HEIGHT;
  const live = g;
  {
    const g = still.getContext("2d");
    if (!g) throw new Error("Could not start the video canvas.");
    // background
    const bg = g.createLinearGradient(0, 0, 0, VIDEO_HEIGHT);
    bg.addColorStop(0, "#0B1220");
    bg.addColorStop(1, "#05070B");
    g.fillStyle = bg;
    g.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
    if (cover) {
      g.save();
      g.globalAlpha = 0.18;
      g.drawImage(cover, -200, -100, VIDEO_WIDTH + 400, VIDEO_HEIGHT + 200);
      g.restore();
    }
    // cover art
    const size = 460;
    const cx = (VIDEO_WIDTH - size) / 2;
    const cy = 150;
    if (cover) g.drawImage(cover, cx, cy, size, size);
    else {
      const art = g.createLinearGradient(cx, cy, cx + size, cy + size);
      art.addColorStop(0, "#7DD3FC");
      art.addColorStop(1, "#1E3A8A");
      g.fillStyle = art;
      g.fillRect(cx, cy, size, size);
    }
    // title
    g.fillStyle = "#FFFFFF";
    g.textAlign = "center";
    g.font = "bold 40px system-ui, sans-serif";
    const titleRows = wrapText((s) => g.measureText(s).width, scene.title || "Untitled", VIDEO_WIDTH - 100).slice(0, 2);
    titleRows.forEach((r, i) => g.fillText(r, VIDEO_WIDTH / 2, cy + size + 70 + i * 48));
    g.font = "24px system-ui, sans-serif";
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.fillText("Made with FrostGospel", VIDEO_WIDTH / 2, 1240);
  }
  const measure = (s: string) => live.measureText(s).width;
  return (t, bins) => {
    live.drawImage(still, 0, 0);
    // waveform bars
    const bars = 48;
    const barW = (VIDEO_WIDTH - 120) / bars;
    const baseY = 830;
    live.fillStyle = "#7DD3FC";
    for (let i = 0; i < bars; i++) {
      const v = bins[Math.floor((i / bars) * bins.length * 0.8)] / 255;
      const h = 6 + v * 110;
      live.fillRect(60 + i * barW + 2, baseY - h / 2, barW - 4, h);
    }
    // the line being sung: its words light up one by one, the next line waits below
    const idx = times ? lineNow(times, t) : lineIndexAt(lines.length, t, duration);
    if (idx >= 0) {
      live.font = "bold 46px system-ui, sans-serif";
      const rows = wrapText(measure, lines[idx], VIDEO_WIDTH - 100).slice(0, 3);
      const lit = times ? litWords(lines[idx], t, times[idx], times[idx + 1] ?? duration) : Infinity;
      let n = 0;
      live.textAlign = "left";
      rows.forEach((r, i) => {
        let x = (VIDEO_WIDTH - measure(r)) / 2;
        for (const word of r.split(" ")) {
          live.fillStyle = n++ < lit ? "#FFFFFF" : "rgba(255,255,255,0.38)";
          live.fillText(word, x, 980 + i * 56);
          x += measure(`${word} `);
        }
      });
      live.textAlign = "center";
      if (lines[idx + 1]) {
        live.font = "32px system-ui, sans-serif";
        live.fillStyle = "rgba(255,255,255,0.45)";
        const nextRows = wrapText(measure, lines[idx + 1], VIDEO_WIDTH - 120).slice(0, 1);
        live.fillText(nextRows[0] || "", VIDEO_WIDTH / 2, 980 + rows.length * 56 + 30);
      }
    }
    // progress bar
    live.fillStyle = "rgba(255,255,255,0.15)";
    live.fillRect(60, 1190, VIDEO_WIDTH - 120, 6);
    live.fillStyle = "#7DD3FC";
    live.fillRect(60, 1190, (VIDEO_WIDTH - 120) * Math.min(1, t / duration), 6);
  };
}

/** How loud each pitch is at one moment, 0 to 255, like the browser's own analyser but without playing the song. */
export function spectrumAt(sound: Float32Array, rate: number, t: number, last: Float32Array): Float32Array {
  const N = 256;
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const from = Math.floor(t * rate) - N / 2;
  for (let i = 0; i < N; i++) re[i] = (sound[from + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len)
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k);
        const s = Math.sin(a * k);
        const p = i + k;
        const q = p + len / 2;
        const x = re[q] * c - im[q] * s;
        const y = re[q] * s + im[q] * c;
        re[q] = re[p] - x;
        im[q] = im[p] - y;
        re[p] += x;
        im[p] += y;
      }
  }
  for (let i = 0; i < N / 2; i++) {
    const db = 20 * Math.log10(Math.hypot(re[i], im[i]) / N + 1e-9);
    const v = Math.max(0, Math.min(255, ((db + 85) / 60) * 255));
    last[i] = last[i] * 0.55 + v * 0.45;
  }
  return last;
}

const FPS = 15;

export async function makeLyricVideo(opts: LyricVideoOptions): Promise<{ blob: Blob; mimeType: string }> {
  if (typeof VideoEncoder !== "undefined" && typeof AudioEncoder !== "undefined") {
    try {
      const fast = await makeFast(opts);
      if (fast) return fast;
    } catch (err) {
      if (opts.signal?.aborted || (err instanceof Error && /up to 10 minutes|cancelled/.test(err.message))) throw err;
      console.warn("Fast video did not work, recording instead:", err);
    }
  }
  return recordLyricVideo(opts);
}

/** Null when this device cannot pack video and sound itself. */
async function makeFast(opts: LyricVideoOptions): Promise<{ blob: Blob; mimeType: string } | null> {
  const { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec } = await import("mediabunny");
  const size = { width: VIDEO_WIDTH, height: VIDEO_HEIGHT };
  const sound = { numberOfChannels: 2, sampleRate: 48000 };
  // MP4 with AAC opens everywhere (WhatsApp, TikTok, iPhone). WebM is for computers that cannot make AAC.
  let video = await getFirstEncodableVideoCodec(["avc"], size);
  let audio = await getFirstEncodableAudioCodec(["aac"], sound);
  const mp4 = Boolean(video && audio);
  if (!mp4) {
    video = await getFirstEncodableVideoCodec(["vp9", "vp8"], size);
    audio = await getFirstEncodableAudioCodec(["opus"], sound);
  }
  if (!video || !audio) return null;

  const buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(opts.audio.slice(0));
  const { duration, sampleRate, length } = buffer;
  if (duration > LYRIC_VIDEO_MAX_SECONDS) throw new Error("Lyric videos support songs up to 10 minutes.");
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0);

  const canvas = document.createElement("canvas");
  canvas.width = VIDEO_WIDTH;
  canvas.height = VIDEO_HEIGHT;
  const g = canvas.getContext("2d", { alpha: false });
  if (!g) return null;
  const paint = makePainter(g, { ...opts, duration, cover: await loadImage(opts.coverUrl) });
  const target = new BufferTarget();
  const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const pictures = new CanvasSource(canvas, { codec: video, bitrate: 1_000_000, keyFrameInterval: 4 });
  const track = new AudioBufferSource({ codec: audio, bitrate: 128_000 });
  output.addVideoTrack(pictures, { frameRate: FPS });
  output.addAudioTrack(track);
  await output.start();
  try {
    const bins = new Float32Array(128);
    const start = Math.max(0, Math.min(opts.clip?.from ?? 0, duration - 1));
    const long = Math.min(duration - start, opts.clip?.seconds ?? duration);
    const frames = Math.ceil(long * FPS);
    for (let f = 0; f < frames; f++) {
      if (opts.signal?.aborted) throw new Error("Lyric video cancelled.");
      const t = start + f / FPS;
      if (f % FPS === 0) {
        const from = Math.round(t * sampleRate);
        const to = Math.min(length, from + sampleRate, Math.round((start + long) * sampleRate));
        if (to > from) {
          const piece = new AudioBuffer({ length: to - from, numberOfChannels: 2, sampleRate });
          piece.copyToChannel(left.subarray(from, to), 0);
          piece.copyToChannel(right.subarray(from, to), 1);
          await track.add(piece);
        }
        opts.onProgress?.(f / frames);
        // Lets the page show the progress and take a press on Cancel.
        await new Promise((r) => setTimeout(r));
      }
      paint(t, spectrumAt(left, sampleRate, t, bins));
      await pictures.add(f / FPS, 1 / FPS);
    }
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  if (!target.buffer) return null;
  const mimeType = mp4 ? "video/mp4" : "video/webm";
  return { blob: new Blob([target.buffer], { type: mimeType }), mimeType };
}

/** The slow way, for older browsers: plays the song once and records it. */
async function recordLyricVideo(opts: LyricVideoOptions): Promise<{ blob: Blob; mimeType: string }> {
  // This way plays the song from the start, so it cannot cut out a part.
  if (opts.clip) throw new Error("This browser cannot make the short video. Use Chrome, or send the song file.");
  const mimeType = pickVideoMimeType();
  if (!mimeType) throw new Error("This browser can't record video. Try Chrome on Android or a computer.");

  const ctx = new AudioContext();
  try {
    const buffer = await ctx.decodeAudioData(opts.audio.slice(0));
    if (buffer.duration > LYRIC_VIDEO_MAX_SECONDS) {
      throw new Error("Lyric videos support songs up to 10 minutes.");
    }
    const cover = await loadImage(opts.coverUrl);

    const canvas = document.createElement("canvas");
    canvas.width = VIDEO_WIDTH;
    canvas.height = VIDEO_HEIGHT;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Could not start the video canvas.");

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const dest = ctx.createMediaStreamDestination();
    src.connect(analyser);
    analyser.connect(dest);

    const videoStream = canvas.captureStream(30);
    const stream = new MediaStream([...videoStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const bins = new Uint8Array(analyser.frequencyBinCount);
    const duration = buffer.duration;
    const paint = makePainter(g, { ...opts, duration, cover });
    let startAt = 0;

    const draw = () => {
      const t = Math.max(0, ctx.currentTime - startAt);
      analyser.getByteFrequencyData(bins);
      paint(t, bins);
    };

    return await new Promise<{ blob: Blob; mimeType: string }>((resolve, reject) => {
      let timer = 0;
      let progressTimer = 0;
      let finished = false;
      const stop = (err?: Error) => {
        if (finished) return;
        finished = true;
        window.clearInterval(timer);
        window.clearInterval(progressTimer);
        try {
          src.stop();
        } catch {
          // already stopped
        }
        recorder.onstop = () => {
          stream.getTracks().forEach((tr) => tr.stop());
          if (err) reject(err);
          else {
            const raw = new Blob(chunks, { type: mimeType.split(";")[0] });
            // Browsers record WebM without its length, so players can't seek. Write the length in.
            if (mimeType.startsWith("video/webm")) {
              fixWebmDuration(raw, Math.round(duration * 1000), { logger: false })
                .then((fixed) => resolve({ blob: fixed, mimeType }))
                .catch(() => resolve({ blob: raw, mimeType }));
            } else resolve({ blob: raw, mimeType });
          }
        };
        if (recorder.state !== "inactive") recorder.stop();
        else recorder.onstop?.(new Event("stop"));
      };
      opts.signal?.addEventListener("abort", () => stop(new Error("Lyric video cancelled.")), { once: true });
      src.onended = () => {
        draw();
        window.setTimeout(() => stop(), 300);
      };
      draw();
      recorder.start(1000);
      void ctx.resume().then(() => {
        startAt = ctx.currentTime + 0.05;
        src.start(startAt);
        // setInterval keeps drawing even if the screen is busy; ~30 fps.
        timer = window.setInterval(draw, 33);
        progressTimer = window.setInterval(() => {
          opts.onProgress?.(Math.min(1, Math.max(0, (ctx.currentTime - startAt) / duration)));
        }, 250);
      });
    });
  } finally {
    void ctx.close().catch(() => {});
  }
}
