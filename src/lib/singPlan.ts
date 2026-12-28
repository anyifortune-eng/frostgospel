// Prepares a song so the free engine SINGS it with the band instead of reading it.
// Rules from ACE-Step's own songwriting guide (checked 28 Dec 2026): short plain section tags, 6 to 10 syllables a
// line, enough seconds for every line (too many words in a short song come out as talking), speed and key given as
// numbers and not in the words, and nothing in the lyrics that disagrees with the style.

export interface SongPlan {
  caption: string;
  lyrics: string;
  seconds: number;
  /** 0 or "" lets the engine choose. */
  bpm: number;
  key: string;
  language: "en" | "unknown";
  /** Said to the person when some of the words were left out. */
  note: string;
}
interface Block {
  tag: string;
  lines: string[];
}

export const syllables = (line: string): number =>
  line.split(/\s+/).reduce((n, w) => n + (w.replace(/[^\p{L}]/gu, "") ? Math.max(1, (w.toLowerCase().replace(/e\b/, "").match(/[aeiouyàáèéìíòóùúẹọ]+/g) || []).length) : 0), 0);

export function speedOf(style: string): number {
  const n = Number(style.match(/\b(\d{2,3})\s*bpm\b/i)?.[1]);
  return n >= 50 && n <= 200 ? n : 0;
}
export function keyOf(style: string): string {
  const m = style.match(/\b([A-G])\s?(#|♯|b|♭|sharp|flat)?\s+(major|minor)\b/i);
  if (!m) return "";
  const sign = !m[2] ? "" : /^(#|♯|sharp)$/i.test(m[2]) ? "#" : "b";
  return `${m[1].toUpperCase()}${sign} ${m[3][0].toUpperCase()}${m[3].slice(1).toLowerCase()}`;
}

/** One breath a line. Long lines are cut at a comma, or near the middle. */
function breaths(line: string): string[] {
  if (syllables(line) <= 14) return [line];
  const words = line.split(/\s+/);
  const middle = words.length / 2;
  let cut = Math.ceil(middle);
  words.forEach((w, i) => {
    if (/[,;:.!?]$/.test(w) && i + 1 < words.length && Math.abs(i + 1 - middle) <= words.length / 4) cut = i + 1;
  });
  return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")].flatMap(breaths);
}

const KNOWN = /^(intro|verse|pre-?chorus|chorus|hook|refrain|bridge|vamp|outro|instrumental|interlude|solo|breakdown|build|call and response|ad-?lib)/i;
function tagOf(raw: string): string {
  const name = raw.split(/[|:–—]| - /)[0].replace(/\s+/g, " ").trim();
  if (/spoken|narrat/i.test(raw)) return "spoken word";
  if (/^(hook|refrain|vamp)/i.test(name)) return "Chorus";
  return KNOWN.test(name) ? name.slice(0, 30) : /drum|guitar|sax|piano|organ|break|instrument/i.test(name) ? "Instrumental" : "Verse";
}

export function readBlocks(lyrics: string): Block[] {
  const blocks: Block[] = [];
  let open: Block | null = null;
  let gap = false;
  for (const raw of lyrics.replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/[*_#>]+/g, "").trim();
    if (!line) {
      gap = true;
      continue;
    }
    const tag = line.match(/^\[(.+?)\]$/) || line.match(/^((?:verse|chorus|bridge|intro|outro|pre-?chorus|hook|refrain)\s*\d*)\s*:?$/i);
    if (tag) {
      blocks.push((open = { tag: tagOf(tag[1]), lines: [] }));
      gap = false;
      continue;
    }
    if (!open || (gap && !/\[/.test(lyrics))) blocks.push((open = { tag: "", lines: [] }));
    gap = false;
    const choir = line.match(/^(?:choir|all|backing|response)\s*:\s*(.+)$/i);
    const text = choir ? `(${choir[1]})` : line.replace(/^(?:lead|solo|singer|soloist|call)\s*:\s*/i, "");
    open.lines.push(...breaths(text));
  }
  // Words with no tags: a part that comes again is the chorus.
  const times = new Map<string, number>();
  const sameness = (b: Block) => b.lines.join("|").toLowerCase();
  blocks.forEach((b) => times.set(sameness(b), (times.get(sameness(b)) || 0) + 1));
  let verse = 0;
  for (const b of blocks) if (!b.tag) b.tag = (times.get(sameness(b)) || 0) > 1 ? "Chorus" : `Verse ${++verse}`;
  return blocks;
}

const sung = (blocks: Block[]) => blocks.reduce((n, b) => n + b.lines.length, 0);
/** Two bars for each line, a short rest between parts, and room for the start and end. */
function needs(blocks: Block[], bpm: number, tight = false): number {
  const line = Math.min(6, Math.max(3.4, 480 / (bpm || 92))) * (tight ? 0.75 : 1);
  return Math.round((tight ? 6 : 14) + sung(blocks) * line + blocks.length * (tight ? 1 : 2.5));
}

const VOICES: Record<string, string> = { female: "female lead singer", male: "male lead singer", choir: "full gospel choir singing in harmony" };

export function planSong(r: { style: string; lyrics: string; seconds: number; auto?: boolean; instrumental: boolean }, vocal: string): SongPlan {
  const style = r.style.replace(/\s+/g, " ").trim();
  const bpm = speedOf(style);
  const key = keyOf(style);
  const asked = Math.max(15, Math.min(240, Math.round(r.seconds || 90)));
  if (r.instrumental) return { caption: `instrumental, no vocals, ${style}`.slice(0, 510), lyrics: "[Instrumental]", seconds: r.auto ? 120 : asked, bpm, key, language: "unknown", note: "" };

  const all = readBlocks(r.lyrics.trim().slice(0, 6000));
  const limit = r.auto ? 240 : asked;
  let kept = all;
  let note = "";
  if (sung(all) && needs(all, bpm, true) > limit) {
    // The first verse and the chorus matter most, then the rest in order.
    const first = all.findIndex((b) => /^verse/i.test(b.tag) && b.lines.length);
    const chorus = all.findIndex((b) => /^chorus/i.test(b.tag) && b.lines.length);
    const order = [...new Set([first, chorus, ...all.keys()])].filter((i) => i >= 0);
    const picked = new Map<number, Block>();
    for (const [turn, i] of order.entries()) {
      const fits = (b: Block) => needs([...picked.values(), b], bpm, true) <= limit;
      const half = { ...all[i], lines: all[i].lines.slice(0, Math.ceil(all[i].lines.length / 2)) };
      if (fits(all[i])) picked.set(i, all[i]);
      else if (turn < 2 && fits(half)) picked.set(i, half);
    }
    kept = [...picked].sort(([a], [b]) => a - b).map(([, b]) => b);
    if (!sung(kept)) {
      const b = all[order[0] ?? 0];
      kept = [{ tag: b.tag, lines: b.lines.slice(0, Math.max(2, Math.floor((limit - 7) / 3.4))) }];
    }
    note = `${limit} seconds is short for all these words, so ${sung(kept)} of ${sung(all)} lines are sung. Choose a longer time to sing them all.`;
  }
  const lyrics = kept.map((b) => [`[${b.tag}]`, ...b.lines].join("\n")).join("\n\n").slice(0, 4000);
  const spoken = kept.some((b) => b.tag === "spoken word");
  const caption = [VOICES[vocal] || "", style, spoken ? "" : "melodic sung vocals on the beat, in tune with the band"].filter(Boolean);
  // The style is the part that may be cut, never the singing instruction at the end.
  const room = 510 - caption.join(", ").length + style.length;
  const words = lyrics.toLowerCase().match(/\p{L}+/gu) || [];
  const english = words.filter((w) => /^(the|and|you|i|my|of|to|in|is|me|your|for|we|he|all|lord|jesus|na|dey|don|wey|go|am)$/.test(w)).length;
  return {
    caption: caption.map((c) => (c === style ? style.slice(0, Math.max(0, room)) : c)).filter(Boolean).join(", ").slice(0, 510),
    lyrics,
    seconds: r.auto ? Math.max(45, Math.min(240, needs(kept, bpm))) : asked,
    bpm,
    key,
    language: words.length && english / words.length > 0.12 ? "en" : "unknown",
    note,
  };
}
