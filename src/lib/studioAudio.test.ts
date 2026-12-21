/** Run with: npx tsx src/lib/studioAudio.test.ts */
import assert from "node:assert/strict";
import { peakNormalize, MASTER_PROFILES } from "./studioAudio.ts";

const a = new Float32Array([0, 0.25, -0.5, 0.1]);
const b = new Float32Array([0.2, -0.1, 0.05, 0]);
const r = peakNormalize([a, b], -1);
assert.ok(Math.abs(r.peakBefore - 0.5) < 1e-6);
const peak = Math.max(...a.map(Math.abs), ...b.map(Math.abs));
assert.ok(Math.abs(peak - Math.pow(10, -1 / 20)) < 1e-5, "peak lands on -1 dBFS");
assert.ok(a[2] < 0 && a[1] > 0, "signs preserved");
assert.ok(Math.abs(b[0] / a[1] - 0.2 / 0.25) < 1e-4, "channel balance preserved");

const silent = new Float32Array(100);
assert.equal(peakNormalize([silent]).gain, 1, "silence is left alone");

const hot = new Float32Array([1, -1]);
peakNormalize([hot], -1);
assert.ok(Math.abs(hot[0]) < 1, "loud audio is brought down below clipping");

assert.ok(MASTER_PROFILES.filter((p) => p.id !== "off").length >= 4);
console.log("Mastering math checks passed.");
