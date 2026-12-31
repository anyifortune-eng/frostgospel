/** Song ratings. A thumb up or down, and why. The songwriter and the helper learn the person's taste from them. */
export const RATING_REASONS = ["voice", "words", "beat", "instruments", "length", "sound"] as const;
export type RatingReason = (typeof RATING_REASONS)[number];
export interface Rated {
  title: string;
  stylePrompt: string;
  rating?: 1 | -1;
  ratingWhy?: RatingReason[];
  engine?: string;
}

/** The person's taste in a few lines for the AI, or "" when nothing is rated yet. Newest songs come first. */
export function tasteOf(tracks: Rated[]): string {
  const good = tracks.filter((t) => t.rating === 1).slice(0, 5);
  const bad = tracks.filter((t) => t.rating === -1).slice(0, 5);
  const line = (t: Rated) => `"${t.title.slice(0, 50)}" (${t.stylePrompt.slice(0, 160)})${t.ratingWhy?.length ? ` because of the ${t.ratingWhy.join(", ")}` : ""}`;
  return [good.length ? `Songs this person liked: ${good.map(line).join("; ")}.` : "", bad.length ? `Songs this person did not like: ${bad.map(line).join("; ")}.` : ""].filter(Boolean).join("\n");
}

/** Totals for the owner: which engine sings best and what people complain about. No names, titles or words. */
export function ratingTotals(tracks: Rated[]) {
  const engines: Record<string, { up: number; down: number }> = {};
  const why: Record<string, { up: number; down: number }> = {};
  let up = 0;
  let down = 0;
  for (const t of tracks) {
    if (t.rating !== 1 && t.rating !== -1) continue;
    const side = t.rating === 1 ? "up" : "down";
    if (side === "up") up++;
    else down++;
    (engines[t.engine || "not known"] ||= { up: 0, down: 0 })[side]++;
    for (const w of t.ratingWhy || []) (why[w] ||= { up: 0, down: 0 })[side]++;
  }
  return { up, down, engines, reasons: why };
}
