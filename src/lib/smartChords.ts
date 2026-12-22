/**
 * Smart chords: one press plays a full chord that belongs to the song's key.
 * Eight pads: the seven chords of the key, plus the "sus" chord that leads home (very common in gospel).
 */
import { NOTE_NAMES, TUNE_SCALES, type NoteName } from "./pitchCorrect.ts";

export type ChordScale = "major" | "minor";
export const CHORD_COLORS = {
  simple: "Simple",
  rich: "Rich (7th)",
  gospel: "Gospel (9th)",
} as const;
export type ChordColor = keyof typeof CHORD_COLORS;

export const CHORD_PATTERNS = {
  together: "All together",
  strum: "Strum",
  pulse: "Every beat",
  up: "One by one, up",
  updown: "Up and down",
} as const;
export type ChordPattern = keyof typeof CHORD_PATTERNS;

export interface ChordPad {
  /** "1" to "7", or "sus". */
  number: string;
  /** For example "Dm7". */
  label: string;
  /** Low root note, or null when the bass is off. */
  bass: number | null;
  /** The other notes, low to high. */
  upper: number[];
}

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
/** Minor keys that musicians write with sharps. */
const SHARP_MINOR: Partial<Record<NoteName, string>> = { Db: "C#", Gb: "F#", Ab: "G#" };

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function keyName(root: NoteName, scale: ChordScale): string {
  return (scale === "minor" && SHARP_MINOR[root]) || root;
}

/** Correct spelling: the 4th note of F major is Bb, not A#. */
function spell(root: NoteName, scale: ChordScale, degree: number, pc: number): string {
  const letter = (LETTERS.indexOf(keyName(root, scale)[0]) + degree) % 7;
  const off = ((pc - LETTER_PC[letter] + 18) % 12) - 6;
  return LETTERS[letter] + (off > 0 ? "#".repeat(off) : "b".repeat(-off));
}

/** Puts a note inside the octave that starts at `low`, so chords change smoothly instead of jumping. */
const place = (pc: number, low: number) => low + mod12(pc - low);

/**
 * `base` is the C in the middle of the keyboard (60 = middle C).
 * In minor keys chord 5 is major, as in most songs, because it pulls home strongly.
 */
export function chordPads(root: NoteName, scale: ChordScale, color: ChordColor, withBass: boolean, base = 60): ChordPad[] {
  const tonic = NOTE_NAMES.indexOf(root);
  const steps: readonly number[] = TUNE_SCALES[scale].steps;
  const pc = (degree: number) => mod12(tonic + steps[degree % 7]);

  const build = (number: string, degree: number, suffix: string, intervals: number[]): ChordPad => {
    const rootPc = pc(degree);
    // With a bass playing the root, a big chord sounds clearer without the root on top.
    const top = withBass && intervals.length > 4 ? intervals.filter((i) => i !== 0) : intervals;
    return {
      number,
      label: spell(root, scale, degree, rootPc) + suffix,
      bass: withBass ? place(rootPc, base - 20) : null,
      upper: [...new Set(top.map((i) => place(rootPc + i, base - 5)))].sort((a, b) => a - b),
    };
  };

  const pads = steps.map((_, degree) => {
    const above = (n: number) => mod12(pc(degree + n) - pc(degree));
    const strongFive = scale === "minor" && degree === 4;
    const third = strongFive ? 4 : above(2);
    const fifth = above(4);
    const seventh = above(6);
    const ninth = above(1);
    const minor = third === 3;
    const dim = fifth === 6;
    const intervals = [0, third, fifth];
    if (color === "simple") return build(String(degree + 1), degree, dim ? "dim" : minor ? "m" : "", intervals);
    intervals.push(seventh);
    // A 9th only where it sounds sweet (a whole step above the root).
    const nine = color === "gospel" && ninth === 2 && !dim;
    if (nine) intervals.push(14);
    const n = nine ? "9" : "7";
    return build(String(degree + 1), degree, dim ? "m7b5" : minor ? `m${n}` : seventh === 11 ? `maj${n}` : n, intervals);
  });

  const sus = color === "simple" ? [0, 5, 7] : color === "rich" || scale === "minor" ? [0, 5, 7, 10] : [0, 5, 7, 10, 14];
  const susName = color === "simple" ? "sus" : sus.length === 5 ? "9sus" : "7sus";
  return [...pads, build("sus", 4, susName, sus)];
}

/** Which pad a key of a real MIDI keyboard plays: the chord on that note, or on the nearest one below. */
export function padForMidi(midi: number, root: NoteName, scale: ChordScale): number {
  const steps: readonly number[] = TUNE_SCALES[scale].steps;
  const place12 = mod12(midi - NOTE_NAMES.indexOf(root));
  let pad = 0;
  steps.forEach((s, i) => {
    if (s <= place12) pad = i;
  });
  return pad;
}

/** Length of one step of a moving pattern, in beats. 0 = the chord is played once and held. */
export function stepBeats(pattern: ChordPattern): number {
  return pattern === "pulse" ? 1 : pattern === "up" || pattern === "updown" ? 0.5 : 0;
}

/** The notes to play at one step of a moving pattern. */
export function notesAtStep(pattern: ChordPattern, upper: number[], step: number): number[] {
  if (pattern === "up") return [upper[step % upper.length]];
  if (pattern === "updown") {
    const round = Math.max(1, upper.length * 2 - 2);
    const i = step % round;
    return [upper[i < upper.length ? i : round - i]];
  }
  return upper;
}
