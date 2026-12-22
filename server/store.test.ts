import assert from "node:assert/strict";
import { initStore, proveStorageWorks } from "./store.ts";

let saved: unknown;
const good = { set: async (d: unknown) => { saved = d; }, get: async () => ({ data: () => saved }) };
await proveStorageWorks(good);
await assert.rejects(proveStorageWorks({ ...good, set: async () => { throw new Error("PERMISSION_DENIED"); } }), /PERMISSION_DENIED/);
await assert.rejects(proveStorageWorks({ ...good, get: async () => ({ data: () => undefined }) }), /did not return/);
await assert.rejects(proveStorageWorks({ ...good, set: () => new Promise(() => {}) }, 50), /in time/);

// No key and not on Google Cloud: local files. On Google Cloud but refused: still starts, on local files.
delete process.env.FIREBASE_SERVICE_ACCOUNT;
delete process.env.K_SERVICE;
assert.equal(await initStore(), "local");
process.env.K_SERVICE = "test";
process.env.GOOGLE_APPLICATION_CREDENTIALS = "/nonexistent/key.json";
assert.equal(await initStore(), "local");
console.log("Storage checks passed.");
process.exit(0);
