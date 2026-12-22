// Makes the sound of a Free (instant) song away from the main server thread.
import { parentPort, workerData } from "node:worker_threads";
import { renderScoreToWav } from "./synthEngine.ts";

const { score, options } = workerData as { score: Parameters<typeof renderScoreToWav>[0]; options: NonNullable<Parameters<typeof renderScoreToWav>[1]> };
// Buffers arrive as plain byte arrays.
const buf = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength);
const { buffer, durationSec } = renderScoreToWav(score, {
  ...options,
  userVoiceWav: options.userVoiceWav && buf(options.userVoiceWav),
  vocalClips: options.vocalClips?.map((c) => ({ ...c, wavBuffer: buf(c.wavBuffer) })),
});
parentPort!.postMessage({ wav: buffer, durationSec });
