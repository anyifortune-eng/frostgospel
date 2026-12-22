// Decides whether a paid Lyria call may go to Google, and remembers when Google says the key has no paid plan.
// Google's free plan has no Lyria at all (its limit is 0), so retrying never helps until billing is set up.
import { getCachedUser, loadUser, saveUser } from "./store.ts";

const KEY = "s_ai";
/** While Lyria is off, one try every 10 minutes finds out when billing has been set up. */
const RECHECK_MS = 10 * 60_000;

export const LYRIA_OFF_MESSAGE =
  "Lyria, the engine that sings full songs, is not switched on yet. Nothing was made and no credit was used. The Free engine, the Studio and your saved songs still work.";
export const LYRIA_OFF_OWNER_NOTE =
  " (Only you, the owner, see this: Google's free plan does not include Lyria. It needs billing on the Gemini key at aistudio.google.com, about $0.10 a song.)";
export const LYRIA_DAY_FULL_MESSAGE =
  "All of today's Lyria songs have been used. No credit was used. Please come back tomorrow, or use the Free engine now.";

export class LyriaUnavailableError extends Error {
  readonly reason: "off" | "day-full";
  constructor(reason: "off" | "day-full") {
    super(reason === "off" ? LYRIA_OFF_MESSAGE : LYRIA_DAY_FULL_MESSAGE);
    this.name = "LyriaUnavailableError";
    this.reason = reason;
  }
}

/** True when Google refused because the key is on the free plan, not because it is busy. */
export function isFreePlanRefusal(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return /\blimit:\s*0\b/i.test(raw) || (/429|quota|rate limit|resource_exhausted/i.test(raw) && /free[ _-]?tier/i.test(raw));
}

interface AiUsage {
  lyriaOff: boolean;
  checkedAt: number;
  day: string;
  count: number;
}

const clean = (d: Partial<AiUsage> | null): AiUsage => ({
  lyriaOff: d?.lyriaOff === true,
  checkedAt: Number(d?.checkedAt) || 0,
  day: typeof d?.day === "string" ? d.day : "",
  count: Number(d?.count) || 0,
});

const lagosDay = (now: number) => new Date(now + 3_600_000).toISOString().slice(0, 10);
const save = (d: AiUsage) => saveUser(KEY, { ...d });
const read = () => clean(getCachedUser(KEY) as Partial<AiUsage> | null);

/** Songs and song edits a day for everyone except the owner. Keeps the owner's Google bill small. */
export function lyriaDailyLimit(): number {
  const n = Number(process.env.LYRIA_DAILY_LIMIT);
  return process.env.LYRIA_DAILY_LIMIT && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 10;
}

export function lyriaIsOff(): boolean {
  return read().lyriaOff;
}

export async function loadLyriaStatus(): Promise<void> {
  await loadUser(KEY);
}

export async function runLyria<T>(call: () => Promise<T>, isOwner: boolean, now = Date.now()): Promise<T> {
  await loadUser(KEY);
  const before = read();
  if (before.lyriaOff && !isOwner && now - before.checkedAt < RECHECK_MS) throw new LyriaUnavailableError("off");

  const day = lagosDay(now);
  const used = before.day === day ? before.count : 0;
  if (!isOwner && used >= lyriaDailyLimit()) throw new LyriaUnavailableError("day-full");
  // The place is taken before the call, so many people pressing at once cannot go over the limit.
  save({ ...before, day, count: used + (isOwner ? 0 : 1), checkedAt: now });

  try {
    const result = await call();
    const after = read();
    if (after.lyriaOff) save({ ...after, lyriaOff: false });
    return result;
  } catch (err) {
    const after = read();
    const count = !isOwner && after.day === day ? Math.max(0, after.count - 1) : after.count;
    const off = isFreePlanRefusal(err);
    save({ ...after, count, lyriaOff: after.lyriaOff || off });
    throw off ? new LyriaUnavailableError("off") : err;
  }
}
