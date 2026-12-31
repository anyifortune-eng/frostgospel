/** The AI helper's saved chats. Each member has one record, `s_help_<pid>`, that only they can open. */
import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { pidOf } from "./social.ts";
import { currentContext, loadUser, saveUser } from "./store.ts";

export interface HelperMessage {
  from: "person" | "helper";
  text: string;
  /** What the app really did after this reply, in plain words. */
  done?: string[];
  /** Pages the answer was read from. */
  sources?: Array<{ title: string; url: string }>;
}
export interface HelperChatRecord {
  id: string;
  title: string;
  at: string;
  messages: HelperMessage[];
}
export const CHATS_MAX = 40;
export const MESSAGES_MAX = 80;
const SIZE_MAX = 600_000; // Firestore refuses a record over 1 MB.
const ID_RE = /^[a-f0-9]{16}$/;

export function titleOf(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= 48) return line || "New chat";
  const cut = line.slice(0, 48);
  return `${cut.slice(0, Math.max(20, cut.lastIndexOf(" ")))}...`;
}

/** Newest first, within the limits. The oldest chats go first when there is no more room. */
export function fit(chats: HelperChatRecord[]): HelperChatRecord[] {
  const kept = [...chats]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, CHATS_MAX)
    .map((c) => ({ ...c, messages: c.messages.slice(-MESSAGES_MAX) }));
  while (kept.length > 1 && JSON.stringify(kept).length > SIZE_MAX) kept.pop();
  return kept;
}

const keyOf = (pid: string) => `s_help_${pid}`;
async function read(pid: string): Promise<HelperChatRecord[]> {
  const saved = (await loadUser(keyOf(pid))) as { chats?: HelperChatRecord[] } | null;
  return Array.isArray(saved?.chats) ? saved.chats : [];
}
const lines = new Map<string, Promise<unknown>>();
/** One change at a time for each member, so two quick messages are both kept. */
function change<T>(pid: string, job: (chats: HelperChatRecord[]) => { chats: HelperChatRecord[]; result: T }): Promise<T> {
  const run = (lines.get(pid) || Promise.resolve()).then(async () => {
    const { chats, result } = job(await read(pid));
    saveUser(keyOf(pid), { chats: fit(chats) } as unknown as Record<string, unknown>);
    return result;
  });
  const quiet = run.catch(() => {});
  lines.set(pid, quiet);
  void quiet.then(() => lines.get(pid) === quiet && lines.delete(pid));
  return run;
}

export async function chatMessages(pid: string, id: unknown): Promise<HelperMessage[]> {
  return typeof id === "string" && ID_RE.test(id) ? (await read(pid)).find((c) => c.id === id)?.messages || [] : [];
}

/** The end of the person's other recent chats, so a new chat does not start from nothing. */
export async function otherChats(pid: string, id: unknown): Promise<string[]> {
  return (await read(pid))
    .filter((c) => c.id !== id && c.messages.length)
    .slice(0, 3)
    .map((c) => `"${c.title}" (${c.at.slice(0, 10)}): ${c.messages.slice(-2).map((m) => `${m.from === "helper" ? "Helper" : "Person"}: ${m.text.replace(/\s+/g, " ").slice(0, 260)}`).join(" / ")}`);
}

/** Keeps a question with its answer. Starts a new chat when there is no chat with this id. */
export function keepExchange(pid: string, id: unknown, question: string, answer: string, sources: HelperMessage["sources"] = []): Promise<{ id: string; title: string }> {
  return change(pid, (chats) => {
    const at = new Date().toISOString();
    const old = chats.find((c) => c.id === id);
    const chat: HelperChatRecord = old || { id: crypto.randomBytes(8).toString("hex"), title: titleOf(question), at, messages: [] };
    const next = { ...chat, at, messages: [...chat.messages, { from: "person" as const, text: question }, { from: "helper" as const, text: answer, ...(sources.length ? { sources } : {}) }] };
    return { chats: [next, ...chats.filter((c) => c !== old)], result: { id: next.id, title: next.title } };
  });
}

export function registerHelperChatRoutes(app: Express): void {
  const member = (res: Response): string | null => {
    const ctx = currentContext();
    if (ctx.uid) return pidOf(ctx.userKey);
    res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in to use the helper." });
    return null;
  };
  app.get("/api/assistant/chats", async (_req: Request, res: Response) => {
    const pid = member(res);
    if (pid) res.json({ chats: (await read(pid)).map(({ id, title, at }) => ({ id, title, at })) });
  });
  app.get("/api/assistant/chats/:id", async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    const chat = (await read(pid)).find((c) => c.id === req.params.id);
    if (chat) res.json(chat);
    else res.status(404).json({ error: "That chat was not found." });
  });
  app.patch("/api/assistant/chats/:id", async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    const title = typeof req.body?.title === "string" ? req.body.title.replace(/\s+/g, " ").trim().slice(0, 60) : "";
    const done = Array.isArray(req.body?.done) ? req.body.done.filter((d: unknown) => typeof d === "string").slice(0, 10).map((d: string) => d.slice(0, 200)) : null;
    if (!title && !done) return void res.status(400).json({ error: "Nothing to change." });
    const ok = await change(pid, (chats) => {
      const chat = chats.find((c) => c.id === req.params.id);
      if (!chat) return { chats, result: false };
      const last = chat.messages.length - 1;
      const messages = done && chat.messages[last]?.from === "helper" ? chat.messages.map((m, i) => (i === last ? { ...m, done: [...(m.done || []), ...done].slice(0, 12) } : m)) : chat.messages;
      return { chats: chats.map((c) => (c === chat ? { ...c, title: title || c.title, messages } : c)), result: true };
    });
    if (ok) res.json({ ok });
    else res.status(404).json({ error: "That chat was not found." });
  });
  app.delete("/api/assistant/chats/:id", async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    await change(pid, (chats) => ({ chats: chats.filter((c) => c.id !== req.params.id), result: true }));
    res.json({ ok: true });
  });
}
