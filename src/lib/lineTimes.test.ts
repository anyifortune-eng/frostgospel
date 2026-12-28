/** Run with: npx tsx src/lib/lineTimes.test.ts */
import assert from "node:assert/strict";
import { faults, putTogether } from "../../server/songwriter.ts";
import { goodTimes, lineNow, lineTimes, litWords, sungLines, tidyTimes, timesFromWords } from "./lineTimes.ts";
import { isNigerian, planSong } from "./singPlan.ts";
import { spectrumAt } from "./lyricVideo.ts";

const words = "[Verse 1]\nI was low inside the valley\nWith no hand to hold me up\n\n[Chorus]\nNa You lift me, na You lift me\nFrom the ground into the light\nNa You lift me, na You lift me\nYou have made my darkness bright";
const lines = sungLines(words);
assert.deepEqual(lines.map((l) => l.section), [true, false, true, false, false, false]);
const say = (text: string, at: number) => text.split(" ").map((w, i) => ({ text: w, start: at + i * 0.4 }));
// The chorus line comes twice and is partly misheard; one line is not heard at all.
const heard = [...say("I was low inside the valley", 10), ...say("with no hand to hold me up", 14.5), ...say("now you lift me now you lift me", 19), ...say("now you lift me now you live", 28), ...say("you have made my darkness bright", 32.5)];
const real = timesFromWords(lines, heard);
assert.deepEqual(real.map((t) => (t === null ? null : Math.round(t))), [10, 15, 19, null, 28, 33].map((t, i) => (i === 1 ? Math.round(14.5) : i === 5 ? Math.round(32.5) : t)));
const times = lineTimes(lines, heard, 45, 108);
assert.ok(goodTimes(times, lines.length));
assert.ok(Math.abs(times[3] - 23.5) < 1.2, `the missing line is placed by the beat, got ${times[3]}`);
assert.equal(lineNow(times, 9), -1);
assert.equal(lineNow(times, 20), 2);
assert.equal(lineNow(times, 44), -1, "nothing is lit long after the last line");
for (const n of [1, 5, 29, 60]) {
  const many = Array.from({ length: n }, (_, i) => ({ section: i % 4 === 0 }));
  const t = tidyTimes(many.map(() => null), many, 185, 108);
  assert.ok(goodTimes(t, n) && t[n - 1] <= 185, `${n} lines fit in the song`);
}
assert.equal(goodTimes([1, 2], 3), false);
assert.equal(goodTimes([3, 2, 4], 3), false);
assert.equal(litWords("Na You lift me", 10, 10, 14), 1);
assert.equal(litWords("Na You lift me", 13.9, 10, 14), 4);

// The songwriter puts every part in its place and notices poor work.
const parts = { title: "T", style: "s", verse1: ["a b c d e f", "b c d e f g", "c d e f g h", "d e f g h i"], preChorus: ["now I hear You call", "and I rise again"], chorus: ["na You lift me up", "na You lift me up high", "na You lift me", "You lift me up"], verse2: ["e f g h i j", "f g h i j k", "g h i j k l", "h i j k l m"], bridge: ["i j k l m n", "j k l m n o", "k l m n o p", "l m n o p q"], outro: ["You lift me up"] };
assert.deepEqual(faults(parts), []);
assert.equal(sungLines(putTogether(parts)).length, 4 + 2 + 4 + 4 + 2 + 4 + 4 + 4 + 1);
assert.match(faults({ ...parts, chorus: ["one line only here"] }).join(), /chorus has 1/);
assert.match(faults({ ...parts, verse1: ["this line is far too long for any person to sing in one single breath today", ...parts.verse1.slice(1)] }).join(), /too long/);

// A Nigerian song asks for a Nigerian singer; other songs do not.
assert.ok(isNigerian("modern highlife praise", "") && isNigerian("soul", "Na You dey lift me\nNa You dey hold me") && !isNigerian("modern gospel soul", "You lift me up again\nI will sing Your praise"));
assert.match(planSong({ style: "highlife praise", lyrics: words, seconds: 90, auto: true, instrumental: false }, "female").caption, /^Nigerian female lead singer, warm Nigerian accent, highlife/);

// A 1500 Hz tone shows up in the right place of the moving bars.
const tone = Float32Array.from({ length: 48000 }, (_, i) => 0.02 * Math.sin((2 * Math.PI * 1500 * i) / 48000));
const bins = spectrumAt(tone, 48000, 0.5, new Float32Array(128));
assert.equal(bins.indexOf(Math.max(...bins)), 8);
console.log("Line times, songwriter and Nigerian voice checks passed.");
