/** Run with: npx tsx server/plans.test.ts */
import assert from "node:assert/strict";
import { addMonths, applyPlan, findOrder, freePlan, newOrder, planNow, PLANS, planSafety, songsInOrder, takeOrder, whyNot } from "./plans.ts";
import { joinLibrary, requestContext, splitLibrary } from "./store.ts";
import { GUEST_SONGS, mayUseSpace, protectBrowser, recentProblems, watchProblems } from "./guard.ts";

// No plan may lose money, even when a customer uses every song and the naira is at 1,650 to the dollar.
for (const p of Object.values(PLANS)) {
  const s = planSafety(p);
  assert.ok(s.safe && s.leftNgn > 0, `${p.name} could lose money: ${JSON.stringify(s)}`);
}
assert.equal(planSafety(PLANS.pro_month).arrivesNgn, 4333);
assert.equal(planSafety({ ...PLANS.max_year, priceNgn: 65_000, months: 14 }).safe, false, "the first idea for Max a year would have lost money");
assert.equal(planSafety(PLANS.max_year, 2500).safe, false, "a much weaker naira is noticed");

const t0 = new Date("2027-01-31T10:00:00Z");
assert.equal(addMonths(t0, 1).toISOString(), "2027-02-28T10:00:00.000Z");
assert.equal(addMonths(t0, 13).toISOString(), "2028-02-29T10:00:00.000Z");

// First month: bonus days, but not bonus songs. Second month: no bonus, and time is added after the time left.
const a = applyPlan(freePlan(), PLANS.pro_month, 7, new Date("2027-03-01T00:00:00Z"));
assert.deepEqual([a.plan, a.songsLeft, a.renewsAt, a.refills.length], ["pro", 20, "2027-04-08T00:00:00.000Z", 0]);
const b = applyPlan({ ...a, songsLeft: 3 }, PLANS.pro_month, 7, new Date("2027-04-01T00:00:00Z"));
assert.deepEqual([b.songsLeft, b.renewsAt, b.refills[0].at], [3, "2027-05-08T00:00:00.000Z", "2027-04-08T00:00:00.000Z"]);
assert.equal(planNow(b, new Date("2027-04-09T00:00:00Z")).songsLeft, 20);
assert.equal(planNow(b, new Date("2027-05-09T00:00:00Z")).plan, "free");
assert.equal(planNow(b, new Date("2027-05-09T00:00:00Z")).firstMonthlyUsed, true, "the first-purchase bonus never comes back");

// A year: 13 refills and never more songs than were paid for, even for a person who uses all of them every month.
let y = applyPlan(freePlan(), PLANS.max_year, 0, t0);
let used = 0;
for (let d = 0; d < 420; d++) {
  y = planNow(y, new Date(t0.getTime() + d * 86_400_000));
  used += y.songsLeft;
  y = { ...y, songsLeft: 0 };
}
assert.equal(used, songsInOrder(PLANS.max_year));
assert.equal(y.plan, "free");
assert.match(whyNot(applyPlan(freePlan(), PLANS.max_week, 0), PLANS.pro_week)!, /Your Max plan runs until/);
assert.equal(whyNot(freePlan(), PLANS.pro_week), null);
assert.equal(planNow({ plan: "pro_weekly", renewsAt: new Date(Date.now() + 1e8).toISOString() }).plan, "pro", "old Pro accounts still work");

// Orders count once.
await requestContext.run({ userKey: "u_abcdef", uid: "abcdef", email: "", emailVerified: true, isGuest: false, isOwnerAdmin: false }, async () => {
  const o = await newOrder(PLANS.pro_month, freePlan(), "paystack");
  assert.equal((await findOrder(o.reference))?.amountNgn, 4500);
  assert.deepEqual([takeOrder(o.reference), takeOrder(o.reference), takeOrder("fg_unknown_1")], [true, false, false]);
  assert.equal(await findOrder("../../x"), null);
});

// Big libraries: nothing lost, order kept, and a new song changes only the main record.
const songs = Array.from({ length: 507 }, (_, i) => ({ id: `t${506 - i}` }));
const one = splitLibrary({ tracks: songs, email: "x" });
assert.deepEqual(joinLibrary(one.main, one.parts), { tracks: songs, email: "x" });
assert.ok((one.main.tracks as unknown[]).length < 40 && one.parts.every((p) => p.length === 20));
const two = splitLibrary({ tracks: [{ id: "new" }, ...songs], email: "x" });
assert.deepEqual(two.parts, one.parts);
assert.deepEqual(splitLibrary({ tracks: songs.slice(0, 39) }).parts, []);
assert.deepEqual(splitLibrary({ chats: 1 } as never).main, { chats: 1 });

// Saving space.
const guest = { uid: null, userKey: "g_x", isOwnerAdmin: false };
assert.equal(mayUseSpace(guest, 0, 20, "9.9.9.1"), null);
assert.equal(mayUseSpace(guest, GUEST_SONGS, 20, "9.9.9.1")?.status, 401);
assert.equal(mayUseSpace({ ...guest, userKey: "anon" }, 0, 20, "9.9.9.1")?.status, 401);
let stopped = 0;
for (let i = 0; i < 100; i++) if (mayUseSpace({ ...guest, userKey: `g_${i}` }, 0, 20, "9.9.9.2")?.status === 429) stopped++;
assert.equal(stopped, 70, "new guest names from one address do not help a robot");
assert.equal(mayUseSpace({ uid: "a", userKey: "u_a", isOwnerAdmin: false }, 20, 20, "x")?.code, "LIBRARY_FULL");
assert.equal(mayUseSpace({ uid: "a", userKey: "u_a", isOwnerAdmin: true }, 900, 20, "x"), null);

const sent: Record<string, string> = {};
protectBrowser(true)({} as never, { setHeader: (k: string, v: string) => void (sent[k] = v) } as never, () => {});
assert.equal(sent["X-Content-Type-Options"], "nosniff");
assert.match(sent["Content-Security-Policy"], /frame-ancestors 'self'/);
watchProblems();
console.error("Upload failed", new Error("key sk_abcdefghijklmnopqrstuvwxyz0123456789 for a@b.com"));
assert.equal(recentProblems()[0].text, "Upload failed key (hidden) for (email)");
console.log("Plan, price, storage and limit checks passed.");
process.exit(0);
