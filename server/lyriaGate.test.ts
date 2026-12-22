import assert from "node:assert/strict";
import fs from "node:fs";
import { initStore } from "./store.ts";
import { isFreePlanRefusal, loadLyriaStatus, LyriaUnavailableError, lyriaIsOff, runLyria } from "./lyriaGate.ts";

async function main() {
  await initStore();
  await loadLyriaStatus();
  const T = Date.UTC(2026, 11, 22, 9);
  const min = 60_000;
  let calls = 0;
  const ok = async () => (calls++, "song");
  const free = async () => {
    calls++;
    throw new Error("429 Rate limit exceeded for model lyria-4 (limit: 0 requests per day on Free Tier).");
  };
  const busy = async () => {
    calls++;
    throw new Error("429 Too many requests, limit: 10 per minute");
  };
  const off = (e: unknown) => e instanceof LyriaUnavailableError && e.reason === "off";
  const full = (e: unknown) => e instanceof LyriaUnavailableError && e.reason === "day-full";

  assert.ok(isFreePlanRefusal(new Error("limit: 0 requests per day")));
  assert.ok(!isFreePlanRefusal(new Error("429 limit: 10 per minute")));

  await assert.rejects(runLyria(busy, false, T), /Too many/, "a busy minute is not 'switched off'");
  assert.equal(lyriaIsOff(), false);

  await assert.rejects(runLyria(free, false, T), off);
  assert.equal(lyriaIsOff(), true);
  calls = 0;
  await assert.rejects(runLyria(ok, false, T + min), off);
  assert.equal(calls, 0, "while off, Google is not called again at once");
  await assert.rejects(runLyria(free, false, T + 11 * min), off);
  assert.equal(calls, 1, "after 10 minutes it looks again");

  assert.equal(await runLyria(ok, true, T + 12 * min), "song", "the owner can always try");
  assert.equal(lyriaIsOff(), false, "one good song switches it back on");

  process.env.LYRIA_DAILY_LIMIT = "3";
  await assert.rejects(runLyria(busy, false, T + 13 * min), /Too many/);
  const many = await Promise.allSettled([1, 2, 3, 4, 5].map(() => runLyria(ok, false, T + 14 * min)));
  assert.equal(many.filter((r) => r.status === "fulfilled").length, 3, "failed songs do not count; five at once give three");
  await assert.rejects(runLyria(ok, false, T + 15 * min), full);
  assert.equal(await runLyria(ok, true, T + 15 * min), "song", "the owner is not limited");
  assert.equal(await runLyria(ok, false, T + 24 * 60 * min), "song", "a new Lagos day starts again");
  process.env.LYRIA_DAILY_LIMIT = "0";
  await assert.rejects(runLyria(ok, false, T + 48 * 60 * min), full, "0 = owner only");

  const server = fs.readFileSync("server.ts", "utf8");
  assert.ok(!/Settings > Secrets and try again/.test(server), "visitors must not be told to change secrets");
  console.log("Lyria on/off checks passed.");
  process.exit(0);
}
void main();
