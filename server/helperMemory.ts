/** What the AI helper remembers about each member between chats. One record, `s_mem_<pid>`, that only they can see,
 *  change, switch off or delete. */
import crypto from "crypto";
import type { Express, Response } from "express";
import { pidOf } from "./social.ts";
import { currentContext, loadUser, saveUser } from "./store.ts";

export interface MemoryNote {
  id: string;
  text: string;
  at: string;
}
export interface HelperMemory {
  on: boolean;
  notes: MemoryNote[];
}
export const NOTES_MAX = 40;
const NOTE_LENGTH = 200;
const keyOf = (pid: string) => `s_mem_${pid}`;

/** Things that must never be kept, whatever the AI thinks: numbers that open accounts, contacts and secrets. */
export function mayKeep(text: string): boolean {
  if (/\d(?:[\s-]?\d){5,}/.test(text)) return false;
  if (/@[a-z0-9-]+\.[a-z]/i.test(text)) return false;
  return !/\b(pass\s?word|passcode|pin code|my pin|otp|bvn|nin|cvv|card number|account number|api key|secret key|token)\b/i.test(text);
}
const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Adds and removes notes. Repeats are skipped and the oldest go first when there is no more room. */
export function changeNotes(notes: MemoryNote[], add: string[], forget: string[], at = new Date().toISOString()): { notes: MemoryNote[]; added: string[]; removed: string[] } {
  const removed = notes.filter((n) => forget.includes(n.id)).map((n) => n.text);
  const kept = notes.filter((n) => !forget.includes(n.id));
  const added: string[] = [];
  for (const raw of add.slice(0, 4)) {
    const text = raw.replace(/\s+/g, " ").trim().slice(0, NOTE_LENGTH);
    if (text.length < 4 || !mayKeep(text) || kept.some((n) => plain(n.text) === plain(text))) continue;
    kept.push({ id: crypto.randomBytes(4).toString("hex"), text, at });
    added.push(text);
  }
  return { notes: kept.slice(-NOTES_MAX), added, removed };
}

export async function readMemory(pid: string): Promise<HelperMemory> {
  const saved = (await loadUser(keyOf(pid))) as Partial<HelperMemory> | null;
  return { on: saved?.on !== false, notes: Array.isArray(saved?.notes) ? saved.notes : [] };
}
const write = (pid: string, m: HelperMemory) => saveUser(keyOf(pid), m as unknown as Record<string, unknown>);

/** Keeps what the helper chose to remember after an answer. Does nothing when the person switched memory off. */
export async function remember(pid: string, add: string[], forget: string[]): Promise<{ added: string[]; removed: string[] }> {
  const memory = await readMemory(pid);
  if (!memory.on) return { added: [], removed: [] };
  const { notes, added, removed } = changeNotes(memory.notes, add, forget);
  if (added.length || removed.length) write(pid, { ...memory, notes });
  return { added, removed };
}

export function registerHelperMemoryRoutes(app: Express): void {
  const member = (res: Response): string | null => {
    const ctx = currentContext();
    if (ctx.uid) return pidOf(ctx.userKey);
    res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in to use the helper." });
    return null;
  };
  app.get("/api/assistant/memory", async (_req, res) => {
    const pid = member(res);
    if (pid) res.json(await readMemory(pid));
  });
  app.patch("/api/assistant/memory", async (req, res) => {
    const pid = member(res);
    if (!pid) return;
    if (typeof req.body?.on !== "boolean") return void res.status(400).json({ error: "Nothing to change." });
    const next = { ...(await readMemory(pid)), on: req.body.on as boolean };
    write(pid, next);
    res.json(next);
  });
  /** One note, or all of them with the id "all". */
  app.delete("/api/assistant/memory/:id", async (req, res) => {
    const pid = member(res);
    if (!pid) return;
    const memory = await readMemory(pid);
    const next = { ...memory, notes: req.params.id === "all" ? [] : memory.notes.filter((n) => n.id !== req.params.id) };
    write(pid, next);
    res.json(next);
  });
}
