// The singer and the band of a song, apart. Our own voice page on Hugging Face does it (code in voice-space/) with the
// visitor's own free time there, about 20 seconds of it. The result stays on this phone, so each song is split only once.
import { ask, fetchAudioBytes, fileUrl } from "./freeSinger.ts";
import { smallUrl } from "./liteAudio.ts";
import { VOICE_PAGE } from "./myVoice.ts";

export const MAX_SPLIT_SEC = 245;
const KEEP = 6;
interface Stems {
  url: string;
  singer: Blob;
  band: Blob;
  at: number;
}

function db<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("frostgospel_choir", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("stems", { keyPath: "url" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("stems", mode);
      const job = work(tx.objectStore("stems"));
      tx.oncomplete = () => {
        resolve(job.result);
        open.result.close();
      };
      tx.onerror = tx.onabort = () => {
        reject(tx.error || job.error);
        open.result.close();
      };
    };
  });
}

export async function getStems(audioUrl: string, onStatus: (text: string) => void): Promise<{ singer: Blob; band: Blob }> {
  const old = (await db("readonly", (s) => s.get(audioUrl)).catch(() => undefined)) as Stems | undefined;
  if (old?.singer.size && old.band.size) return old;
  onStatus("Opening the song");
  const open = async (url: string) => {
    const res = await fetch(url).catch(() => null);
    return res?.ok ? res.blob() : null;
  };
  const song = (await open(audioUrl)) || (await open(smallUrl(audioUrl)));
  if (!song) throw new Error("This song could not be opened. Check your internet and try again.");
  onStatus("Taking the singer out of the band");
  const got = await ask(VOICE_PAGE, "/split", { song }, 240_000, (s) => onStatus(s || "Taking the singer out of the band"), true);
  const [a, b] = Array.isArray(got) ? got.map(fileUrl) : [];
  if (!a || !b) throw new Error("The song could not be split. Please try again.");
  onStatus("Getting the two parts");
  const [singer, band] = (await Promise.all([a, b].map(fetchAudioBytes))).map((d) => new Blob([d], { type: "audio/mpeg" }));
  const now: Stems = { url: audioUrl, singer, band, at: Date.now() };
  // Full phone or private window: it still works now, it only has to be split again next time.
  await db("readwrite", (s) => s.put(now)).catch(() => {});
  void db("readonly", (s) => s.getAll())
    .then(async (all) => {
      for (const o of (all as Stems[]).sort((x, y) => y.at - x.at).slice(KEEP)) await db("readwrite", (s) => s.delete(o.url));
    })
    .catch(() => {});
  return now;
}
