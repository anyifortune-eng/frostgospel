/**
 * Run with:  npx tsx server/social.test.ts
 * Starts the community routes with two fake signed-in users and walks through
 * publish, like, comment, follow, playlist, unpublish and delete.
 */
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { requestContext, saveUser, flushWrites } from "./store.ts";
import { pidOf, registerSocialRoutes, removeFromFeed } from "./social.ts";
import { challengeForDay, lagosDayOf, CHALLENGE_THEME_COUNT } from "./challenge.ts";

const app = express();
app.use(express.json());
app.use("/api", (req, _res, next) => {
  const who = String(req.headers["x-test-user"] || "");
  const ctx = who
    ? { userKey: `u_${who}`, uid: who, email: `${who}@x.test`, emailVerified: true, isGuest: false, isOwnerAdmin: who === "admin" }
    : { userKey: "anon", uid: null, email: "", emailVerified: false, isGuest: true, isOwnerAdmin: false };
  requestContext.run(ctx, () => next());
});
registerSocialRoutes(app);

const server = app.listen(0);
const base = `http://localhost:${(server.address() as AddressInfo).port}/api/social`;

async function call(user: string, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

const song = (id: string, title: string) => ({
  id, title, prompt: "", stylePrompt: "gospel, choir", excludeStyles: "", lyrics: `[Verse]\n${title} lyrics`,
  instrumental: false, vocalGender: "auto", model: "frost-synth", mimeType: "audio/wav", format: "wav",
  audioFile: `${id}.wav`, audioUrl: `/api/tracks/${id}/audio`, coverUrl: "/api/covers/x.jpg",
  durationSec: 30, fileSizeBytes: 1, interactionId: null, canEdit: false, parentTrackId: null,
  editSummary: null, workspaceId: "default", liked: false, pinned: false, createdAt: new Date().toISOString(),
});

async function main() {
  saveUser("u_alice", { tracks: [song("trkA1", "Rise Up"), song("trkA2", "Still Waters")] });
  saveUser("u_bob", { tracks: [song("trkB1", "Bob Song")] });
  const bobPid = pidOf("u_bob");
  const alicePid = pidOf("u_alice");

  let r = await call("alice", "POST", "/publish", { trackId: "trkA1", displayName: "Alice" });
  assert.equal(r.status, 200); assert.equal(r.json.isPublic, true);
  r = await call("alice", "POST", "/publish", { trackId: "nope1" });
  assert.equal(r.status, 404, "cannot publish a song you do not own");
  r = await call("bob", "POST", "/publish", { trackId: "trkA2" });
  assert.equal(r.status, 404, "cannot publish someone else's song");
  r = await call("alice", "POST", "/publish", { trackId: "trkA1" });
  r = await call("", "GET", "/feed");
  assert.equal(r.json.items.length, 1, "publishing twice does not duplicate");
  assert.equal(r.json.items[0].ownerName, "Alice");
  assert.ok(!JSON.stringify(r.json).includes("u_alice"), "account key never sent to the browser");
  assert.equal(r.json.items[0].audioUrl, "/api/social/audio/trkA1");

  r = await call("bob", "POST", "/tracks/trkA1/like");
  assert.equal(r.json.liked, true); assert.equal(r.json.likeCount, 1);
  r = await call("bob", "POST", "/tracks/trkA1/like");
  assert.equal(r.json.liked, false); assert.equal(r.json.likeCount, 0, "like toggles off");
  await call("bob", "POST", "/tracks/trkA1/like");

  r = await call("bob", "POST", "/tracks/trkA1/comments", { text: "  Bless you!  " });
  assert.equal(r.status, 200); assert.equal(r.json.comment.text, "Bless you!");
  const cid = r.json.comment.id;
  r = await call("bob", "POST", "/tracks/trkA1/comments", { text: "   " });
  assert.equal(r.status, 400, "empty comment rejected");
  r = await call("", "POST", "/tracks/trkA1/comments", { text: "hi" });
  assert.equal(r.status, 401, "guests cannot comment");

  r = await call("", "GET", "/tracks/trkA1");
  assert.equal(r.json.comments.length, 1); assert.match(r.json.lyrics, /Rise Up lyrics/);
  r = await call("carol", "DELETE", `/tracks/trkA1/comments/${cid}`);
  assert.equal(r.status, 403, "strangers cannot delete comments");

  r = await call("bob", "GET", "/feed");
  assert.equal(r.json.items[0].likeCount, 1); assert.equal(r.json.items[0].commentCount, 1);
  assert.equal(r.json.items[0].likedByMe, true);

  r = await call("bob", "POST", `/profiles/${alicePid}/follow`);
  assert.equal(r.json.following, true); assert.equal(r.json.followers, 1);
  r = await call("bob", "POST", `/profiles/${bobPid}/follow`);
  assert.equal(r.status, 400, "cannot follow yourself");
  r = await call("bob", "GET", "/feed?following=1");
  assert.equal(r.json.items.length, 1);
  r = await call("", "GET", `/profiles/${alicePid}`);
  assert.equal(r.json.songCount, 1); assert.equal(r.json.followers, 1); assert.equal(r.json.totalLikes, 1);

  r = await call("bob", "POST", "/playlists", { name: "Sunday" });
  const plid = r.json.playlist.id;
  r = await call("bob", "POST", `/playlists/${plid}/tracks`, { trackId: "trkA1" });
  assert.equal(r.json.playlist.count, 1);
  r = await call("bob", "POST", `/playlists/${plid}/tracks`, { trackId: "trkA2" });
  assert.equal(r.status, 404, "private songs cannot be added to playlists");

  r = await call("bob", "POST", "/tracks/trkA1/play");
  assert.equal(r.json.counted, true);
  r = await call("bob", "POST", "/tracks/trkA1/play");
  assert.equal(r.json.counted, false, "repeat plays within 5 minutes are not counted");

  r = await call("alice", "POST", "/publish", { trackId: "trkA1", publish: false });
  r = await call("", "GET", "/feed");
  assert.equal(r.json.items.length, 0, "unpublished songs leave the feed");
  r = await call("bob", "GET", "/playlists");
  assert.equal(r.json.playlists[0].count, 0, "playlist skips songs that are no longer public");

  await call("alice", "POST", "/publish", { trackId: "trkA1" });
  await removeFromFeed("trkA1", "u_alice");
  r = await call("", "GET", "/feed");
  assert.equal(r.json.items.length, 0, "deleting a song removes it from the feed");

  await call("alice", "POST", "/publish", { trackId: "trkA1" });
  r = await call("bob", "DELETE", "/feed/trkA1");
  assert.equal(r.status, 403);
  r = await call("admin", "DELETE", "/feed/trkA1");
  assert.equal(r.status, 200);

  // ---- Daily challenge ----
  const d1 = challengeForDay("2026-12-21"), d2 = challengeForDay("2026-12-22");
  assert.equal(d1.theme, challengeForDay("2026-12-21").theme, "same theme all day");
  assert.notEqual(d1.theme, d2.theme, "theme changes every day");
  const seen = new Set(Array.from({ length: CHALLENGE_THEME_COUNT }, (_, i) => challengeForDay(`2027-03-${String(i + 1).padStart(2, "0")}`).theme));
  assert.equal(seen.size, CHALLENGE_THEME_COUNT, "every theme comes up once per cycle");
  assert.equal(lagosDayOf(new Date("2026-12-21T23:30:00Z")), "2026-12-22", "challenge day follows Lagos time");

  r = await call("", "GET", "/challenge");
  assert.equal(r.json.entries, 0); assert.equal(r.json.entered, false);
  assert.ok(r.json.theme && r.json.stylePrompt);
  await call("alice", "POST", "/publish", { trackId: "trkA2" }); // public, not in the challenge
  r = await call("bob", "POST", "/publish", { trackId: "trkB1", challenge: true });
  assert.equal(r.status, 200);
  r = await call("bob", "GET", "/challenge");
  assert.equal(r.json.entries, 1); assert.equal(r.json.entered, true);
  r = await call("alice", "GET", "/challenge");
  assert.equal(r.json.entered, false);
  r = await call("", "GET", "/feed?challenge=1");
  assert.equal(r.json.items.length, 1, "challenge board only shows today's entries");
  assert.equal(r.json.items[0].id, "trkB1");
  await call("alice", "POST", "/publish", { trackId: "trkA2", challenge: true });
  await call("bob", "POST", "/tracks/trkA2/like");
  r = await call("", "GET", "/feed?challenge=1");
  assert.equal(r.json.items.length, 2);
  assert.equal(r.json.items[0].id, "trkA2", "challenge board is ranked by likes");
  r = await call("", "GET", "/feed");
  assert.ok(r.json.items.length >= 2, "challenge songs also appear in the normal feed");

  console.log("All community checks passed.");
}

main()
  .then(async () => { await flushWrites(); server.close(); process.exit(0); })
  .catch((e) => { console.error("FAILED:", e); server.close(); process.exit(1); });
