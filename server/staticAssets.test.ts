/** Run with: npx tsx server/staticAssets.test.ts */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import type { AddressInfo } from "node:net";
import { serveBuiltSite } from "./staticAssets.ts";

const dist = fs.mkdtempSync(path.join(os.tmpdir(), "fg-dist-"));
fs.mkdirSync(path.join(dist, "assets"));
const js = "console.log('frostgospel');\n".repeat(4000);
fs.writeFileSync(path.join(dist, "assets", "index-abc123.js"), js);
fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>home</title>");
fs.writeFileSync(path.join(dist, "sw.js"), "// sw");
fs.writeFileSync(path.join(dist, "pic.png"), Buffer.from([1, 2, 3, 4]));
fs.writeFileSync(path.join(dist, "..secret.txt"), "never served");
const app = express();
serveBuiltSite(app, dist, dist);
const server = app.listen(0);
const base = `http://localhost:${(server.address() as AddressInfo).port}`;
const get = (p: string, enc?: string) =>
  fetch(base + p, { headers: enc ? { "accept-encoding": enc } : { "accept-encoding": "identity" } });

(async () => {
  let r = await get("/assets/index-abc123.js", "br, gzip");
  assert.equal(r.headers.get("content-encoding"), "br", "Brotli when the browser supports it");
  assert.equal(r.headers.get("vary"), "Accept-Encoding");
  assert.equal(r.headers.get("cache-control"), "public, max-age=31536000, immutable", "hashed files are kept a year");
  assert.match(r.headers.get("content-type") || "", /javascript/);
  assert.equal(await r.text(), js, "content survives compression (fetch unpacks it)");

  r = await fetch(base + "/assets/index-abc123.js", { headers: { "accept-encoding": "gzip" } });
  assert.equal(r.headers.get("content-encoding"), "gzip");
  const size = Number(r.headers.get("content-length"));
  assert.ok(size < js.length / 10, `much smaller (${size} vs ${js.length})`);

  r = await get("/assets/index-abc123.js");
  assert.equal(r.headers.get("content-encoding"), null, "plain when the browser asks for nothing");
  assert.equal(await r.text(), js);

  r = await get("/", "gzip");
  assert.equal(r.headers.get("cache-control"), "public, max-age=0, must-revalidate", "the page is always re-checked");
  assert.match(await r.text(), /<title>home<\/title>/);
  r = await get("/sw.js", "gzip");
  assert.equal(r.headers.get("cache-control"), "public, max-age=0, must-revalidate", "service worker is always re-checked");

  r = await get("/some/app/route", "gzip");
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<title>home<\/title>/, "app routes get the page");

  r = await get("/pic.png");
  assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "public, max-age=3600");

  for (const bad of ["/..%2f..%2fetc%2fpasswd", "/%2e%2e/%2e%2e/etc/passwd", "/..secret.txt/../../x"]) {
    r = await get(bad, "gzip");
    assert.ok(!(await r.text()).includes("never served"), `traversal blocked: ${bad}`);
  }
  r = await get("/assets/%E0%A4%A", "gzip");
  assert.ok(r.status < 500, "bad escapes do not crash the server");

  console.log("Static file checks passed.");
  server.close(); fs.rmSync(dist, { recursive: true, force: true }); process.exit(0);
})().catch((e) => { console.error("FAILED:", e); server.close(); process.exit(1); });
