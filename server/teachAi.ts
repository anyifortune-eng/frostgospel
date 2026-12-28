/**
 * "Teach our AI": people give FrostGospel their own songs, with permission, to train its music AI.
 * A song is only ever used after its giver ticked every permission AND the owner approved it.
 *   s_teach               the list of song ids, newest first
 *   s_teach_<id>          one song: words, permission record and where the sound is kept
 *   s_teach_cfg           reward settings the owner chooses (off until the owner switches them on)
 *   s_teach_h_<hash>      a recording that already counted, so the same file cannot count twice
 *   s_teachrw_<pid>       one member's counted singing days
 *   s_teachrw_list        the list of reward claim ids, newest first
 *   s_teachrw_claim_<id>  one reward claim: earned, approved by the owner, paid or declined
 * Singing in the app counts for a daily streak. A reward is only ever paid after the owner listened and approved it.
 */
import crypto from "crypto";
import type { Express, Request, RequestHandler, Response } from "express";
import { deleteMedia, isMediaHostConfigured, uploadMedia } from "./mediaHost.ts";
import { pidOf } from "./social.ts";
import { lagosDayOf } from "./challenge.ts";
import { currentContext, loadUser, saveUser } from "./store.ts";

export const PERMISSIONS = {
  own: "This is our own song, or a traditional hymn that nobody owns any more. It is not a copy of another artist's recording.",
  everyone: "Everyone who sang, played or wrote it agrees, and a parent or guardian agrees for anyone under 18.",
  train: "FrostGospel may keep this recording and use it to teach its music AI, which people will use to make new songs, including on paid plans.",
} as const;
/** The same three boxes, worded for a song sung straight into the app. */
export const PERMISSIONS_RECORDED: Record<keyof typeof PERMISSIONS, string> = {
  own: "I sang this myself. It is my own song, an old hymn that nobody owns any more, or words I made up as I sang. It is not a copy of another artist's recording.",
  everyone: "Everyone who sang with me agrees, and a parent or guardian agrees for anyone under 18.",
  train: PERMISSIONS.train,
};
export const MIN_SECONDS = 30;
export const DEFAULT_REWARDS = { rewardsOn: false, goalDays: 5, amount: 100 };
export type RewardSettings = typeof DEFAULT_REWARDS;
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
  /** "recorded" = sung into the app, "upload" = a file the person chose. */
  source?: "recorded" | "upload";
  /** Counted for the daily streak. Only a real recording made in the app can count. */
  counted?: boolean;
  seconds?: number;
  day?: string;
}

export type ClaimStatus = "earned" | "approved" | "paid" | "declined";
export interface Claim {
  id: string;
  pid: string;
  email: string;
  status: ClaimStatus;
  amount: number;
  goalDays: number;
  days: string[];
  songIds: string[];
  phone: string;
  createdAt: string;
  decidedAt?: string;
}
interface Member {
  counted: Array<{ day: string; songId: string }>;
  lastClaimDay: string;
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

export function readForm(body: Record<string, unknown> | undefined): { error: string } | { song: Pick<TeachSong, "title" | "singers" | "writer" | "language" | "style" | "lyrics" | "source"> } {
  const b = body || {};
  const singers = text(b.singers, 160);
  const song = {
    title: text(b.title, 100) || "Untitled song",
    singers,
    // Someone who made it up as they sang is the writer too.
    writer: text(b.writer, 160) || singers,
    language: LANGUAGES.includes(String(b.language)) ? String(b.language) : "Other",
    style: text(b.style, 160),
    // The words are optional: a hum or a song with no written words is welcome. The owner listens before anything is used.
    lyrics: text(b.lyrics, 6000),
    source: b.source === "recorded" ? ("recorded" as const) : ("upload" as const),
  };
  if (!song.singers) return { error: "Please type who sang it. You can type your own name." };
  if (!(Object.keys(PERMISSIONS) as Array<keyof typeof PERMISSIONS>).every((k) => b[k] === "true")) return { error: "We can only take a song when all three permission boxes are ticked." };
  return { song };
}

/** What a WAV file holds, worked out from the bytes: how long, and how much of it has a voice or any sound at all. */
export interface WavFacts {
  seconds: number;
  voicedShare: number;
  loudEnough: boolean;
}
export function analyseWav(b: Buffer): WavFacts | null {
  if (b.length < 44 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") return null;
  let pos = 12;
  let fmt: { format: number; channels: number; rate: number; bits: number } | null = null;
  let data: { start: number; len: number } | null = null;
  while (pos + 8 <= b.length) {
    const id = b.toString("latin1", pos, pos + 4);
    const size = b.readUInt32LE(pos + 4);
    const start = pos + 8;
    if (id === "fmt " && size >= 16 && start + 16 <= b.length) {
      fmt = { format: b.readUInt16LE(start), channels: b.readUInt16LE(start + 2), rate: b.readUInt32LE(start + 4), bits: b.readUInt16LE(start + 14) };
    } else if (id === "data") {
      data = { start, len: Math.min(size, b.length - start) };
      break;
    }
    pos = start + size + (size & 1);
  }
  if (!fmt || !data || fmt.channels < 1 || fmt.rate < 8000 || fmt.rate > 96000) return null;
  const pcm16 = fmt.format === 1 && fmt.bits === 16;
  const float32 = fmt.format === 3 && fmt.bits === 32;
  if (!pcm16 && !float32) return null;
  const step = fmt.bits / 8;
  const frameBytes = step * fmt.channels;
  const frames = Math.floor(data.len / frameBytes);
  if (frames < 1) return null;
  const win = Math.max(1, Math.floor(fmt.rate * 0.05));
  const levels: number[] = [];
  for (let f0 = 0; f0 + win <= frames; f0 += win) {
    let sum = 0;
    for (let i = 0; i < win; i++) {
      const at = data.start + (f0 + i) * frameBytes;
      const v = pcm16 ? b.readInt16LE(at) / 32768 : b.readFloatLE(at);
      sum += v * v;
    }
    levels.push(Math.sqrt(sum / win));
  }
  if (!levels.length) return null;
  const sorted = [...levels].sort((x, y) => x - y);
  const loud = sorted[Math.floor(sorted.length * 0.95)];
  const gate = Math.max(0.01, loud * 0.2);
  return { seconds: frames / fmt.rate, voicedShare: levels.filter((v) => v > gate).length / levels.length, loudEnough: loud >= 0.02 };
}

/** Empty when the recording may count for the day, otherwise a plain reason to show the person. */
export function whyNotCounted(f: WavFacts | null): string {
  if (!f) return "This recording could not be checked, so it did not count for today. It is still saved.";
  if (f.seconds < MIN_SECONDS) return `It was shorter than ${MIN_SECONDS} seconds, so it did not count for today. It is still saved.`;
  if (!f.loudEnough) return "We could hardly hear you, so it did not count for today. Sing a little closer to the phone. It is still saved.";
  if (f.voicedShare < 0.3) return "There was too much silence, so it did not count for today. Keep singing the whole time. It is still saved.";
  return "";
}

/** The previous calendar day of a Lagos day written YYYY-MM-DD. Lagos has no clock change, so a plain 24 hours is right. */
const dayBefore = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Days in a row, counting back from today (or from yesterday when today is still to come). Days up to a paid-out streak do not count again. */
export function streakOf(days: string[], today: string, lastClaimDay = ""): { run: number; todayDone: boolean; runDays: string[] } {
  const set = new Set(days.filter((d) => d > lastClaimDay));
  const todayDone = set.has(today);
  let cursor = todayDone ? today : dayBefore(today);
  const runDays: string[] = [];
  while (set.has(cursor)) {
    runDays.unshift(cursor);
    cursor = dayBefore(cursor);
  }
  return { run: runDays.length, todayDone, runDays };
}

/** A Nigerian mobile number as 11 digits starting 0, or "" when it is not one. */
export function cleanPhone(v: unknown): string {
  const digits = String(v ?? "").replace(/[^\d+]/g, "");
  const local = digits.replace(/^\+?234/, "0");
  return /^0[789][01]\d{8}$/.test(local) ? local : "";
}

const list = async (): Promise<string[]> => ((await loadUser("s_teach")) as { ids?: string[] } | null)?.ids || [];
const load = async (id: string) => (await loadUser(`s_teach_${id}`)) as unknown as TeachSong | null;
const save = (s: TeachSong) => saveUser(`s_teach_${s.id}`, s as unknown as Record<string, unknown>);
const all = async () => (await Promise.all((await list()).map(load))).filter((s): s is TeachSong => Boolean(s?.title));

let line: Promise<unknown> = Promise.resolve();
/** Changes happen one after another, so two songs or two reward changes sent together are both kept. */
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = line.then(job);
  line = run.catch(() => {});
  return run;
}
const changeList = (change: (ids: string[]) => string[]): Promise<void> => serial(async () => void (await saveUser("s_teach", { ids: change(await list()) })));

const settings = async (): Promise<RewardSettings> => ({ ...DEFAULT_REWARDS, ...(((await loadUser("s_teach_cfg")) as Partial<RewardSettings> | null) || {}) });
const memberOf = async (pid: string): Promise<Member> => {
  const m = (await loadUser(`s_teachrw_${pid}`)) as Partial<Member> | null;
  return { counted: Array.isArray(m?.counted) ? m.counted : [], lastClaimDay: typeof m?.lastClaimDay === "string" ? m.lastClaimDay : "" };
};
const claimList = async (): Promise<string[]> => ((await loadUser("s_teachrw_list")) as { ids?: string[] } | null)?.ids || [];
const loadClaim = async (id: string) => (await loadUser(`s_teachrw_claim_${id}`)) as unknown as Claim | null;
const saveClaim = (c: Claim) => saveUser(`s_teachrw_claim_${c.id}`, c as unknown as Record<string, unknown>);
const allClaims = async () => (await Promise.all((await claimList()).map(loadClaim))).filter((c): c is Claim => Boolean(c?.pid));

/** For the Admin AI: every song given to "Teach our AI", newest first, without private details. */
export async function teachSongsForAdmin() {
  return (await all()).map((s) => ({ id: s.id, title: s.title, singers: s.singers, writer: s.writer, language: s.language, status: s.status, source: s.source || "upload", seconds: s.seconds || null, sentAt: s.createdAt, hasWords: Boolean(s.lyrics), givenByOwner: s.email === currentContext().email && Boolean(s.email) }));
}

/** True when the owner's own words say whose song it is. The Admin AI cannot approve a song without this. */
export const saysWhoseSong = (ownerWords: string): boolean =>
  !/\b(not|isn'?t|wasn'?t|aren'?t|never|someone else'?s|another artist)\b[^.!?\n]{0,25}\b(my|our|own|mine|hymns?|sang|sung|wrote|listened|song|permission)\b/i.test(ownerWords) &&
  /\b(my own|our own|their own|(his|her) own|i (actually |just |really )*(sang|sung|wrote|made|composed)|we (sang|wrote|made|composed)|made (it|them) up|old hymns?|(is|are|it'?s) mine|i (have |'ve )?listened)\b/i.test(ownerWords);

/** The Admin AI's approve or decline. `ownerWords` is what the owner typed, never what the AI wrote. */
export async function decideTeachSong(id: string, status: unknown, ownerWords: string): Promise<{ error: string } | { ok: true; title: string; status: TeachStatus }> {
  if (status !== "approved" && status !== "declined") return { error: "Choose approved or declined." };
  const s = ID_RE.test(id) ? await load(id) : null;
  if (!s?.title) return { error: "That song was not found. List the songs and use the id." };
  if (status === "approved" && !saysWhoseSong(ownerWords)) return { error: "Not approved. First ask the owner to say whose song it is: his own song, words he made up, or an old hymn. Another artist's song can't be used." };
  const mine = Boolean(s.email) && s.email === currentContext().email;
  if (status === "approved" && !mine && !/\blisten(ed)?\b/i.test(ownerWords)) return { error: "Not approved. This song came from someone else, so the owner must first listen to it in Admin > Teach our AI and say he has listened." };
  save({ ...s, status });
  return { ok: true, title: s.title, status };
}

async function remove(s: TeachSong): Promise<void> {
  await changeList((ids) => ids.filter((i) => i !== s.id));
  saveUser(`s_teach_${s.id}`, { removed: true });
  await deleteMedia(s.publicId, "video");
  // A song taken back no longer counts as a singing day.
  await serial(async () => {
    const m = await memberOf(s.pid);
    if (m.counted.some((c) => c.songId === s.id)) await saveUser(`s_teachrw_${s.pid}`, { ...m, counted: m.counted.filter((c) => c.songId !== s.id) });
  });
}

const forGiver = ({ id, title, status, createdAt, source, counted }: TeachSong) => ({ id, title, status, createdAt, source: source || "upload", counted: Boolean(counted) });
const forMember = (c: Claim) => ({ id: c.id, status: c.status, amount: c.amount, goalDays: c.goalDays, hasPhone: Boolean(c.phone), createdAt: c.createdAt });

export function registerTeachRoutes(
  app: Express,
  tools: { upload: RequestHandler; keepContext: RequestHandler; requireAdmin: (req: Request, res: Response) => Promise<unknown>; store?: typeof uploadMedia; now?: () => Date }
): void {
  const putAway = tools.store || uploadMedia;
  const today = () => lagosDayOf((tools.now || (() => new Date()))());
  const member = (res: Response): string | null => {
    const ctx = currentContext();
    if (ctx.uid) return pidOf(ctx.userKey);
    res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in first, so you can remove your song later if you change your mind." });
    return null;
  };
  // Signed-out visitors are stopped before their file is read.
  const signedIn: RequestHandler = (_req, res, next) => void (member(res) && next());

  /** Where this member stands: the streak, the reward on offer and any claims. */
  const progressOf = async (pid: string) => {
    const [cfg, m, claims] = await Promise.all([settings(), memberOf(pid), allClaims()]);
    const s = streakOf(m.counted.map((c) => c.day), today(), m.lastClaimDay);
    return { rewardsOn: cfg.rewardsOn, goalDays: cfg.goalDays, amount: cfg.amount, minSeconds: MIN_SECONDS, streak: s.run, todayDone: s.todayDone, claims: claims.filter((c) => c.pid === pid).map(forMember) };
  };

  /** Adds today to the member's streak and makes a reward claim when the streak reaches the goal. */
  const countDay = (pid: string, email: string, song: TeachSong): Promise<void> =>
    serial(async () => {
      const [cfg, m] = await Promise.all([settings(), memberOf(pid)]);
      const day = today();
      const counted = [...m.counted, { day, songId: song.id }].slice(-120);
      let lastClaimDay = m.lastClaimDay;
      const run = streakOf(counted.map((c) => c.day), day, lastClaimDay);
      if (cfg.rewardsOn && run.run >= cfg.goalDays) {
        const open = (await allClaims()).some((c) => c.pid === pid && (c.status === "earned" || c.status === "approved"));
        if (!open) {
          const id = crypto.randomBytes(8).toString("hex");
          const recent = run.runDays.slice(-cfg.goalDays);
          const songIds = recent.map((d) => [...counted].reverse().find((c) => c.day === d)?.songId || "").filter(Boolean);
          const claim: Claim = { id, pid, email, status: "earned", amount: cfg.amount, goalDays: cfg.goalDays, days: recent, songIds, phone: "", createdAt: new Date().toISOString() };
          await saveClaim(claim);
          await saveUser("s_teachrw_list", { ids: [id, ...(await claimList())] });
          lastClaimDay = day;
        }
      }
      await saveUser(`s_teachrw_${pid}`, { counted, lastClaimDay });
    });

  app.post("/api/teach", signedIn, tools.upload, tools.keepContext, async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    const form = readForm(req.body);
    if ("error" in form) return void res.status(400).json({ error: form.error });
    const file = req.file;
    const mime = file?.buffer ? soundTypeOf(file.buffer) : "";
    if (!file || !mime) return void res.status(400).json({ error: "Please choose a sound file: MP3, M4A, WAV, FLAC or OGG, or sing into the app." });
    if (!tools.store && !isMediaHostConfigured()) return void res.status(503).json({ error: "We can't keep songs safely right now. Please try again later." });
    try {
      if ((await all()).filter((s) => s.pid === pid && s.status === "waiting").length >= WAITING_MAX) {
        return void res.status(429).json({ error: `You already have ${WAITING_MAX} songs waiting. Please wait until we have listened to them.` });
      }
      // Only a recording made in the app can count for the daily streak, and only when it really holds singing.
      const facts = form.song.source === "recorded" && mime === "audio/wav" ? analyseWav(file.buffer) : null;
      let reason = form.song.source === "recorded" ? whyNotCounted(facts) : "";
      const hash = form.song.source === "recorded" ? crypto.createHash("sha256").update(file.buffer).digest("hex").slice(0, 32) : "";
      if (form.song.source === "recorded" && !reason && (await loadUser(`s_teach_h_${hash}`))) reason = "This is the same recording as one you gave before, so it did not count for today. It is still saved.";
      const alreadyToday = !reason && form.song.source === "recorded" && streakOf((await memberOf(pid)).counted.map((c) => c.day), today()).todayDone;
      const id = crypto.randomBytes(8).toString("hex");
      const kept = await putAway({ buffer: file.buffer, mime, folder: "frostgospel/teach", publicId: `teach_${id}` });
      const now = new Date().toISOString();
      const wording = form.song.source === "recorded" ? PERMISSIONS_RECORDED : PERMISSIONS;
      const counts = form.song.source === "recorded" && !reason && !alreadyToday;
      const song: TeachSong = { id, pid, email: currentContext().email, ...form.song, permission: { at: now, text: Object.values(wording) }, audioUrl: kept.url, publicId: kept.publicId, status: "waiting", createdAt: now, counted: counts, seconds: facts ? Math.round(facts.seconds) : undefined, day: counts ? today() : undefined };
      save(song);
      await changeList((ids) => [id, ...ids]);
      if (counts) {
        await saveUser(`s_teach_h_${hash}`, { pid, at: now });
        await countDay(pid, song.email, song);
      }
      const note = alreadyToday ? "Today was already counted. This song is saved too." : reason;
      res.status(201).json({ ...forGiver(song), note, progress: await progressOf(pid) });
    } catch (err) {
      console.error("Teach our AI upload failed:", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Your song could not be saved. Nothing was kept. Please try again." });
    }
  });

  app.get("/api/teach/mine", async (_req: Request, res: Response) => {
    const pid = member(res);
    if (pid) res.json({ songs: (await all()).filter((s) => s.pid === pid).map(forGiver), progress: await progressOf(pid) });
  });

  app.delete("/api/teach/:id", async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    const s = ID_RE.test(req.params.id) ? await load(req.params.id) : null;
    if (!s?.title || s.pid !== pid) return void res.status(404).json({ error: "That song was not found." });
    await remove(s);
    res.json({ ok: true });
  });

  // After the owner approves a reward, the person sends the phone number for the airtime. Not before.
  app.post("/api/teach/claim/:id/phone", async (req: Request, res: Response) => {
    const pid = member(res);
    if (!pid) return;
    const c = ID_RE.test(req.params.id) ? await loadClaim(req.params.id) : null;
    if (!c || c.pid !== pid) return void res.status(404).json({ error: "That reward was not found." });
    if (c.status !== "approved") return void res.status(400).json({ error: "We will ask for your number after we have listened and approved your reward." });
    const phone = cleanPhone(req.body?.phone);
    if (!phone) return void res.status(400).json({ error: "Please type a Nigerian phone number, like 08031234567." });
    if (req.body?.adult !== true && req.body?.adult !== "true") return void res.status(400).json({ error: "Rewards are for people aged 18 or over. Please tick the box if that is you." });
    const next = await serial(async () => {
      const fresh = await loadClaim(c.id);
      if (!fresh || fresh.status !== "approved") return null;
      const updated = { ...fresh, phone };
      await saveClaim(updated);
      return updated;
    });
    if (!next) return void res.status(409).json({ error: "This reward has just changed. Please open the page again." });
    res.json(forMember(next));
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

  // The owner's reward desk: switch rewards on, listen to the days behind each claim, approve, then mark the airtime as sent.
  app.get("/api/admin/teach/rewards", async (req: Request, res: Response) => {
    if (!(await tools.requireAdmin(req, res))) return;
    const claims = await allClaims();
    const songs = new Map((await all()).map((s) => [s.id, s]));
    const phones = new Map<string, Set<string>>();
    for (const c of claims) if (c.phone && c.status !== "declined") phones.set(c.phone, (phones.get(c.phone) || new Set()).add(c.pid));
    res.json({
      config: await settings(),
      claims: claims.map((c) => ({
        ...c,
        sameNumberOnOtherAccounts: c.phone ? Math.max(0, (phones.get(c.phone)?.size || 1) - 1) : 0,
        songs: c.songIds.map((id) => songs.get(id)).filter((x): x is TeachSong => Boolean(x)).map((x) => ({ id: x.id, title: x.title, audioUrl: x.audioUrl, seconds: x.seconds || 0, day: x.day || "" })),
      })),
    });
  });

  app.post("/api/admin/teach/rewards/config", async (req: Request, res: Response) => {
    if (!(await tools.requireAdmin(req, res))) return;
    const goalDays = Number(req.body?.goalDays);
    const amount = Number(req.body?.amount);
    if (typeof req.body?.rewardsOn !== "boolean") return void res.status(400).json({ error: "Choose on or off." });
    if (!Number.isInteger(goalDays) || goalDays < 2 || goalDays > 14) return void res.status(400).json({ error: "Days in a row must be a whole number from 2 to 14." });
    if (!Number.isInteger(amount) || amount < 10 || amount > 5000) return void res.status(400).json({ error: "The airtime amount must be a whole number of naira from 10 to 5000." });
    const next: RewardSettings = { rewardsOn: req.body.rewardsOn, goalDays, amount };
    await saveUser("s_teach_cfg", next);
    res.json(next);
  });

  app.post("/api/admin/teach/rewards/:id", async (req: Request, res: Response) => {
    if (!(await tools.requireAdmin(req, res))) return;
    const c = ID_RE.test(req.params.id) ? await loadClaim(req.params.id) : null;
    if (!c?.pid) return void res.status(404).json({ error: "That reward was not found." });
    const status = req.body?.status as ClaimStatus;
    if (status === "approved") {
      if (c.status !== "earned") return void res.status(400).json({ error: "Only a reward that is waiting for review can be approved." });
      if (req.body?.checked !== true) return void res.status(400).json({ error: "Listen to the recordings first, then confirm it is real singing by one person." });
    } else if (status === "paid") {
      if (c.status !== "approved") return void res.status(400).json({ error: "Approve the reward first." });
      if (!c.phone) return void res.status(400).json({ error: "The person has not sent a phone number yet." });
    } else if (status === "declined") {
      if (c.status === "paid") return void res.status(400).json({ error: "This reward is already paid." });
    } else {
      return void res.status(400).json({ error: "Choose approve, paid or decline." });
    }
    const next = await serial(async () => {
      const fresh = await loadClaim(c.id);
      if (!fresh) return null;
      // Two quick clicks must never undo a payment or skip the listening step.
      if (fresh.status === "paid" || (status === "approved" && fresh.status !== "earned") || (status === "paid" && fresh.status !== "approved")) return fresh;
      const updated: Claim = { ...fresh, status, decidedAt: new Date().toISOString() };
      await saveClaim(updated);
      return updated;
    });
    res.json(next);
  });
}
