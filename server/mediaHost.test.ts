import assert from "node:assert/strict";

async function main() {
  // The real mistake of 22 Dec 2026: the display name was typed in place of the cloud name.
  process.env.CLOUDINARY_CLOUD_NAME = "Frost Gospel Studio App";
  process.env.CLOUDINARY_API_KEY = "123";
  process.env.CLOUDINARY_API_SECRET = "very-private";
  const bad = await import("./mediaHost.ts");
  assert.match(await bad.checkMediaHost(), /CLOUDINARY_CLOUD_NAME/);

  process.env.CLOUDINARY_CLOUD_NAME = "goodname";
  const address = "./mediaHost.ts?good";
  const good = (await import(address)) as typeof bad;
  const real = globalThis.fetch;
  let answer = () => new Response("{}", { status: 200 });
  globalThis.fetch = (async () => answer()) as typeof fetch;
  assert.equal(await good.checkMediaHost(), "");
  answer = () => new Response(JSON.stringify({ error: { message: "Invalid Signature abc" } }), { status: 401 });
  assert.match(await good.checkMediaHost(), /CLOUDINARY_API_KEY/);
  assert.ok(!good.mediaProblem().includes("very-private"), "a key is never shown");
  answer = () => Response.json({ secure_url: "https://res.cloudinary.com/goodname/x.mp3", public_id: "x" });
  await good.uploadMedia({ buffer: Buffer.from("a"), mime: "audio/mpeg", folder: "f", publicId: "x" });
  assert.equal(good.mediaProblem(), "", "a good upload clears the warning");
  globalThis.fetch = real;
  console.log("Song storage checks passed.");
}
void main();
