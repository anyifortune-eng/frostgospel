/** Run with: npx tsx src/lib/soundLibrary.test.ts  (rendering itself is checked in a real browser) */
import assert from "node:assert/strict";
import { SOUNDS, SOUND_CATEGORIES, findSound, hashId, keyRootMidi, searchSounds, seededRandom, soundDurationSec } from "./soundLibrary.ts";

const ids = SOUNDS.map((s) => s.id);
assert.equal(new Set(ids).size, ids.length, "sound ids are unique");
assert.ok(SOUNDS.length >= 40, "at least 40 sounds");
for (const c of SOUND_CATEGORIES) assert.ok(SOUNDS.some((s) => s.category === c), `category ${c} has sounds`);
for (const s of SOUNDS) {
  assert.ok(s.kind === "loop" ? (s.bars ?? 0) > 0 : (s.seconds ?? 0) > 0, `${s.id} has a length`);
  assert.ok(/^#[0-9A-F]{6}$/i.test(s.color), `${s.id} has a color`);
}

const groove = findSound("afro-perc")!;
assert.ok(Math.abs(soundDurationSec(groove, 120) - (2 * 4 * 0.5 + 0.4)) < 1e-9, "2 bars at 120 BPM = 4 s + tail");
assert.ok(soundDurationSec(groove, 80) > soundDurationSec(groove, 140), "slower tempo = longer loop");
assert.equal(soundDurationSec(groove, 0), soundDurationSec(groove, 90), "bad tempo falls back to 90");
assert.equal(soundDurationSec(findSound("snap")!, 120), 0.3, "one-shots keep their own length");

assert.equal(searchSounds("", "All").length, SOUNDS.length);
assert.ok(searchSounds("kick", "All").every((s) => s.name.toLowerCase().includes("kick") || s.tags.includes("kick")));
assert.ok(searchSounds("", "Grooves").every((s) => s.category === "Grooves"));
assert.equal(searchSounds("nothing-like-this", "All").length, 0);

assert.equal(keyRootMidi("C") + 7, keyRootMidi("G"), "G is 7 semitones above C");
const r1 = seededRandom(hashId("x"));
const r2 = seededRandom(hashId("x"));
for (let i = 0; i < 20; i++) assert.equal(r1(), r2(), "same seed, same noise");
const v = seededRandom(1)();
assert.ok(v >= 0 && v < 1);
console.log("Sound library checks passed.");
