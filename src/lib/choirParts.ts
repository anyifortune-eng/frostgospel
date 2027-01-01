/**
 * Soprano, alto, tenor and bass for any song, free and on the device.
 * The tune comes from the singer, and the other parts are made from the chords under it, the way a choir master does it:
 * soprano has the tune, alto and tenor take the next chord notes below, bass takes the root of the chord.
 */
import type { SongMusic } from "./chordFinder.ts";
import { breathe, hzToMidi, nearestScaleNote, NOTE_NAMES, shiftPitch, type PitchTrack } from "./pitchCorrect.ts";

export const PARTS = ["soprano", "alto", "tenor", "bass"] as const;
export type Part = (typeof PARTS)[number];
export const PART_NAMES: Record<Part, string> = { soprano: "Soprano", alto: "Alto", tenor: "Tenor", bass: "Bass" };

export interface ChoirNote {
  start: number;
  end: number;
  /** The note the singer sang. */
  lead: number;
  /** True when the singer starts a new note here. False when only the chord changed under a long note. */
  fresh: boolean;
  notes: Record<Part, number>;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const median = (v: number[]) => (v.length ? v.sort((a, b) => a - b)[v.length >> 1] : 0);

/** The pitch finder is sometimes a whole octave out for a moment. Real singers hardly ever jump like that. */
export function fixOctaves(track: PitchTrack): PitchTrack {
  const midi = Array.from(track.hz, (h) => (h ? hzToMidi(h) : 0));
  const reach = Math.round((0.8 * track.sampleRate) / track.hop);
  const hz = track.hz.slice();
  let usual = 0;
  for (let f = 0; f < hz.length; f++) {
    if (f % 10 === 0) usual = median(midi.slice(Math.max(0, f - reach), f + reach).filter(Boolean));
    if (!hz[f] || !usual) continue;
    const off = midi[f] - usual;
    if (Math.abs(off - 12) < 2.5) hz[f] /= 2;
    else if (Math.abs(off + 12) < 2.5) hz[f] *= 2;
  }
  return { ...track, hz };
}

/** The tune as clear notes, without slides and very short wobbles. Times in seconds. */
export function sungNotes(track: PitchTrack, music: Pick<SongMusic, "root" | "scale">): Array<{ start: number; end: number; note: number }> {
  const sec = track.hop / track.sampleRate;
  const midi = Array.from(track.hz, (h) => (h ? hzToMidi(h) : 0));
  const list: Array<{ a: number; b: number; note: number }> = [];
  let now: { a: number; b: number; note: number } | null = null;
  for (let f = 0; f < midi.length; f++) {
    if (!midi[f]) {
      // A short gap is a consonant inside the same note.
      if (now && f - now.b > 0.06 / sec) now = null;
      continue;
    }
    const m = median(midi.slice(Math.max(0, f - 4), f + 5).filter(Boolean));
    const near = nearestScaleNote(m, music.root, music.scale);
    if (!now || Math.abs(near - m) + 0.2 < Math.abs(now.note - m)) list.push((now = { a: f, b: f + 1, note: near }));
    else now.b = f + 1;
  }
  // Notes shorter than a tenth of a second are slides. They join the note beside them.
  const short = 0.1 / sec;
  for (let pass = 0; pass < 3; pass++)
    for (let i = 0; i < list.length; i++) {
      if (list[i].b - list[i].a >= short) continue;
      const before = list[i - 1];
      const after = list[i + 1];
      if (after && after.a - list[i].b < 3) after.a = list[i].a;
      else if (before && list[i].a - before.b < 3) before.b = list[i].b;
      else if (list[i].b - list[i].a >= short / 2) continue;
      list.splice(i--, 1);
    }
  const out: Array<{ start: number; end: number; note: number }> = [];
  for (const n of list) {
    const last = out[out.length - 1];
    if (last && last.note === n.note && n.a * sec - last.end < 0.035) last.end = n.b * sec;
    else out.push({ start: n.a * sec, end: n.b * sec, note: n.note });
  }
  return out;
}

/** The highest note of the chord that is at least three half steps under `top`. */
function under(top: number, tones: number[]): number {
  for (let n = top - 3; ; n--) if (tones.includes(mod12(n))) return n;
}

/**
 * How far up the tune goes for women, for every note: whole octaves, chosen phrase by phrase. Many songs have a low verse
 * and a high chorus, so one answer for the whole song would be too low or too high somewhere. It changes only at a rest.
 */
function lifts(tune: Array<{ start: number; end: number; note: number }>): number[] {
  const phrases: number[][] = [];
  tune.forEach((n, i) => {
    if (!i || n.start - tune[i - 1].end > 0.25) phrases.push([]);
    phrases[phrases.length - 1].push(i);
  });
  const choices = [-12, 0, 12, 24];
  let cost = choices.map(() => 0);
  const back: number[][] = [];
  for (const phrase of phrases) {
    const time = phrase.reduce((s, i) => s + tune[i].end - tune[i].start, 0);
    const own = choices.map((c) => phrase.reduce((s, i) => s + (Math.max(0, Math.abs(tune[i].note + c - 68) - 3) + 2 * Math.max(0, tune[i].note + c - 77)) * (tune[i].end - tune[i].start), 0));
    const from: number[] = [];
    cost = choices.map((_, c) => {
      let best = 0;
      const moved = (k: number) => cost[k] + Math.abs(k - c) * (4 + Math.min(4, time));
      for (let k = 1; k < choices.length; k++) if (moved(k) < moved(best)) best = k;
      from.push(best);
      return moved(best) + own[c];
    });
    back.push(from);
  }
  const out = new Array<number>(tune.length).fill(0);
  let c = cost.indexOf(Math.min(...cost));
  for (let p = phrases.length - 1; p >= 0; p--) {
    for (const i of phrases[p]) out[i] = choices[c];
    c = back[p][c];
  }
  return out;
}

/** Writes the four parts. */
export function writeParts(tune: Array<{ start: number; end: number; note: number }>, music: SongMusic): ChoirNote[] {
  const lift = lifts(tune);
  const out: ChoirNote[] = [];
  let bass = 45;
  const home = NOTE_NAMES.indexOf(music.root);
  let c = 0;
  tune.forEach((n, at) => {
    // A long note is cut where the chord changes under it.
    const cuts: Array<{ start: number; end: number; root: number; minor: boolean }> = [];
    while (c > 0 && music.chords[c] && music.chords[c].start > n.start) c--;
    while (c < music.chords.length - 1 && music.chords[c].end <= n.start) c++;
    for (let k = c; k < music.chords.length && music.chords[k].start < n.end; k++) {
      const start = Math.max(n.start, music.chords[k].start);
      const end = Math.min(n.end, music.chords[k].end);
      if (end - start >= 0.18 || (!cuts.length && n.end - end < 0.18)) cuts.push({ start, end, root: music.chords[k].root, minor: music.chords[k].minor });
    }
    if (!cuts.length) cuts.push({ start: n.start, end: n.end, root: home, minor: music.scale === "minor" });
    cuts[0].start = n.start;
    cuts[cuts.length - 1].end = n.end;
    cuts.forEach((cut, i) => {
      if (i) cuts[i - 1].end = cut.start;
    });
    cuts.forEach((cut, i) => {
      const tones = [cut.root, mod12(cut.root + (cut.minor ? 3 : 4)), mod12(cut.root + 7)];
      // Single notes that no soprano sings comfortably move by one octave.
      const tuneNote = n.note + lift[at];
      const soprano = tuneNote > 81 ? tuneNote - 12 : tuneNote < 58 ? tuneNote + 12 : tuneNote;
      const alto = under(soprano, tones);
      const tenor = under(alto, tones);
      // The bass stays between low E and the F sharp above, and moves as little as it can.
      let best = 99;
      let next = bass;
      for (let b = 40; b <= 54; b++) if (mod12(b) === cut.root && Math.abs(b - bass) + Math.abs(b - 46) * 0.3 < best) (best = Math.abs(b - bass) + Math.abs(b - 46) * 0.3), (next = b);
      bass = next;
      out.push({ start: cut.start, end: cut.end, lead: n.note, fresh: i === 0, notes: { soprano, alto, tenor: tenor > bass ? tenor : tenor + 12, bass } });
    });
  });
  return out;
}

/** How big the singer of each part sounds, compared with the singer of the song. */
function singerSize(part: Part, lead: "man" | "woman"): number {
  const sizes = { soprano: 0.84, alto: 0.88, tenor: 1, bass: 1.07 };
  return lead === "man" ? sizes[part] : sizes[part] / 0.86;
}

const loudness = (v: Float32Array) => {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < v.length; i += 7) if (Math.abs(v[i]) > 1e-3) (sum += v[i] * v[i]), n++;
  return Math.sqrt(sum / (n || 1));
};

/** One part, sung with the voice of the song, on the notes of that part. */
export async function singPart(mono: Float32Array, track: PitchTrack, choir: ChoirNote[], part: Part): Promise<Float32Array> {
  await breathe();
  const sec = track.hop / track.sampleRate;
  const middle = median(Array.from(track.hz).filter(Boolean));
  const curve = new Float32Array(track.hz.length);
  const glide = Math.exp(-sec / 0.045);
  let i = 0;
  let smooth = 0;
  let sounding = false;
  for (let f = 0; f < curve.length; f++) {
    const t = f * sec;
    while (i < choir.length - 1 && choir[i].end <= t) i++;
    if (!track.hz[f] || !choir.length) {
      sounding = false;
      continue;
    }
    const n = choir[i];
    const midi = hzToMidi(track.hz[f]);
    // Most of the singer's slides go, a little of the natural movement stays.
    const wanted = n.notes[part] - n.lead + Math.max(-3, Math.min(3, n.lead - midi)) * 0.8;
    smooth = sounding ? wanted + (smooth - wanted) * glide : wanted;
    sounding = true;
    curve[f] = smooth;
  }
  const [voice] = shiftPitch([mono], track, curve, singerSize(part, middle < 220 ? "man" : "woman"));
  // Breaths, "s" sounds and left-over band are turned down, or four parts would hiss together.
  const soft = Math.exp(-1 / (track.sampleRate * 0.008));
  let gain = 0.35;
  for (let s = 0; s < voice.length; s++) {
    const wanted = track.hz[Math.min(track.hz.length - 1, Math.round(s / track.hop))] ? 1 : 0.35;
    gain = wanted + (gain - wanted) * soft;
    voice[s] *= gain;
  }
  const level = 0.11 / (loudness(voice) || 1);
  for (let s = 0; s < voice.length; s++) voice[s] = Math.max(-1, Math.min(1, voice[s] * level));
  return voice;
}

/** A soft, clear tone that plays the notes of one part, so nobody has to guess the note. */
export function guideTone(choir: ChoirNote[], part: Part, length: number, rate: number): Float32Array {
  const out = new Float32Array(length);
  let phase = 0;
  const fade = 0.025 * rate;
  choir.forEach((n, i) => {
    const a = Math.round(n.start * rate);
    const b = Math.min(length, Math.round(n.end * rate));
    const note = n.notes[part];
    const before = choir[i - 1];
    const after = choir[i + 1];
    // Only a new note or a pause is heard as a new note.
    const tied = Boolean(before && !n.fresh && before.notes[part] === note && n.start - before.end < 0.02);
    const held = Boolean(after && !after.fresh && after.notes[part] === note && after.start - n.end < 0.02);
    const step = (2 * Math.PI * 440 * 2 ** ((note - 69) / 12)) / rate;
    // Low notes need more overtones, or a phone speaker cannot play them.
    const low = note < 55 ? 0.55 : 0.25;
    for (let s = a; s < b; s++) {
      const up = tied ? 1 : Math.min(1, (s - a) / fade);
      const down = held ? 1 : Math.min(1, (b - s) / fade);
      phase += step;
      out[s] = (Math.sin(phase) + low * Math.sin(2 * phase) + low * 0.7 * Math.sin(3 * phase) + low * 0.3 * Math.sin(4 * phase)) * 0.16 * Math.min(up, down);
    }
  });
  return out;
}

const SOLFA = ["d", "de", "r", "ma", "m", "f", "fe", "s", "se", "l", "ta", "t"];
/** Tonic sol-fa: d r m f s l t, with ' for the octave above and , for the octave below. In minor keys the home note is l. */
export function solfa(note: number, music: Pick<SongMusic, "root" | "scale">, part: Part): string {
  const doh = mod12(NOTE_NAMES.indexOf(music.root) + (music.scale === "minor" ? 3 : 0));
  // Each part counts from the doh that sits in the middle of its own range.
  const around = { soprano: 66, alto: 62, tenor: 54, bass: 45 }[part];
  const base = doh + 12 * Math.round((around - 4 - doh) / 12);
  const octave = Math.floor((note - base) / 12);
  return SOLFA[mod12(note - doh)] + (octave > 0 ? "'".repeat(octave) : ",".repeat(-octave));
}

/** The sol-fa of one part between two times. */
export function solfaLine(choir: ChoirNote[], part: Part, music: Pick<SongMusic, "root" | "scale">, from: number, to: number): string {
  const out: string[] = [];
  let last: ChoirNote | null = null;
  for (const n of choir) {
    const at = (n.start + Math.min(n.end, n.start + 0.3)) / 2;
    if (at < from || at >= to) continue;
    if (!last || n.fresh || last.notes[part] !== n.notes[part]) out.push(solfa(n.notes[part], music, part));
    last = n;
  }
  return out.join(" ");
}
