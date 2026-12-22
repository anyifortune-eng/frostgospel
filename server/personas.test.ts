/** Run with: npx tsx server/personas.test.ts */
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { requestContext, flushWrites } from "./store.ts";
import { registerPersonaRoutes, PERSONA_LIMIT } from "./personas.ts";
import { buildEditPrompt, EDIT_KINDS, editedTitle } from "./editPrompts.ts";
import { personaToComposerPatch } from "../src/lib/persona.ts";

const app = express();
app.use(express.json());
app.use("/api", (req, _res, next) => {
  const who = String(req.headers["x-test-user"] || "");
  const ctx = who
    ? { userKey: `u_${who}`, uid: who, email: "", emailVerified: true, isGuest: false, isOwnerAdmin: false }
    : { userKey: "anon", uid: null, email: "", emailVerified: false, isGuest: true, isOwnerAdmin: false };
  requestContext.run(ctx, () => next());
});
registerPersonaRoutes(app);
const server = app.listen(0);
const base = `http://localhost:${(server.address() as AddressInfo).port}/api/personas`;
async function call(user: string, method: string, path = "", body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

async function main() {
  let r = await call("", "GET");
  assert.deepEqual(r.json.personas, [], "guests see no personas");
  r = await call("", "POST", "", { name: "X", stylePrompt: "gospel" });
  assert.equal(r.status, 401);

  r = await call("amy", "POST", "", { name: "Sunday Choir", stylePrompt: "Modern gospel, organ", description: "warm alto lead, stacked choir", vocalGender: "choir", excludeStyles: "autotune" });
  assert.equal(r.status, 201);
  const id = r.json.persona.id;
  r = await call("amy", "POST", "", { name: "sunday choir", stylePrompt: "x" });
  assert.equal(r.status, 409, "duplicate names rejected");
  r = await call("amy", "POST", "", { name: "", stylePrompt: "x" });
  assert.equal(r.status, 400);
  r = await call("amy", "POST", "", { name: "Empty" });
  assert.equal(r.status, 400, "needs a style or voice");
  r = await call("amy", "POST", "", { name: "Bad", stylePrompt: "x", vocalGender: "robot" });
  assert.equal(r.json.persona.vocalGender, "auto", "unknown vocal falls back to auto");

  r = await call("ben", "GET");
  assert.equal(r.json.personas.length, 0, "personas are private to each account");
  r = await call("ben", "DELETE", `/${id}`);
  assert.equal(r.status, 404, "cannot delete someone else's persona");
  r = await call("amy", "GET");
  assert.equal(r.json.personas.length, 2);

  for (let i = 0; i < PERSONA_LIMIT; i++) r = await call("amy", "POST", "", { name: `P${i}`, stylePrompt: "x" });
  assert.equal(r.status, 400, "limit enforced");
  r = await call("amy", "DELETE", `/${id}`);
  assert.equal(r.status, 200);

  const patch = personaToComposerPatch({ id: "1", name: "n", description: "warm alto", stylePrompt: "Modern gospel", excludeStyles: "autotune", vocalGender: "choir", createdAt: "" });
  assert.equal(patch.stylePrompt, "Modern gospel, warm alto");
  assert.equal(patch.vocalGender, "choir");

  assert.ok(EDIT_KINDS.includes("cover"));
  const c = buildEditPrompt("cover", "afrobeats, talking drum");
  assert.match(c.prompt, /same melody/);
  assert.match(c.prompt, /afrobeats, talking drum/);
  assert.equal(buildEditPrompt("extend", "bridge", { direction: "prepend" }).summary, "Prepended intro");
  assert.match(buildEditPrompt("inpaint", "x", { startTime: "0:10", endTime: "0:20" }).prompt, /^Between 0:10 and 0:20/);
  // Remaster: 0 is a real choice, each level asks for more change, and the note is optional.
  const levels = [0, 30, 60, 100].map((different) => buildEditPrompt("remaster", "", { different }).prompt);
  assert.equal(new Set(levels).size, 4);
  assert.match(levels[0], /Change nothing musical/);
  assert.match(levels[3], /Everything else may be new/);
  for (const p of levels) assert.ok(/lyrics/.test(p) && !p.includes("Also:"));
  const rem = buildEditPrompt("remaster", "warmer bass", { different: 0 });
  assert.match(rem.prompt, /Also: warmer bass$/);
  assert.equal(rem.summary, "Remaster (0% different)");
  assert.equal(editedTitle("Grace", "cover"), "Grace (Cover)");
  assert.equal(editedTitle("Grace (Cover)", "remaster"), "Grace (Remaster)");
  assert.equal(editedTitle("Grace (Live)", "remaster"), "Grace (Live) (Remaster)");
  assert.equal(editedTitle("Grace (New Lyrics)", "extend"), "Grace (Extended)");
  console.log("All persona, cover and remaster checks passed.");
}
main()
  .then(async () => { await flushWrites(); server.close(); process.exit(0); })
  .catch((e) => { console.error("FAILED:", e); server.close(); process.exit(1); });
