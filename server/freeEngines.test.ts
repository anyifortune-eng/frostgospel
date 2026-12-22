import assert from "node:assert/strict";
import { cleanActions, plainCoverIdea } from "./assistant.ts";
import { renderScoreInWorker } from "./synthRender.ts";
import { limitWait, readWav, songInput, wavToMp3 } from "../src/lib/freeSinger.ts";

async function main() {
  // Hugging Face's own words, seen on 22 Dec 2026
  assert.equal(limitWait("You have exceeded your ZeroGPU quota (180s requested vs. 145s left). Try again in 17:53:09."), "17 hours");
  assert.equal(limitWait("You have exceeded your ZeroGPU quota. Try again in 0:07:09"), "7 minutes");
  assert.equal(limitWait("You have exceeded your ZeroGPU runs limit. Authenticate with a Hugging Face token"), "");
  assert.equal(limitWait("Connection lost"), null);

  assert.equal(songInput({ style: "x".repeat(900), lyrics: "a", seconds: 60, instrumental: false }, "female").style.length, 510);
  assert.ok(songInput({ style: "highlife", lyrics: "a", seconds: 60, instrumental: false }, "choir").style.startsWith("full gospel choir"));
  assert.equal(songInput({ style: "highlife", lyrics: "words", seconds: 60, instrumental: true }, "auto").lyrics, "[Instrumental]");

  const acts = cleanActions(
    [
      { type: "delete_song", songId: "a" },
      { type: "open_page", page: "admin" },
      { type: "open_song", songId: "someone-elses" },
      { type: "play_song", songId: "a" },
      { type: "fill_song", style: "s".repeat(2000), seconds: 9999, singer: "robot" },
    ],
    new Set(["a"])
  );
  assert.deepEqual(acts.map((a) => a.type), ["play_song", "fill_song"], "only safe, known actions on your own songs");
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
  assert.ok(Math.abs((mp3.size * 8) / 192_000 - durationSec) < 0.6, "size gives the length");
  console.log("Free engines and helper checks passed.");
  process.exit(0);
}
void main();
