// "Sing with my voice": the free singer makes the song, then FrostGospel's own voice page (code in voice-space/, on
// Hugging Face) takes the singer out, sings the same tune in the person's voice and puts it back on the band.
// The recording stays on this device. It is sent only to that page while a song is being made, and deleted there after.
import { ask, fetchAudioBytes, fileUrl } from "./freeSinger.ts";
import { detectPitch } from "./pitchCorrect.ts";

export const VOICE_PAGE = "Fortune-Anyi/frostgospel-my-voice";
export const MIN_VOICE_SEC = 8;
export const MAX_VOICE_SEC = 40;

export interface VoiceCheck {
  /** Which singer the engine should use, so the tune sits where the person can really sing. */
  singer: "male" | "female";
  hz: number;
  seconds: number;
  /** Seconds with a clear voice in them. */
  clear: number;
  /** What to do when the recording cannot be used. Empty when it is good. */
  problem: string;
}

/** Reads the pitch of a recording. A man's voice sits around 90 to 170 Hz, and up to about 200 when he sings. */
export async function checkVoice(mono: Float32Array, rate: number, pause?: () => Promise<void>): Promise<VoiceCheck> {
  const seconds = mono.length / rate;
  const track = await detectPitch(mono.subarray(0, Math.round(rate * 25)), rate, pause);
  const notes = [...track.hz].filter((h) => h > 0).sort((a, b) => a - b);
  const hz = notes.length ? notes[notes.length >> 1] : 0;
  const clear = (notes.length * track.hop) / track.sampleRate;
  const problem =
    seconds < MIN_VOICE_SEC
      ? `That is only ${Math.round(seconds)} seconds. Sing for at least ${MIN_VOICE_SEC} seconds, 20 is best.`
      : clear < 2.5
        ? "No clear voice was heard. Sing alone in a quiet place, with no music playing, close to the phone."
        : "";
  return { singer: hz && hz < 185 ? "male" : "female", hz: Math.round(hz), seconds, clear, problem };
}

export async function checkVoiceFile(file: Blob): Promise<VoiceCheck> {
  const ctx = new AudioContext();
  try {
    const sound = await ctx.decodeAudioData(await file.arrayBuffer());
    return await checkVoice(sound.getChannelData(0), sound.sampleRate, () => new Promise((go) => setTimeout(go)));
  } finally {
    void ctx.close().catch(() => {});
  }
}

/** Gives back the same song sung with the voice in the recording. */
export async function singWithMyVoice(song: Blob, voice: Blob, onStatus: (text: string) => void): Promise<Blob> {
  const url = fileUrl(await ask(VOICE_PAGE, "/use_my_voice", { song, voice }, 240_000, onStatus));
  if (!url) throw new Error("The voice page sent no sound.");
  const data = await fetchAudioBytes(url);
  if (data.byteLength < 1024) throw new Error("The voice page sent an empty sound.");
  return new Blob([data], { type: "audio/mpeg" });
}

// The voice is remembered on this device only, so the next song needs no new recording.
const KEY = "mine";
function onDevice<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("frostgospel_voice", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("voice");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const job = work(db.transaction("voice", mode).objectStore("voice"));
      job.onsuccess = () => {
        resolve(job.result);
        db.close();
      };
      job.onerror = () => {
        reject(job.error);
        db.close();
      };
    };
  });
}
export const keepMyVoice = async (file: File) => void (await onDevice("readwrite", (s) => s.put(file, KEY)));
export const forgetMyVoice = async () => void (await onDevice("readwrite", (s) => s.delete(KEY)));
export const loadMyVoice = async (): Promise<File | null> => ((await onDevice("readonly", (s) => s.get(KEY))) as File | undefined) ?? null;
