/** Run with: npx tsx src/lib/lyricVideo.test.ts */
import assert from "node:assert/strict";
import { lineIndexAt, lyricLines, wrapText } from "./lyricVideo.ts";

const lines = lyricLines(`[Verse 1 | soft]
Cold glass holds the silver light
(choir hums)

Quiet mercy through the night
[Chorus]
Frost gives way`);
assert.deepEqual(lines, ["Cold glass holds the silver light", "Quiet mercy through the night", "Frost gives way"], "tags and notes removed");
assert.deepEqual(lyricLines(""), []);
assert.deepEqual(lyricLines("(Instrumental)"), [], "instrumental marker hidden");

assert.equal(lineIndexAt(3, 0, 100), -1, "nothing during the intro");
assert.equal(lineIndexAt(3, 99, 100), -1, "nothing during the outro");
assert.equal(lineIndexAt(3, 10, 100), 0, "first line after the intro");
assert.equal(lineIndexAt(3, 93.9, 100), 2, "last line before the outro");
assert.equal(lineIndexAt(0, 50, 100), -1, "no lyrics, no line");
let prev = -1;
for (let t = 0; t < 100; t += 0.5) {
  const i = lineIndexAt(10, t, 100);
  if (i >= 0) {
    assert.ok(i >= prev, "lines never go backwards");
    prev = i;
  }
}
assert.equal(prev, 9, "every line gets shown");

const measure = (s: string) => s.length * 10;
assert.deepEqual(wrapText(measure, "one two three four", 100), ["one two", "three four"]);
assert.deepEqual(wrapText(measure, "supercalifragilistic", 50), ["supercalifragilistic"], "a long word still shows");
console.log("Lyric video checks passed.");
