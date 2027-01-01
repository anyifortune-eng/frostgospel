/** Run with: npx tsx server/launch.test.ts */
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { launchInfo, paymentsOpen, requirePaymentsOpen, DEFAULT_PAYMENTS_START } from "./launch.ts";
import { requestContext } from "./store.ts";

delete process.env.PAYMENTS_START_DATE;
delete process.env.PAID_SINGER_READY;
assert.equal(paymentsOpen(new Date("2027-06-01T00:00:00Z")), false, "the date alone never opens payments");
assert.equal(launchInfo(new Date("2027-06-01T00:00:00Z")).daysUntilPayments, 0);
process.env.PAID_SINGER_READY = "true";
assert.equal(DEFAULT_PAYMENTS_START, "2027-02-02T00:00:00+01:00");
assert.equal(paymentsOpen(new Date("2027-02-01T22:59:59Z")), false, "closed one second before launch (Lagos midnight)");
assert.equal(paymentsOpen(new Date("2027-02-01T23:00:00Z")), true, "open at Lagos midnight on Feb 2");
assert.equal(paymentsOpen(new Date("2026-12-21T12:00:00Z")), false);
assert.equal(launchInfo(new Date("2027-02-01T11:00:00Z")).daysUntilPayments, 1);
assert.equal(launchInfo(new Date("2026-12-21T12:00:00Z")).daysUntilPayments, 43);
assert.equal(launchInfo(new Date("2027-03-01T00:00:00Z")).daysUntilPayments, 0);

process.env.PAYMENTS_START_DATE = "2027-03-01T00:00:00+01:00";
assert.equal(paymentsOpen(new Date("2027-02-10T00:00:00Z")), false, "env override moves the date");
process.env.PAYMENTS_START_DATE = "garbage";
assert.equal(launchInfo(new Date("2026-12-21T12:00:00Z")).paymentsOpensAt, "2027-02-01T23:00:00.000Z", "bad value falls back to Feb 2");
delete process.env.PAYMENTS_START_DATE;

// the gate on payment routes
const app = express();
app.use((req, _res, next) => {
  const admin = req.headers["x-admin"] === "1";
  requestContext.run({ userKey: "u_a", uid: "a", email: "", emailVerified: true, isGuest: false, isOwnerAdmin: admin }, () => next());
});
app.post("/pay", requirePaymentsOpen, (_req, res) => res.json({ ok: true }));
const server = app.listen(0);
const url = `http://localhost:${(server.address() as AddressInfo).port}/pay`;
(async () => {
  let r = await fetch(url, { method: "POST" });
  assert.equal(r.status, 403);
  assert.equal(((await r.json()) as any).code, "PAYMENTS_NOT_OPEN");
  r = await fetch(url, { method: "POST", headers: { "x-admin": "1" } });
  assert.equal(r.status, 200, "owner admin can still test checkout");
  process.env.PAYMENTS_START_DATE = "2020-01-01T00:00:00Z";
  r = await fetch(url, { method: "POST" });
  assert.equal(r.status, 200, "everyone can pay once the date has passed");
  console.log("Launch-date checks passed.");
  server.close();
  process.exit(0);
})().catch((e) => { console.error("FAILED:", e); server.close(); process.exit(1); });
