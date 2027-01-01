/** Keeps the free services alive: browser protection headers, upload limits for guests and members, and a list of recent errors. */
import type { NextFunction, Request, Response } from "express";

/** Only on the real site: the AI Studio preview shows the app inside a frame of its own. */
export function protectBrowser(live = process.env.RENDER === "true") {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    if (live) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
      res.setHeader("Content-Security-Policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
      res.setHeader("Permissions-Policy", "camera=(), microphone=(self)");
    }
    next();
  };
}

/** The visitor's address. On Render, Cloudflare writes this header itself and replaces anything a visitor sends. */
export function visitorIp(req: Request): string {
  const cf = process.env.RENDER === "true" ? req.headers["cf-connecting-ip"] : "";
  return (typeof cf === "string" && cf) || req.socket.remoteAddress || "unknown";
}

const DAY = 86_400_000;
const counts = new Map<string, { n: number; until: number }>();
/** True while `key` has been used fewer than `max` times today. Counts this use. */
export function underDailyLimit(key: string, max: number, now = Date.now()): boolean {
  const c = counts.get(key);
  if (!c || now > c.until) {
    if (counts.size > 20_000) for (const [k, v] of counts) if (now > v.until) counts.delete(k);
    counts.set(key, { n: 1, until: now + DAY });
    return true;
  }
  if (c.n >= max) return false;
  c.n++;
  return true;
}

export const GUEST_SONGS = 3;
/** Many phones on one mobile network can share an address, so this is generous for people and small for a robot. */
export const GUEST_SAVES_PER_ADDRESS = 30;
export const MEMBER_SAVES_PER_DAY = 60;

/** May this person save one more song? Answers before the file is read into memory. */
export function mayUseSpace(who: { uid: string | null; userKey: string; isOwnerAdmin: boolean }, songs: number, room: number, ip: string): { status: number; code: string; error: string } | null {
  if (who.isOwnerAdmin) return null;
  if (!who.uid) {
    if (who.userKey === "anon" || songs >= GUEST_SONGS) return { status: 401, code: "SIGN_IN_REQUIRED", error: `Please sign in to keep more songs. It is free. Guests can keep ${GUEST_SONGS}.` };
    if (!underDailyLimit(`ip:${ip}`, GUEST_SAVES_PER_ADDRESS)) return { status: 429, code: "TOO_MANY", error: "Many songs were saved from this network today. Please sign in, it is free." };
    return null;
  }
  if (songs >= room) return { status: 403, code: "LIBRARY_FULL", error: `Your Library is full (${room} songs). Download and delete some songs, then try again.` };
  if (!underDailyLimit(who.userKey, MEMBER_SAVES_PER_DAY)) return { status: 429, code: "TOO_MANY", error: "You saved very many songs today. Please try again tomorrow." };
  return null;
}

/** The newest problems on the server, for the admin. Kept in memory and cleaned of anything that looks like a key. */
const problems: Array<{ at: string; text: string }> = [];
export const recentProblems = () => [...problems].reverse();
const hide = (t: string) => t.replace(/[A-Za-z0-9_\-+/=]{32,}/g, "(hidden)").replace(/[^\s@]+@[^\s@]+/g, "(email)");
export function watchProblems(): void {
  for (const kind of ["error", "warn"] as const) {
    const write = console[kind].bind(console);
    console[kind] = (...a: unknown[]) => {
      write(...a);
      problems.push({ at: new Date().toISOString(), text: hide(a.map((x) => (x instanceof Error ? x.message : typeof x === "string" ? x : "")).filter(Boolean).join(" ")).slice(0, 300) });
      if (problems.length > 60) problems.shift();
    };
  }
}
