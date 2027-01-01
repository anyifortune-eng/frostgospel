import { playFullOnError, playUrl } from "../lib/liteAudio";
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  BellRing,
  Flag,
  Heart,
  ListMusic,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readJsonResponse } from "../lib/safeJson";
import { ListenTracker } from "../lib/listenTracker";
import { CoverImage } from "./CoverImage";
import { StatsPanel } from "./StatsPanel";

interface CommunitySong {
  id: string;
  pid: string;
  title: string;
  coverUrl: string;
  stylePrompt: string;
  durationSec: number | null;
  instrumental: boolean;
  publishedAt: string;
  likeCount: number;
  commentCount: number;
  plays: number;
  likedByMe?: boolean;
  audioUrl: string;
  model?: string;
  ownerName?: string;
  isOfficial?: boolean;
}

interface FounderInfo {
  pid: string | null;
  name: string;
  bio: string;
  followers: number;
  songCount: number;
  subscribers: number;
  followedByMe: boolean;
  subscribedByMe: boolean;
  isMe: boolean;
  youtubeUrl: string | null;
  facebookUrl: string | null;
}

interface CommunityComment {
  id: string;
  pid: string;
  name: string;
  text: string;
  at: string;
  mine?: boolean;
}

interface CommunityProfile {
  pid: string;
  name: string;
  bio: string;
  followers: number;
  following: number;
  songCount: number;
  totalPlays: number;
  totalLikes: number;
  followedByMe: boolean;
  isMe: boolean;
  isOfficial?: boolean;
  subscribers?: number;
  subscribedByMe?: boolean;
}

interface CommunityPlaylist {
  id: string;
  name: string;
  count: number;
  items: CommunitySong[];
}

interface ChallengeInfo {
  day: string;
  theme: string;
  brief: string;
  stylePrompt: string;
  entries: number;
  entered: boolean;
}

interface MySong {
  id: string;
  title: string;
  coverUrl: string;
  isPublic?: boolean;
}

interface CommunityViewProps {
  signedIn: boolean;
  defaultName: string;
  myTracks: MySong[];
  onStartChallenge: (c: { theme: string; brief: string; stylePrompt: string }) => void;
  onShared: (trackId: string) => void;
  onRequireSignIn: () => void;
  onToast: (text: string, type?: "ok" | "err") => void;
}

type Tab = "new" | "top" | "challenge" | "following" | "playlists" | "stats";

function fmtDuration(sec: number | null): string {
  if (!sec) return "";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function timeAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await readJsonResponse<T & { error?: string; code?: string }>(res).catch(() => null);
  if (!res.ok) {
    const err = new Error((data && data.error) || "Something went wrong.") as Error & { code?: string };
    err.code = data?.code;
    throw err;
  }
  return data as T;
}

export function CommunityView({ signedIn, defaultName, myTracks, onStartChallenge, onShared, onRequireSignIn, onToast }: CommunityViewProps) {
  const [tab, setTab] = useState<Tab>("new");
  const [query, setQuery] = useState("");
  const [songs, setSongs] = useState<CommunitySong[]>([]);
  const [loading, setLoading] = useState(true);
  const [playlists, setPlaylists] = useState<CommunityPlaylist[]>([]);
  const [openSongId, setOpenSongId] = useState<string | null>(null);
  const [profilePid, setProfilePid] = useState<string | null>(null);
  const [founder, setFounder] = useState<FounderInfo | null>(null);
  const [founderBusy, setFounderBusy] = useState<"follow" | "sub" | null>(null);
  const [challenge, setChallenge] = useState<ChallengeInfo | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [queue, setQueue] = useState<CommunitySong[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listenRef = useRef(new ListenTracker());

  const toast = useCallback((m: string, t: "ok" | "err" = "ok") => onToast(m, t), [onToast]);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "stats" && !profilePid) {
        // The stats page loads its own numbers.
      } else if (tab === "playlists") {
        if (signedIn) {
          const r = await api<{ playlists: CommunityPlaylist[] }>("/api/social/playlists");
          setPlaylists(r.playlists);
        }
      } else {
        const params = new URLSearchParams({ sort: tab === "top" ? "top" : "new" });
        if (tab === "following") params.set("following", "1");
        if (tab === "challenge") params.set("challenge", "1");
        if (query.trim()) params.set("q", query.trim());
        if (profilePid) params.set("by", profilePid);
        const r = await api<{ items: CommunitySong[] }>(`/api/social/feed?${params}`);
        setSongs(r.items);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not load the community.", "err");
    } finally {
      setLoading(false);
    }
  }, [tab, query, profilePid, signedIn, toast]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadFeed(), query ? 300 : 0);
    return () => window.clearTimeout(t);
  }, [loadFeed, query]);

  useEffect(() => () => audioRef.current?.pause(), []);

  const loadFounder = useCallback(() => {
    void api<FounderInfo>("/api/social/founder").then(setFounder).catch(() => undefined);
  }, []);
  useEffect(() => {
    loadFounder();
  }, [loadFounder, signedIn]);

  const toggleFollowFounder = async () => {
    if (!founder?.pid) return;
    if (!signedIn) return onRequireSignIn();
    setFounderBusy("follow");
    try {
      const r = await api<{ following: boolean; followers: number }>(`/api/social/profiles/${founder.pid}/follow`, "POST");
      setFounder((prev) => (prev ? { ...prev, followedByMe: r.following, followers: r.followers } : prev));
      toast(r.following ? `Following ${founder.name}.` : `Unfollowed ${founder.name}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update follow.", "err");
    } finally {
      setFounderBusy(null);
    }
  };

  const toggleSubscribeFounder = async () => {
    if (!signedIn) return onRequireSignIn();
    setFounderBusy("sub");
    try {
      const r = await api<{ subscribed: boolean; subscribers: number }>("/api/social/subscribe", "POST", {
        subscribe: !founder?.subscribedByMe,
      });
      setFounder((prev) => (prev ? { ...prev, subscribedByMe: r.subscribed, subscribers: r.subscribers } : prev));
      toast(r.subscribed ? "Subscribed for new songs and updates." : "Unsubscribed.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update subscription.", "err");
    } finally {
      setFounderBusy(null);
    }
  };

  const loadChallenge = useCallback(() => {
    void api<ChallengeInfo>("/api/social/challenge").then(setChallenge).catch(() => undefined);
  }, []);
  useEffect(() => {
    loadChallenge();
  }, [loadChallenge, signedIn]);

  const enterChallenge = async (trackId: string) => {
    try {
      await api("/api/social/publish", "POST", { trackId, publish: true, challenge: true, displayName: defaultName });
      onShared(trackId);
      setPickerOpen(false);
      toast("Your song is in today's challenge.");
      loadChallenge();
      if (tab === "challenge") void loadFeed();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not enter the challenge.", "err");
    }
  };

  // Keep the "Add to playlist" menu filled even when the playlists tab is closed.
  useEffect(() => {
    if (!signedIn) {
      setPlaylists([]);
      return;
    }
    void api<{ playlists: CommunityPlaylist[] }>("/api/social/playlists")
      .then((r) => setPlaylists(r.playlists))
      .catch(() => undefined);
  }, [signedIn]);

  const playSong = useCallback(
    (song: CommunitySong, list?: CommunitySong[]) => {
      const el = audioRef.current;
      if (!el) return;
      if (playingId === song.id) {
        if (el.paused) void el.play();
        else el.pause();
        return;
      }
      if (list) setQueue(list);
      el.src = playUrl(song.audioUrl);
      playFullOnError(el, song.audioUrl);
      setPlayingId(song.id);
      void el.play().catch(() => toast("Could not play this song.", "err"));
      listenRef.current.start();
    },
    [playingId, toast]
  );

  const playNext = useCallback(() => {
    const idx = queue.findIndex((s) => s.id === playingId);
    const next = idx >= 0 ? queue[idx + 1] : undefined;
    if (next) playSong(next);
    else setIsPlaying(false);
  }, [queue, playingId, playSong]);

  const patchSong = (id: string, patch: Partial<CommunitySong>) => {
    setSongs((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setPlaylists((prev) =>
      prev.map((p) => ({ ...p, items: p.items.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
    );
  };

  const toggleLike = async (song: CommunitySong) => {
    if (!signedIn) return onRequireSignIn();
    try {
      const r = await api<{ liked: boolean; likeCount: number }>(`/api/social/tracks/${song.id}/like`, "POST");
      patchSong(song.id, { likedByMe: r.liked, likeCount: r.likeCount });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not like.", "err");
    }
  };

  const openSong = songs.find((s) => s.id === openSongId) || playlists.flatMap((p) => p.items).find((s) => s.id === openSongId) || null;
  const visibleSongs = useMemo(() => songs, [songs]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(e) => {
          if (!playingId || !listenRef.current.update(e.currentTarget.currentTime, e.currentTarget.duration)) return;
          const id = playingId;
          void api<{ counted: boolean; plays?: number }>(`/api/social/tracks/${id}/play`, "POST")
            .then((r) => r.counted && r.plays !== undefined && patchSong(id, { plays: r.plays }))
            .catch(() => undefined);
        }}
        onEnded={() => {
          listenRef.current.start();
          playNext();
        }}
        preload="none"
      />

      {profilePid ? (
        <ProfileHeader
          pid={profilePid}
          signedIn={signedIn}
          defaultName={defaultName}
          onBack={() => setProfilePid(null)}
          onRequireSignIn={onRequireSignIn}
          toast={toast}
        />
      ) : (
        <div className="space-y-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-white">Community</h1>
            <p className="text-xs text-slate-400 mt-1">
              Songs shared by FrostGospel creators. Listen, like, comment, and follow your favourites.
            </p>
          </div>
          {founder && tab !== "stats" && (
            <section
              className="rounded-xl border border-[#FFD67A]/25 bg-gradient-to-br from-[#17161B] to-[#0C1016] p-4 flex flex-wrap items-center gap-3.5"
              aria-label="Official FrostGospel creator"
            >
              <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#FFD67A]/40 to-[#7DD3FC]/20 border border-[#FFD67A]/40 flex items-center justify-center text-sm font-bold text-white shrink-0">
                {founder.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => founder.pid && setProfilePid(founder.pid)}
                    className={`font-display text-sm font-semibold text-white truncate ${founder.pid ? "hover:text-[#FFD67A]" : "cursor-default"}`}
                  >
                    {founder.name}
                  </button>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#7DD3FC]">
                    <BadgeCheck className="w-3.5 h-3.5" /> Official
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{founder.bio}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-slate-400">
                  <span><b className="text-white">{founder.followers}</b> followers</span>
                  <span><b className="text-white">{founder.subscribers}</b> subscribers</span>
                  {founder.songCount > 0 && (
                    <span><b className="text-white">{founder.songCount}</b> songs</span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {founder.pid && !founder.isMe && (
                  <button
                    type="button"
                    disabled={founderBusy === "follow"}
                    onClick={() => void toggleFollowFounder()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors disabled:opacity-60 ${
                      founder.followedByMe
                        ? "border border-[#7DD3FC]/40 text-[#7DD3FC] bg-[#7DD3FC]/10"
                        : "bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC]"
                    }`}
                  >
                    {founder.followedByMe ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                    {founder.followedByMe ? "Following" : "Follow"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={founderBusy === "sub"}
                  onClick={() => void toggleSubscribeFounder()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors disabled:opacity-60 ${
                    founder.subscribedByMe
                      ? "border border-[#FFD67A]/40 text-[#FFD67A] bg-[#FFD67A]/10"
                      : "bg-[#FFD67A] text-[#0A0D12] hover:bg-white"
                  }`}
                >
                  {founder.subscribedByMe ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                  {founder.subscribedByMe ? "Subscribed" : "Subscribe"}
                </button>
                {founder.pid && (
                  <button
                    type="button"
                    onClick={() => setProfilePid(founder.pid)}
                    className="px-2.5 py-1.5 rounded-md border border-white/[0.1] text-xs text-slate-300 hover:text-white"
                  >
                    Profile
                  </button>
                )}
                {founder.youtubeUrl && (
                  <a
                    href={founder.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-md border border-white/[0.1] text-xs text-slate-300 hover:text-white"
                  >
                    YouTube
                  </a>
                )}
                {founder.facebookUrl && (
                  <a
                    href={founder.facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-md border border-white/[0.1] text-xs text-slate-300 hover:text-white"
                  >
                    Facebook
                  </a>
                )}
              </div>
            </section>
          )}
          {challenge && tab !== "stats" && (
            <section className="rounded-xl border border-[#7DD3FC]/30 bg-gradient-to-br from-[#101A28] to-[#0C1016] p-4" aria-label="Daily song challenge">
              <p className="text-[11px] font-medium text-[#7DD3FC]">Today's song challenge</p>
              <h2 className="font-display text-lg font-semibold text-white mt-0.5">{challenge.theme}</h2>
              <p className="text-xs text-slate-300 mt-1">{challenge.brief}</p>
              <p className="text-[11px] text-slate-500 mt-1">Try: {challenge.stylePrompt}</p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => onStartChallenge(challenge)}
                  className="px-3 py-1.5 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-medium"
                >
                  Make a song for it
                </button>
                <button
                  type="button"
                  onClick={() => (signedIn ? setPickerOpen(true) : onRequireSignIn())}
                  className="px-3 py-1.5 rounded-md border border-[#7DD3FC]/40 text-[#BAE6FD] hover:bg-[#7DD3FC]/10 text-xs font-medium"
                >
                  {challenge.entered ? "Enter another song" : "Enter with a song"}
                </button>
                <button type="button" onClick={() => setTab("challenge")} className="text-[11px] text-slate-400 hover:text-white">
                  See {challenge.entries} {challenge.entries === 1 ? "entry" : "entries"}
                </button>
              </div>
            </section>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["new", "New"],
                ["top", "Top"],
                ["challenge", "Challenge"],
                ["following", "Following"],
                ["playlists", "My playlists"],
                ["stats", "My stats"],
              ] as Array<[Tab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if ((id === "following" || id === "playlists" || id === "stats") && !signedIn) return onRequireSignIn();
                  setTab(id);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  tab === id
                    ? "bg-[#7DD3FC]/10 border-[#7DD3FC]/40 text-[#7DD3FC]"
                    : "border-white/[0.08] text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
            {tab !== "playlists" && tab !== "stats" && (
              <div className="relative ml-auto w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search songs or styles"
                  className="w-full rounded-md bg-[#090C11] border border-white/[0.08] pl-8 pr-3 py-1.5 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "stats" && !profilePid && signedIn ? (
        <StatsPanel />
      ) : loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-400 py-10 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading
        </div>
      ) : tab === "playlists" && !profilePid ? (
        <PlaylistsPanel
          playlists={playlists}
          setPlaylists={setPlaylists}
          playingId={playingId}
          isPlaying={isPlaying}
          onPlay={playSong}
          onOpen={setOpenSongId}
          toast={toast}
        />
      ) : visibleSongs.length === 0 ? (
        <div className="text-center py-14 border border-dashed border-white/[0.1] rounded-xl">
          <Users className="w-6 h-6 text-slate-600 mx-auto mb-2" />
          <p className="text-sm text-slate-300">
            {tab === "following" ? "Follow creators to see their songs here." : "No songs here yet."}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Open a song in your Library and press Share to Community to be the first.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {visibleSongs.map((song) => {
            const active = playingId === song.id;
            return (
              <li
                key={song.id}
                className="flex gap-3 p-3 rounded-xl bg-[#0C1016] border border-white/[0.07] hover:border-white/[0.14] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => playSong(song, visibleSongs)}
                  aria-label={active && isPlaying ? `Pause ${song.title}` : `Play ${song.title}`}
                  className="relative shrink-0 group"
                >
                  <CoverImage src={song.coverUrl} alt={song.title} className="h-20 w-20 rounded-lg" />
                  <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/45 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
                    {active && isPlaying ? (
                      <Pause className="w-6 h-6 text-white fill-white" />
                    ) : (
                      <Play className="w-6 h-6 text-white fill-white" />
                    )}
                  </span>
                  {active && isPlaying && (
                    <span className="absolute bottom-1 right-1 text-[9px] font-mono bg-[#7DD3FC] text-[#0A0D12] rounded px-1">
                      LIVE
                    </span>
                  )}
                </button>
                <div className="min-w-0 flex-1 flex flex-col">
                  <button
                    type="button"
                    onClick={() => setOpenSongId(song.id)}
                    className="text-left text-sm font-semibold text-white truncate hover:text-[#7DD3FC]"
                  >
                    {song.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => setProfilePid(song.pid)}
                    className="inline-flex items-center gap-1 text-left text-[11px] text-slate-400 hover:text-[#7DD3FC] truncate"
                  >
                    <span className="truncate">{song.ownerName}</span>
                    {song.isOfficial && <BadgeCheck className="w-3 h-3 text-[#7DD3FC] shrink-0" />}
                    <span className="shrink-0">· {timeAgo(song.publishedAt)}</span>
                  </button>
                  <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{song.stylePrompt}</p>
                  <div className="mt-auto flex items-center gap-3 pt-1.5 text-[11px] text-slate-400">
                    <button
                      type="button"
                      onClick={() => void toggleLike(song)}
                      aria-label="Like song"
                      className={`inline-flex items-center gap-1 ${song.likedByMe ? "text-[#7DD3FC]" : "hover:text-white"}`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${song.likedByMe ? "fill-[#7DD3FC]" : ""}`} />
                      {song.likeCount}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenSongId(song.id)}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      {song.commentCount}
                    </button>
                    <span className="inline-flex items-center gap-1">
                      <Play className="w-3 h-3" />
                      {song.plays}
                    </span>
                    <span className="ml-auto font-mono">{fmtDuration(song.durationSec)}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Choose a song to enter" onClick={() => setPickerOpen(false)}>
          <div className="w-full max-w-sm max-h-[80vh] overflow-y-auto rounded-xl bg-[#0F131B] border border-white/[0.1] p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Choose a song to enter</h3>
              <button type="button" onClick={() => setPickerOpen(false)} aria-label="Close" className="p-1 text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">It will also be shared in the Community.</p>
            {myTracks.length === 0 ? (
              <p className="text-xs text-slate-400">You have no songs yet. Make one for today's theme first.</p>
            ) : (
              <ul className="space-y-1.5">
                {myTracks.slice(0, 40).map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => void enterChallenge(t.id)} className="w-full flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white/[0.06] text-left">
                      <CoverImage src={t.coverUrl} alt={t.title} className="h-9 w-9 rounded" />
                      <span className="text-xs text-slate-200 truncate">{t.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {openSong && (
        <SongDrawer
          song={openSong}
          signedIn={signedIn}
          playing={playingId === openSong.id && isPlaying}
          playlists={playlists}
          onPlay={() => playSong(openSong, songs)}
          onClose={() => setOpenSongId(null)}
          onLike={() => void toggleLike(openSong)}
          onOpenProfile={(pid) => {
            setOpenSongId(null);
            setProfilePid(pid);
          }}
          onCounts={(commentCount) => patchSong(openSong.id, { commentCount })}
          onRequireSignIn={onRequireSignIn}
          onPlaylistsChanged={() => {
            if (signedIn) {
              void api<{ playlists: CommunityPlaylist[] }>("/api/social/playlists").then((r) => setPlaylists(r.playlists));
            }
          }}
          toast={toast}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------

function ProfileHeader({
  pid,
  signedIn,
  defaultName,
  onBack,
  onRequireSignIn,
  toast,
}: {
  pid: string;
  signedIn: boolean;
  defaultName: string;
  onBack: () => void;
  onRequireSignIn: () => void;
  toast: (m: string, t?: "ok" | "err") => void;
}) {
  const [p, setP] = useState<CommunityProfile | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");

  useEffect(() => {
    let alive = true;
    void api<CommunityProfile>(`/api/social/profiles/${pid}`)
      .then((r) => {
        if (!alive) return;
        setP(r);
        setName(r.name);
        setBio(r.bio);
      })
      .catch(() => toast("Could not load this profile.", "err"));
    return () => {
      alive = false;
    };
  }, [pid, toast]);

  if (!p) return <div className="h-24 rounded-xl bg-[#0C1016] border border-white/[0.07] animate-pulse" />;

  const follow = async () => {
    if (!signedIn) return onRequireSignIn();
    try {
      const r = await api<{ following: boolean; followers: number }>(`/api/social/profiles/${pid}/follow`, "POST");
      setP({ ...p, followedByMe: r.following, followers: r.followers });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not follow.", "err");
    }
  };

  const subscribe = async () => {
    if (!signedIn) return onRequireSignIn();
    try {
      const r = await api<{ subscribed: boolean; subscribers: number }>("/api/social/subscribe", "POST", {
        subscribe: !p.subscribedByMe,
      });
      setP({ ...p, subscribedByMe: r.subscribed, subscribers: r.subscribers });
      toast(r.subscribed ? "Subscribed for updates." : "Unsubscribed.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update subscription.", "err");
    }
  };

  const save = async () => {
    try {
      const r = await api<{ name: string; bio: string }>("/api/social/profile", "PUT", {
        name: name.trim() || defaultName,
        bio,
      });
      setP({ ...p, name: r.name, bio: r.bio });
      setEditing(false);
      toast("Profile saved.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save.", "err");
    }
  };

  return (
    <div className="rounded-xl bg-[#0C1016] border border-white/[0.07] p-4 space-y-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Community
      </button>
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#7DD3FC]/30 to-[#16202E] border border-white/[0.1] flex items-center justify-center text-lg font-semibold text-white shrink-0">
          {p.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="space-y-2">
              <input
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                aria-label="Display name"
                className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-3 py-1.5 text-sm text-white focus:border-[#7DD3FC]/60 focus:outline-none"
              />
              <textarea
                value={bio}
                maxLength={240}
                rows={2}
                onChange={(e) => setBio(e.target.value)}
                aria-label="Bio"
                placeholder="Tell people about your music"
                className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-3 py-1.5 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none resize-none"
              />
              <div className="flex gap-2">
                <button type="button" onClick={() => void save()} className="px-3 py-1.5 rounded-md bg-[#E6ECF5] text-[#0A0D12] text-xs font-medium hover:bg-[#7DD3FC]">
                  Save
                </button>
                <button type="button" onClick={() => setEditing(false)} className="px-3 py-1.5 rounded-md border border-white/[0.08] text-xs text-slate-400 hover:text-white">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="font-display text-lg font-semibold text-white truncate">{p.name}</h2>
                {p.isOfficial && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#7DD3FC]">
                    <BadgeCheck className="w-3.5 h-3.5" /> Official
                  </span>
                )}
              </div>
              {p.bio && <p className="text-xs text-slate-400 mt-1">{p.bio}</p>}
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-400">
                <span><b className="text-white">{p.songCount}</b> songs</span>
                <span><b className="text-white">{p.followers}</b> followers</span>
                {p.isOfficial && typeof p.subscribers === "number" && (
                  <span><b className="text-white">{p.subscribers}</b> subscribers</span>
                )}
                <span><b className="text-white">{p.totalLikes}</b> likes</span>
                <span><b className="text-white">{p.totalPlays}</b> plays</span>
              </div>
            </>
          )}
        </div>
        {!editing && (
          <div className="flex flex-wrap items-center gap-2">
            {p.isMe ? (
              <button type="button" onClick={() => setEditing(true)} className="px-3 py-1.5 rounded-md border border-white/[0.1] text-xs text-slate-300 hover:text-white">
                Edit profile
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void follow()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  p.followedByMe
                    ? "border border-[#7DD3FC]/40 text-[#7DD3FC] bg-[#7DD3FC]/10"
                    : "bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC]"
                }`}
              >
                {p.followedByMe ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                {p.followedByMe ? "Following" : "Follow"}
              </button>
            )}
            {p.isOfficial && (
              <button
                type="button"
                onClick={() => void subscribe()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
                  p.subscribedByMe
                    ? "border border-[#FFD67A]/40 text-[#FFD67A] bg-[#FFD67A]/10"
                    : "bg-[#FFD67A] text-[#0A0D12] hover:bg-white"
                }`}
              >
                {p.subscribedByMe ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                {p.subscribedByMe ? "Subscribed" : "Subscribe"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------

function SongDrawer({
  song,
  signedIn,
  playing,
  playlists,
  onPlay,
  onClose,
  onLike,
  onOpenProfile,
  onCounts,
  onRequireSignIn,
  onPlaylistsChanged,
  toast,
}: {
  song: CommunitySong;
  signedIn: boolean;
  playing: boolean;
  playlists: CommunityPlaylist[];
  onPlay: () => void;
  onClose: () => void;
  onLike: () => void;
  onOpenProfile: (pid: string) => void;
  onCounts: (commentCount: number) => void;
  onRequireSignIn: () => void;
  onPlaylistsChanged: () => void;
  toast: (m: string, t?: "ok" | "err") => void;
}) {
  const [lyrics, setLyrics] = useState("");
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void api<{ lyrics: string; comments: CommunityComment[] }>(`/api/social/tracks/${song.id}`)
      .then((r) => {
        if (!alive) return;
        setLyrics(r.lyrics);
        setComments(r.comments);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [song.id]);

  const send = async () => {
    if (!signedIn) return onRequireSignIn();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await api<{ comment: CommunityComment; commentCount: number }>(
        `/api/social/tracks/${song.id}/comments`,
        "POST",
        { text }
      );
      setComments((prev) => [...prev, r.comment]);
      onCounts(r.commentCount);
      setText("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not post.", "err");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: CommunityComment) => {
    try {
      await api(`/api/social/tracks/${song.id}/comments/${c.id}`, "DELETE");
      setComments((prev) => prev.filter((x) => x.id !== c.id));
      onCounts(Math.max(0, comments.length - 1));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete.", "err");
    }
  };

  const report = async () => {
    if (!signedIn) return onRequireSignIn();
    try {
      await api(`/api/social/tracks/${song.id}/report`, "POST");
      toast("Thanks. We will review this song.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not report.", "err");
    }
  };

  const addToPlaylist = async (plid: string) => {
    try {
      await api(`/api/social/playlists/${plid}/tracks`, "POST", { trackId: song.id });
      toast("Added to playlist.");
      setAddOpen(false);
      onPlaylistsChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not add.", "err");
    }
  };

  const newPlaylist = async () => {
    const name = window.prompt("Playlist name");
    if (!name?.trim()) return;
    try {
      const r = await api<{ playlist: CommunityPlaylist }>("/api/social/playlists", "POST", { name });
      await addToPlaylist(r.playlist.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not create.", "err");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose} role="dialog" aria-modal="true" aria-label={song.title}>
      <div
        className="w-full max-w-md h-full bg-[#0C1016] border-l border-white/[0.08] overflow-y-auto p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <CoverImage src={song.coverUrl} alt={song.title} className="h-24 w-24 rounded-xl" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold text-white">{song.title}</h2>
            <button type="button" onClick={() => onOpenProfile(song.pid)} className="text-xs text-slate-400 hover:text-[#7DD3FC]">
              by {song.ownerName}
            </button>
            <p className="text-[11px] text-slate-500 mt-1">{song.stylePrompt}</p>
            {/^(ace-step|lyria)/.test(song.model || "") && <p className="text-[11px] text-slate-400 mt-1">Made with AI</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onPlay} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-medium">
            {playing ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {playing ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            onClick={onLike}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs ${
              song.likedByMe ? "border-[#7DD3FC]/40 text-[#7DD3FC] bg-[#7DD3FC]/10" : "border-white/[0.1] text-slate-300 hover:text-white"
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${song.likedByMe ? "fill-[#7DD3FC]" : ""}`} /> {song.likeCount}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => (signedIn ? setAddOpen((v) => !v) : onRequireSignIn())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/[0.1] text-xs text-slate-300 hover:text-white"
            >
              <ListMusic className="w-3.5 h-3.5" /> Add to playlist
            </button>
            {addOpen && (
              <div className="absolute z-10 mt-1 w-52 rounded-lg bg-[#11151C] border border-white/[0.1] shadow-xl p-1">
                {playlists.map((pl) => (
                  <button key={pl.id} type="button" onClick={() => void addToPlaylist(pl.id)} className="w-full text-left px-2.5 py-1.5 rounded text-xs text-slate-200 hover:bg-white/[0.06] truncate">
                    {pl.name}
                  </button>
                ))}
                <button type="button" onClick={() => void newPlaylist()} className="w-full text-left px-2.5 py-1.5 rounded text-xs text-[#7DD3FC] hover:bg-white/[0.06] inline-flex items-center gap-1.5">
                  <Plus className="w-3 h-3" /> New playlist
                </button>
              </div>
            )}
          </div>
          <button type="button" onClick={() => void report()} aria-label="Report song" title="Report song" className="ml-auto p-1.5 text-slate-500 hover:text-red-300">
            <Flag className="w-3.5 h-3.5" />
          </button>
        </div>

        {lyrics.trim() && lyrics.trim() !== "[Instrumental]" && (
          <details className="rounded-lg border border-white/[0.07] bg-[#090C11]">
            <summary className="cursor-pointer px-3 py-2 text-xs text-slate-300">Lyrics</summary>
            <pre className="px-3 pb-3 text-xs text-slate-400 whitespace-pre-wrap font-sans leading-relaxed">{lyrics}</pre>
          </details>
        )}

        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-white">Comments ({comments.length})</h3>
          <div className="flex gap-2">
            <input
              value={text}
              maxLength={500}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void send();
              }}
              placeholder={signedIn ? "Say something kind" : "Sign in to comment"}
              aria-label="Write a comment"
              className="flex-1 rounded-md bg-[#090C11] border border-white/[0.08] px-3 py-1.5 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void send()}
              aria-label="Post comment"
              className="p-2 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="space-y-2.5">
            {comments.length === 0 && <li className="text-xs text-slate-500">No comments yet. Be the first.</li>}
            {[...comments].reverse().map((c) => (
              <li key={c.id} className="text-xs">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => onOpenProfile(c.pid)} className="font-medium text-slate-200 hover:text-[#7DD3FC]">
                    {c.name}
                  </button>
                  <span className="text-slate-600">{timeAgo(c.at)}</span>
                  {c.mine && (
                    <button type="button" onClick={() => void remove(c)} aria-label="Delete comment" className="ml-auto text-slate-600 hover:text-red-300">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <p className="text-slate-400 mt-0.5 break-words">{c.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------

function PlaylistsPanel({
  playlists,
  setPlaylists,
  playingId,
  isPlaying,
  onPlay,
  onOpen,
  toast,
}: {
  playlists: CommunityPlaylist[];
  setPlaylists: (p: CommunityPlaylist[]) => void;
  playingId: string | null;
  isPlaying: boolean;
  onPlay: (song: CommunitySong, list?: CommunitySong[]) => void;
  onOpen: (id: string) => void;
  toast: (m: string, t?: "ok" | "err") => void;
}) {
  const create = async () => {
    const name = window.prompt("Playlist name");
    if (!name?.trim()) return;
    try {
      const r = await api<{ playlist: CommunityPlaylist }>("/api/social/playlists", "POST", { name });
      setPlaylists([...playlists, r.playlist]);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not create.", "err");
    }
  };

  const removePlaylist = async (pl: CommunityPlaylist) => {
    if (!window.confirm(`Delete "${pl.name}"?`)) return;
    try {
      await api(`/api/social/playlists/${pl.id}`, "DELETE");
      setPlaylists(playlists.filter((p) => p.id !== pl.id));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete.", "err");
    }
  };

  const removeSong = async (pl: CommunityPlaylist, song: CommunitySong) => {
    try {
      const r = await api<{ playlist: CommunityPlaylist }>(`/api/social/playlists/${pl.id}/tracks/${song.id}`, "DELETE");
      setPlaylists(playlists.map((p) => (p.id === pl.id ? r.playlist : p)));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not remove.", "err");
    }
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => void create()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-medium">
        <Plus className="w-3.5 h-3.5" /> New playlist
      </button>
      {playlists.length === 0 && (
        <p className="text-xs text-slate-500">No playlists yet. Open any community song and press Add to playlist.</p>
      )}
      {playlists.map((pl) => (
        <section key={pl.id} className="rounded-xl bg-[#0C1016] border border-white/[0.07] p-3">
          <div className="flex items-center gap-2">
            <ListMusic className="w-4 h-4 text-[#7DD3FC]" />
            <h3 className="text-sm font-semibold text-white truncate">{pl.name}</h3>
            <span className="text-[11px] text-slate-500">{pl.count} songs</span>
            {pl.items.length > 0 && (
              <button type="button" onClick={() => onPlay(pl.items[0], pl.items)} className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-[11px] font-medium">
                <Play className="w-3 h-3 fill-current" /> Play all
              </button>
            )}
            <button type="button" onClick={() => void removePlaylist(pl)} aria-label={`Delete ${pl.name}`} className={`p-1 text-slate-600 hover:text-red-300 ${pl.items.length === 0 ? "ml-auto" : ""}`}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="mt-2 divide-y divide-white/[0.05]">
            {pl.items.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 py-1.5">
                <button type="button" onClick={() => onPlay(s, pl.items)} aria-label={`Play ${s.title}`}>
                  <CoverImage src={s.coverUrl} alt={s.title} className="h-9 w-9 rounded" />
                </button>
                <button type="button" onClick={() => onOpen(s.id)} className="min-w-0 flex-1 text-left">
                  <div className={`text-xs truncate ${playingId === s.id && isPlaying ? "text-[#7DD3FC]" : "text-slate-200"}`}>{s.title}</div>
                  <div className="text-[10px] text-slate-500 truncate">{s.ownerName}</div>
                </button>
                <button type="button" onClick={() => void removeSong(pl, s)} aria-label={`Remove ${s.title}`} className="p-1 text-slate-600 hover:text-red-300">
                  <X className="w-3 h-3" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
