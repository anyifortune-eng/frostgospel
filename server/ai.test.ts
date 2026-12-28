/** Speed rules for short AI jobs. Run with: npx tsx server/ai.test.ts (never calls Google) */
import assert from "node:assert/strict";
import fs from "node:fs";
import type { GoogleGenAI } from "@google/genai";
import { askAi, BACKUP_MODEL, MAIN_MODEL, streamAi } from "./ai.ts";

type Call = { model: string; generation_config?: { thinking_level?: string }; store?: boolean };
const calls: Array<{ params: Call; options: { signal?: AbortSignal; maxRetries?: number } }> = [];
let behave: (model: string) => unknown = () => ({ output_text: "ok" });
const ai = {
  interactions: {
    create: async (params: Call, options: { signal?: AbortSignal; maxRetries?: number }) => {
      calls.push({ params, options });
      const out = behave(params.model);
      if (out instanceof Error) throw out;
      return out;
    },
  },
} as unknown as GoogleGenAI;
const fail = (status: number) => Object.assign(new Error("x"), { statusCode: status });
const ask = async () => {
  calls.length = 0;
  return askAi(ai, { job: "test", thinking: "minimal", timeoutMs: 1234, input: "hi" });
};
const used = () => calls.map((c) => c.params.model);
console.log = ((log) => (...a: unknown[]) => String(a[0]).startsWith("[AI]") || log(...a))(console.log);
console.warn = () => {};

async function main() {
  await ask();
  assert.deepEqual(used(), [MAIN_MODEL]);
  assert.equal(calls[0].params.generation_config?.thinking_level, "minimal", "never left on the slow default");
  assert.ok(calls[0].options.signal && calls[0].options.maxRetries === 0, "time limit, no silent retries");
  assert.equal(calls[0].params.store, false);

  behave = (m) => (m === MAIN_MODEL ? fail(503) : { output_text: "ok" });
  await ask();
  assert.deepEqual(used(), [MAIN_MODEL, BACKUP_MODEL], "backup used at once");
  assert.equal(calls[1].params.generation_config, undefined);

  // The race: a slow main model is joined by the second one, which wins, and the main one is stopped.
  const later = (ms: number, value: unknown) => new Promise((done) => setTimeout(() => done(value), ms));
  behave = (m) => (m === MAIN_MODEL ? later(400, { output_text: "slow" }) : later(20, { output_text: "quick" }));
  calls.length = 0;
  const won = await askAi(ai, { job: "test", thinking: "low", timeoutMs: 2000, headStartMs: 50, input: "hi" });
  assert.equal(won.output_text, "quick", "the first good answer wins");
  assert.ok(calls[0].options.signal!.aborted, "the slow one is stopped");
  behave = () => later(20, { output_text: "ok" });
  calls.length = 0;
  await askAi(ai, { job: "test", thinking: "low", timeoutMs: 2000, headStartMs: 100, input: "hi" });
  assert.deepEqual(used(), [MAIN_MODEL], "a quick main model runs alone, so the free amount is not used twice");

  const words = async function* (list: string[], breakOff = false) {
    for (const text of list) yield { event_type: "step.delta", delta: { type: "text", text } };
    if (breakOff) throw new Error("cut");
  };
  const heard: string[] = [];
  let first = true;
  behave = () => (first ? ((first = false), words(["Ha", "l"], true)) : words(["Hello", " there"]));
  assert.equal(await streamAi(ai, { job: "test", thinking: "low", timeoutMs: 2000, input: "hi" }, (t) => heard.push(t)), "Hello there");
  assert.deepEqual(heard, ["Ha", "Hal", "", "Hello", "Hello there"], "words come as they are written; a broken answer starts again");

  let tries = 0;
  behave = () => (++tries < 3 ? fail(503) : { output_text: "ok" });
  await ask();
  assert.deepEqual(used(), [MAIN_MODEL, BACKUP_MODEL, MAIN_MODEL], "both busy: one more round after a short wait");

  behave = () => fail(403);
  await assert.rejects(ask());
  assert.deepEqual(used(), [MAIN_MODEL], "wrong key: no pointless second try");

  behave = (m) => (m === MAIN_MODEL ? fail(429) : { output_text: "ok" });
  await ask();
  await ask();
  assert.deepEqual(used(), [BACKUP_MODEL], "after 'too many requests' the main model rests");

  const server = fs.readFileSync("server.ts", "utf8");
  assert.ok(!/model: "gemini-(helium|\d[^"]*flash(?!-lite-image)[^"]*)"/.test(server), "text jobs in server.ts must use askAi()");
  assert.equal(server.split("mediaBetaAi.interactions.create(").length - 1, 1, "songs must use createMusic()");
  console.log("AI speed checks passed.");
}
void main();
