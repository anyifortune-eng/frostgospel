import { Music2, Play, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { Track, Workspace } from "../types";
import { TrackCard } from "./TrackCard";

interface LibraryViewProps {
  tracks: Track[];
  workspaces: Workspace[];
  activeTrackId: string | null;
  isPlaying: boolean;
  onPlay: (track: Track) => void;
  onSelect: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onTogglePin: (track: Track) => void;
  onDelete: (track: Track) => void;
  onDownload?: (track: Track) => void;
  onReusePrompt?: (track: Track) => void;
  onOpenInStudio?: (track: Track) => void;
  onGoCreate: () => void;
}

type FilterKey = "all" | "liked" | "pinned" | "vocal" | "instrumental" | "edited";

export function LibraryView({
  tracks,
  workspaces,
  activeTrackId,
  isPlaying,
  onPlay,
  onSelect,
  onToggleLike,
  onTogglePin,
  onDelete,
  onDownload,
  onReusePrompt,
  onOpenInStudio,
  onGoCreate,
}: LibraryViewProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [workspaceFilter, setWorkspaceFilter] = useState<string>("all");
  const [engineFilter, setEngineFilter] = useState<"all" | "frost-synth" | "lyria">("all");
  const [sortBy, setSortBy] = useState<"newest" | "title" | "size" | "downloads">("newest");

  const likedCount = useMemo(() => tracks.filter((t) => t.liked).length, [tracks]);
  const totalDownloads = useMemo(
    () => tracks.reduce((sum, t) => sum + (t.downloads || 0), 0),
    [tracks]
  );

  const wsMap = useMemo(() => {
    const map = new Map<string, string>();
    workspaces.forEach((w) => map.set(w.id, w.name));
    return map;
  }, [workspaces]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = tracks.filter((t) => {
      if (filter === "liked" && !t.liked) return false;
      if (filter === "pinned" && !t.pinned) return false;
      if (filter === "vocal" && t.instrumental) return false;
      if (filter === "instrumental" && !t.instrumental) return false;
      if (filter === "edited" && !t.parentTrackId) return false;
      if (workspaceFilter !== "all" && t.workspaceId !== workspaceFilter) return false;
      if (engineFilter === "frost-synth" && t.model !== "frost-synth") return false;
      if (engineFilter === "lyria" && t.model === "frost-synth") return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.stylePrompt.toLowerCase().includes(q) ||
        t.lyrics.toLowerCase().includes(q)
      );
    });

    list = [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "size") return (b.fileSizeBytes || 0) - (a.fileSizeBytes || 0);
      if (sortBy === "downloads") return (b.downloads || 0) - (a.downloads || 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return list;
  }, [tracks, search, filter, workspaceFilter, engineFilter, sortBy]);

  const filters: { id: FilterKey; label: string }[] = [
    { id: "all", label: "All" },
    { id: "liked", label: "Liked" },
    { id: "pinned", label: "Pinned" },
    { id: "vocal", label: "Vocal" },
    { id: "instrumental", label: "Instrumental" },
    { id: "edited", label: "Edited" },
  ];

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-white">Library</h1>
          <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            {tracks.length} {tracks.length === 1 ? "track" : "tracks"} · {likedCount} liked · {totalDownloads} {totalDownloads === 1 ? "download" : "downloads"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={() => onPlay(filtered[0])}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play all
            </button>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, style, lyrics..."
              className="w-48 sm:w-56 rounded-lg bg-[#0E1219] border border-white/[0.08] pl-9 pr-3 py-2 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/50 focus:outline-none"
            />
          </div>
          {workspaces.length > 0 && (
            <select
              value={workspaceFilter}
              onChange={(e) => setWorkspaceFilter(e.target.value)}
              aria-label="Filter by workspace folder"
              className="rounded-lg bg-[#0E1219] border border-white/[0.08] px-3 py-2 text-xs text-slate-200 focus:border-[#7DD3FC]/50 focus:outline-none"
            >
              <option value="all">All folders</option>
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={engineFilter}
            onChange={(e) =>
              setEngineFilter(e.target.value as "all" | "frost-synth" | "lyria")
            }
            aria-label="Filter by AI engine"
            className="rounded-lg bg-[#0E1219] border border-white/[0.08] px-3 py-2 text-xs text-slate-200 focus:border-[#7DD3FC]/50 focus:outline-none"
          >
            <option value="all">All engines</option>
            <option value="frost-synth">FrostSynth</option>
            <option value="lyria">Lyria</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "newest" | "title" | "size" | "downloads")
            }
            aria-label="Sort tracks"
            className="rounded-lg bg-[#0E1219] border border-white/[0.08] px-3 py-2 text-xs text-slate-200 focus:border-[#7DD3FC]/50 focus:outline-none"
          >
            <option value="newest">Newest</option>
            <option value="title">Title</option>
            <option value="size">File size</option>
            <option value="downloads">Downloads</option>
          </select>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-white/[0.06]">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              filter === f.id
                ? "border-[#7DD3FC] text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* List or Empty State */}
      {filtered.length === 0 ? (
        <div className="py-16 text-center rounded-xl border border-dashed border-white/[0.1] bg-[#0E1219]/60 space-y-3">
          <div className="mx-auto h-11 w-11 rounded-full bg-white/[0.04] flex items-center justify-center text-slate-400">
            <Music2 className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-200">
              {tracks.length === 0 ? "Your library is empty" : "No matching tracks"}
            </p>
            <p className="text-xs text-slate-500">
              {tracks.length === 0
                ? "Generate your first full-length song or load a blueprint from Explore."
                : "Try adjusting your search or filter tabs."}
            </p>
          </div>
          {tracks.length === 0 && (
            <button
              type="button"
              onClick={onGoCreate}
              className="mt-2 inline-flex items-center px-4 py-2 rounded-lg bg-[#7DD3FC] text-[#0A0D12] text-xs font-semibold hover:bg-[#BAE6FD] transition-colors"
            >
              Create your first song
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              workspaceName={wsMap.get(track.workspaceId)}
              isActive={activeTrackId === track.id}
              isPlaying={activeTrackId === track.id && isPlaying}
              onPlay={onPlay}
              onSelect={onSelect}
              onToggleLike={onToggleLike}
              onTogglePin={onTogglePin}
              onDelete={onDelete}
              onDownload={onDownload}
              onReusePrompt={onReusePrompt}
              onOpenInStudio={onOpenInStudio}
            />
          ))}
        </div>
      )}
    </div>
  );
}
