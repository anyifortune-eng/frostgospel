import assert from "node:assert/strict";
import fs from "node:fs";
import { cleanActions, CONFIRM, partialText, plainCoverIdea } from "./assistant.ts";
import { renderScoreInWorker } from "./synthRender.ts";
import { limitWait, readWav, wavToMp3 } from "../src/lib/freeSinger.ts";
import { BAND_FLOW, planSong } from "../src/lib/singPlan.ts";
import { isMissingPart } from "../src/lib/updated.ts";

async function main() {
  // Hugging Face's own words, seen on 22 Dec 2026
  assert.equal(limitWait("You have exceeded your ZeroGPU quota (180s requested vs. 145s left). Try again in 17:53:09."), "17 hours");
  assert.equal(limitWait("You have exceeded your ZeroGPU quota. Try again in 0:07:09"), "7 minutes");
  assert.equal(limitWait("You have exceeded your ZeroGPU runs limit. Authenticate with a Hugging Face token"), "");
  assert.equal(limitWait("Connection lost"), null);

  // The engine must sing, not read: enough time for every line, plain tags, one breath a line.
  const four = (a: string) => Array.from({ length: 4 }, (_, i) => `${a} the Lord has made me sing ${i}`).join("\n");
  const sheet = `[Verse 1 | Hammond organ enters]\n${four("Now")}\n\n[Chorus | stacked harmonies]\n${four("Oh")}\n\n[Verse 2]\n${four("Then")}\n\n[Chorus]\n${four("Oh")}`;
  const song = { style: "highlife praise, talking drum, 100 BPM, G major", lyrics: sheet, seconds: 90, instrumental: false };
  const auto = planSong({ ...song, auto: true }, "male");
  assert.ok(auto.seconds >= 95 && auto.seconds <= 150, `16 lines need about two minutes, got ${auto.seconds}`);
  assert.deepEqual([auto.bpm, auto.key, auto.language, auto.note], [100, "G Major", "en", ""]);
  assert.ok(auto.words.startsWith("[Verse 1]\n") && auto.words.includes("[Chorus]\n") && !auto.lyrics.includes("|"));
  assert.ok(auto.caption.startsWith("Nigerian male lead singer") && /sung on the beat/.test(auto.caption));
  // The band rules: the engine gets one short cue a part, and what is saved stays clean.
  assert.deepEqual(auto.lyrics.match(/\[.+?\]/g), ["[Intro - gentle groove]", "[Verse 1 - light groove]", "[Chorus - full band]", "[Verse 2 - steady groove]", "[Chorus - full band]", "[Instrumental - same groove]", "[Chorus - full band]"]);
  assert.ok(!/ - |Intro/.test(auto.words) && auto.caption.includes(BAND_FLOW));
  assert.ok(!/bpm|major/i.test(auto.caption) && !/, ,|,,/.test(auto.caption), "speed and key go as numbers only: " + auto.caption);
  const thin = planSong({ ...song, seconds: 60, lyrics: "[Verse 1]\nYou woke me up this morning\nYou put a song in me\n\n[Chorus]\nNa You run am, Jesus\nNa You set me free" }, "male");
  assert.ok(thin.seconds === 60 && thin.words.split("\n").filter((l) => l && !l.startsWith("[")).length >= 8, "few words in a long song are sung again, so there is no empty time");
  // The shape of a real song: the chorus comes back after every verse, after the bridge, and at the end.
  const shape = (words: string) => planSong({ ...song, auto: true, lyrics: words }, "auto").words.match(/\[.+?\]/g)!.join("");
  const part = (tag: string, n = 4) => `[${tag}]\n${Array.from({ length: n }, (_, i) => `${tag} line of praise ${i}`).join("\n")}\n\n`;
  assert.equal(shape(part("Verse 1") + part("Chorus") + part("Verse 2") + part("Bridge")), "[Verse 1][Chorus][Verse 2][Chorus][Bridge][Chorus]");
  assert.equal(shape(part("Verse 1") + part("Chorus") + part("Verse 2") + "[Chorus]\n\n" + part("Bridge") + "[Chorus]\n"), "[Verse 1][Chorus][Verse 2][Chorus][Bridge][Chorus]", "an empty [Chorus] tag sings the chorus again");
  const whole = part("Verse 1") + part("Pre-Chorus", 2) + part("Chorus") + part("Verse 2") + part("Pre-Chorus", 2) + part("Chorus") + part("Bridge") + part("Chorus") + part("Outro", 1);
  assert.equal(shape(whole), "[Verse 1][Pre-Chorus][Chorus][Verse 2][Pre-Chorus][Chorus][Bridge][Chorus][Outro]", "a complete song is left as it is");
  const full = planSong({ ...song, auto: true, lyrics: whole }, "male");
  assert.ok(full.seconds >= 150 && full.seconds <= 225 && !full.note, `a full song is about three minutes, got ${full.seconds}`);
  const few = planSong({ ...song, auto: true, lyrics: part("Verse 1") + part("Chorus") }, "auto");
  assert.ok(few.words.split("\n").filter((l) => l && !l.startsWith("[")).length >= 16, "a short text is sung through more than once");
  assert.deepEqual([planSong({ ...song, style: "slow worship" }, "auto").bpm, planSong({ ...song, style: "highlife" }, "auto").key], [72, "G Major"], "the engine is always told a speed and a key");

  const short = planSong({ ...song, seconds: 35 }, "auto");
  assert.ok(short.seconds === 35 && short.words.includes("[Chorus]") && !short.words.includes("Verse 2") && /of 16 lines/.test(short.note), "a short song sings fewer words instead of rushing");
  assert.ok(planSong({ ...song, style: "x".repeat(900) }, "female").caption.endsWith("polished modern studio sound"), "a long style never cuts off the singing instruction");
  assert.ok(planSong({ ...song, style: "x".repeat(900) }, "female").caption.length <= 510);
  assert.equal(planSong({ ...song, instrumental: true }, "auto").lyrics, "[Instrumental]");
  const long = planSong({ ...song, auto: true, lyrics: "[Verse 1]\nWhen I was walking through the valley of the shadow all alone, You came and held my trembling hand" }, "auto");
  assert.ok(long.lyrics.split("\n").length >= 3, "a long line becomes shorter breaths");
  assert.ok(planSong({ ...song, auto: true, lyrics: "One line here\nTwo line here\n\nSing it again\nSing it\n\nThree line\n\nSing it again\nSing it" }, "auto").words.includes("[Chorus]\nSing it again"), "the part that comes again is the chorus");
  assert.ok(!/tts/i.test(fs.readFileSync("server.ts", "utf8").match(/requestedModel === "frost-synth"[\s\S]{0,9000}/)![0]), "Instant must not use a talking voice");

  assert.ok(isMissingPart(new TypeError("Failed to fetch dynamically imported module: https://frostgospel.com/assets/freeSinger-Clv8L6bG.js")) && !isMissingPart(new Error("The free engine took too long.")));

  const acts = cleanActions(
    [
      { type: "delete_song", songId: "someone-elses" },
      { type: "pay", amount: 5 },
      { type: "move_song", songId: "a", workspaceId: "not-mine" },
      { type: "open_page", page: "admin" },
      { type: "open_song", songId: "someone-elses" },
      { type: "play_song", songId: "a" },
      { type: "fill_song", style: "s".repeat(2000), seconds: 9999, singer: "robot" },
    ],
    new Set(["a"])
  );
  assert.deepEqual(acts.map((a) => a.type), ["play_song", "fill_song"], "only safe, known actions on your own songs");
  assert.ok(CONFIRM.has("delete_song") && CONFIRM.has("share_song"), "big steps wait for a press");
  assert.equal(partialText('{"reply":"I am \\"on it\\" now\\nWrit', "reply"), 'I am "on it" now\nWrit');
  assert.equal(partialText('{"reply":"ends in half a letter \\u00', "reply"), "ends in half a letter ");
  assert.equal(partialText('{"re', "reply"), "");
  const fill = acts[1] as { style: string; seconds: number; singer?: string };
  assert.deepEqual([fill.style.length, fill.seconds, fill.singer], [500, 240, undefined]);
  assert.ok(!/title|album|cover/i.test(plainCoverIdea("My title", "highlife")), "words like 'title' make the picture engine write on the picture");

  // The instant engine must leave the server free to answer while it works.
  const section = (name: string) => ({ name, bars: 8, energy: 0.8, chords: ["Fmaj9", "Dm9", "Bbmaj7", "C9sus4"], hasDrums: true, hasBass: true, hasMelody: true, hasArp: true });
  const score = { title: "t", style: "nigerian-gospel" as const, bpm: 100, key: "F major", sections: ["a", "b", "c", "d"].map(section), melodyPattern: [0, 2, 4, 2], bassRhythm: Array(16).fill(0.7), kickPattern: Array(16).fill(0.5), snarePattern: Array(16).fill(0.3), hatPattern: Array(16).fill(0.4) };
  let longest = 0;
  let last = Date.now();
  const tick = setInterval(() => ((longest = Math.max(longest, Date.now() - last)), (last = Date.now())), 20);
  const songs = await Promise.all([renderScoreInWorker(score, { maxDurationSec: 20 }), renderScoreInWorker(score, { maxDurationSec: 15 })]);
  clearInterval(tick);
  assert.ok(longest < 1000, `the server was stuck for ${longest} ms`);
  assert.ok(songs[0].durationSec > songs[1].durationSec);

  const wav = songs[0].buffer;
  const bytes = wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer;
  assert.equal(readWav(bytes).channels, 2);
  const { mp3, durationSec } = await wavToMp3(bytes);
  assert.ok(Math.abs((mp3.size * 8) / 256_000 - durationSec) < 0.6, "size gives the length");
  console.log("Free engines and helper checks passed.");
  process.exit(0);
}
void main();
