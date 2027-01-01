// Songs kept on this phone, so they play without internet and use no data. Each record holds the sound, the cover and the
// song's details, and belongs to the account that kept it.
import { smallUrl } from "./liteAudio.ts";
import type { Track } from "../types.ts";

interface Kept {
  key: string;
  owner: string;
  track: Track;
  sound: Blob;
  cover: Blob | null;
  at: number;
}
const urls = new Map<string, string>();

function db<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("frostgospel_offline", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("songs", { keyPath: "key" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const base = open.result;
      const tx = base.transaction("songs", mode);
      const job = work(tx.objectStore("songs"));
      tx.oncomplete = () => {
        resolve(job.result);
        base.close();
      };
      tx.onerror = tx.onabort = () => {
        reject(tx.error || job.error);
        base.close();
      };
    };
  });
}
const keyOf = (owner: string, id: string) => `${owner}/${id}`;
const mine = async (owner: string): Promise<Kept[]> => ((await db("readonly", (s) => s.getAll())) as Kept[]).filter((k) => k.owner === owner).sort((a, b) => b.at - a.at);

/** The address of the copy on this phone, or null. */
export const keptUrl = (id: string): string | null => urls.get(id) ?? null;

/** Gets the kept songs ready to play. The covers also come from the phone. */
export async function loadKept(owner: string): Promise<Track[]> {
  const list = await mine(owner);
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  return list.map((k) => {
    urls.set(k.track.id, URL.createObjectURL(k.sound));
    return k.cover ? { ...k.track, coverUrl: URL.createObjectURL(k.cover) } : k.track;
  });
}

const grab = async (url: string): Promise<Blob | null> => {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok || (res.headers.get("content-type") || "").includes("text/html")) return null;
  return res.blob();
};
export async function keepSong(owner: string, track: Track): Promise<void> {
  const sound = (await grab(smallUrl(track.audioUrl))) || (await grab(track.audioUrl));
  if (!sound?.size) throw new Error("This song could not be kept. Check your internet and try again.");
  const cover = track.coverUrl ? await grab(track.coverUrl) : null;
  try {
    await db("readwrite", (s) => s.put({ key: keyOf(owner, track.id), owner, track, sound, cover, at: Date.now() } satisfies Kept));
  } catch {
    throw new Error("There is not enough free space on this phone for the song.");
  }
  urls.set(track.id, URL.createObjectURL(sound));
  // Asks the phone not to clear these songs when space runs low.
  void navigator.storage?.persist?.().catch(() => {});
}
export async function dropSong(owner: string, id: string): Promise<void> {
  await db("readwrite", (s) => s.delete(keyOf(owner, id)));
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(url);
  urls.delete(id);
}
