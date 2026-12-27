/**
 * "Teach our AI": people give FrostGospel their own songs, with permission, to train its music AI.
 * A song is only ever used after its giver ticked every permission AND the owner approved it.
 *   s_teach        the list of song ids, newest first
 *   s_teach_<id>   one song: words, permission record and where the sound is kept
 */
import crypto from "crypto";
import type { Express, Request, RequestHandler, Response } from "express";
import { deleteMedia, isMediaHostConfigured, uploadMedia } from "./mediaHost.ts";
import { pidOf } from "./social.ts";
import { currentContext, loadUser, saveUser } from "./store.ts";

export const PERMISSIONS = {
  own: "This is our own song, or a traditional hymn that nobody owns any more. It is not a copy of another artist's recording.",
  everyone: "Everyone who sang, played or wrote it agrees, and a parent or guardian agrees for anyone under 18.",
  train: "FrostGospel may keep this recording and use it to teach its music AI, which people will use to make new songs, including on paid plans.",
} as const;
export const LANGUAGES = ["English", "Pidgin", "Yoruba", "Igbo", "Hausa", "Other"];
const WAITING_MAX = 20;
const ID_RE = /^[a-f0-9]{16}$/;

export type TeachStatus = "waiting" | "approved" | "declined";
export interface TeachSong {
  id: string;
  pid: string;
  email: string;
  title: string;
  singers: string;
  writer: string;
  language: string;
  style: string;
  lyrics: string;
  permission: { at: string; text: string[] };
  audioUrl: string;
  publicId: string;
  status: TeachStatus;
  createdAt: string;
}

const text = (v: unknown, max: number): string =>
  typeof v === "string"
    ? // eslint-disable-next-line no-control-regex
      v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max)
    : "";

/** Looks at the file itself, not its name. Returns "" when it is not a sound file we can train on. */
export function soundTypeOf(b: Buffer): string {
  if (b.length < 1000) return "";
  const s = (from: number, to: number) => b.toString("latin1", from, to);
  if (s(0, 4) === "RIFF" && s(8, 12) === "WAVE") return "audio/wav";
  if (s(0, 4) === "fLaC") return "audio/flac";
  if (s(0, 4) === "OggS") return "audio/ogg";
  if (s(4, 8) === "ftyp") return "audio/mp4";
  if (s(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  return "";
}

export function readForm(body: Record<string, unknown> | undefined): { error: string } | { song: Pick<TeachSong, "title" | "singers" | "writer" | "language" | "style" | "lyrics"> } {
  const b = body || {};
  const song = {
    title: text(b.title, 100),
    singers: text(b.singers, 160),
    writer: text(b.writer, 160),
    language: LANGUAGES.includes(String(b.language)) ? String(b.language) : "Other",
    style: text(b.style, 160),
    lyrics: text(b.lyrics, 6000),
  };
  if (!song.title) return { error: "Please type the song's title." };
  if (!song.singers) return { error: "Please type who sang it." };
  if (!song.writer) return { error: "Please type who wrote it. For an old hymn, type Traditional." };
  if (song.lyrics.length < 20) return { error: "Please type the words exactly as they are sung." };
  if (!(Object.keys(PERMISSIONS) as Array<keyof typeof PERMISSIONS>).every((k) => b[k] === "true")) return { error: "We can only take a song when all three permission boxes are ticked." };
  return { song };
}

const list = async (): Promise<string[]> => ((await loadUser("s_teach")) as { ids?: string[] } | null)?.ids || [];
const load = async (id: string) => (await loadUser(`s_teach_${id}`)) as unknown as TeachSong | null;
const save = (s: TeachSong) => saveUser(`s_teach_${s.id}`, s as unknown as Record<string, unknown>);
const all = async () => (await Promise.all((await list()).map(load))).filter((s): s is TeachSong => Boolean(s?.title));

let line: Promise<unknown> = Promise.resolve();
/** Changes to the list happen one after another, so two songs sent together are both kept. */
function changeList(change: (ids: string[]) => string[]): Promise<void> {
  const run = line.then(async () => saveUser("s_teach", { ids: change(await list()) }));
  line = run.catch(() => {});
  return run;
}

async function remove(s: TeachSong): Promise<void> {
  await changeList((ids) => ids.filter((i) => i !== s.id));
  saveUser(`s_teach_${s.id}`, { removed: true });
  await deleteMedia(s.publicId, "video");
}

const forGiver = ({ id, title, status, createdAt }: TeachSong) => ({ id, title, status, createdAt });

export function registerTeachRoutes(
  app: Express,
  tools: { upload: RequestHandler; keepContext: RequestHandler; requireAdmin: (req: Request, res: Response) => Promise<unknown>; store?: typeof uploadMedia }
): void {
  const putAway = tools.store || uploadMedia;
  const member = (res: Response): string | null => {
    const ctx = currentContext();
    if (ctx.uid) return pidOf(ctx.userKey);
    res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in first, so you can remove your song later if you change your mind." });
    return null;
  };
  // Signed-out visitors are stopped before their file is read.
  const signedIn: RequestHandler = (_req, res, next) => void (member(res) && next());

  app.post("/api/teach", signedIn, tools.upload, tools.keepContext, async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    const form = readForm(req.body);
    if ("error" in form) return void res.status(400).json({ error: form.error });
    const file = req.file;
    const mime = file?.buffer ? soundTypeOf(file.buffer) : "";
    if (!file || !mime) return void res.status(400).json({ error: "Please choose a sound file: MP3, M4A, WAV, FLAC or OGG." });
    if (!tools.store && !isMediaHostConfigured()) return void res.status(503).json({ error: "We can't keep songs safely right now. Please try again later." });
    try {
      if ((await all()).filter((s) => s.pid === pid && s.status === "waiting").length >= WAITING_MAX) {
        return void res.status(429).json({ error: `You already have ${WAITING_MAX} songs waiting. Please wait until we have listened to them.` });
      }
      const id = crypto.randomBytes(8).toString("hex");
      const kept = await putAway({ buffer: file.buffer, mime, folder: "frostgospel/teach", publicId: `teach_${id}` });
      const now = new Date().toISOString();
      const song: TeachSong = { id, pid, email: currentContext().email, ...form.song, permission: { at: now, text: Object.values(PERMISSIONS) }, audioUrl: kept.url, publicId: kept.publicId, status: "waiting", createdAt: now };
      save(song);
      await changeList((ids) => [id, ...ids]);
      res.status(201).json(forGiver(song));
    } catch (err) {
      console.error("Teach our AI upload failed:", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Your song could not be saved. Nothing was kept. Please try again." });
    }
  });

  app.get("/api/teach/mine", async (_req: Request, res: Response) => {
    const pid = member(res);
    if (pid) res.json({ songs: (await all()).filter((s) => s.pid === pid).map(forGiver) });
  });

  app.delete("/api/teach/:id", async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    const s = ID_RE.test(req.params.id) ? await load(req.params.id) : null;
    if (!s?.title || s.pid !== pid) return void res.status(404).json({ error: "That song was not found." });
    await remove(s);
    res.json({ ok: true });
  });

  app.get("/api/admin/teach", async (req: Request, res: Response) => {
    if (!(await tools.requireAdmin(req, res))) return;
    res.json({ songs: await all() });
  });

  app.post("/api/admin/teach/:id", async (req: Request, res: Response) => {
    if (!(await tools.requireAdmin(req, res))) return;
    const s = ID_RE.test(req.params.id) ? await load(req.params.id) : null;
    if (!s?.title) return void res.status(404).json({ error: "That song was not found." });
    const status = req.body?.status as TeachStatus;
    if (status !== "approved" && status !== "declined") return void res.status(400).json({ error: "Choose approve or decline." });
    if (status === "approved" && req.body?.checked !== true) return void res.status(400).json({ error: "Listen first, then confirm it is the giver's own song or an old hymn." });
    const next = { ...s, status };
    save(next);
    res.json(next);
  });
}
