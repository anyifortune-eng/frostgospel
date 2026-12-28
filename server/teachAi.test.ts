import assert from "node:assert/strict";
import express from "express";
import multer from "multer";
import { saysWhoseSong, analyseWav, cleanPhone, registerTeachRoutes, readForm, soundTypeOf, streakOf, whyNotCounted } from "./teachAi.ts";
import { flushWrites, initStore, requestContext } from "./store.ts";

const wav = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVEfmt "), Buffer.alloc(2000)]);
assert.equal(soundTypeOf(wav), "audio/wav");
assert.equal(soundTypeOf(Buffer.from("<html>".repeat(400))), "");
const good = { title: "Our Song", singers: "Grace Choir", writer: "Grace Choir", language: "Yoruba", style: "praise", lyrics: "We thank You Lord, we sing today", own: "true", everyone: "true", train: "true" };
assert.ok("song" in readForm(good));
for (const k of ["own", "everyone", "train", "singers"]) assert.ok("error" in readForm({ ...good, [k]: "" }), k);
// The words, the title and the writer are optional: a hum or a song with no written words is welcome.
const bare = readForm({ ...good, title: "", writer: "", lyrics: "" });
assert.ok("song" in bare && bare.song.title === "Untitled song" && bare.song.writer === "Grace Choir" && bare.song.lyrics === "");
assert.equal("song" in readForm({ ...good, source: "recorded" }) && (readForm({ ...good, source: "recorded" }) as { song: { source: string } }).song.source, "recorded");

/** A tone as a WAV file, to stand in for a recording. */
function makeWav(seconds: number, opts: { freq?: number; amp?: number; silentFirst?: number; rate?: number } = {}): Buffer {
  const rate = opts.rate ?? 8000;
  const n = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + n * 2);
  out.write("RIFF", 0); out.writeUInt32LE(36 + n * 2, 4); out.write("WAVE", 8); out.write("fmt ", 12);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const quiet = i / rate < (opts.silentFirst ?? 0);
    out.writeInt16LE(quiet ? 0 : Math.round(Math.sin((2 * Math.PI * (opts.freq ?? 440) * i) / rate) * 32767 * (opts.amp ?? 0.3)), 44 + i * 2);
  }
  return out;
}
const sung = analyseWav(makeWav(31));
assert.ok(sung && Math.abs(sung.seconds - 31) < 0.1 && sung.loudEnough && sung.voicedShare > 0.9);
assert.equal(whyNotCounted(sung), "");
assert.match(whyNotCounted(analyseWav(makeWav(10))), /shorter than 30 seconds/);
assert.match(whyNotCounted(analyseWav(makeWav(31, { amp: 0 }))), /hardly hear/);
assert.match(whyNotCounted(analyseWav(makeWav(31, { silentFirst: 23 }))), /too much silence/);
assert.match(whyNotCounted(null), /could not be checked/);
assert.equal(analyseWav(Buffer.from("not a wav file at all".repeat(10))), null);

// Days in a row, counted in Lagos days.
assert.deepEqual(streakOf(["2027-01-08", "2027-01-09", "2027-01-10"], "2027-01-10"), { run: 3, todayDone: true, runDays: ["2027-01-08", "2027-01-09", "2027-01-10"] });
assert.equal(streakOf(["2027-01-08", "2027-01-09"], "2027-01-10").run, 2, "yesterday keeps the streak alive until today ends");
assert.equal(streakOf(["2027-01-08", "2027-01-09"], "2027-01-11").run, 0, "a missed day ends it");
assert.equal(streakOf(["2027-01-08", "2027-01-10"], "2027-01-10").run, 1, "a gap restarts it");
assert.equal(streakOf(["2027-01-08", "2027-01-09", "2027-01-10"], "2027-01-10", "2027-01-09").run, 1, "days already paid out do not count again");
assert.equal(streakOf(["2026-12-31", "2027-01-01"], "2027-01-01").run, 2, "across a new year");
assert.equal(cleanPhone("0803 123 4567"), "08031234567");
assert.equal(cleanPhone("+234 803 123 4567"), "08031234567");
assert.equal(cleanPhone("12345"), "");
assert.equal(cleanPhone("08531234567"), "");

await initStore();
const app = express();
app.use(express.json());
const ctxOf = (who: string) => ({ userKey: who ? `u_${who}` : "anon", uid: who || null, email: `${who}@x.y`, emailVerified: true, isGuest: !who, isOwnerAdmin: who === "boss" });
const keep: express.RequestHandler = (req, _res, next) => requestContext.run(ctxOf(String(req.headers["x-who"] || "")) as never, () => next());
app.use(keep);
let n = 0;
let clock = new Date("2027-01-10T10:00:00+01:00");
registerTeachRoutes(app, {
  now: () => clock,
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

// ---- Singing in the app: the daily streak and the reward desk ----
const sing = (who: string, wavBytes: Buffer, over: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ singers: "Me", own: "true", everyone: "true", train: "true", source: "recorded", ...over })) f.append(k, v);
  f.append("audio", new Blob([Uint8Array.from(wavBytes)]), "sing.wav");
  return call(who, "/api/teach", { method: "POST", body: f });
};
const nextDay = () => void (clock = new Date(clock.getTime() + 24 * 3600 * 1000));
const statusOf = async (who: string) => (await (await call(who, "/api/teach/mine")).json()).progress;
const config = (who: string, body: object) => call(who, "/api/admin/teach/rewards/config", { method: "POST", body: JSON.stringify(body) });

// No words, no title: a sung recording still goes in, and counts when it is real singing.
const d1 = await (await sing("ben", makeWav(31, { freq: 300 }))).json();
assert.equal(d1.counted, true);
assert.equal(d1.title, "Untitled song");
assert.equal(d1.progress.streak, 1);
assert.equal(d1.progress.todayDone, true);
const again = await (await sing("ben", makeWav(31, { freq: 310 }))).json();
assert.equal(again.counted, false, "one counted song a day");
assert.match(again.note, /already counted/);
assert.equal(again.progress.streak, 1);
const short = await (await sing("cora", makeWav(12))).json();
assert.equal(short.counted, false);
assert.match(short.note, /shorter than 30 seconds/);
assert.equal(short.progress.streak, 0);
const picked = await (await call("cora", "/api/teach", { method: "POST", body: form({ source: "upload" }) })).json();
assert.equal(picked.counted, false, "a chosen file never counts for the streak");
nextDay();
const sameFile = await (await sing("ben", makeWav(31, { freq: 300 }))).json();
assert.equal(sameFile.counted, false, "the same recording cannot count twice");
assert.match(sameFile.note, /same recording/);
const d2 = await (await sing("ben", makeWav(31, { freq: 320 }))).json();
assert.equal(d2.progress.streak, 2);
assert.equal(d2.progress.claims.length, 0, "no reward while rewards are off");
assert.equal(d2.progress.rewardsOn, false);

// A song taken back stops counting.
assert.equal((await call("ben", `/api/teach/${d2.id}`, { method: "DELETE" })).status, 200);
assert.equal((await statusOf("ben")).streak, 1);
const d2b = await (await sing("ben", makeWav(31, { freq: 330 }))).json();
assert.equal(d2b.progress.streak, 2);

// Only the owner can switch rewards on, with sensible numbers.
assert.equal((await config("ada", { rewardsOn: true, goalDays: 3, amount: 100 })).status, 403);
assert.equal((await config("boss", { rewardsOn: true, goalDays: 1, amount: 100 })).status, 400);
assert.equal((await config("boss", { rewardsOn: true, goalDays: 3, amount: 5 })).status, 400);
assert.equal((await config("boss", { rewardsOn: "yes", goalDays: 3, amount: 100 })).status, 400);
assert.equal((await config("boss", { rewardsOn: true, goalDays: 3, amount: 100 })).status, 200);

// Third day in a row with rewards on: a claim is made and waits for the owner.
nextDay();
const d3 = await (await sing("ben", makeWav(31, { freq: 340 }))).json();
assert.equal(d3.progress.streak, 0, "the streak starts again after a claim");
assert.equal(d3.progress.claims.length, 1);
const claim = d3.progress.claims[0];
assert.equal(claim.status, "earned");
assert.equal(claim.amount, 100);
assert.equal(claim.hasPhone, false);
const secondTry = await (await sing("ben", makeWav(31, { freq: 350 }))).json();
assert.equal(secondTry.progress.claims.length, 1, "one open claim at a time");

// The owner listens, then approves. The person sends a number only after that.
const desk = await (await call("boss", "/api/admin/teach/rewards")).json();
assert.equal(desk.claims.length, 1);
assert.equal(desk.claims[0].songs.length, 3, "the owner can hear all three days");
assert.equal(desk.config.rewardsOn, true);
assert.equal((await call("ben", "/api/admin/teach/rewards")).status, 403);
const phone = (who: string, id: string, body: object) => call(who, `/api/teach/claim/${id}/phone`, { method: "POST", body: JSON.stringify(body) });
assert.equal((await phone("ben", claim.id, { phone: "08031234567", adult: true })).status, 400, "no number before approval");
const decide = (id: string, body: object) => call("boss", `/api/admin/teach/rewards/${id}`, { method: "POST", body: JSON.stringify(body) });
assert.equal((await decide(claim.id, { status: "approved" })).status, 400, "approval needs the listening check");
assert.equal((await decide(claim.id, { status: "paid", checked: true })).status, 400, "cannot pay before approving");
assert.equal((await (await decide(claim.id, { status: "approved", checked: true })).json()).status, "approved");
assert.equal((await phone("cora", claim.id, { phone: "08031234567", adult: true })).status, 404, "only the owner of the reward");
assert.equal((await phone("ben", claim.id, { phone: "12345", adult: true })).status, 400);
assert.equal((await phone("ben", claim.id, { phone: "08031234567" })).status, 400, "must say they are 18 or over");
assert.equal((await decide(claim.id, { status: "paid" })).status, 400, "no number yet");
assert.equal((await (await phone("ben", claim.id, { phone: "0803 123 4567", adult: true })).json()).hasPhone, true);
assert.equal((await (await call("boss", "/api/admin/teach/rewards")).json()).claims[0].phone, "08031234567");
assert.equal((await (await decide(claim.id, { status: "paid" })).json()).status, "paid");
assert.equal((await decide(claim.id, { status: "declined" })).status, 400, "a paid reward cannot be declined");
assert.equal((await decide(claim.id, { status: "approved", checked: true })).status, 400);
assert.equal((await statusOf("ben")).claims[0].status, "paid");

// Someone else using the same number is flagged to the owner.
for (let i = 0; i < 3; i++) {
  if (i) nextDay();
  await sing("dan", makeWav(31, { freq: 400 + i * 10 }));
}
const danClaim = (await statusOf("dan")).claims[0];
assert.equal(danClaim.status, "earned");
assert.equal((await (await decide(danClaim.id, { status: "approved", checked: true })).json()).status, "approved");
await phone("dan", danClaim.id, { phone: "08031234567", adult: true });
const flagged = (await (await call("boss", "/api/admin/teach/rewards")).json()).claims.find((c: { id: string }) => c.id === danClaim.id);
assert.equal(flagged.sameNumberOnOtherAccounts, 1);
assert.equal((await (await decide(danClaim.id, { status: "declined" })).json()).status, "declined");

// The Admin AI approves only after the owner's own words say whose song it is.
for (const ok of ["Approve them, I sang them myself", "they are my own songs", "it's an old hymn", "I'm the one that actually just sang it myself. I actually just sang it"]) assert.ok(saysWhoseSong(ok), ok);
for (const no of ["approve everything", "approve them now", "it is not my own song", "I didn't, it is someone else's song"]) assert.equal(saysWhoseSong(no), false, no);

await flushWrites();
server.close();
console.log("Teach our AI: all checks passed");
