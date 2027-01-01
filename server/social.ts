/**
 * FrostGospel community: public songs, likes, comments, profiles, follows and
 * playlists.
 *
 * Data lives in the same free store as everything else (Firestore Spark plan,
 * or ./data files while testing), under keys that start with "s_" so they never
 * mix with accounts ("u_") or guests ("g_"):
 *   s_feed        the newest published songs (one small summary each)
 *   s_t_<id>      likes, comments and plays of one song
 *   s_u_<pid>     one creator's profile, follows and playlists
 * "pid" is a short hash of the account key, so the public never sees account ids.
 */
import crypto from "crypto";
import type { Express, NextFunction, Request, Response } from "express";
import { challengeForDay, lagosDayOf } from "./challenge.ts";
import { loadPublicLinks, resolvePublicLinks } from "./publicLinks.ts";
import { buildStats, bumpDay, parseDays } from "./stats.ts";
import { currentContext, getCachedUser, loadUser, saveUser } from "./store.ts";

const FEED_CAP = 500;
const COMMENT_CAP = 300;
const FOLLOW_CAP = 5000;
const SUB_CAP = 5000;
const LISTENER_CAP = 3000;
const PLAYLIST_CAP = 30;
const PLAYLIST_TRACK_CAP = 200;
const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const PID_RE = /^[a-f0-9]{20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FOUNDER_KEY = "s_founder";
const SUBS_KEY = "s_subs";
const DEFAULT_FOUNDER_NAME = "Fortune Anyi";
const DEFAULT_FOUNDER_BIO = "Founder of FrostGospel. Follow and subscribe for new gospel songs, choir arrangements, and studio updates.";

interface FeedItem {
  id: string;
  ownerKey: string;
  pid: string;
  title: string;
  coverUrl: string;
  stylePrompt: string;
  durationSec: number | null;
  instrumental: boolean;
  model: string;
  createdAt: string;
  publishedAt: string;
  likeCount: number;
  commentCount: number;
  plays: number;
  /** Lagos day (YYYY-MM-DD) of the Daily Challenge this song entered. */
  challenge?: string;
}

interface Comment {
  id: string;
  pid: string;
  name: string;
  text: string;
  at: string;
}

interface TrackSocial {
  likes: string[];
  comments: Comment[];
  plays: number;
  reports: string[];
  /** Counted plays per Lagos day (YYYY-MM-DD). */
  playDays?: Record<string, number>;
  /** Short one-way codes of different listeners, never sent to browsers. */
  listeners?: string[];
  /** The Lagos day each like was given. */
  likeDays?: Record<string, string>;
}

interface Playlist {
  id: string;
  name: string;
  items: Array<{ trackId: string }>;
  createdAt: string;
}

interface Profile {
  name: string;
  bio: string;
  followers: string[];
  /** The Lagos day each follower joined. */
  followDays?: Record<string, string>;
  following: string[];
  playlists: Playlist[];
  updatedAt: string;
}

interface FounderDoc {
  pid: string;
  name: string;
  bio: string;
  updatedAt: string;
}

interface SubscriberEntry {
  key: string;
  pid?: string;
  name: string;
  email: string;
  at: string;
}

interface SubsDoc {
  items: SubscriberEntry[];
}

export function pidOf(userKey: string): string {
  return crypto.createHash("sha256").update(`frostgospel:${userKey}`).digest("hex").slice(0, 20);
}

function clean(text: unknown, max: number): string {
  if (typeof text !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}

// ---- tiny per-account rate limiter -----------------------------------------
const buckets = new Map<string, { n: number; reset: number }>();
function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now > b.reset) {
    if (buckets.size > 20000) buckets.clear();
    buckets.set(key, { n: 1, reset: now + windowMs });
    return true;
  }
  if (b.n >= max) return false;
  b.n += 1;
  return true;
}

// ---- storage helpers ---------------------------------------------------------
async function readDoc<T>(key: string, fallback: T): Promise<T> {
  const data = (await loadUser(key)) as T | null;
  return data ? { ...fallback, ...data } : fallback;
}

const loadFeed = async (): Promise<FeedItem[]> => {
  const d = await readDoc<{ items: FeedItem[] }>("s_feed", { items: [] });
  return Array.isArray(d.items) ? d.items : [];
};
const saveFeed = (items: FeedItem[]) =>
  saveUser("s_feed", { items: items.slice(0, FEED_CAP) } as unknown as Record<string, unknown>);

const loadSocial = (id: string) =>
  readDoc<TrackSocial>(`s_t_${id}`, { likes: [], comments: [], plays: 0, reports: [] });
const saveSocial = (id: string, d: TrackSocial) =>
  saveUser(`s_t_${id}`, d as unknown as Record<string, unknown>);

const loadProfile = (pid: string) =>
  readDoc<Profile>(`s_u_${pid}`, {
    name: "",
    bio: "",
    followers: [],
    following: [],
    playlists: [],
    updatedAt: "",
  });
const saveProfile = (pid: string, p: Profile) =>
  saveUser(`s_u_${pid}`, { ...p, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>);

const loadFounder = () =>
  readDoc<FounderDoc>(FOUNDER_KEY, {
    pid: "",
    name: DEFAULT_FOUNDER_NAME,
    bio: DEFAULT_FOUNDER_BIO,
    updatedAt: "",
  });
const saveFounder = (f: FounderDoc) =>
  saveUser(FOUNDER_KEY, { ...f, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>);

const loadSubs = async (): Promise<SubscriberEntry[]> => {
  const d = await readDoc<SubsDoc>(SUBS_KEY, { items: [] });
  return Array.isArray(d.items) ? d.items : [];
};
const saveSubs = (items: SubscriberEntry[]) =>
  saveUser(SUBS_KEY, { items: items.slice(0, SUB_CAP) } as unknown as Record<string, unknown>);

function emailKey(email: string): string {
  return `em:${crypto.createHash("sha256").update(`frostgospel-sub:${email.toLowerCase()}`).digest("hex").slice(0, 20)}`;
}

async function ensureFounderFromOwner(): Promise<FounderDoc> {
  const ctx = currentContext();
  const founder = await loadFounder();
  if (ctx.isOwnerAdmin && ctx.uid && !founder.pid) {
    const pid = pidOf(ctx.userKey);
    const prof = await loadProfile(pid);
    const name = prof.name || DEFAULT_FOUNDER_NAME;
    const bio = prof.bio || DEFAULT_FOUNDER_BIO;
    if (!prof.name || !prof.bio) {
      if (!prof.name) prof.name = name;
      if (!prof.bio) prof.bio = bio;
      saveProfile(pid, prof);
    }
    const next: FounderDoc = { pid, name, bio, updatedAt: new Date().toISOString() };
    saveFounder(next);
    return next;
  }
  return founder;
}

function displayName(p: Profile, pid: string): string {
  return p.name || `Creator ${pid.slice(0, 4)}`;
}

interface OwnerTrack {
  id: string;
  title: string;
  coverUrl: string;
  audioUrl: string;
  stylePrompt: string;
  lyrics: string;
  durationSec: number | null;
  instrumental: boolean;
  model: string;
  createdAt: string;
  isPublic?: boolean;
  engine?: string;
}

function ownerTracks(userKey: string): OwnerTrack[] {
  const d = getCachedUser(userKey) as { tracks?: OwnerTrack[] } | null;
  return Array.isArray(d?.tracks) ? d!.tracks! : [];
}

/** Public shape sent to the browser (never includes account keys). */
function toPublicItem(it: FeedItem, me: string | null, social?: TrackSocial) {
  return {
    id: it.id,
    pid: it.pid,
    title: it.title,
    coverUrl: it.coverUrl,
    stylePrompt: it.stylePrompt,
    durationSec: it.durationSec,
    instrumental: it.instrumental,
    model: it.model,
    publishedAt: it.publishedAt,
    likeCount: it.likeCount,
    commentCount: it.commentCount,
    plays: it.plays,
    challenge: it.challenge,
    likedByMe: me && social ? social.likes.includes(me) : undefined,
    audioUrl: `/api/social/audio/${it.id}`,
  };
}

function requireMember(req: Request, res: Response): { userKey: string; pid: string } | null {
  const ctx = currentContext();
  if (!ctx.uid) {
    res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in to do this." });
    return null;
  }
  return { userKey: ctx.userKey, pid: pidOf(ctx.userKey) };
}

/** Who owns a published song (server side only, never sent to browsers). */
export async function publicOwnerOf(trackId: string): Promise<string | null> {
  if (!ID_RE.test(trackId)) return null;
  const it = (await loadFeed()).find((i) => i.id === trackId);
  return it ? it.ownerKey : null;
}

export interface PublicSong {
  title: string;
  by: string;
  coverUrl: string;
  lyrics: string;
  model: string;
  ownVoice: boolean;
}
/** What anybody may see of a shared song (server/songPage.ts). Null when it is private, deleted or hidden. */
export async function publicSong(trackId: string): Promise<PublicSong | null> {
  if (!ID_RE.test(trackId)) return null;
  const it = (await loadFeed()).find((i) => i.id === trackId);
  if (!it) return null;
  await loadUser(it.ownerKey);
  const full = ownerTracks(it.ownerKey).find((t) => t.id === trackId);
  return {
    title: it.title,
    by: displayName(await loadProfile(it.pid), it.pid),
    coverUrl: full?.coverUrl || it.coverUrl,
    lyrics: full?.lyrics || "",
    model: it.model,
    ownVoice: /my-voice/.test(full?.engine || ""),
  };
}

/** Called when an owner deletes a song, so it also leaves the community feed. */
export async function removeFromFeed(trackId: string, ownerKey: string): Promise<void> {
  const feed = await loadFeed();
  const next = feed.filter((i) => !(i.id === trackId && i.ownerKey === ownerKey));
  if (next.length !== feed.length) saveFeed(next);
}

/**
 * Changes run one at a time. Without this, two people playing or liking at the same moment
 * could both read "5" and both save "6", and one of them would be lost.
 */
let lastWrite: Promise<void> = Promise.resolve();
function oneAtATime(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const before = lastWrite;
  lastWrite = new Promise<void>((done) => {
    res.once("finish", done);
    res.once("close", done);
  });
  void before.then(() => next());
}

export function registerSocialRoutes(app: Express): void {
  app.use("/api/social", oneAtATime);

  // ---- My stats (only your own, only real counts) ---------------------------
  app.get("/api/social/stats", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    // isPublic is set (true or false) once a song has ever been shared.
    const shared = ownerTracks(who.userKey).filter((t) => t.isPublic !== undefined).slice(0, 300);
    const songs = await Promise.all(shared.map(async (t) => ({ track: t, social: await loadSocial(t.id) })));
    const names = new Map<string, string>();
    const stats = buildStats({
      pid: who.pid,
      days: parseDays(req.query.days),
      today: lagosDayOf(),
      profile: await loadProfile(who.pid),
      songs,
    });
    for (const c of stats.recentComments) {
      if (!names.has(c.pid)) names.set(c.pid, displayName(await loadProfile(c.pid), c.pid));
      c.name = names.get(c.pid)!;
    }
    res.json(stats);
  });

  // ---- Feed -----------------------------------------------------------------
  app.get("/api/social/feed", async (req: Request, res: Response) => {
    const ctx = currentContext();
    const me = ctx.uid ? pidOf(ctx.userKey) : null;
    const sort = req.query.sort === "top" ? "top" : "new";
    const q = clean(req.query.q, 80).toLowerCase();
    const by = typeof req.query.by === "string" && PID_RE.test(req.query.by) ? req.query.by : "";
    const following = req.query.following === "1" && me ? (await loadProfile(me)).following : null;
    let items = await loadFeed();
    const challengeOnly = req.query.challenge === "1";
    if (challengeOnly) {
      const today = lagosDayOf();
      items = items.filter((i) => i.challenge === today);
    }
    if (by) items = items.filter((i) => i.pid === by);
    if (following) items = items.filter((i) => following.includes(i.pid));
    if (q) items = items.filter((i) => `${i.title} ${i.stylePrompt}`.toLowerCase().includes(q));
    if (sort === "top" || challengeOnly) {
      items = [...items].sort(
        (a, b) => b.likeCount * 5 + b.plays + b.commentCount * 3 - (a.likeCount * 5 + a.plays + a.commentCount * 3)
      );
    }
    const page = items.slice(0, 60);
    const founder = await ensureFounderFromOwner();
    const names = new Map<string, string>();
    const out = [];
    for (const it of page) {
      if (!names.has(it.pid)) names.set(it.pid, displayName(await loadProfile(it.pid), it.pid));
      const social = me ? await loadSocial(it.id) : undefined;
      out.push({
        ...toPublicItem(it, me, social),
        ownerName: names.get(it.pid),
        isOfficial: Boolean(founder.pid && it.pid === founder.pid),
      });
    }
    res.json({ items: out, signedIn: Boolean(me), myPid: me, founderPid: founder.pid || null });
  });

  // ---- Official creator (Follow + Subscribe) --------------------------------
  app.get("/api/social/founder", async (_req: Request, res: Response) => {
    const ctx = currentContext();
    const me = ctx.uid ? pidOf(ctx.userKey) : null;
    const founder = await ensureFounderFromOwner();
    const subs = await loadSubs();
    const profile = founder.pid ? await loadProfile(founder.pid) : null;
    const feed = founder.pid ? await loadFeed() : [];
    const songs = founder.pid ? feed.filter((i) => i.pid === founder.pid) : [];
    try {
      await loadPublicLinks();
    } catch {
      // ignore if links doc isn't loaded yet
    }
    const links = resolvePublicLinks();
    const myEmail = ctx.email ? ctx.email.trim().toLowerCase() : "";
    const myEmailKey = myEmail ? emailKey(myEmail) : "";
    const subscribedByMe = Boolean(
      (me && subs.some((s) => s.pid === me)) || (myEmailKey && subs.some((s) => s.key === myEmailKey))
    );
    res.json({
      pid: founder.pid || null,
      name: (profile && profile.name) || founder.name || DEFAULT_FOUNDER_NAME,
      bio: (profile && profile.bio) || founder.bio || DEFAULT_FOUNDER_BIO,
      followers: profile ? profile.followers.length : 0,
      songCount: songs.length,
      subscribers: subs.length,
      followedByMe: Boolean(me && profile && profile.followers.includes(me)),
      subscribedByMe,
      isMe: Boolean(me && founder.pid && me === founder.pid),
      youtubeUrl: links.youtubeUrl,
      facebookUrl: links.facebookUrl,
    });
  });

  app.post("/api/social/founder/claim", async (req: Request, res: Response) => {
    const ctx = currentContext();
    if (!ctx.uid) {
      res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in first." });
      return;
    }
    if (!ctx.isOwnerAdmin) {
      res.status(403).json({ error: "Only the FrostGospel owner can update the official creator profile." });
      return;
    }
    const pid = pidOf(ctx.userKey);
    const prof = await loadProfile(pid);
    const name = clean(req.body?.name, 40) || prof.name || DEFAULT_FOUNDER_NAME;
    const bio = typeof req.body?.bio === "string" ? clean(req.body.bio, 240) : prof.bio || DEFAULT_FOUNDER_BIO;
    prof.name = name;
    prof.bio = bio;
    saveProfile(pid, prof);
    const next: FounderDoc = { pid, name, bio, updatedAt: new Date().toISOString() };
    saveFounder(next);
    res.json({ ok: true, pid, name, bio, followers: prof.followers.length });
  });

  app.post("/api/social/subscribe", async (req: Request, res: Response) => {
    const ctx = currentContext();
    const me = ctx.uid ? pidOf(ctx.userKey) : null;
    const rawEmail = clean(req.body?.email, 160).toLowerCase();
    const rawName = clean(req.body?.name, 60);
    const rateKey = me ? `sub:${me}` : `subip:${req.ip || "anon"}`;
    if (!allow(rateKey, 20, 60_000)) {
      res.status(429).json({ error: "Too many attempts. Please try again in a minute." });
      return;
    }

    const subs = await loadSubs();

    // Case 1: signed-in 1-click subscribe / unsubscribe toggle
    if (me && !rawEmail) {
      const existingIdx = subs.findIndex((s) => s.pid === me);
      const wantOff = req.body?.subscribe === false || (req.body?.subscribe === undefined && existingIdx >= 0);
      if (wantOff) {
        if (existingIdx >= 0) subs.splice(existingIdx, 1);
        saveSubs(subs);
        res.json({ subscribed: false, subscribers: subs.length });
        return;
      }
      if (existingIdx >= 0) {
        res.json({ subscribed: true, subscribers: subs.length });
        return;
      }
      if (subs.length >= SUB_CAP) {
        res.status(400).json({ error: "Subscriber list is full right now." });
        return;
      }
      const prof = await loadProfile(me);
      const memberEmail = ctx.email && EMAIL_RE.test(ctx.email.trim()) ? ctx.email.trim().toLowerCase() : "";
      subs.push({
        key: `pid:${me}`,
        pid: me,
        name: rawName || displayName(prof, me),
        email: memberEmail,
        at: new Date().toISOString(),
      });
      saveSubs(subs);
      res.json({ subscribed: true, subscribers: subs.length });
      return;
    }

    // Case 2: email subscription (landing page or signed-in user adding an email)
    if (!rawEmail || !EMAIL_RE.test(rawEmail)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const key = emailKey(rawEmail);
    const existing = subs.find((s) => s.key === key || s.email === rawEmail || (me && s.pid === me));
    if (existing) {
      if (me && !existing.pid) existing.pid = me;
      if (!existing.email) existing.email = rawEmail;
      if (rawName && !existing.name) existing.name = rawName;
      saveSubs(subs);
      res.json({ subscribed: true, subscribers: subs.length, alreadySubscribed: true });
      return;
    }
    if (subs.length >= SUB_CAP) {
      res.status(400).json({ error: "Subscriber list is full right now." });
      return;
    }
    subs.push({
      key,
      ...(me ? { pid: me } : {}),
      name: rawName || rawEmail.split("@")[0].slice(0, 40),
      email: rawEmail,
      at: new Date().toISOString(),
    });
    saveSubs(subs);
    res.json({ subscribed: true, subscribers: subs.length, alreadySubscribed: false });
  });

  app.get("/api/social/admin/subscribers", async (_req: Request, res: Response) => {
    const ctx = currentContext();
    if (!ctx.uid) {
      res.status(401).json({ code: "SIGN_IN_REQUIRED", error: "Please sign in first." });
      return;
    }
    if (!ctx.isOwnerAdmin) {
      res.status(403).json({ error: "Owner access only." });
      return;
    }
    const founder = await ensureFounderFromOwner();
    const prof = founder.pid ? await loadProfile(founder.pid) : null;
    const subs = await loadSubs();
    res.json({
      founder: {
        pid: founder.pid || null,
        name: (prof && prof.name) || founder.name,
        bio: (prof && prof.bio) || founder.bio,
        followers: prof ? prof.followers.length : 0,
      },
      count: subs.length,
      items: [...subs]
        .sort((a, b) => (b.at || "").localeCompare(a.at || ""))
        .slice(0, 500)
        .map((s) => ({ name: s.name, email: s.email || "", at: s.at })),
    });
  });

  // ---- Daily challenge ----------------------------------------------------------
  app.get("/api/social/challenge", async (_req: Request, res: Response) => {
    const ctx = currentContext();
    const me = ctx.uid ? pidOf(ctx.userKey) : null;
    const day = lagosDayOf();
    const entries = (await loadFeed()).filter((i) => i.challenge === day);
    res.json({
      ...challengeForDay(day),
      entries: entries.length,
      entered: me ? entries.some((i) => i.pid === me) : false,
    });
  });

  // ---- Publish / unpublish ----------------------------------------------------
  app.post("/api/social/publish", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    if (!allow(`pub:${who.userKey}`, 40, 60 * 60 * 1000)) {
      res.status(429).json({ error: "Too many changes this hour. Please wait a little." });
      return;
    }
    const trackId = clean(req.body?.trackId, 64);
    const publish = req.body?.publish !== false;
    if (!ID_RE.test(trackId)) {
      res.status(400).json({ error: "Invalid track." });
      return;
    }
    const data = getCachedUser(who.userKey) as { tracks?: OwnerTrack[] } | null;
    const tracks = Array.isArray(data?.tracks) ? data!.tracks! : [];
    const track = tracks.find((t) => t.id === trackId);
    if (!track) {
      res.status(404).json({ error: "Song not found in your library." });
      return;
    }
    const name = clean(req.body?.displayName, 40);
    const profile = await loadProfile(who.pid);
    if (name && !profile.name) {
      profile.name = name;
      saveProfile(who.pid, profile);
    }
    let feed = await loadFeed();
    const enterChallenge = publish && req.body?.challenge === true;
    if (publish) {
      const existing = feed.find((i) => i.id === trackId);
      if (existing && enterChallenge && existing.challenge !== lagosDayOf()) {
        existing.challenge = lagosDayOf();
        saveFeed(feed);
      }
      if (!existing) {
        const hostedCover = /^https?:\/\//.test(track.coverUrl);
        const item: FeedItem = {
          id: track.id,
          ownerKey: who.userKey,
          pid: who.pid,
          title: track.title.slice(0, 80),
          coverUrl: hostedCover ? track.coverUrl : track.coverUrl.slice(0, 300),
          stylePrompt: (track.stylePrompt || "").slice(0, 200),
          durationSec: track.durationSec,
          instrumental: Boolean(track.instrumental),
          model: track.model,
          createdAt: track.createdAt,
          publishedAt: new Date().toISOString(),
          likeCount: 0,
          commentCount: 0,
          plays: 0,
          ...(enterChallenge ? { challenge: lagosDayOf() } : {}),
        };
        feed = [item, ...feed];
        const social = await loadSocial(trackId);
        item.likeCount = social.likes.length;
        item.commentCount = social.comments.length;
        item.plays = social.plays;
        saveFeed(feed);
      }
    } else {
      feed = feed.filter((i) => !(i.id === trackId && i.pid === who.pid));
      saveFeed(feed);
    }
    saveUser(who.userKey, {
      ...(data as Record<string, unknown>),
      tracks: tracks.map((t) => (t.id === trackId ? { ...t, isPublic: publish } : t)),
    });
    res.json({ ok: true, isPublic: publish });
  });

  // ---- One song: lyrics + comments -------------------------------------------
  app.get("/api/social/tracks/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: "Invalid song." });
      return;
    }
    const feed = await loadFeed();
    const it = feed.find((i) => i.id === id);
    if (!it) {
      res.status(404).json({ error: "This song is no longer public." });
      return;
    }
    const ctx = currentContext();
    const me = ctx.uid ? pidOf(ctx.userKey) : null;
    await loadUser(it.ownerKey);
    const full = ownerTracks(it.ownerKey).find((t) => t.id === id);
    const social = await loadSocial(id);
    const ownerName = displayName(await loadProfile(it.pid), it.pid);
    res.json({
      item: { ...toPublicItem(it, me, social), ownerName },
      lyrics: full?.lyrics || "",
      comments: social.comments.slice(-100).map((c) => ({ ...c, mine: c.pid === me })),
    });
  });

  app.post("/api/social/tracks/:id/like", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const id = String(req.params.id);
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: "Invalid song." });
      return;
    }
    const feed = await loadFeed();
    const it = feed.find((i) => i.id === id);
    if (!it) {
      res.status(404).json({ error: "This song is no longer public." });
      return;
    }
    const social = await loadSocial(id);
    const has = social.likes.includes(who.pid);
    if (!has && it.pid === who.pid) {
      res.status(400).json({ error: "This is your own song, so your like does not count." });
      return;
    }
    social.likes = has ? social.likes.filter((p) => p !== who.pid) : [...social.likes, who.pid];
    const { [who.pid]: _day, ...likeDays } = social.likeDays || {};
    social.likeDays = has ? likeDays : { ...likeDays, [who.pid]: lagosDayOf() };
    saveSocial(id, social);
    it.likeCount = social.likes.length;
    saveFeed(feed);
    res.json({ liked: !has, likeCount: it.likeCount });
  });

  app.post("/api/social/tracks/:id/play", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: "Invalid song." });
      return;
    }
    const ctx = currentContext();
    const feed = await loadFeed();
    const it = feed.find((i) => i.id === id);
    if (!it) {
      res.status(404).json({ error: "This song is no longer public." });
      return;
    }
    // The browser reports a play only after real listening (src/lib/listenTracker.ts).
    // Not counted: the artist's own plays, callers with no identity, and a repeat within 5 minutes.
    if (ctx.userKey === "anon" || it.ownerKey === ctx.userKey || !allow(`play:${ctx.userKey}:${id}`, 1, 5 * 60 * 1000)) {
      res.json({ counted: false });
      return;
    }
    const social = await loadSocial(id);
    social.plays += 1;
    social.playDays = bumpDay(social.playDays, lagosDayOf());
    const listener = pidOf(ctx.userKey).slice(0, 12);
    const listeners = social.listeners || [];
    if (!listeners.includes(listener) && listeners.length < LISTENER_CAP) social.listeners = [...listeners, listener];
    saveSocial(id, social);
    it.plays = social.plays;
    saveFeed(feed);
    res.json({ counted: true, plays: it.plays });
  });

  // ---- Comments -----------------------------------------------------------------
  app.post("/api/social/tracks/:id/comments", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const id = String(req.params.id);
    const text = clean(req.body?.text, 500);
    if (!ID_RE.test(id) || !text) {
      res.status(400).json({ error: "Write a comment first." });
      return;
    }
    if (!allow(`cmt:${who.userKey}`, 20, 60 * 60 * 1000)) {
      res.status(429).json({ error: "You're commenting very fast. Please wait a little." });
      return;
    }
    const feed = await loadFeed();
    const it = feed.find((i) => i.id === id);
    if (!it) {
      res.status(404).json({ error: "This song is no longer public." });
      return;
    }
    const profile = await loadProfile(who.pid);
    const social = await loadSocial(id);
    const comment: Comment = {
      id: crypto.randomBytes(6).toString("hex"),
      pid: who.pid,
      name: displayName(profile, who.pid),
      text,
      at: new Date().toISOString(),
    };
    social.comments = [...social.comments, comment].slice(-COMMENT_CAP);
    saveSocial(id, social);
    it.commentCount = social.comments.length;
    saveFeed(feed);
    res.json({ comment: { ...comment, mine: true }, commentCount: it.commentCount });
  });

  app.delete("/api/social/tracks/:id/comments/:cid", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const id = String(req.params.id);
    const cid = String(req.params.cid);
    if (!ID_RE.test(id) || !ID_RE.test(cid)) {
      res.status(400).json({ error: "Invalid request." });
      return;
    }
    const feed = await loadFeed();
    const it = feed.find((i) => i.id === id);
    const social = await loadSocial(id);
    const c = social.comments.find((x) => x.id === cid);
    if (!c) {
      res.status(404).json({ error: "Comment not found." });
      return;
    }
    const isSongOwner = it?.pid === who.pid;
    if (c.pid !== who.pid && !isSongOwner && !currentContext().isOwnerAdmin) {
      res.status(403).json({ error: "You can only delete your own comments." });
      return;
    }
    social.comments = social.comments.filter((x) => x.id !== cid);
    saveSocial(id, social);
    if (it) {
      it.commentCount = social.comments.length;
      saveFeed(feed);
    }
    res.json({ ok: true });
  });

  // ---- Reports + admin takedown -----------------------------------------------------
  app.post("/api/social/tracks/:id/report", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const id = String(req.params.id);
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: "Invalid song." });
      return;
    }
    const social = await loadSocial(id);
    if (!social.reports.includes(who.pid)) social.reports.push(who.pid);
    saveSocial(id, social);
    // Five different people reporting hides the song until the owner admin reviews it.
    if (social.reports.length >= 5) {
      saveFeed((await loadFeed()).filter((i) => i.id !== id));
    }
    res.json({ ok: true });
  });

  app.delete("/api/social/feed/:id", async (req: Request, res: Response) => {
    if (!currentContext().isOwnerAdmin) {
      res.status(403).json({ error: "Admin only." });
      return;
    }
    const id = String(req.params.id);
    if (!ID_RE.test(id)) {
      res.status(400).json({ error: "Invalid song." });
      return;
    }
    saveFeed((await loadFeed()).filter((i) => i.id !== id));
    res.json({ ok: true });
  });

  // ---- Profiles + follows -----------------------------------------------------------
  app.get("/api/social/profiles/:pid", async (req: Request, res: Response) => {
    const pid = String(req.params.pid);
    if (!PID_RE.test(pid)) {
      res.status(400).json({ error: "Invalid profile." });
      return;
    }
    const ctx = currentContext();
    const me = ctx.uid ? pidOf(ctx.userKey) : null;
    const p = await loadProfile(pid);
    const founder = await ensureFounderFromOwner();
    const isOfficial = Boolean(founder.pid && pid === founder.pid);
    const subs = isOfficial ? await loadSubs() : [];
    const feed = await loadFeed();
    const songs = feed.filter((i) => i.pid === pid);
    const myEmail = ctx.email ? ctx.email.trim().toLowerCase() : "";
    const myEmailKey = myEmail ? emailKey(myEmail) : "";
    res.json({
      pid,
      name: displayName(p, pid),
      bio: p.bio,
      followers: p.followers.length,
      following: p.following.length,
      songCount: songs.length,
      totalPlays: songs.reduce((n, s) => n + s.plays, 0),
      totalLikes: songs.reduce((n, s) => n + s.likeCount, 0),
      followedByMe: me ? p.followers.includes(me) : false,
      isMe: me === pid,
      isOfficial,
      ...(isOfficial
        ? {
            subscribers: subs.length,
            subscribedByMe: Boolean(
              (me && subs.some((s) => s.pid === me)) || (myEmailKey && subs.some((s) => s.key === myEmailKey))
            ),
          }
        : {}),
    });
  });

  app.put("/api/social/profile", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const p = await loadProfile(who.pid);
    const name = clean(req.body?.name, 40);
    if (name) p.name = name;
    if (typeof req.body?.bio === "string") p.bio = clean(req.body.bio, 240);
    saveProfile(who.pid, p);
    res.json({ name: displayName(p, who.pid), bio: p.bio });
  });

  app.post("/api/social/profiles/:pid/follow", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const pid = String(req.params.pid);
    if (!PID_RE.test(pid) || pid === who.pid) {
      res.status(400).json({ error: "You can't follow this profile." });
      return;
    }
    const target = await loadProfile(pid);
    const mine = await loadProfile(who.pid);
    const has = target.followers.includes(who.pid);
    if (!has && (target.followers.length >= FOLLOW_CAP || mine.following.length >= FOLLOW_CAP)) {
      res.status(400).json({ error: "Follow limit reached." });
      return;
    }
    target.followers = has ? target.followers.filter((p) => p !== who.pid) : [...target.followers, who.pid];
    const { [who.pid]: _joined, ...followDays } = target.followDays || {};
    target.followDays = has ? followDays : { ...followDays, [who.pid]: lagosDayOf() };
    mine.following = has ? mine.following.filter((p) => p !== pid) : [...mine.following, pid];
    saveProfile(pid, target);
    saveProfile(who.pid, mine);
    res.json({ following: !has, followers: target.followers.length });
  });

  // ---- Playlists -------------------------------------------------------------------------
  async function resolvePlaylist(pl: Playlist, me: string | null) {
    const feed = await loadFeed();
    const items = [];
    for (const ref of pl.items) {
      const it = feed.find((i) => i.id === ref.trackId);
      if (!it) continue;
      items.push({ ...toPublicItem(it, me), ownerName: displayName(await loadProfile(it.pid), it.pid) });
    }
    return { id: pl.id, name: pl.name, createdAt: pl.createdAt, count: items.length, items };
  }

  app.get("/api/social/playlists", async (_req: Request, res: Response) => {
    const who = requireMember(_req, res);
    if (!who) return;
    const p = await loadProfile(who.pid);
    const out = [];
    for (const pl of p.playlists) out.push(await resolvePlaylist(pl, who.pid));
    res.json({ playlists: out });
  });

  app.post("/api/social/playlists", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const name = clean(req.body?.name, 60);
    if (!name) {
      res.status(400).json({ error: "Give your playlist a name." });
      return;
    }
    const p = await loadProfile(who.pid);
    if (p.playlists.length >= PLAYLIST_CAP) {
      res.status(400).json({ error: `You can have up to ${PLAYLIST_CAP} playlists.` });
      return;
    }
    const pl: Playlist = {
      id: crypto.randomBytes(5).toString("hex"),
      name,
      items: [],
      createdAt: new Date().toISOString(),
    };
    p.playlists = [...p.playlists, pl];
    saveProfile(who.pid, p);
    res.json({ playlist: await resolvePlaylist(pl, who.pid) });
  });

  app.delete("/api/social/playlists/:plid", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const p = await loadProfile(who.pid);
    p.playlists = p.playlists.filter((x) => x.id !== String(req.params.plid));
    saveProfile(who.pid, p);
    res.json({ ok: true });
  });

  app.post("/api/social/playlists/:plid/tracks", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const trackId = clean(req.body?.trackId, 64);
    if (!ID_RE.test(trackId) || !(await loadFeed()).some((i) => i.id === trackId)) {
      res.status(404).json({ error: "Only public songs can be added to a playlist." });
      return;
    }
    const p = await loadProfile(who.pid);
    const pl = p.playlists.find((x) => x.id === String(req.params.plid));
    if (!pl) {
      res.status(404).json({ error: "Playlist not found." });
      return;
    }
    if (pl.items.length >= PLAYLIST_TRACK_CAP) {
      res.status(400).json({ error: "This playlist is full." });
      return;
    }
    if (!pl.items.some((x) => x.trackId === trackId)) pl.items.push({ trackId });
    saveProfile(who.pid, p);
    res.json({ playlist: await resolvePlaylist(pl, who.pid) });
  });

  app.delete("/api/social/playlists/:plid/tracks/:trackId", async (req: Request, res: Response) => {
    const who = requireMember(req, res);
    if (!who) return;
    const p = await loadProfile(who.pid);
    const pl = p.playlists.find((x) => x.id === String(req.params.plid));
    if (!pl) {
      res.status(404).json({ error: "Playlist not found." });
      return;
    }
    pl.items = pl.items.filter((x) => x.trackId !== String(req.params.trackId));
    saveProfile(who.pid, p);
    res.json({ playlist: await resolvePlaylist(pl, who.pid) });
  });
}
