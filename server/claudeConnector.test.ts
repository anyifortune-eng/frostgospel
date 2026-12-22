import assert from "node:assert/strict";
import express from "express";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { registerClaudeConnector } from "./claudeConnector.ts";
import { initStore } from "./store.ts";

async function main() {
  await initStore();
  const app = express();
  app.use(express.json());
  registerClaudeConnector(app, "https://frostgospel.com");
  const http = app.listen(0);
  const base = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)) as Parameters<typeof client.connect>[0]);
  const text = (r: unknown) => (r as { content: Array<{ text: string }> }).content[0].text;
  const call = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args });

  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["frostgospel_guide", "send_song_to_frostgospel", "todays_song_challenge"]);
  assert.ok(tools.every((t) => t.annotations?.title && t.annotations.destructiveHint !== true));

  const lyrics = "[Verse 1]\nYou woke me up this morning\n\n[Chorus]\nNa You run am";
  const sent = text(await call("send_song_to_frostgospel", { title: "Na You Run Am", style: "highlife praise", lyrics, singer: "male", seconds: 120 }));
  const id = sent.match(/\?song=([a-z0-9]{12})\b/)![1];
  const back = (await (await fetch(`${base}/api/shared-song/${id}`)).json()) as Record<string, unknown>;
  assert.equal(back.lyrics, lyrics, "the words arrive exactly, line breaks included");
  assert.equal(back.singer, "male");
  assert.equal((await fetch(`${base}/api/shared-song/zzzzzzzzzzzz`)).status, 404);
  assert.equal((await fetch(`${base}/api/shared-song/..%2Fglobal`)).status, 404);

  assert.equal((await call("send_song_to_frostgospel", { title: "x", style: "praise" })).isError, true, "no words, no song");
  assert.match(text(await call("frostgospel_guide")), /Studio/);
  assert.match(text(await call("frostgospel_guide", { topic: "studio" })), /^## Studio/);
  assert.match(text(await call("todays_song_challenge")), /challenge/);
  assert.equal((await fetch(`${base}/mcp`)).status, 405);
  console.log("Claude connector checks passed.");
  process.exit(0);
}
void main();
