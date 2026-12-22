/** Run with: npx tsx src/lib/smartChords.test.ts */
import assert from "node:assert/strict";
import { NOTE_NAMES, TUNE_SCALES } from "./pitchCorrect.ts";
import { chordPads, keyName, notesAtStep, padForMidi, type ChordColor, type ChordScale } from "./smartChords.ts";

const names = (...a: Parameters<typeof chordPads>) => chordPads(...a).map((p) => p.label);
const pcs = (notes: number[]) => [...new Set(notes.map((n) => n % 12))].sort((a, b) => a - b);

// Names a musician expects.
assert.deepEqual(names("C", "major", "simple", true), ["C", "Dm", "Em", "F", "G", "Am", "Bdim", "Gsus"]);
assert.deepEqual(names("C", "major", "rich", true), ["Cmaj7", "Dm7", "Em7", "Fmaj7", "G7", "Am7", "Bm7b5", "G7sus"]);
assert.deepEqual(names("C", "major", "gospel", true), ["Cmaj9", "Dm9", "Em7", "Fmaj9", "G9", "Am9", "Bm7b5", "G9sus"]);
assert.deepEqual(names("A", "minor", "simple", true), ["Am", "Bdim", "C", "Dm", "E", "F", "G", "Esus"]);
assert.deepEqual(names("A", "minor", "rich", true), ["Am7", "Bm7b5", "Cmaj7", "Dm7", "E7", "Fmaj7", "G7", "E7sus"]);
assert.deepEqual(names("F", "major", "simple", true).slice(0, 7), ["F", "Gm", "Am", "Bb", "C", "Dm", "Edim"]);
assert.deepEqual(names("Ab", "major", "simple", true).slice(0, 7), ["Ab", "Bbm", "Cm", "Db", "Eb", "Fm", "Gdim"]);
assert.deepEqual(names("E", "major", "simple", true).slice(0, 7), ["E", "F#m", "G#m", "A", "B", "C#m", "D#dim"]);
assert.deepEqual(names("Db", "minor", "simple", true).slice(0, 7), ["C#m", "D#dim", "E", "F#m", "G#", "A", "B"]);
assert.equal(keyName("Db", "major"), "Db");

// The right notes: C, G7 and Fmaj9 in C major; the bass is always the root.
const rich = chordPads("C", "major", "rich", true);
assert.deepEqual(pcs(chordPads("C", "major", "simple", false)[0].upper), [0, 4, 7]);
assert.deepEqual(pcs(rich[4].upper), [2, 5, 7, 11]);
assert.equal(rich[4].bass! % 12, 7);
const f9 = chordPads("C", "major", "gospel", true)[3];
assert.deepEqual(pcs([...f9.upper, f9.bass!]), [0, 4, 5, 7, 9]);
assert.ok(chordPads("C", "major", "gospel", false)[3].upper.some((n) => n % 12 === 5), "keeps the root when the bass is off");

// Every key, every colour: notes belong to the key (except the strong 5 in minor), stay close together, never repeat.
for (const root of NOTE_NAMES) for (const scale of ["major", "minor"] as ChordScale[]) for (const color of ["simple", "rich", "gospel"] as ChordColor[]) for (const bass of [true, false]) {
  const pads = chordPads(root, scale, color, bass);
  const inKey = new Set((TUNE_SCALES[scale].steps as readonly number[]).map((s) => (s + NOTE_NAMES.indexOf(root)) % 12));
  assert.equal(pads.length, 8);
  pads.forEach((p, i) => {
    assert.ok(!/[#b]{3}|##/.test(p.label), `${p.label} is readable`);
    assert.ok(p.upper.length >= 3 && new Set(p.upper).size === p.upper.length);
    assert.ok(p.upper.every((n) => n >= 55 && n <= 66), "stays around middle C");
    if (bass) assert.ok(p.bass! >= 40 && p.bass! <= 51 && p.bass! < p.upper[0]);
    else assert.equal(p.bass, null);
    const outside = pcs([...p.upper, ...(p.bass === null ? [] : [p.bass])]).filter((n) => !inKey.has(n));
    assert.equal(outside.length, scale === "minor" && i === 4 ? 1 : 0, `${root} ${scale} ${color} ${p.label}`);
  });
}

// Real keyboard: each white key of C major plays its own chord; a black key plays the one below.
assert.deepEqual([60, 62, 64, 65, 67, 69, 71, 72].map((m) => padForMidi(m, "C", "major")), [0, 1, 2, 3, 4, 5, 6, 0]);
assert.equal(padForMidi(61, "C", "major"), 0);
assert.equal(padForMidi(66, "G", "major"), 6);

// Patterns.
const c = [55, 60, 64];
assert.deepEqual([0, 1, 2, 3].map((s) => notesAtStep("up", c, s)[0]), [55, 60, 64, 55]);
assert.deepEqual([0, 1, 2, 3, 4, 5].map((s) => notesAtStep("updown", c, s)[0]), [55, 60, 64, 60, 55, 60]);
assert.deepEqual(notesAtStep("pulse", c, 3), c);
console.log("Smart chord checks passed.");
