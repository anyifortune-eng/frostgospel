import {
  AudioLines,
  Check,
  Download,
  Heart,
  Pause,
  Pin,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { Track } from "../types";
import { CoverImage } from "./CoverImage";

interface TrackCardProps {
  track: Track;
  isActive: boolean;
  isPlaying: boolean;
  workspaceName?: string;
  onPlay: (track: Track) => void;
  onSelect: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onTogglePin: (track: Track) => void;
  onDelete: (track: Track) => void;
  onDownload?: (track: Track) => void;
  onReusePrompt?: (track: Track) => void;
  onOpenInStudio?: (track: Track) => void;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (track: Track) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatDuration(sec: number | null): string {
  if (!sec || !Number.isFinite(sec)) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function TrackCard({
  track,
  isActive,
  isPlaying,
  workspaceName,
  onPlay,
  onSelect,
  onToggleLike,
  onTogglePin,
  onDelete,
  onDownload,
  onReusePrompt,
  onOpenInStudio,
  selectable = false,
  selected = false,
  onToggleSelect,
}: TrackCardProps) {
  const [armedDelete, setArmedDelete] = useState(false);

  useEffect(() => {
    if (!armedDelete) return;
    const timer = window.setTimeout(() => setArmedDelete(false), 3200);
    return () => window.clearTimeout(timer);
  }, [armedDelete]);

  const durationLabel = formatDuration(track.durationSec);
  const modelLabel =
    track.model === "ace-step"
      ? "Free singer"
      : track.model === "frost-synth"
      ? "FrostSynth"
      : track.model === "lyria-4"
      ? "Lyria 4"
      : track.model === "lyria-3.5"
      ? "Lyria 3.5"
      : "30s Clip";

  return (
    <article
      className={`group flex flex-wrap items-center gap-x-3 gap-y-1 p-3 sm:flex-nowrap sm:gap-4 rounded-lg border transition-colors ${
        selected
          ? "bg-[#152030] border-[#7DD3FC]/55"
          : isActive
          ? "bg-[#151B26] border-[#7DD3FC]/40"
          : "bg-[#10141C] border-white/[0.06] hover:bg-[#141923] hover:border-white/[0.12]"
      }`}
    >
      {selectable && onToggleSelect && (
        <button
          type="button"
          onClick={() => onToggleSelect(track)}
          aria-label={selected ? `Deselect ${track.title}` : `Select ${track.title}`}
          aria-pressed={selected}
          className={`h-5 w-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
            selected
              ? "bg-[#7DD3FC] border-[#7DD3FC] text-[#0A0D12]"
              : "bg-[#090C11] border-white/[0.2] text-transparent hover:border-[#7DD3FC]/60"
          }`}
        >
          <Check className="w-3.5 h-3.5" />
        </button>
      )}
      {/* Artwork + Play Overlay */}
      <button
        onClick={() => onPlay(track)}
        className="relative h-14 w-14 rounded-md overflow-hidden shrink-0 focus-visible:outline-2"
        aria-label={isActive && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
      >
        <CoverImage src={track.coverUrl} alt={track.title} className="h-14 w-14 rounded-md" />
        <span
          className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
            isActive && isPlaying ? "opacity-100" : "sm:opacity-0 sm:group-hover:opacity-100"
          }`}
        >
          {isActive && isPlaying ? (
            <Pause className="w-5 h-5 text-white fill-white" />
          ) : (
            <Play className="w-5 h-5 text-white fill-white ml-0.5" />
          )}
        </span>
      </button>

      {/* Title & Clean Unboxed Metadata */}
      <button
        onClick={() => onSelect(track)}
        className="flex-1 min-w-0 text-left focus-visible:outline-2 rounded"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isActive && isPlaying && (
            <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
              <span className="w-[2px] h-full bg-[#7DD3FC] rounded-full eq-bar" />
              <span
                className="w-[2px] h-full bg-[#7DD3FC] rounded-full eq-bar"
                style={{ animationDelay: "180ms" }}
              />
              <span
                className="w-[2px] h-full bg-[#7DD3FC] rounded-full eq-bar"
                style={{ animationDelay: "360ms" }}
              />
            </span>
          )}
          <h3 className="text-sm font-semibold text-[#E6ECF5] line-clamp-2 break-words sm:block sm:truncate">
            {track.title}
          </h3>
          {track.pinned && (
            <Pin className="w-3 h-3 text-[#7DD3FC] shrink-0" aria-label="Pinned" />
          )}
        </div>
        <p className="text-xs text-slate-400 truncate mt-0.5">
          {track.stylePrompt || (track.instrumental ? "Instrumental track" : "Custom composition")}
        </p>
        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1 flex-wrap font-mono tabular-nums">
          <span>{modelLabel}</span>
          <span className="hidden sm:contents">
            <span aria-hidden="true">·</span>
            <span>{track.format.toUpperCase()}</span>
          </span>
          {durationLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{durationLabel}</span>
            </>
          )}
          <span className="hidden sm:contents">
          {track.fileSizeBytes > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(track.fileSizeBytes)}</span>
            </>
          )}
          {track.editSummary && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-slate-400">{track.editSummary}</span>
            </>
          )}
          {(track.downloads || 0) > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {track.downloads} {track.downloads === 1 ? "download" : "downloads"}
              </span>
            </>
          )}
          {workspaceName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-slate-500">{workspaceName}</span>
            </>
          )}
          </span>
        </div>
      </button>

      {/* Inline Actions */}
      <div className="flex w-full items-center justify-end gap-1 shrink-0 sm:w-auto">
        <button
          onClick={() => onToggleLike(track)}
          aria-label={track.liked ? "Unlike" : "Like"}
          title={track.liked ? "Remove from liked" : "Like track"}
          className={`p-2 rounded-md transition-colors ${
            track.liked
              ? "text-[#7DD3FC] hover:bg-white/[0.05]"
              : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.05]"
          }`}
        >
          <Heart className={`w-4 h-4 ${track.liked ? "fill-[#7DD3FC]" : ""}`} />
        </button>
        <button
          onClick={() => onTogglePin(track)}
          aria-label={track.pinned ? "Unpin" : "Pin"}
          title={track.pinned ? "Unpin track" : "Pin to top"}
          className={`hidden sm:inline-flex p-2 rounded-md transition-colors ${
            track.pinned
              ? "text-[#7DD3FC] hover:bg-white/[0.05]"
              : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.05]"
          }`}
        >
          <Pin className="w-4 h-4" />
        </button>
        {onReusePrompt && (
          <button
            type="button"
            onClick={() => onReusePrompt(track)}
            aria-label={`Reuse prompt from ${track.title}`}
            title="Remix / reuse style & lyrics"
            className="hidden md:inline-flex p-2 rounded-md text-slate-500 hover:text-[#7DD3FC] hover:bg-white/[0.05] transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}
        {onOpenInStudio && (
          <button
            type="button"
            onClick={() => onOpenInStudio(track)}
            aria-label={`Open ${track.title} in Multitrack Studio`}
            title="Open in Multitrack Studio"
            className="hidden sm:inline-flex p-2 rounded-md text-slate-400 hover:text-[#7DD3FC] hover:bg-white/[0.05] transition-colors"
          >
            <AudioLines className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          onClick={() => onSelect(track)}
          aria-label="Inspect and edit track"
          title="Lyrics, Extend, Inpaint & Stems"
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.05] transition-colors"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <button
 type="button"
          onClick={() => onDownload?.(track)}
          aria-label={`Download ${track.title}`}
          title={`Download ${track.format.toUpperCase()} to device`}
          className="inline-flex p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.05] transition-colors"
        >
          <Download className="w-4 h-4" />
        </button>
        {armedDelete ? (
          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={() => {
                setArmedDelete(false);
                onDelete(track);
              }}
              aria-label={`Confirm delete ${track.title}`}
              className="px-2 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white text-[11px] font-medium transition-colors"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setArmedDelete(false)}
              className="px-1.5 py-1 rounded-md text-[11px] text-slate-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setArmedDelete(true)}
            aria-label={`Delete ${track.title}`}
            title="Delete track"
            className="inline-flex p-2 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </article>
  );
}
