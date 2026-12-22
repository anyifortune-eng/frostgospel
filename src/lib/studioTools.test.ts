/** Studio settings, tuner, timing test and saved audio. Run with: npx tsx src/lib/studioTools.test.ts */
import assert from "node:assert/strict";
import { getConcertPitch, setConcertPitch } from "./concertPitch.ts";
import { midiToHz } from "./keyboardSynth.ts";
import { nearestScaleNote, hzToMidi } from "./pitchCorrect.ts";
import { measureDelay, TEST_TONE_HZ, TEST_TONE_SEC } from "./studioRecorder.ts";
import { cleanSettings, DEFAULT_SETTINGS } from "./studioSettings.ts";
import { packAudio, unpackAudio } from "./studioStore.ts";
import { noteLabel, pitchOf, readNote, TUNINGS } from "./tuner.ts";

const sr = 48000;
let seed = 11;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;

// Settings: damaged or old saves are repaired; 0 stays 0.
assert.deepEqual(cleanSettings(null), DEFAULT_SETTINGS);
assert.deepEqual(cleanSettings("rubbish"), DEFAULT_SETTINGS);
const s = cleanSettings({ clickVolume: 0, countInBars: 0, latencyMs: 0, a4: 9999, beatsPerBar: 5, clickSound: "toString", micId: 7 });
assert.equal(s.clickVolume, 0);
assert.equal(s.countInBars, 0);
assert.equal(s.latencyMs, 0);
assert.equal(s.a4, 466);
assert.equal(s.beatsPerBar, 4);
assert.equal(s.clickSound, "beep");
assert.equal(s.micId, "");
assert.deepEqual(cleanSettings(JSON.parse(JSON.stringify({ ...DEFAULT_SETTINGS, latencyMs: 135, beatsPerBar: 3 }))), { ...DEFAULT_SETTINGS, latencyMs: 135, beatsPerBar: 3 });

// Tuner: hears every open string of every instrument, with string-like overtones and room noise.
function pluck(hz: number): Float32Array {
  const out = new Float32Array(8192);
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let h = 1; h <= 8; h++) v += Math.sin((2 * Math.PI * hz * h * i) / sr + h) / h;
    out[i] = 0.2 * v + rand() * 0.01;
  }
  return out;
}
for (const { label, strings } of Object.values(TUNINGS)) {
  for (const midi of strings) {
    for (const off of [-22, 0, 17]) {
      const r = readNote(await pitchOf(pluck(440 * 2 ** ((midi - 69 + off / 100) / 12)), sr));
      assert.equal(r.midi, midi, `${label} ${noteLabel(midi)} recognised (heard ${r.hz.toFixed(1)} Hz)`);
      assert.ok(Math.abs(r.cents - off) <= 3, `${label} ${noteLabel(midi)} ${off} cents read as ${r.cents}`);
    }
  }
}
assert.equal(await pitchOf(new Float32Array(8192), sr), 0, "silence");
assert.equal(await pitchOf(Float32Array.from({ length: 8192 }, () => rand() * 0.3), sr), 0, "noise is not a note");
assert.equal(noteLabel(40), "E2");
assert.equal(noteLabel(69), "A4");
const loose = readNote(150, "guitar");
assert.equal(noteLabel(loose.midi), "D3", "nearest string, not nearest note");

// Concert pitch moves the tuner, the keyboard and Tune voice together.
setConcertPitch(432);
assert.equal(readNote(432).cents, 0);
assert.ok(Math.abs(midiToHz(69) - 432) < 1e-9);
assert.equal(nearestScaleNote(hzToMidi(432), "A", "major"), 69);
setConcertPitch(Number.NaN);
assert.equal(getConcertPitch(), 440);

// Timing test: finds the delay, in noise and with a room echo, and refuses to guess.
const times = [0.4, 1.15, 1.9, 2.65, 3.4, 4.15];
function room(delay: number, level: number, noise: number, echo = 0): Float32Array {
  const out = Float32Array.from({ length: sr * 6 }, () => rand() * noise);
  const add = (at: number, amp: number) => {
    const from = Math.round(at * sr);
    for (let i = 0; i < TEST_TONE_SEC * sr; i++) out[from + i] += amp * Math.sin((2 * Math.PI * TEST_TONE_HZ * i) / sr);
  };
  for (const t of times) {
    add(t + delay, level);
    if (echo) add(t + delay + 0.03, level * echo);
  }
  return out;
}
for (const delay of [0.005, 0.06, 0.18, 0.42]) {
  const found = measureDelay(room(delay, 0.2, 0.05, 0.5), sr, times);
  assert.ok(found !== null && Math.abs(found - delay) < 0.003, `${delay * 1000} ms found (${found})`);
}
assert.equal(measureDelay(room(0, 0, 0.1), sr, times), null, "no tones heard: no guess");
assert.equal(measureDelay(new Float32Array(sr * 6), sr, times), null, "silence");
assert.equal(measureDelay(new Float32Array(10), sr, times), null, "too short");

// Saved audio comes back the same, also when it is louder than normal.
const quiet = Float32Array.from({ length: 1000 }, (_, i) => 0.5 * Math.sin(i / 9));
const loud = quiet.map((v) => v * 3);
for (const [a, b] of [[quiet, quiet], [loud, quiet]]) {
  const [x, y] = unpackAudio(packAudio([a, b], sr));
  for (let i = 0; i < 1000; i++) assert.ok(Math.abs(x[i] - a[i]) < 1e-4 && Math.abs(y[i] - b[i]) < 1e-4);
}
console.log("Studio tools checks passed (settings, tuner, concert pitch, timing test, saved audio).");
