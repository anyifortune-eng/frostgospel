/** The helper's saved chats. Run with: npx tsx server/helperChats.test.ts */
import assert from "node:assert/strict";
import { chatMessages, CHATS_MAX, fit, keepExchange, MESSAGES_MAX, titleOf, type HelperChatRecord } from "./helperChats.ts";
import { initStore } from "./store.ts";

async function main() {
  await initStore();
  const me = "a".repeat(20);
  const other = "b".repeat(20);
  const first = await keepExchange(me, null, "Write a thanksgiving song for my mother who prayed for us every night", "Here it is.");
  assert.ok(first.title.length <= 52 && first.title.startsWith("Write a thanksgiving"));
  const same = await keepExchange(me, first.id, "Make it slower", "Done.");
  assert.equal(same.id, first.id, "the chat goes on");
  assert.deepEqual((await chatMessages(me, first.id)).map((m) => m.text), ["Write a thanksgiving song for my mother who prayed for us every night", "Here it is.", "Make it slower", "Done."]);
  assert.deepEqual(await chatMessages(other, first.id), [], "nobody else can read it");
  assert.notEqual((await keepExchange(other, first.id, "hello", "hi")).id, first.id, "nobody else can write in it");
  await Promise.all([keepExchange(me, first.id, "one", "1"), keepExchange(me, first.id, "two", "2")]);
  assert.equal((await chatMessages(me, first.id)).length, 8, "two quick messages are both kept");
  assert.deepEqual(await chatMessages(me, "../x"), []);

  const chat = (n: number, size = 10): HelperChatRecord => ({ id: String(n), title: "t", at: new Date(n * 1000).toISOString(), messages: Array.from({ length: 200 }, () => ({ from: "person" as const, text: "x".repeat(size) })) });
  const many = fit(Array.from({ length: 60 }, (_, i) => chat(i)));
  assert.deepEqual([many.length, many[0].id, many[0].messages.length], [CHATS_MAX, "59", MESSAGES_MAX]);
  assert.ok(JSON.stringify(fit(Array.from({ length: 30 }, (_, i) => chat(i, 900)))).length < 700_000, "never too big for the database");
  assert.equal(titleOf("  "), "New chat");
  console.log("Helper chat checks passed.");
  process.exit(0);
}
void main();
