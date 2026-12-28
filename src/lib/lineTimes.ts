// When is each line sung? Google's AI listens to the song once and gives a rough start for each line
// (server.ts, /api/tracks/:id/line-times). The singer starts a new line almost exactly every 2 bars, so the beat
// is used to clean up rough or missing answers. A person can also tap along to set the times by hand.

import { syllables } from "./singPlan.ts";

/** The lines that are sung, in order. `section` is true for the first line of a part. */
export function sungLines(lyrics: string | null | undefined): Array<{ text: string; section: boolean }> {
  const out: Array<{ text: string; section: boolean }> = [];
  let section = true;
  for (const raw of (lyrics || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\[[^\]]*\]$/.test(line)) section = true;
    else {
      const text = line.replace(/\[[^\]]*\]/g, "").trim();
      if (!text) continue;
      out.push({ text, section });
      section = false;
    }
  }
  return out;
}

const STEP = 0.1;
/** Best start for every line, from rough times (null = not heard). Always in order and inside the song. */
export function tidyTimes(rough: Array<number | null>, lines: Array<{ section: boolean }>, duration: number, bpm: number): number[] {
  const n = lines.length;
  if (!n || !(duration > 0)) return [];
  const bar = 240 / (bpm >= 40 && bpm <= 220 ? bpm : 92);
  // A whole song must fit, so very slow songs with many lines use one bar a line.
  const usual = n * bar * 2 > duration * 1.15 ? bar : bar * 2;
  const size = Math.max(n + 1, Math.floor(duration / STEP));
  const cost = (i: number, k: number) => {
    const r = rough[i];
    return typeof r === "number" ? Math.min(3, Math.abs(k * STEP - r)) : 0;
  };
  let best = new Float64Array(size).map((_, k) => cost(0, k) + (typeof rough[0] === "number" ? 0 : Math.abs(k * STEP - Math.min(12, duration * 0.07)) * 0.05));
  const from: Int32Array[] = [];
  for (let i = 1; i < n; i++) {
    const next = new Float64Array(size).fill(Infinity);
    const back = new Int32Array(size);
    const gaps: Array<[number, number]> = [];
    // Inside a part lines follow each other; between parts the band may play a few bars.
    for (let half = 1; half <= (lines[i].section ? 14 : 6); half++) {
      const g = (usual * half) / 2;
      const away = Math.abs(half - 2);
      const price = half === 1 ? 1.6 : lines[i].section ? Math.min(1.5, away * 0.25) : away * 0.8;
      for (let j = -4; j <= 4; j++) gaps.push([Math.round(g / STEP) + j, price + Math.abs(j) * 0.14]);
    }
    for (const [g, price] of gaps) {
      if (g < 5) continue;
      for (let k = g; k < size; k++) {
        const c = best[k - g] + price;
        if (c < next[k]) {
          next[k] = c;
          back[k] = k - g;
        }
      }
    }
    for (let k = 0; k < size; k++) next[k] += cost(i, k);
    from.push(back);
    best = next;
  }
  let k = 0;
  for (let j = 1; j < size; j++) if (best[j] < best[k]) k = j;
  if (!Number.isFinite(best[k])) return lines.map((_, i) => Math.round(((i + 0.5) / (n + 1)) * duration * 10) / 10);
  const out = [k];
  for (let i = n - 2; i >= 0; i--) out.unshift((k = from[i][k]));
  return out.map((v) => Math.round(v * STEP * 10) / 10);
}

/** Which line is being sung now, or -1. A line stays lit for at most 9 seconds, so long music breaks show none. */
export function lineNow(times: number[], t: number): number {
  let at = -1;
  for (let i = 0; i < times.length && times[i] <= t + 0.15; i++) at = i;
  return at >= 0 && t - times[at] < 9 ? at : -1;
}

/** Times that can be trusted: one for each line, in order. */
export const goodTimes = (times: unknown, count: number): times is number[] =>
  Array.isArray(times) && count > 0 && times.length === count && times.every((t, i) => typeof t === "number" && Number.isFinite(t) && t >= 0 && (i === 0 || t >= times[i - 1]));

export interface HeardWord {
  text: string;
  start: number;
}
const plain = (w: string) => w.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");
/** 1 for the same word, less for words that only look alike ("lift" and "lifted"), 0 for different words. */
function alike(a: string, b: string): number {
  if (a === b) return 1;
  if (Math.min(a.length, b.length) < 3) return 0;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let corner = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, corner + (a[i - 1] === b[j - 1] ? 0 : 1));
      corner = old;
    }
  }
  const near = 1 - row[b.length] / Math.max(a.length, b.length);
  return near >= 0.6 ? near * 0.8 : 0;
}

/** Matches the words Google heard with the words of the song, in order, and says when each line starts. null = not heard. */
export function timesFromWords(lines: Array<{ text: string }>, heard: HeardWord[]): Array<number | null> {
  const want: Array<{ w: string; line: number; at: number }> = [];
  lines.forEach((l, line) => l.text.split(/[\s-]+/).map(plain).filter(Boolean).forEach((w, at) => want.push({ w, line, at })));
  const got = heard.flatMap((h) => h.text.split(/[\s-]+/).map((t) => ({ w: plain(t), start: h.start }))).filter((h) => h.w && Number.isFinite(h.start));
  const out: Array<number | null> = lines.map(() => null);
  if (!want.length || !got.length) return out;
  const W = got.length + 1;
  const score = new Float32Array((want.length + 1) * W);
  for (let i = 1; i <= want.length; i++)
    for (let j = 1; j < W; j++) {
      const a = alike(want[i - 1].w, got[j - 1].w);
      score[i * W + j] = Math.max(score[(i - 1) * W + j], score[i * W + j - 1] - 0.05, a ? score[(i - 1) * W + j - 1] + a : 0);
    }
  let i = want.length;
  let j = 0;
  for (let k = 1; k < W; k++) if (score[i * W + k] > score[i * W + j]) j = k;
  const matched: Array<Array<{ at: number; start: number }>> = lines.map(() => []);
  while (i > 0 && j > 0) {
    const s = score[i * W + j];
    const a = alike(want[i - 1].w, got[j - 1].w);
    if (a && Math.abs(s - (score[(i - 1) * W + j - 1] + a)) < 1e-3) {
      matched[want[i - 1].line].unshift({ at: want[i - 1].at, start: got[j - 1].start });
      i--;
      j--;
    } else if (Math.abs(s - score[(i - 1) * W + j]) < 1e-3) i--;
    else j--;
  }
  matched.forEach((m, n) => {
    const count = want.filter((w) => w.line === n).length;
    // One small word that happens to match proves nothing.
    if (!m.length || (m.length < 2 && count > 3)) return;
    // Words that are far from the rest of their line belong somewhere else.
    const first = m.find((x, k) => k === m.length - 1 || m[k + 1].start - x.start < 4) || m[0];
    // Listeners often start the first word of a line too early, in the music before it. The second word shows it.
    const second = m[m.indexOf(first) + 1];
    const early = second && second.at === first.at + 1 && second.start - first.start > 1.6;
    out[n] = Math.max(0, early ? second.start - second.at * 0.5 : first.start - first.at * 0.4);
  });
  return out;
}

/** The times of all lines from the heard words: lines that were heard keep their real time, the beat fills in the others. */
export function lineTimes(lines: Array<{ text: string; section: boolean }>, heard: HeardWord[], duration: number, bpm: number): number[] {
  const real = timesFromWords(lines, heard);
  const all = tidyTimes(real, lines, duration, bpm);
  const out = all.map((t, i) => (real[i] !== null && Math.abs(real[i]! - t) < 2.5 ? real[i]! : t));
  for (let i = 1; i < out.length; i++) if (out[i] <= out[i - 1]) out[i] = Math.min(duration, out[i - 1] + 0.3);
  return out.map((t) => Math.round(t * 100) / 100);
}

/** How many words of the line being sung are lit at `t`. Words light up one by one at the usual singing pace. */
export function litWords(text: string, t: number, start: number, next: number): number {
  const words = text.split(/\s+/).filter(Boolean);
  const size = words.map((w) => Math.max(1, syllables(w)));
  const all = size.reduce((a, b) => a + b, 0);
  const span = Math.max(0.6, Math.min(next - start - 0.3, Math.max(1.4, all * 0.45)));
  const done = ((t - start + 0.1) / span) * all;
  let sum = 0;
  let lit = 0;
  for (const s of size) {
    if (done <= sum) break;
    lit++;
    sum += s;
  }
  return lit;
}

/** The saved times of a song, or asks the server to listen to it once. */
export async function getLineTimes(track: { id: string; lyrics: string; lineTimes?: number[] }, duration: number): Promise<{ times: number[]; guessed: boolean }> {
  const lines = sungLines(track.lyrics);
  if (goodTimes(track.lineTimes, lines.length)) return { times: track.lineTimes, guessed: false };
  try {
    const res = await fetch(`/api/tracks/${track.id}/line-times`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ duration }) });
    const data = (await res.json()) as { lineTimes?: number[]; guessed?: boolean };
    if (res.ok && goodTimes(data.lineTimes, lines.length)) return { times: data.lineTimes, guessed: Boolean(data.guessed) };
  } catch {
    // worked out from the beat below
  }
  return { times: tidyTimes(lines.map(() => null), lines, duration, 92), guessed: true };
}
