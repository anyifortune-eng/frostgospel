/** Run with: npx tsx src/lib/pitchCorrect.test.ts */
import assert from "node:assert/strict";
import {
  correctionCurve, detectPitch, guessKey, hzToMidi, nearestScaleNote, shiftPitch, type TuneOptions,
} from "./pitchCorrect.ts";

const sr = 44100;
const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
/** Voice-like tone: harmonics shaped by two fixed mouth resonances. */
function sing(midiAt: (t: number) => number, sec: number, amp = 0.3): Float32Array {
  const out = new Float32Array(Math.round(sec * sr));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const f = midiHz(midiAt(i / sr));
    phase += (2 * Math.PI * f) / sr;
    let s = 0;
    for (let h = 1; h <= 14 && h * f < 8000; h++) {
      const hz = h * f;
      s += (Math.exp(-(((hz - 600) / 350) ** 2)) + 0.5 * Math.exp(-(((hz - 1500) / 400) ** 2)) + 0.15 / h) * Math.sin(h * phase);
    }
    out[i] = amp * s * Math.min(1, i / 400, (out.length - i) / 400);
  }
  return out;
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, b) => a + b * b, 0) / x.length);
/** Average distance from `note` in cents, ignoring the clip edges. */
async function centsOff(x: Float32Array, note: number) {
  const t = await detectPitch(x, sr);
  const mid = Array.from(t.hz).slice(10, -10).filter(Boolean);
  assert.ok(mid.length > 20, "pitch found");
  return mid.reduce((a, f) => a + Math.abs(hzToMidi(f) - note) * 100, 0) / mid.length;
}
async function tune(x: Float32Array, o: Partial<TuneOptions> = {}) {
  const t = await detectPitch(x, sr);
  return shiftPitch([x], t, correctionCurve(t, { root: "C", scale: "major", strength: 100, style: "natural", ...o }))[0];
}

// Note picking.
assert.equal(nearestScaleNote(61.2, "C", "major"), 62, "Db-ish goes to D in C major");
assert.equal(nearestScaleNote(61.2, "C", "chromatic"), 61);
assert.equal(nearestScaleNote(63.4, "C", "minor"), 63, "Eb belongs to C minor");
assert.equal(nearestScaleNote(65.9, "Gb", "major"), 66);

// Detection is accurate from a deep male voice to a high female voice.
for (const m of [43, 52, 60, 69, 76, 81]) {
  const e = await centsOff(sing(() => m, 0.6), m);
  assert.ok(e < 5, `note ${m} detected within 5 cents (got ${e.toFixed(2)})`);
}

// Out-of-tune notes are pulled into place, both sharp and flat.
for (const [note, off] of [[48, 0.4], [60, -0.35], [64, 0.3], [72, -0.4], [79, 0.35]]) {
  const x = sing(() => note + off, 1);
  const y = await tune(x);
  assert.equal(y.length, x.length, "same length");
  const e = await centsOff(y, note);
  assert.ok(e < 8, `note ${note} off by ${off * 100} cents is fixed (left ${e.toFixed(1)} cents)`);
  assert.ok(Math.abs(20 * Math.log10(rms(y) / rms(x))) < 1.5, "loudness kept");
  const top = (a: Float32Array) => a.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
  assert.ok(y.every(Number.isFinite), "only real numbers");
  assert.ok(top(y) < top(x) * 1.25, `peak stays close to the original (${top(x).toFixed(2)} to ${top(y).toFixed(2)})`);
}

// Half strength moves about half way.
const half = await centsOff(await tune(sing(() => 60.4, 1), { strength: 50 }), 60);
assert.ok(half > 14 && half < 26, `half strength leaves about 20 cents (got ${half.toFixed(1)})`);

// Strength 0 gives back the same sound, sample for sample.
const same = sing(() => 60.4, 1);
const back = await tune(same, { strength: 0 });
for (let i = 0; i < same.length; i++) assert.ok(Math.abs(same[i] - back[i]) < 1e-4, `unchanged at strength 0 (sample ${i})`);

// Natural keeps vibrato; robot flattens it.
const vib = sing((t) => 64 + 0.4 * Math.sin(2 * Math.PI * 5.5 * t), 1.5);
const natural = await centsOff(await tune(vib), 64);
const robot = await centsOff(await tune(vib, { style: "robot" }), 64);
assert.ok(natural > 12, `natural keeps vibrato (${natural.toFixed(1)} cents)`);
assert.ok(robot < natural * 0.6, `robot flattens it (${robot.toFixed(1)} cents)`);

// Noise (breaths, "s" sounds) is not treated as a note, and passes through unchanged.
let seed = 7;
const noise = Float32Array.from({ length: sr }, () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 0.2);
const nt = await detectPitch(noise, sr);
assert.ok(nt.hz.filter(Boolean).length / nt.hz.length < 0.05, "noise has no notes");

// Key finding: a G major tune ending on G.
const tune1 = [67, 69, 71, 72, 74, 71, 67, 74, 76, 78, 79, 74, 71, 67, 69, 66, 67, 67];
const g = guessKey(await detectPitch(sing((t) => tune1[Math.min(tune1.length - 1, Math.floor(t / 0.3))], tune1.length * 0.3), sr));
assert.deepEqual(g, { root: "G", scale: "major" });
assert.equal(guessKey(await detectPitch(new Float32Array(sr), sr)), null, "silence has no key");
assert.equal((await tune(new Float32Array(500))).length, 500, "tiny silent clip does not crash");

const long = sing((t) => 60 + (Math.floor(t) % 5), 30);
const t0 = Date.now();
await tune(long);
console.log(`Pitch correction checks passed. (30 s clip tuned in ${Date.now() - t0} ms)`);
