/** Run with: npx tsx src/lib/midiFile.test.ts */
import assert from "node:assert/strict";
import { parseMidi, writeMidi } from "./midiFile.ts";

const notes = [
  { midi: 60, start: 0, duration: 0.5, velocity: 0.8 },
  { midi: 64, start: 0, duration: 0.5, velocity: 0.6 },
  { midi: 67, start: 0.5, duration: 1, velocity: 1 },
  { midi: 72, start: 1.75, duration: 0.25, velocity: 0.5 },
];
const bytes = writeMidi(notes, 120);
assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "MThd", "starts with a MIDI header");

const back = parseMidi(bytes);
assert.equal(back.bpm, 120, "tempo kept");
assert.equal(back.notes.length, 4, "all notes kept");
for (let i = 0; i < notes.length; i++) {
  const a = notes[i];
  const b = back.notes[i];
  assert.equal(b.midi, a.midi);
  assert.ok(Math.abs(b.start - a.start) < 0.002, `start of note ${i}`);
  assert.ok(Math.abs(b.duration - a.duration) < 0.002, `length of note ${i}`);
  assert.ok(Math.abs(b.velocity - a.velocity) < 0.01, `velocity of note ${i}`);
}

// Tempo matters: same notes at 60 BPM come back with the same seconds.
const slow = parseMidi(writeMidi(notes, 60));
assert.equal(slow.bpm, 60);
assert.ok(Math.abs(slow.notes[3].start - 1.75) < 0.002);

// Hand-built file: running status, note-on velocity 0 as note-off, a drum note on channel 10 (skipped), 96 PPQ.
const trk = [
  0x00, 0x90, 60, 100, // C on
  0x30, 60, 0, // running status, C off after 48 ticks (= 1/8 note at 96 PPQ)
  0x00, 0x99, 36, 100, // drum on (channel 10)
  0x10, 0x89, 36, 0, // drum off
  0x00, 0xff, 0x2f, 0x00,
];
const file = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, trk.length, ...trk]);
const hand = parseMidi(file);
assert.equal(hand.notes.length, 1, "drums skipped");
assert.equal(hand.bpm, 120, "default tempo 120");
assert.ok(Math.abs(hand.notes[0].duration - 0.25) < 1e-9, "1/8 note at 120 BPM = 0.25 s");

assert.throws(() => parseMidi(new Uint8Array([1, 2, 3])), /not a MIDI file/);
assert.equal(parseMidi(writeMidi([], 100)).notes.length, 0, "empty part is fine");
console.log("MIDI file checks passed.");
