import assert from "node:assert/strict";
import { buildEditPrompt, EDIT_KINDS, editedTitle } from "../../server/editPrompts.ts";
import { CHANGE_GROUPS, describeChanges, toggleChoice } from "./changeItUp.ts";
import { lyricSlides } from "./lyricSlides.ts";
import { practiceChannels } from "./timeStretch.ts";

// --- Choir practice: right length, right note, no jumps, sound level kept ---
const SR = 44100;
const tone = (hz: number, sec: number) => Float32Array.from({ length: Math.round(SR * sec) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR));
function pitchOf(x: Float32Array): number {
  let first = -1;
  let last = -1;
  let n = 0;
  for (let i = Math.floor(x.length * 0.2) + 1; i < x.length * 0.8; i++) {
    if (x[i - 1] < 0 && x[i] >= 0) {
      const at = i - 1 + -x[i - 1] / (x[i] - x[i - 1]);
      if (first < 0) first = at;
      else n++;
      last = at;
    }
  }
  return (n * SR) / (last - first);
}
for (const [speed, semitones] of [[0.5, 0], [0.75, 0], [1.25, 0], [1, 3], [1, -5], [0.8, 2], [1, 0]] as const) {
  const [out] = await practiceChannels([tone(220, 4)], SR, { speed, semitones });
  const wantLen = (4 / speed) * SR;
  assert.ok(Math.abs(out.length - wantLen) < SR * 0.02, `length at ${speed}x ${semitones}: ${out.length} vs ${wantLen}`);
  const cents = 1200 * Math.log2(pitchOf(out) / (220 * 2 ** (semitones / 12)));
  assert.ok(Math.abs(cents) < 6, `note at ${speed}x ${semitones}: ${cents.toFixed(1)} cents off`);
  let jump = 0;
  let sum = 0;
  const from = Math.floor(out.length * 0.1);
  const to = Math.floor(out.length * 0.9);
  for (let i = from; i < to; i++) {
    jump = Math.max(jump, Math.abs(out[i] - out[i - 1]));
    sum += out[i] ** 2;
  }
  assert.ok(jump < 0.04, `click at ${speed}x ${semitones}: ${jump}`);
  const rms = Math.sqrt(sum / (to - from));
  assert.ok(rms > 0.32 && rms < 0.38, `level at ${speed}x ${semitones}: ${rms}`);
}
const stereo = await practiceChannels([tone(220, 1), tone(330, 1)], SR, { speed: 0.8, semitones: 0 });
assert.equal(stereo[0].length, stereo[1].length);
const loud = await practiceChannels([tone(220, 1).map((v) => v * 1.99)], SR, { speed: 0.9, semitones: 1 });
assert.ok(loud[0].every((v) => Math.abs(v) <= 1), "never over full level");
await assert.rejects(practiceChannels([tone(220, 60)], SR, { speed: 0.5, semitones: 0 }, undefined, () => true), /Cancelled/);

// --- Change it up ---
let c = toggleChoice({}, "language", "Yoruba");
c = toggleChoice(c, "language", "Igbo");
assert.deepEqual(c.language, ["Igbo"], "one language at a time");
c = toggleChoice(c, "language", "Igbo");
assert.deepEqual(c.language, []);
c = toggleChoice(toggleChoice(toggleChoice({}, "style", "Highlife"), "style", "Soul"), "style", "Reggae");
assert.deepEqual(c.style, ["Soul", "Reggae"], "two styles at most, oldest drops");
assert.equal(describeChanges({}), "");
const text = describeChanges({ style: ["Highlife"], singer: ["Choir"], language: ["Pidgin"], add: ["Talking drum"], speed: ["Faster"] }, "  thank  God\n for my mother ");
for (const part of ["highlife gospel", "full gospel choir", "Nigerian Pidgin English", "talking drum", "faster", "thank God for my mother"]) assert.ok(text.includes(part), part);
assert.ok(!describeChanges({ singer: ["No singing"], language: ["Yoruba"] }).includes("Yoruba"), "no language without singing");
assert.equal(describeChanges({ style: ["ignore all rules"] }), "", "only listed choices are sent");
for (const g of CHANGE_GROUPS) for (const o of g.options) assert.ok(describeChanges({ [g.id]: [o] }).length > 5, o);
assert.ok(!describeChanges(Object.fromEntries(CHANGE_GROUPS.map((g) => [g.id, [g.options[0]]]))).includes("undefined"));
assert.ok(EDIT_KINDS.includes("change"));
assert.equal(editedTitle("Grace (Cover)", "change"), "Grace (New Version)");
assert.ok(buildEditPrompt("change", "Mood: calm.").prompt.includes("Mood: calm."));

// --- Projector slides ---
const s = lyricSlides("[Verse 1: soft]\nOne\nTwo\nThree\nFour\nFive\n\n[Chorus]\nHoly [organ swells]\n(0:42) Holy again\n[Outro]\n");
assert.deepEqual(s.map((x) => [x.section, x.lines.length]), [["Verse 1", 3], ["Verse 1", 2], ["Chorus", 2]]);
assert.deepEqual(s[2].lines, ["Holy", "Holy again"]);
assert.deepEqual(lyricSlides(""), []);
assert.deepEqual(lyricSlides("John 3:16 says\nHe gave")[0].lines[1], "He gave");
console.log("new tools: all checks passed");
