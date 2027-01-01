import assert from "node:assert/strict";
import { smallUrl, wantsSmall } from "./liteAudio.ts";
import { clipStart } from "./songClip.ts";

const full = "https://res.cloudinary.com/khpv8tpy/video/upload/v1798/frostgospel/songs/abc-1.mp3";
assert.equal(smallUrl(full), "https://res.cloudinary.com/khpv8tpy/video/upload/ac_aac,br_80k/v1798/frostgospel/songs/abc-1.m4a");
assert.equal(smallUrl(smallUrl(full)), smallUrl(full), "never made small twice");
assert.equal(smallUrl("/api/tracks/1/audio"), "/api/tracks/1/audio");
assert.ok(wantsSmall("auto", { type: "cellular" }) && wantsSmall("auto", { saveData: true }) && wantsSmall("small", undefined));
assert.ok(!wantsSmall("auto", { type: "wifi", effectiveType: "4g" }) && !wantsSmall("auto", undefined) && !wantsSmall("full", { saveData: true }));

const words = "[Verse 1]\nOne\nTwo\n\n[Chorus]\nThree\nFour";
assert.equal(clipStart(words, [10, 20, 31, 40], 180), 30, "starts at the chorus");
assert.equal(clipStart(words, null, 100), 30);
assert.equal(clipStart(words, [10, 20, 31, 40], 45), 15, "never runs past the end");
assert.equal(clipStart("", null, 20), 0);
console.log("Small sound and clip checks passed.");
