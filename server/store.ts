/**
 * Per-user storage for FrostGospel.
 *
 * Every visitor gets their own studio (workspaces, tracks, credits, plan).
 * Studio-wide settings (admin settings, promo codes, custom settings) are
 * stored once and shared.
 *
 * Where data is kept:
 *  - FIREBASE_SERVICE_ACCOUNT set  -> Firestore (permanent, free Spark plan).
 *  - running on Google Cloud (AI Studio publish sets K_SERVICE), no key
 *                                  -> Firestore through the host's own identity,
 *                                     used only after a real write + read works.
 *  - otherwise                     -> JSON files in ./data (fine for testing,
 *                                     but wiped on free hosts when they restart).
 *
 * Reads come from an in-memory cache that is filled before each request
 * (see `ensureLoaded`), so the rest of the server can stay synchronous.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "fs";
import path from "path";
import { firebaseConfigFile } from "./firebaseConfig.ts";

export interface RequestContext {
  /** "u_<firebase uid>" for signed-in users. */
  userKey: string;
  uid: string | null;
  email: string;
  emailVerified: boolean;
  /** True when caller is a guest/anonymous session. */
  isGuest: boolean;
  /** Verified owner/admin account. */
  isOwnerAdmin: boolean;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export function currentContext(): RequestContext {
  return (
    requestContext.getStore() || {
      userKey: "system",
      uid: null,
      email: "",
      emailVerified: false,
      isGuest: false,
      isOwnerAdmin: false,
    }
  );
}

type Json = Record<string, unknown>;

interface Backend {
  name: "firestore" | "local";
  getGlobal(): Promise<Json | null>;
  setGlobal(data: Json): Promise<void>;
  getUser(key: string): Promise<Json | null>;
  setUser(key: string, data: Json): Promise<void>;
  listUsers(): Promise<Array<{ key: string; data: Json }>>;
}

const DATA_DIR = process.env.FROSTGOSPEL_DATA_DIR?.trim() || path.resolve(process.cwd(), "data");
const USERS_DIR = path.join(DATA_DIR, "users");
const GLOBAL_FILE = path.join(DATA_DIR, "global.json");
const SAFE_KEY_RE = /^[a-zA-Z0-9_-]{1,140}$/;

function writeJsonAtomic(file: string, data: Json) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmp, file);
}

function readJson(file: string): Json | null {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf-8")) as Json;
  } catch {
    return null;
  }
}

const localBackend: Backend = {
  name: "local",
  async getGlobal() {
    return readJson(GLOBAL_FILE);
  },
  async setGlobal(data) {
    writeJsonAtomic(GLOBAL_FILE, data);
  },
  async getUser(key) {
    if (!SAFE_KEY_RE.test(key)) return null;
    return readJson(path.join(USERS_DIR, `${key}.json`));
  },
  async setUser(key, data) {
    if (!SAFE_KEY_RE.test(key)) return;
    writeJsonAtomic(path.join(USERS_DIR, `${key}.json`), data);
  },
  async listUsers() {
    if (!fs.existsSync(USERS_DIR)) return [];
    return fs
      .readdirSync(USERS_DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => ({ key: f.slice(0, -5), data: readJson(path.join(USERS_DIR, f)) || {} }));
  },
};

/** Writes a value and reads it back (8 s limit), so we never claim storage that does not work. */
export async function proveStorageWorks(
  ref: { set(data: Json): Promise<unknown>; get(): Promise<{ data(): unknown }> },
  limitMs = 8000
): Promise<void> {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Firestore did not answer in time")), limitMs);
  });
  const check = async () => {
    await ref.set({ stamp });
    const back = (await ref.get()).data() as Json | undefined;
    if (!back) throw new Error("Firestore did not return what was written");
  };
  try {
    await Promise.race([check(), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One Firestore record can hold 1 MB. A library grows past that after a few hundred songs, so older songs live in
 * records of their own, 20 each, counted from the OLDEST song: adding a new song then changes only the main record.
 */
export const SONGS_PER_PART = 20;
export function splitLibrary(data: Json): { main: Json; parts: unknown[][] } {
  const songs = Array.isArray(data.tracks) ? (data.tracks as unknown[]) : [];
  const count = Math.max(0, Math.floor(songs.length / SONGS_PER_PART) - 1);
  const main: Json = { ...data };
  delete main.trackParts;
  if (!count) return { main, parts: [] };
  const oldest = [...songs].reverse();
  const parts = Array.from({ length: count }, (_, i) => oldest.slice(i * SONGS_PER_PART, (i + 1) * SONGS_PER_PART).reverse());
  return { main: { ...main, tracks: songs.slice(0, songs.length - count * SONGS_PER_PART), trackParts: count }, parts };
}
export function joinLibrary(main: Json, parts: unknown[][]): Json {
  const out: Json = { ...main };
  delete out.trackParts;
  if (parts.length) out.tracks = [...((main.tracks as unknown[]) || []), ...[...parts].reverse().flat()];
  return out;
}

async function createFirestoreBackend(): Promise<Backend | null> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  // AI Studio's Starter Tier does not let owners create key files, but a published
  // app runs on Cloud Run, which has its own Google identity (no secret needed).
  if (!raw && !process.env.K_SERVICE) return null;
  try {
    const serviceAccount = raw
      ? JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf-8"))
      : null;
    const { initializeApp, cert, applicationDefault, getApps } = await import("firebase-admin/app");
    const { getFirestore } = await import("firebase-admin/firestore");
    const cfg = readJson(path.resolve(process.cwd(), firebaseConfigFile())) || {};
    const app =
      getApps()[0] ||
      initializeApp({
        credential: serviceAccount ? cert(serviceAccount) : applicationDefault(),
        projectId: (serviceAccount?.project_id as string) || (cfg.projectId as string),
      });
    const databaseId =
      process.env.FIRESTORE_DATABASE_ID?.trim() || (cfg.firestoreDatabaseId as string) || "(default)";
    const db = databaseId === "(default)" ? getFirestore(app) : getFirestore(app, databaseId);
    db.settings({ ignoreUndefinedProperties: true });
    const globalRef = db.collection("frostgospel_global").doc("config");
    const users = db.collection("frostgospel_users");
    const older = db.collection("frostgospel_user_songs");
    // What each older record holds now, so an unchanged one is not written again.
    const written = new Map<string, string>();
    if (!raw) await proveStorageWorks(db.collection("frostgospel_global").doc("storage_check"));
    const clean = (d: Json) => JSON.parse(JSON.stringify(d)) as Json;
    return {
      name: "firestore",
      async getGlobal() {
        const snap = await globalRef.get();
        return snap.exists ? (snap.data() as Json) : null;
      },
      async setGlobal(data) {
        await globalRef.set(clean(data));
      },
      async getUser(key) {
        const snap = await users.doc(key).get();
        if (!snap.exists) return null;
        const main = snap.data() as Json;
        const count = Number(main.trackParts) || 0;
        const docs = await Promise.all(Array.from({ length: count }, (_, i) => older.doc(`${key}__${i}`).get()));
        // A missing record must never be read as "no songs": the next save would then delete them for good.
        if (docs.some((d) => !d.exists)) throw new Error("Some older songs could not be opened. Please try again.");
        const parts = docs.map((d) => (d.data() as { songs: unknown[] }).songs);
        parts.forEach((songs, i) => written.set(`${key}__${i}`, JSON.stringify(songs)));
        return joinLibrary(main, parts);
      },
      async setUser(key, data) {
        const { main, parts } = splitLibrary(clean(data));
        const changed = parts.map((songs, i) => ({ id: `${key}__${i}`, songs, text: JSON.stringify(songs) })).filter((p) => written.get(p.id) !== p.text);
        if (!changed.length) return void (await users.doc(key).set(main));
        // All or nothing, so a song is never lost between two records. 100 records stay far under the 10 MB limit of one write.
        const batch = db.batch();
        batch.set(users.doc(key), main);
        for (const p of changed) batch.set(older.doc(p.id), { songs: p.songs });
        await batch.commit();
        for (const p of changed) written.set(p.id, p.text);
      },
      async listUsers() {
        const snap = await users.limit(2000).get();
        return snap.docs.map((d) => ({ key: d.id, data: d.data() as Json }));
      },
    };
  } catch (err) {
    console.error(
      raw
        ? "FIREBASE_SERVICE_ACCOUNT is set but could not be used; falling back to local files:"
        : "Firestore through the host's identity was refused; falling back to local files:",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

let backend: Backend = localBackend;
let globalCache: Json | null = null;
let globalSerialized = "";
const userCache = new Map<string, { data: Json; serialized: string; loadedAt: number }>();
const pending = new Map<string, Promise<unknown>>();
const USER_CACHE_TTL_MS = 10 * 60 * 1000;

export async function initStore(): Promise<string> {
  const fsBackend = await createFirestoreBackend();
  if (fsBackend) backend = fsBackend;
  globalCache = await backend.getGlobal();
  globalSerialized = globalCache ? JSON.stringify(globalCache) : "";
  return backend.name;
}

export function storageBackendName(): string {
  return backend.name;
}

/** Run writes for the same key one after another so they never overlap. */
function chain(key: string, task: () => Promise<void>) {
  const prev = pending.get(key) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(task)
    .catch((err) => console.error(`Saving ${key} failed:`, err instanceof Error ? err.message : err));
  pending.set(key, next);
  void next.finally(() => {
    if (pending.get(key) === next) pending.delete(key);
  });
}

export async function ensureLoaded(userKey: string): Promise<void> {
  const cached = userCache.get(userKey);
  if (cached && Date.now() - cached.loadedAt < USER_CACHE_TTL_MS) return;
  if (cached && pending.has(userKey)) return; // unsaved writes are newer than the store
  const data = await backend.getUser(userKey);
  if (data) {
    userCache.set(userKey, { data, serialized: JSON.stringify(data), loadedAt: Date.now() });
  } else if (!cached) {
    userCache.delete(userKey);
  }
}

export function getCachedGlobal(): Json | null {
  return globalCache;
}

export function getCachedUser(userKey: string): Json | null {
  return userCache.get(userKey)?.data || null;
}

export function saveGlobal(data: Json): void {
  const serialized = JSON.stringify(data);
  if (serialized === globalSerialized) return;
  globalCache = data;
  globalSerialized = serialized;
  chain("__global__", () => backend.setGlobal(data));
}

export function saveUser(userKey: string, data: Json): void {
  const serialized = JSON.stringify(data);
  const prev = userCache.get(userKey);
  if (prev && prev.serialized === serialized) return;
  userCache.set(userKey, { data, serialized, loadedAt: Date.now() });
  chain(userKey, () => backend.setUser(userKey, data));
}

/** Loads another user's data (for admin tools and audio links). */
export async function loadUser(userKey: string): Promise<Json | null> {
  if (!SAFE_KEY_RE.test(userKey)) return null;
  await ensureLoaded(userKey);
  return getCachedUser(userKey);
}

export async function listAllUsers(): Promise<Array<{ key: string; data: Json }>> {
  const stored = await backend.listUsers();
  const map = new Map(stored.map((u) => [u.key, u.data]));
  for (const [key, entry] of userCache) map.set(key, entry.data);
  return [...map.entries()].map(([key, data]) => ({ key, data }));
}

/** Waits for queued writes (used by tests and graceful shutdown). */
export async function flushWrites(): Promise<void> {
  await Promise.all([...pending.values()]);
}
