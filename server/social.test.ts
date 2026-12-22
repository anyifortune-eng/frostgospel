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
import { ListenTracker } from "../src/lib/listenTracker.ts";
import { buildStats, bumpDay, parseDays } from "./stats.ts";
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

  // ---- My stats: only real people, nothing lost ----
  const today = lagosDayOf();
  saveUser("u_star", { tracks: [song("trkS1", "Star One"), song("trkS2", "Star Two"), song("trkS3", "Never Shared")] });
  const starPid = pidOf("u_star");
  assert.equal((await call("", "GET", "/stats")).status, 401, "guests have no stats");
  r = await call("star", "GET", "/stats");
  assert.deepEqual(r.json.songs, [], "no shared songs yet");
  await call("star", "POST", "/publish", { trackId: "trkS1", displayName: "Star" });
  await call("star", "POST", "/publish", { trackId: "trkS2" });

  const crowd = Array.from({ length: 40 }, (_, i) => `fan${i}`);
  const plays = await Promise.all(crowd.map((f) => call(f, "POST", "/tracks/trkS1/play")));
  assert.ok(plays.every((x) => x.json.counted), "40 plays at the same moment all count");
  await Promise.all(crowd.slice(0, 25).map((f) => call(f, "POST", "/tracks/trkS1/like")));
  await Promise.all(crowd.slice(0, 12).map((f) => call(f, "POST", `/profiles/${starPid}/follow`)));
  await call("fan0", "POST", "/tracks/trkS1/like"); // takes the like back
  await call("fan0", "POST", `/profiles/${starPid}/follow`); // stops following
  await call("fan0", "POST", "/tracks/trkS2/play");
  assert.equal((await call("fan0", "POST", "/tracks/trkS1/play")).json.counted, false, "repeat");
  assert.equal((await call("star", "POST", "/tracks/trkS1/play")).json.counted, false, "own play");
  assert.equal((await call("", "POST", "/tracks/trkS1/play")).json.counted, false, "caller with no identity");
  assert.equal((await call("star", "POST", "/tracks/trkS1/like")).status, 400, "own like");
  r = await call("fan1", "POST", "/tracks/trkS1/comments", { text: "Powerful!" });
  await call("star", "POST", "/tracks/trkS1/comments", { text: "Thank you" });

  r = await call("star", "GET", "/stats?days=7");
  assert.deepEqual(r.json.totals, { plays: 41, listeners: 40, likes: 24, comments: 1, followers: 11 });
  assert.deepEqual(r.json.period, { plays: 41, likes: 24, comments: 1, followers: 11 });
  assert.equal(r.json.daily.length, 7);
  assert.equal(r.json.daily[6].day, today);
  assert.deepEqual(r.json.songs.map((x: any) => [x.id, x.plays, x.listeners, x.likes, x.comments]), [["trkS1", 40, 40, 24, 1], ["trkS2", 1, 1, 0, 0]]);
  assert.deepEqual(r.json.recentComments.map((c: any) => [c.text, c.title]), [["Powerful!", "Star One"]]);
  assert.ok(!/u_fan|u_star|listeners":\[/.test(JSON.stringify(r.json)), "no account keys or listener codes sent");
  assert.equal((await call("fan1", "GET", "/stats")).json.totals.plays, 0, "you only see your own");
  await call("star", "POST", "/publish", { trackId: "trkS1", publish: false });
  r = await call("star", "GET", "/stats");
  assert.equal(r.json.totals.plays, 41, "making a song private keeps its history");
  assert.equal(r.json.songs[0].isPublic, false);

  // Days, periods and old data, with fixed dates.
  const fixed = buildStats({
    pid: "me", days: 7, today: "2027-01-20",
    profile: { followers: ["a", "b"], followDays: { a: "2027-01-20" } },
    songs: [{
      track: { id: "x", title: "X", coverUrl: "", isPublic: true },
      social: {
        plays: 30, likes: ["me", "a", "old"], likeDays: { a: "2027-01-13" }, listeners: ["l1"],
        playDays: { "2027-01-20": 5, "2027-01-14": 2, "2027-01-13": 4, "2027-01-06": 9 },
        comments: [{ id: "1", pid: "a", name: "A", text: "hi", at: "2027-01-19T23:30:00Z" }],
      },
    }],
  });
  assert.equal(fixed.from, "2027-01-14");
  assert.deepEqual(fixed.period, { plays: 7, likes: 0, comments: 1, followers: 1 });
  assert.deepEqual(fixed.previous, { plays: 4, likes: 1, comments: 0, followers: 0 });
  assert.equal(fixed.daily[6].comments, 1, "23:30 UTC is already the next day in Lagos");
  assert.equal(fixed.totals.likes, 2, "own like left out");
  assert.equal(fixed.undatedPlays, 10);
  assert.equal(parseDays("999"), 28);
  assert.deepEqual(bumpDay({ "2020-01-01": 3, "2027-01-20": 1 }, "2027-01-20"), { "2027-01-20": 2 });

  // Real listening.
  const listen = (times: number[], dur: number, t = new ListenTracker()) => times.filter((x) => t.update(x, dur)).length;
  const steady = (to: number) => Array.from({ length: to * 4 }, (_, i) => (i + 1) / 4);
  assert.equal(listen(steady(9), 180), 0, "9 seconds is not a play");
  assert.equal(listen(steady(60), 180), 1, "counted once");
  assert.equal(listen([0.2, 60, 60.2, 120, 170], 180), 0, "jumping around is not listening");
  assert.equal(listen(steady(5), 8), 1, "half of a very short song");
  const again = new ListenTracker();
  listen(steady(20), 180, again); again.start();
  assert.equal(listen(steady(20), 180, again), 1, "a second full listen can count again");

  // Official creator Follow + Subscribe checks.
  r = await call("alice", "POST", "/founder/claim", { name: "Fake" });
  assert.equal(r.status, 403, "non-owner cannot claim official creator profile");
  r = await call("admin", "POST", "/founder/claim", { name: "Fortune Anyi", bio: "Founder" });
  assert.equal(r.status, 200);
  const founderPid = r.json.pid;
  assert.equal(founderPid, pidOf("u_admin"));

  r = await call("bob", "POST", `/profiles/${founderPid}/follow`);
  assert.equal(r.json.following, true);
  assert.equal(r.json.followers, 1);

  r = await call("bob", "POST", "/subscribe", { subscribe: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.subscribed, true);
  assert.equal(r.json.subscribers, 1);

  r = await call("", "POST", "/subscribe", { email: "bad-email" });
  assert.equal(r.status, 400, "invalid email rejected");

  r = await call("", "POST", "/subscribe", { email: "fan@example.test" });
  assert.equal(r.status, 200);
  assert.equal(r.json.subscribed, true);
  assert.equal(r.json.subscribers, 2);

  r = await call("", "POST", "/subscribe", { email: "FAN@example.test" });
  assert.equal(r.status, 200);
  assert.equal(r.json.alreadySubscribed, true);
  assert.equal(r.json.subscribers, 2, "duplicate email does not double count");

  r = await call("bob", "GET", "/founder");
  assert.equal(r.status, 200);
  assert.equal(r.json.followers, 1);
  assert.equal(r.json.subscribers, 2);
  assert.equal(r.json.followedByMe, true);
  assert.equal(r.json.subscribedByMe, true);
  assert.ok(!JSON.stringify(r.json).includes("fan@example.test"), "public founder endpoint never leaks subscriber emails");
  assert.ok(!JSON.stringify(r.json).includes("u_admin"), "public founder endpoint never leaks account keys");

  r = await call("", "GET", "/admin/subscribers");
  assert.equal(r.status, 401, "guests cannot read subscribers");
  r = await call("bob", "GET", "/admin/subscribers");
  assert.equal(r.status, 403, "members cannot read subscribers");
  r = await call("admin", "GET", "/admin/subscribers");
  assert.equal(r.status, 200);
  assert.equal(r.json.count, 2);
  assert.ok(r.json.items.some((s: { email: string }) => s.email === "fan@example.test"));

  r = await call("bob", "POST", "/subscribe", { subscribe: false });
  assert.equal(r.json.subscribed, false);
  assert.equal(r.json.subscribers, 1);

  r = await call("bob", "GET", `/profiles/${founderPid}`);
  assert.equal(r.json.isOfficial, true);
  assert.equal(r.json.subscribers, 1);
  assert.equal(r.json.subscribedByMe, false);

  console.log("All community and stats checks passed.");
}

main()
  .then(async () => { await flushWrites(); server.close(); process.exit(0); })
  .catch((e) => { console.error("FAILED:", e); server.close(); process.exit(1); });
