/** Run with: npx tsx src/lib/voiceCleaner.test.ts */
import assert from "node:assert/strict";
import { computeGateGains, estimateNoiseFloor, windowRms } from "./voiceCleaner.ts";

const sr = 8000;
// 1 s noise (quiet), 1 s "singing" (loud tone + noise), 1 s noise.
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
const clip = new Float32Array(sr * 3);
for (let i = 0; i < clip.length; i++) {
  const noise = rand() * 0.01;
  const singing = i >= sr && i < 2 * sr ? 0.5 * Math.sin((2 * Math.PI * 220 * i) / sr) : 0;
  clip[i] = noise + singing;
}

const rms = windowRms(clip, 160);
assert.equal(rms.length, Math.ceil(clip.length / 160));
const floor = estimateNoiseFloor(rms);
assert.ok(floor > 0.003 && floor < 0.012, `noise floor found near 0.0058 (got ${floor})`);

const r = computeGateGains(clip, sr);
assert.equal(r.gains.length, clip.length, "one gain per sample");
const at = (sec: number) => r.gains[Math.floor(sec * sr)];
assert.ok(at(1.5) > 0.98, "gate fully open while singing");
assert.ok(at(0.5) < 0.2, "noise before singing is turned down");
assert.ok(at(2.6) < 0.2, "noise after singing is turned down (after the hold)");
assert.ok(at(2.05) > 0.5, "word endings kept by the hold");
assert.ok(r.gatedShare > 0.5 && r.gatedShare < 0.75, `about two thirds gated (got ${r.gatedShare})`);
for (let i = 1; i < r.gains.length; i++) {
  assert.ok(Math.abs(r.gains[i] - r.gains[i - 1]) < 0.05, "gain changes smoothly (no clicks)");
  if (i > 4000) break;
}
for (const g of r.gains) assert.ok(g >= 0 && g <= 1.0001, "gains stay between 0 and 1");

// Quiet singing must never be gated: whole clip is soft singing.
const soft = new Float32Array(sr * 2);
for (let i = 0; i < soft.length; i++) soft[i] = 0.05 * Math.sin((2 * Math.PI * 330 * i) / sr);
const s = computeGateGains(soft, sr);
assert.ok(s.gains[sr] > 0.98, "steady soft singing stays open");

// Silence does not crash.
const z = computeGateGains(new Float32Array(1000), sr);
assert.equal(z.gains.length, 1000);
console.log("Voice cleaner checks passed.");
