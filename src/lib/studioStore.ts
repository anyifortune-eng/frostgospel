/**
 * Keeps Studio audio (voice takes, imports, keyboard parts, edits) on the device with IndexedDB,
 * so nothing is lost when the page refreshes or closes. Nothing is sent to a server.
 */

const DB_NAME = "frostgospel_studio";
const STORE = "audio";

export interface PackedAudio {
  sampleRate: number;
  /** Loudest sample. Used to scale back, so loud audio is never cut off. */
  scale: number;
  channels: Int16Array[];
}

/** 16-bit copy: half the space, and the same quality as a CD. */
export function packAudio(channels: Float32Array[], sampleRate: number): PackedAudio {
  let scale = 1;
  for (const c of channels) for (let i = 0; i < c.length; i++) scale = Math.max(scale, Math.abs(c[i]));
  return {
    sampleRate,
    scale,
    channels: channels.map((c) => {
      const out = new Int16Array(c.length);
      for (let i = 0; i < c.length; i++) out[i] = Math.round((c[i] / scale) * 32767);
      return out;
    }),
  };
}

export function unpackAudio(packed: PackedAudio): Float32Array<ArrayBuffer>[] {
  return packed.channels.map((c) => {
    const out = new Float32Array(c.length);
    for (let i = 0; i < c.length; i++) out[i] = (c[i] / 32767) * packed.scale;
    return out;
  });
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Storage is busy"));
  });
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

/** Saves audio that is not stored yet, then removes audio no track uses any more. */
export async function syncStudioAudio(wanted: Map<string, AudioBuffer>, alsoKeep: string[] = []): Promise<void> {
  const db = await open();
  try {
    const stored = await new Promise<Set<string>>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).getAllKeys();
      req.onsuccess = () => resolve(new Set(req.result as string[]));
      req.onerror = () => reject(req.error);
    });
    for (const [key, buffer] of wanted) {
      if (stored.has(key)) continue;
      const channels: Float32Array[] = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(packAudio(channels, buffer.sampleRate), key);
      await done(tx);
    }
    const unused = [...stored].filter((key) => !wanted.has(key) && !alsoKeep.includes(key));
    if (unused.length) {
      const tx = db.transaction(STORE, "readwrite");
      for (const key of unused) tx.objectStore(STORE).delete(key);
      await done(tx);
    }
  } finally {
    db.close();
  }
}

export async function loadStudioAudio(key: string): Promise<AudioBuffer | null> {
  const db = await open();
  try {
    const packed = await new Promise<PackedAudio | undefined>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as PackedAudio | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!packed?.channels.length || !packed.channels[0].length) return null;
    const channels = unpackAudio(packed);
    const buffer = new AudioBuffer({
      length: channels[0].length,
      numberOfChannels: channels.length,
      sampleRate: packed.sampleRate,
    });
    channels.forEach((data, c) => buffer.copyToChannel(data, c));
    return buffer;
  } finally {
    db.close();
  }
}
