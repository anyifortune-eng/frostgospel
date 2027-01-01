import { sungLines } from "./lineTimes.ts";

export const CLIP_SECONDS = 30;

/** Where a 30 second clip should start: the first chorus, one second early. Without a chorus, a third into the song. */
export function clipStart(lyrics: string | null | undefined, times: number[] | null, duration: number): number {
  const latest = Math.max(0, duration - CLIP_SECONDS);
  let line = 0;
  for (const raw of (lyrics || "").split(/\r?\n/)) {
    if (/^\s*\[\s*chorus/i.test(raw)) {
      const at = times && times.length === sungLines(lyrics).length ? times[line] : undefined;
      if (at !== undefined) return Math.min(latest, Math.max(0, at - 1));
      break;
    }
    line += sungLines(raw).length;
  }
  return Math.min(latest, Math.max(0, duration * 0.3));
}
