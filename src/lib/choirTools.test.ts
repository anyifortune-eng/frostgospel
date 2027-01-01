/** Chords, chord sheet and choir parts. Run with: npx tsx src/lib/choirTools.test.ts */
import assert from "node:assert/strict";
import { decodeWavBuffer, renderScoreToWav, type MusicalScore } from "../../server/synthEngine.ts";
import { fixOctaves, guideTone, singPart, solfa, solfaLine, sungNotes, writeParts } from "./choirParts.ts";
import { findMusic, type SongMusic } from "./chordFinder.ts";
import { chordName, keyTitle, makeSheet, namedLines, settleKey, sheetText, toldMusic } from "./chordSheet.ts";
import { sungLines } from "./lineTimes.ts";
import { detectPitch, hzToMidi } from "./pitchCorrect.ts";

const PC: Record<string, number> = { C: 0, D: 2, Eb: 3, E: 4, F: 5, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const read = (c: string) => ({ root: PC[c.replace("m", "")], minor: c.endsWith("m") });

// Songs with known chords: the finder must hear the speed and nearly every bar.
for (const song of [
  { bpm: 82, key: "F major", chords: ["F", "Dm", "Bb", "C"] },
  { bpm: 110, key: "G major", chords: ["G", "Em", "C", "D"] },
  { bpm: 126, key: "Eb major", chords: ["Eb", "Ab", "Bb", "Eb"] },
]) {
  const score = {
    title: "t", style: "gospel", bpm: song.bpm, key: song.key,
    sections: ["Verse", "Chorus", "Verse"].map((name) => ({ name, bars: 8, energy: 0.6, chords: song.chords, hasDrums: true, hasBass: true, hasMelody: true, hasArp: false })),
    melodyPattern: [0, 2, 4, 2, 5, 4, 2, 0], bassRhythm: [1, 0, 0, 0, 0, 0, 0.6, 0, 0.8, 0, 0, 0, 0, 0, 0.5, 0],
    kickPattern: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], snarePattern: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hatPattern: [0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0],
  } as MusicalScore;
  const wav = decodeWavBuffer(renderScoreToWav(score, { maxDurationSec: 90, instrumental: true }).buffer)!;
  const found = await findMusic(wav.samples, wav.sampleRate);
  assert.ok(Math.abs(found.bpm - song.bpm) < 1, `${song.key}: heard ${found.bpm} BPM`);
  const bar = 240 / song.bpm;
  let right = 0;
  for (let i = 0; i < 8; i++) {
    const want = read(song.chords[i % 4]);
    const c = found.chords.find((x) => x.start <= (i + 0.5) * bar && x.end > (i + 0.5) * bar);
    if (c && c.root === want.root && c.minor === want.minor) right++;
  }
  assert.ok(right >= 7, `${song.key}: ${right} of 8 bars right`);
}

const music: SongMusic = {
  bpm: 120, root: "G", scale: "major", beats: [], firstBeat: 0,
  chords: [{ start: 0, end: 4, root: 7, minor: false }, { start: 4, end: 6, root: 2, minor: false }, { start: 6, end: 8, root: 4, minor: true }, { start: 8, end: 12, root: 0, minor: false }],
};
assert.deepEqual(music.chords.map((c) => chordName(c, music, { move: 0, numbers: false })), ["G", "D", "Em", "C"]);
assert.deepEqual(music.chords.map((c) => chordName(c, music, { move: 0, numbers: true })), ["1", "5", "6m", "4"]);
assert.deepEqual(music.chords.map((c) => chordName(c, music, { move: 1, numbers: false })), ["Ab", "Eb", "Fm", "Db"]);
assert.equal(keyTitle(music, -1), "F# major");
assert.deepEqual(toldMusic("highlife, 108 BPM, E minor"), { bpm: 108, root: 4, scale: "minor" });
assert.equal(settleKey(music, "praise in E minor").root, "E");
assert.equal(settleKey(music, "praise in A minor").root, "G", "a key with other notes is not believed");

const words = "[Verse 1]\nGreat is the Lord our God\n\n[Chorus: loud]\nSing to Him";
assert.deepEqual(namedLines(words).map((l) => l.text), sungLines(words).map((l) => l.text), "same lines as the lit words");
const sheet = makeSheet(words, [4, 8], music);
assert.deepEqual(sheet.map((l) => l.section), ["Intro", "Verse 1", "Chorus"]);
const text = sheetText("Great", sheet, music, { move: 0, numbers: false });
assert.match(text, /\*Verse 1\*\n\[D\]Great .*\[Em\]/);
assert.match(text, /\*Chorus\*\n\[C\]Sing to Him/);
assert.equal(text.replace(/\[[^\]]*\]/g, "").includes("Great is the Lord our God"), true, "no word is lost");
assert.equal(makeSheet("", [], music)[0].pieces.length, 4, "music without words still has its chords");

// A voice that sings d m s over G, D, Em and C.
const R = 24000;
const tune = [55, 59, 62, 62, 59, 60, 60, 64];
const voice = new Float32Array(R * 12);
let phase = 0;
tune.forEach((note, i) => {
  const a = Math.round((i * 1.5 + 0.05) * R);
  const b = Math.round((i * 1.5 + 1.35) * R);
  for (let s = a; s < b; s++) {
    phase += (2 * Math.PI * 440 * 2 ** ((note - 69) / 12)) / R;
    const edge = Math.min(1, (s - a) / 400, (b - s) / 400);
    for (let h = 1; h < 9; h++) voice[s] += (Math.sin(phase * h) / h) * 0.12 * edge;
  }
});
const pitch = fixOctaves(await detectPitch(voice, R));
const notes = sungNotes(pitch, music);
assert.deepEqual(notes.map((n) => n.note), tune);
const choir = writeParts(notes, music);
for (const n of choir) {
  const c = music.chords.find((x) => x.start <= (n.start + n.end) / 2 && x.end > (n.start + n.end) / 2)!;
  const tones = [c.root, (c.root + (c.minor ? 3 : 4)) % 12, (c.root + 7) % 12];
  const { soprano, alto, tenor, bass } = n.notes;
  assert.ok(soprano > alto && alto > tenor && tenor > bass, "the parts never cross");
  assert.ok(tones.includes(alto % 12) && tones.includes(tenor % 12) && bass % 12 === c.root, "alto, tenor and bass are in the chord");
  assert.ok(soprano >= 58 && soprano <= 81 && bass >= 40 && bass <= 54, "people can sing it");
}
for (const part of ["soprano", "alto", "tenor", "bass"] as const) {
  const sung = await detectPitch(await singPart(voice, pitch, choir, part), R);
  const tone = await detectPitch(guideTone(choir, part, voice.length, R), R);
  for (const n of choir.filter((x) => x.end - x.start > 0.5))
    for (const heard of [sung, tone]) {
      const at = Math.round((((n.start + n.end) / 2) * R) / heard.hop);
      assert.ok(Math.abs(hzToMidi(heard.hz[at]) - n.notes[part]) < 0.35, `${part} at ${n.start.toFixed(1)} s`);
    }
}
assert.equal(solfa(67, music, "soprano"), "d");
assert.equal(solfa(79, music, "soprano"), "d'");
assert.equal(solfa(64, { root: "E", scale: "minor" }, "soprano").replace(/[',]/g, ""), "l");
assert.match(solfaLine(choir, "soprano", music, 0, 4), /^d m s/);
console.log("Chord and choir checks passed.");
