/** Speed rules for short AI jobs. Run with: npx tsx server/ai.test.ts (never calls Google) */
import assert from "node:assert/strict";
import fs from "node:fs";
import type { GoogleGenAI } from "@google/genai";
import { askAi, BACKUP_MODEL, MAIN_MODEL } from "./ai.ts";

type Call = { model: string; generation_config?: { thinking_level?: string }; store?: boolean };
const calls: Array<{ params: Call; options: { timeout?: number; maxRetries?: number } }> = [];
let behave: (model: string) => unknown = () => ({ output_text: "ok" });
const ai = {
  interactions: {
    create: async (params: Call, options: { timeout?: number; maxRetries?: number }) => {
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
  assert.deepEqual(calls[0].options, { timeout: 1234, maxRetries: 0 }, "time limit, no silent retries");
  assert.equal(calls[0].params.store, false);

  behave = (m) => (m === MAIN_MODEL ? fail(503) : { output_text: "ok" });
  await ask();
  assert.deepEqual(used(), [MAIN_MODEL, BACKUP_MODEL], "backup used at once");
  assert.equal(calls[1].params.generation_config, undefined);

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
