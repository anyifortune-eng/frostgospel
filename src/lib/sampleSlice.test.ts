/** Run with: npx tsx src/lib/sampleSlice.test.ts */
import assert from "node:assert/strict";
import { SAMPLE_MAX_SEC, SAMPLE_MIN_SEC, blendChannels, clampSlice, formatTime, sequenceChannels, sliceChannel } from "./sampleSlice.ts";

// clampSlice
assert.deepEqual(clampSlice(10, 20, 120), { start: 10, end: 20 }, "normal slice kept");
assert.deepEqual(clampSlice(10, 11, 120), { start: 10, end: 10 + SAMPLE_MIN_SEC }, "too short grows to the minimum");
assert.deepEqual(clampSlice(0, 500, 600), { start: 0, end: SAMPLE_MAX_SEC }, "too long is cut to the maximum");
assert.deepEqual(clampSlice(-5, 8, 120), { start: 0, end: 8 }, "start never before 0");
const nearEnd = clampSlice(119, 130, 120);
assert.ok(nearEnd.end <= 120 && nearEnd.end - nearEnd.start >= SAMPLE_MIN_SEC, "slice at the end stays inside the song");
assert.deepEqual(clampSlice(0, 2, 2), { start: 0, end: 2 }, "very short songs use the whole song");

assert.equal(formatTime(0), "0:00.0");
assert.equal(formatTime(75.25), "1:15.3");

// sliceChannel: right length, fades at the edges, middle untouched
const sr = 1000;
const ones = new Float32Array(10 * sr).fill(1);
const cut = sliceChannel(ones, sr, 2, 5);
assert.equal(cut.length, 3 * sr);
assert.equal(cut[0], 0, "fades in from silence");
assert.ok(cut[cut.length - 1] < 0.1, "fades out to silence");
assert.equal(cut[1500], 1, "middle untouched");
assert.equal(ones[2 * sr], 1, "original not changed");

// blend: longer length, shorter repeats, never clips
const a = new Float32Array(100).fill(0.9);
const b = new Float32Array(40).fill(0.9);
const bl = blendChannels(a, b);
assert.equal(bl.length, 100);
assert.ok(Math.max(...bl.map(Math.abs)) <= 0.98 + 1e-6, "no clipping");
assert.ok(bl[80] > 0.5, "shorter clip repeats to fill");
assert.equal(blendChannels(new Float32Array(0), new Float32Array(0)).length, 0);

// sequence: lengths add up minus the crossfade, smooth join
const x = new Float32Array(100).fill(1);
const y = new Float32Array(100).fill(-1);
const sq = sequenceChannels(x, y, 20);
assert.equal(sq.length, 180);
assert.equal(sq[0], 1);
assert.equal(sq[179], -1);
assert.ok(Math.abs(sq[90]) < 0.2, "crossfade passes through the middle");
for (let i = 1; i < sq.length; i++) assert.ok(Math.abs(sq[i] - sq[i - 1]) <= 0.11, "no jump at the join");
console.log("Sample and mashup checks passed.");
