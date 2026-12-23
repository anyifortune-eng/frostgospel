// Runs every test suite with its own empty data folder, so a run never sees
// songs left over from an earlier run. Works on Windows, Mac and Linux.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "frostgospel-test-"));
const result = spawnSync("npm", ["run", "test:all", "--silent"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, FROSTGOSPEL_DATA_DIR: dir },
});
rmSync(dir, { recursive: true, force: true });
process.exit(result.status ?? 1);
