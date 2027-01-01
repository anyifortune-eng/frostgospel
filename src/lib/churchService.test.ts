import assert from "node:assert/strict";
import { addPart, emptyService, movePart, orderText, partSlides, readServices, shortLines } from "./churchService.ts";

let s = emptyService("New Year service");
s = addPart(s, { kind: "song", title: "Na You Run Am", text: "[Verse 1]\nOne\nTwo\n\n[Chorus]\nThree" });
s = addPart(s, { kind: "reading", title: "Psalms 23:1-2", text: "1 The LORD is my shepherd; I shall not want.\n2 He maketh me to lie down in green pastures: he leadeth me beside the still waters." });
s = addPart(s, { kind: "words", title: "Offering", text: "" });
assert.equal(orderText(s), "*New Year service*\n\n1. Song: Na You Run Am\n2. Reading: Psalms 23:1-2\n3. Offering");
const [a, b] = s.parts;
assert.deepEqual(movePart(s, b.id, -1).parts.slice(0, 2).map((p) => p.title), [b.title, a.title]);
assert.equal(movePart(s, a.id, -1), s, "the first part cannot go higher");

const song = partSlides(a);
assert.deepEqual(song.map((x) => x.section), ["", "Verse 1", "Chorus"]);
const reading = partSlides(b);
assert.ok(reading[1].lines[0].startsWith("1 The LORD") && reading[2].lines[0].startsWith("2 He"), "every verse starts a new slide");
assert.ok(reading.every((x) => x.lines.length <= 4 && x.lines.every((l) => l.length <= 40)));
assert.equal(partSlides(s.parts[2]).length, 1, "a part with no words still shows its title");
assert.deepEqual(shortLines("one two three", 7), ["one two", "three"]);

assert.deepEqual(readServices("not json"), []);
assert.deepEqual(readServices('[{"id":"a"},{"id":"b","name":"B","parts":[{"title":"x"},{"title":"y","text":"z","kind":"song","id":"1"}]}]').map((x) => x.parts.length), [1]);
console.log("Church service checks passed.");
