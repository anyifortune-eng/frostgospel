/**
 * Lyric video maker (like Suno Visuals), done entirely in the browser so it is free.
 *
 * It plays the song into a hidden audio graph, draws each frame on a canvas
 * (cover, moving waveform, current lyric line, progress bar) and records the
 * canvas + audio with MediaRecorder. Recording happens in real time, so a
 * 3-minute song takes about 3 minutes.
 */

import fixWebmDuration from "fix-webm-duration";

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
  /** Called about 4 times a second with 0..1. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export async function makeLyricVideo(opts: LyricVideoOptions): Promise<{ blob: Blob; mimeType: string }> {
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

    const lines = lyricLines(opts.lyrics);
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const duration = buffer.duration;
    let startAt = 0;

    const draw = () => {
      const t = Math.max(0, ctx.currentTime - startAt);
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
      const titleRows = wrapText((s) => g.measureText(s).width, opts.title || "Untitled", VIDEO_WIDTH - 100).slice(0, 2);
      titleRows.forEach((r, i) => g.fillText(r, VIDEO_WIDTH / 2, cy + size + 70 + i * 48));
      // waveform bars
      analyser.getByteFrequencyData(bins);
      const bars = 48;
      const barW = (VIDEO_WIDTH - 120) / bars;
      const baseY = 830;
      g.fillStyle = "#7DD3FC";
      for (let i = 0; i < bars; i++) {
        const v = bins[Math.floor((i / bars) * bins.length * 0.8)] / 255;
        const h = 6 + v * 110;
        g.fillRect(60 + i * barW + 2, baseY - h / 2, barW - 4, h);
      }
      // lyric lines
      const idx = lineIndexAt(lines.length, t, duration);
      g.font = "bold 46px system-ui, sans-serif";
      if (idx >= 0) {
        const rows = wrapText((s) => g.measureText(s).width, lines[idx], VIDEO_WIDTH - 100).slice(0, 3);
        g.fillStyle = "#FFFFFF";
        rows.forEach((r, i) => g.fillText(r, VIDEO_WIDTH / 2, 980 + i * 56));
        if (lines[idx + 1]) {
          g.font = "32px system-ui, sans-serif";
          g.fillStyle = "rgba(255,255,255,0.45)";
          const nextRows = wrapText((s) => g.measureText(s).width, lines[idx + 1], VIDEO_WIDTH - 120).slice(0, 1);
          g.fillText(nextRows[0] || "", VIDEO_WIDTH / 2, 980 + rows.length * 56 + 30);
        }
      }
      // progress bar + watermark
      g.fillStyle = "rgba(255,255,255,0.15)";
      g.fillRect(60, 1190, VIDEO_WIDTH - 120, 6);
      g.fillStyle = "#7DD3FC";
      g.fillRect(60, 1190, (VIDEO_WIDTH - 120) * Math.min(1, t / duration), 6);
      g.font = "24px system-ui, sans-serif";
      g.fillStyle = "rgba(255,255,255,0.55)";
      g.fillText("Made with FrostGospel", VIDEO_WIDTH / 2, 1240);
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
