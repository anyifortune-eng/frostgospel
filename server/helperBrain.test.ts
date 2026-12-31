/** Memory, web look-ups and song ratings. Run with: npm run test:teach */
import assert from "node:assert/strict";
import { HELPER_SCHEMA } from "./assistant.ts";
import { changeNotes, mayKeep, NOTES_MAX } from "./helperMemory.ts";
import { ratingTotals, tasteOf } from "./ratings.ts";
import { lookUp, verseOf } from "./webSearch.ts";

// Memory: adds, skips repeats and secrets, forgets, and stays small.
let r = changeNotes([], ["Leads a choir in Enugu", "leads a choir in Enugu.", "x"], []);
assert.deepEqual(r.added, ["Leads a choir in Enugu"]);
for (const bad of ["My password is sunshine", "Phone 0803 123 4567", "BVN 22212345678", "mail me at a@b.com", "card number is saved"]) assert.equal(mayKeep(bad), false, bad);
assert.ok(mayKeep("Likes 108 BPM highlife in G"));
const id = r.notes[0].id;
r = changeNotes(r.notes, ["Sings tenor"], [id]);
assert.deepEqual([r.removed, r.notes.map((n) => n.text)], [["Leads a choir in Enugu"], ["Sings tenor"]]);
let many = r.notes;
for (let i = 0; i < 60; i++) many = changeNotes(many, [`Fact number ${i}`], []).notes;
assert.equal(many.length, NOTES_MAX);
assert.equal(many.at(-1)!.text, "Fact number 59");

// The search words must be written before the reply.
assert.deepEqual(Object.keys(HELPER_SCHEMA.properties).slice(0, 2), ["look_up", "reply"]);

// Look-ups: verses go to the Bible, other questions to the web, then Wikipedia when the web says no.
assert.equal(verseOf("John 3:16"), "John 3:16");
assert.equal(verseOf("1 John 5:4-5 KJV"), "1 John 5:4-5");
assert.equal(verseOf("who sang at 3:16 today in Lagos"), null);
const real = globalThis.fetch;
const asked: string[] = [];
let webWorks = true;
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  asked.push(new URL(url).hostname);
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.includes("bible-api")) return json({ reference: "John 3:16", text: "For God so loved the world" });
  if (url.includes("tavily")) {
    assert.equal((init!.headers as Record<string, string>)["X-Tavily-Access-Mode"], "keyless");
    return webWorks ? json({ results: [{ title: "<b>A</b>", url: "https://a.example/x", content: "Hello" }, { title: "bad", url: "javascript:alert(1)", content: "" }] }) : json({}, 429);
  }
  return json({ query: { pages: { 1: { index: 2, title: "Second page", extract: "two" }, 2: { index: 1, title: "First page", extract: "one" } } } });
}) as typeof fetch;
delete process.env.TAVILY_API_KEY;
assert.equal((await lookUp("John 3:16"))!.from, "Bible");
assert.deepEqual((await lookUp("amazing grace story"))!.results, [{ title: "A", url: "https://a.example/x", text: "Hello" }]);
webWorks = false;
const w = (await lookUp("highlife history"))!;
assert.deepEqual([w.from, w.results.map((x) => x.title)], ["Wikipedia", ["First page", "Second page"]]);
const before = asked.length;
await lookUp("Highlife history");
assert.equal(asked.length, before, "the same question is not asked twice");
globalThis.fetch = (async () => new Response("", { status: 500 })) as typeof fetch;
assert.equal(await lookUp("nothing works"), null);
globalThis.fetch = real;

// Ratings
const songs = [
  { title: "A", stylePrompt: "highlife", rating: 1 as const, ratingWhy: ["beat" as const], engine: "maker" },
  { title: "B", stylePrompt: "rock", rating: -1 as const, ratingWhy: ["voice" as const], engine: "official" },
  { title: "C", stylePrompt: "soul" },
];
assert.match(tasteOf(songs), /liked: "A" \(highlife\) because of the beat\.\n.*did not like: "B"/);
assert.equal(tasteOf([songs[2]]), "");
assert.deepEqual(ratingTotals(songs).engines, { maker: { up: 1, down: 0 }, official: { up: 0, down: 1 } });
console.log("Helper memory, look-ups and ratings checks passed.");
