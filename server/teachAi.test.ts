import assert from "node:assert/strict";
import express from "express";
import multer from "multer";
import { registerTeachRoutes, readForm, soundTypeOf } from "./teachAi.ts";
import { flushWrites, initStore, requestContext } from "./store.ts";

const wav = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVEfmt "), Buffer.alloc(2000)]);
assert.equal(soundTypeOf(wav), "audio/wav");
assert.equal(soundTypeOf(Buffer.from("<html>".repeat(400))), "");
const good = { title: "Our Song", singers: "Grace Choir", writer: "Grace Choir", language: "Yoruba", style: "praise", lyrics: "We thank You Lord, we sing today", own: "true", everyone: "true", train: "true" };
assert.ok("song" in readForm(good));
for (const k of ["own", "everyone", "train", "title", "lyrics", "writer", "singers"]) assert.ok("error" in readForm({ ...good, [k]: "" }), k);

await initStore();
const app = express();
app.use(express.json());
const ctxOf = (who: string) => ({ userKey: who ? `u_${who}` : "anon", uid: who || null, email: `${who}@x.y`, emailVerified: true, isGuest: !who, isOwnerAdmin: who === "boss" });
const keep: express.RequestHandler = (req, _res, next) => requestContext.run(ctxOf(String(req.headers["x-who"] || "")) as never, () => next());
app.use(keep);
let n = 0;
registerTeachRoutes(app, {
  upload: multer({ storage: multer.memoryStorage() }).single("audio"),
  keepContext: keep,
  requireAdmin: async (req, res) => (req.headers["x-who"] === "boss" ? true : (res.status(403).json({ error: "no" }), null)),
  store: async (p) => ({ url: `https://x.test/${p.publicId}`, publicId: p.publicId, resourceType: "video" as const, n: n++ }) as never,
});
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const call = (who: string, path: string, init: RequestInit = {}) => fetch(base + path, { ...init, headers: { "x-who": who, ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}) } });
const form = (over = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ ...good, ...over })) f.append(k, v as string);
  f.append("audio", new Blob([wav]), "a.wav");
  return f;
};
assert.equal((await call("", "/api/teach", { method: "POST", body: form() })).status, 401);
assert.equal((await call("ada", "/api/teach", { method: "POST", body: form({ everyone: "false" }) })).status, 400);
assert.equal(n, 0, "nothing is stored without full permission");
const two = await Promise.all([1, 2].map(() => call("ada", "/api/teach", { method: "POST", body: form() })));
assert.deepEqual(two.map((r) => r.status), [201, 201]);
const mine = (await (await call("ada", "/api/teach/mine")).json()).songs;
assert.equal(mine.length, 2, "two songs sent together are both kept");
assert.equal(mine[0].status, "waiting");
assert.equal((await (await call("ben", "/api/teach/mine")).json()).songs.length, 0);
assert.equal((await call("ben", `/api/teach/${mine[0].id}`, { method: "DELETE" })).status, 404);
assert.equal((await call("ada", "/api/admin/teach")).status, 403);
const approve = (body: object) => call("boss", `/api/admin/teach/${mine[0].id}`, { method: "POST", body: JSON.stringify(body) });
assert.equal((await approve({ status: "approved" })).status, 400, "approval needs the ownership check");
assert.equal((await (await approve({ status: "approved", checked: true })).json()).status, "approved");
const seen = (await (await call("boss", "/api/admin/teach")).json()).songs;
assert.equal(seen[0].permission.text.length, 3);
assert.equal((await call("ada", `/api/teach/${mine[0].id}`, { method: "DELETE" })).status, 200);
assert.equal((await (await call("boss", "/api/admin/teach")).json()).songs.length, 1);
await flushWrites();
server.close();
console.log("Teach our AI: all checks passed");
