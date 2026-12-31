import assert from "node:assert/strict";
import { checkVoice } from "./myVoice.ts";

const rate = 22050;
/** A plain sung tone with a few overtones. */
const tone = (hz: number, sec: number) => Float32Array.from({ length: rate * sec }, (_, i) => [1, 0.5, 0.3, 0.2].reduce((n, v, k) => n + v * Math.sin((2 * Math.PI * hz * (k + 1) * i) / rate), 0) * 0.3);

const man = await checkVoice(tone(130, 10), rate);
assert.deepEqual([man.singer, man.problem], ["male", ""]);
assert.ok(Math.abs(man.hz - 130) <= 3, `heard ${man.hz}`);
assert.equal((await checkVoice(tone(240, 10), rate)).singer, "female");
assert.match((await checkVoice(tone(130, 4), rate)).problem, /only 4 seconds/);
assert.match((await checkVoice(new Float32Array(rate * 12), rate)).problem, /No clear voice/);
console.log("My voice checks passed.");
