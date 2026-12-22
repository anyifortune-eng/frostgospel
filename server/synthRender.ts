// The Free (instant) engine is heavy work. On the main thread it stopped the whole site from answering, and
// Render restarted the server in the middle of songs longer than about a minute. So it runs in a worker, one at a time.
import { Worker } from "node:worker_threads";
import type { renderScoreToWav } from "./synthEngine.ts";

type Args = Parameters<typeof renderScoreToWav>;
let queue: Promise<unknown> = Promise.resolve();

export function renderScoreInWorker(score: Args[0], options: NonNullable<Args[1]>): Promise<{ buffer: Buffer; durationSec: number }> {
  const run = () =>
    new Promise<{ buffer: Buffer; durationSec: number }>((resolve, reject) => {
      const worker = new Worker(new URL("./synthWorker.ts", import.meta.url), { workerData: { score, options } });
      const limit = setTimeout(() => {
        void worker.terminate();
        reject(new Error("This song took too long to make. Please try a shorter one."));
      }, 6 * 60_000);
      worker.once("message", (m: { wav: Uint8Array; durationSec: number }) => {
        clearTimeout(limit);
        resolve({ buffer: Buffer.from(m.wav.buffer, m.wav.byteOffset, m.wav.byteLength), durationSec: m.durationSec });
        void worker.terminate();
      });
      worker.once("error", (e) => (clearTimeout(limit), reject(e)));
      worker.once("exit", (code) => (clearTimeout(limit), reject(new Error(`The song engine stopped early (${code}).`))));
    });
  const job = queue.then(run, run);
  queue = job.catch(() => {});
  return job;
}
