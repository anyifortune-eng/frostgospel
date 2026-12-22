/** Run with: npx tsx src/lib/keyboardSynth.test.ts */
import assert from "node:assert/strict";
import {
  NoteRecorder,
  SYNTH_PRESETS,
  computerKeyToMidi,
  findPreset,
  isBlackKey,
  midiToHz,
  midiToName,
  notesLength,
  quantizeNotes,
} from "./keyboardSynth.ts";

assert.equal(midiToName(60), "C4");
assert.equal(midiToName(61), "C#4");
assert.equal(midiToName(69), "A4");
assert.ok(Math.abs(midiToHz(69) - 440) < 1e-9);
assert.ok(Math.abs(midiToHz(81) - 880) < 1e-9);
assert.equal(isBlackKey(61), true);
assert.equal(isBlackKey(64), false);

assert.equal(computerKeyToMidi("a", 60), 60);
assert.equal(computerKeyToMidi("W", 60), 61, "upper case works");
assert.equal(computerKeyToMidi("k", 60), 72, "k = next octave C");
assert.equal(computerKeyToMidi("z", 60), null);

// Recording: overlapping notes (chords) and held notes at the end.
const rec = new NoteRecorder(10);
rec.noteOn(60, 0.8, 10.5);
rec.noteOn(64, 0.7, 10.52);
rec.noteOff(60, 11.0);
rec.noteOff(64, 11.1);
rec.noteOn(67, 1, 12);
const notes = rec.finish(12.5);
assert.equal(notes.length, 3);
assert.deepEqual(notes.map((n) => n.midi), [60, 64, 67], "time order");
assert.ok(Math.abs(notes[0].start - 0.5) < 1e-9 && Math.abs(notes[0].duration - 0.5) < 1e-9);
assert.ok(Math.abs(notes[2].duration - 0.5) < 1e-9, "held note ended at finish");
rec.noteOff(99, 13); // releasing a note that was never pressed is ignored

// Quantize to 1/16 at 120 BPM (0.125 s steps).
const q = quantizeNotes([{ midi: 60, start: 0.13, duration: 0.2, velocity: 1 }, { midi: 62, start: 0.49, duration: 0.01, velocity: 1 }], 120);
assert.ok(Math.abs(q[0].start - 0.125) < 1e-9);
assert.ok(Math.abs(q[0].duration - 0.25) < 1e-9);
assert.ok(Math.abs(q[1].start - 0.5) < 1e-9);
assert.ok(Math.abs(q[1].duration - 0.125) < 1e-9, "very short notes become one step");

const piano = findPreset("piano");
assert.ok(Math.abs(notesLength(q, piano) - (0.625 + piano.release + 0.1)) < 1e-9);
assert.equal(findPreset("nope").id, "piano", "unknown preset falls back to piano");
assert.equal(new Set(SYNTH_PRESETS.map((p) => p.id)).size, SYNTH_PRESETS.length);
console.log("Keys checks passed.");
