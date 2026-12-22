/** Concert pitch: how many Hz the note A4 is. 440 is the world standard; some musicians tune to 432 or 442. */
export const DEFAULT_A4 = 440;
export const MIN_A4 = 415;
export const MAX_A4 = 466;

let a4 = DEFAULT_A4;

export function getConcertPitch(): number {
  return a4;
}

/** New notes, loops and sounds follow this. Audio that is already on the timeline does not change. */
export function setConcertPitch(hz: number): void {
  a4 = Number.isFinite(hz) ? Math.max(MIN_A4, Math.min(MAX_A4, hz)) : DEFAULT_A4;
}
