/** Puts the chords of a song over its words, for the church band: letters (G, Em) or numbers (1, 6m), in any key. */
import type { FoundChord, SongMusic } from "./chordFinder.ts";
import { litWords } from "./lineTimes.ts";
import { NOTE_NAMES } from "./pitchCorrect.ts";

export interface SheetPiece {
  /** Index in music.chords, or -1 for words with no new chord over them. */
  chord: number;
  text: string;
}
export interface SheetLine {
  /** Name of the part, on its first line only. */
  section: string;
  /** Index in the sung lines, or -1 for music without words. */
  line: number;
  start: number;
  pieces: SheetPiece[];
}
export interface ChordLook {
  /** Half steps up or down. */
  move: number;
  numbers: boolean;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NUMBER = ["1", "b2", "2", "b3", "3", "4", "b5", "5", "b6", "6", "b7", "7"];

/** The major key with the same notes. Numbers and sharps or flats come from it. */
const majorOf = (m: Pick<SongMusic, "root" | "scale">, move: number) => mod12(NOTE_NAMES.indexOf(m.root) + move + (m.scale === "minor" ? 3 : 0));
const names = (major: number) => ([1, 3, 5, 8, 10].includes(major) ? FLAT : SHARP);

export function chordName(c: Pick<FoundChord, "root" | "minor">, music: Pick<SongMusic, "root" | "scale">, look: ChordLook): string {
  const major = majorOf(music, look.move);
  const root = mod12(c.root + look.move);
  return (look.numbers ? NUMBER[mod12(root - major)] : names(major)[root]) + (c.minor ? "m" : "");
}
export function keyTitle(music: Pick<SongMusic, "root" | "scale">, move: number): string {
  return `${names(majorOf(music, move))[mod12(NOTE_NAMES.indexOf(music.root) + move)]} ${music.scale}`;
}

/** The speed and key a song was made with, when its style says so ("108 BPM, G major"). */
export function toldMusic(style: string): { bpm?: number; root?: number; scale?: "major" | "minor" } {
  const bpm = Number(/\b(\d{2,3})\s*bpm\b/i.exec(style)?.[1]);
  const key = /\b([A-G])\s?(#|♯|b|♭|sharp|flat)?\s+(major|minor)\b/.exec(style);
  const out: ReturnType<typeof toldMusic> = bpm >= 50 && bpm <= 200 ? { bpm } : {};
  if (key) {
    out.root = mod12(SHARP.indexOf(key[1]) + (/#|♯|sharp/.test(key[2] || "") ? 1 : key[2] ? -1 : 0));
    out.scale = key[3] as "major" | "minor";
  }
  return out;
}

/** G major and E minor have the same notes, so the ear can take one for the other. The song's own style decides then. */
export function settleKey(music: SongMusic, style: string): SongMusic {
  const told = toldMusic(style);
  if (told.root === undefined || !told.scale || told.scale === music.scale) return music;
  const same = mod12(told.root + (told.scale === "minor" ? 3 : 0)) === majorOf(music, 0);
  return same ? { ...music, root: NOTE_NAMES[told.root], scale: told.scale } : music;
}

/** The sung lines with the name of their part. Same order and count as `sungLines`. */
export function namedLines(lyrics: string): Array<{ text: string; section: string }> {
  const out: Array<{ text: string; section: string }> = [];
  let name = "";
  for (const raw of lyrics.split(/\r?\n/)) {
    const line = raw.trim();
    const tag = /^\[([^\]]*)\]$/.exec(line);
    if (tag) name = tag[1].split(/[:|,]|\s[-–]\s/)[0].trim();
    else {
      const text = line.replace(/\[[^\]]*\]/g, "").trim();
      if (!text) continue;
      out.push({ text, section: name });
      name = "";
    }
  }
  return out;
}

export function makeSheet(lyrics: string, times: number[], music: SongMusic): SheetLine[] {
  const { chords } = music;
  const lines = namedLines(lyrics);
  const music_only = (from: number, to: number, section: string): SheetLine[] => {
    const inside = chords.map((c, i) => ({ c, i })).filter(({ c }) => c.start >= from && c.start < to);
    return inside.length ? [{ section, line: -1, start: inside[0].c.start, pieces: inside.map(({ i }) => ({ chord: i, text: "" })) }] : [];
  };
  if (!lines.length || times.length !== lines.length) return music_only(0, Infinity, "Music");
  // A singer often starts a little before or after the chord.
  const near = 0.35;
  const out = music_only(0, times[0] - near, "Intro");
  lines.forEach((l, i) => {
    const from = times[i] - near;
    const to = i + 1 < lines.length ? times[i + 1] - near : Infinity;
    const next = Math.min(times[i + 1] ?? times[i] + 8, times[i] + 12);
    const words = l.text.split(/\s+/);
    const over = new Map<number, number[]>();
    let first = -1;
    chords.forEach((c, k) => {
      if (c.start < from) first = c.end > times[i] ? k : first;
      else if (c.start < to) {
        // The word that starts nearest to the chord. After the last word is sung, the chord stands behind the line.
        const begun = (t: number) => litWords(l.text, t, times[i], next);
        const at = c.start <= times[i] + near ? 0 : begun(c.start - 0.8) >= words.length ? words.length : Math.max(0, begun(c.start + 0.1) - 1);
        over.set(at, [...(over.get(at) || []), k]);
      }
    });
    if (first >= 0 && !over.has(0)) over.set(0, [first]);
    const pieces: SheetPiece[] = [];
    const after = over.get(words.length) || [];
    let text = "";
    let chord = -1;
    const push = () => {
      if (text || chord >= 0) pieces.push({ chord, text });
      text = "";
      chord = -1;
    };
    words.forEach((w, n) => {
      for (const k of over.get(n) || []) {
        push();
        chord = k;
      }
      text += `${w} `;
    });
    push();
    // Many bars without words after this line are their own row.
    const gap = i + 1 < lines.length ? times[i + 1] - times[i] > 14 : after.length > 3;
    if (!gap) for (const k of after) pieces.push({ chord: k, text: "" });
    out.push({ section: l.section, line: i, start: times[i], pieces });
    if (gap && after.length) out.push({ section: i + 1 < lines.length ? "Music" : "Ending", line: -1, start: chords[after[0]].start, pieces: after.map((k) => ({ chord: k, text: "" })) });
  });
  return out;
}

/** Plain text for WhatsApp: the chord stands in brackets just before its word, so it stays in place on every phone. */
export function sheetText(title: string, sheet: SheetLine[], music: SongMusic, look: ChordLook): string {
  const head = `*${title}*\nKey: ${keyTitle(music, look.move)}. Speed: ${Math.round(music.bpm)} BPM`;
  const body = sheet.map((l) => {
    const row = l.pieces.map((p) => (p.chord >= 0 ? `[${chordName(music.chords[p.chord], music, look)}]${p.text ? "" : " "}` : "") + p.text).join("");
    return `${l.section ? `\n*${l.section}*\n` : ""}${row.trim()}`;
  });
  return `${head}\n${body.join("\n")}\n\nMade with FrostGospel: https://frostgospel.com`;
}
