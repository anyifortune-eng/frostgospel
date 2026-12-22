/** Run with: npx tsx src/lib/harmony.test.ts */
import assert from "node:assert/strict";
import { HARMONY_STYLES, renderPart, stepInScale, type HarmonyPart } from "./harmony.ts";
import { detectPitch, hzToMidi, NOTE_NAMES, TUNE_SCALES } from "./pitchCorrect.ts";

const sr = 44100;
function sing(midiAt: (t: number) => number, sec: number): Float32Array {
  const out = new Float32Array(Math.round(sec * sr));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const f = 440 * 2 ** ((midiAt(i / sr) - 69) / 12);
    phase += (2 * Math.PI * f) / sr;
    let s = 0;
    for (let h = 1; h <= 14 && h * f < 8000; h++) {
      const hz = h * f;
      s += (Math.exp(-(((hz - 600) / 350) ** 2)) + 0.5 * Math.exp(-(((hz - 1500) / 400) ** 2)) + 0.15 / h) * Math.sin(h * phase);
    }
    out[i] = 0.25 * s * Math.min(1, i / 400, (out.length - i) / 400);
  }
  return out;
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, b) => a + b * b, 0) / x.length);

// Steps inside the key.
assert.equal(stepInScale(60, 2, "C", "major"), 64, "C up a third is E");
assert.equal(stepInScale(62, 2, "C", "major"), 65, "D up a third is F (minor third)");
assert.equal(stepInScale(60, -3, "C", "major"), 55, "C down to G");
assert.equal(stepInScale(60, -7, "C", "major"), 48, "octave");
assert.equal(stepInScale(71, 2, "C", "major"), 74, "crosses the octave");
assert.equal(stepInScale(57, 2, "A", "minor"), 60, "A minor third is C");
for (const root of NOTE_NAMES) for (const scale of ["major", "minor"] as const) for (let n = 36; n < 84; n++) {
  const inKey = (m: number) => (TUNE_SCALES[scale].steps as readonly number[]).includes((((m - NOTE_NAMES.indexOf(root)) % 12) + 12) % 12);
  if (!inKey(n)) continue;
  for (const st of [-7, -3, -2, 2, 4]) {
    const t = stepInScale(n, st, root, scale);
    assert.ok(inKey(t) && Math.sign(t - n) === Math.sign(st), `${root} ${scale} ${n} ${st}`);
  }
}

// A slightly off-key melody in G major gives parts on the right notes, for a low and a high singer.
const key = { root: "G", scale: "major" } as const;
const allParts = Object.values(HARMONY_STYLES).flatMap((s) => s.parts as readonly HarmonyPart[]);
for (const tune of [[55, 57, 59, 60, 62, 59], [67, 71, 74, 72, 69, 67]]) {
  const lead = sing((t) => tune[Math.min(5, Math.floor(t / 0.6))] + 0.25, 3.6);
  const track = await detectPitch(lead, sr);
  for (const part of allParts) {
    const voices = await renderPart(lead, track, part, 2, key);
    assert.equal(voices.length, 2);
    for (const v of voices) {
      assert.equal(v.length, lead.length);
      const heard = await detectPitch(v, sr, undefined, { minHz: 45, windowSec: 0.04 });
      for (let i = 0; i < 6; i++) {
        const want = stepInScale(tune[i], part.steps, "G", "major");
        const mid = Array.from(heard.hz).slice(i * 60 + 25, i * 60 + 55).filter(Boolean).map(hzToMidi).sort((a, b) => a - b);
        assert.ok(mid.length > 20, `${part.name} note ${i} is sung`);
        const got = mid[mid.length >> 1];
        assert.ok(Math.abs(got - want) < 0.2, `${part.name} (${part.steps}) note ${i}: wanted ${want}, got ${got.toFixed(2)}`);
      }
      const db = 20 * Math.log10(rms(v) / rms(lead));
      assert.ok(Math.abs(db) < 4, `${part.name} loudness ${db.toFixed(1)} dB from the lead`);
    }
    assert.ok(voices[0].some((x, i) => Math.abs(x - voices[1][i]) > 0.01), "two singers differ");
  }
}

// Breaths are quieter than in the lead.
let seed = 3;
const noise = Float32Array.from({ length: sr }, () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 0.3);
const nTrack = await detectPitch(noise, sr);
const [soft] = await renderPart(noise, nTrack, HARMONY_STYLES.trio.parts[0], 1, key);
assert.ok(rms(soft) < rms(noise) * 0.5, "breaths turned down");
console.log("Harmony checks passed.");
