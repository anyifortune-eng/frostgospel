import assert from "node:assert/strict";
import { howMade, previewPicture, songHtml } from "./songPage.ts";

const cover = "https://res.cloudinary.com/khpv8tpy/image/upload/v1/frostgospel/covers/a.jpg";
const song = { title: `Joy <script>alert(1)</script> "x"`, by: "Ada & Co", coverUrl: cover, lyrics: "[Chorus]\nNa <b>You</b>", model: "ace-step", ownVoice: true };
const html = songHtml("abc", song);
assert.ok(!html.includes("<script>alert") && !html.includes("<b>You"), "nothing people type can run on the page");
assert.ok(html.includes('og:url" content="https://frostgospel.com/song/abc"') && html.includes("c_fill,w_600,h_600") && html.includes("Made with AI, sung in the maker's own voice"));
assert.equal(previewPicture('https://evil.example/x.jpg" onload="'), "https://frostgospel.com/share.jpg");
assert.equal(previewPicture("/api/covers/a.jpg"), "https://frostgospel.com/share.jpg");
assert.equal(howMade({ model: "frost-synth", ownVoice: false }), "");
const gone = songHtml("", null);
assert.ok(gone.includes("noindex") && gone.includes("not public"));
console.log("Song page checks passed.");
