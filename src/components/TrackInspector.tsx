import { SongRating } from "./SongRating";
import { saveBlob } from "../lib/download";
import { MasterPanel } from "./MasterPanel";
import { LyricVideoPanel } from "./LyricVideoPanel";
import { WhatsAppShare } from "./WhatsAppShare";
import { SamplePanel } from "./SamplePanel";
import { ChangePicker } from "./ChangePicker";
import { LyricsProjector } from "./LyricsProjector";
import { PracticePanel } from "./PracticePanel";
import { describeChanges, type ChangeChoices } from "../lib/changeItUp";
import {
  AudioLines,
  Check,
  Copy,
  Download,
  Guitar,
  Heart,
  Image as ImageIcon,
  Loader2,
  Mic2,
  Pause,
  Play,
  Projector,
  RefreshCw,
  Scissors,
  Share2,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { EditType, OutputFormat, Track, Workspace } from "../types";
import { CoverImage } from "./CoverImage";

interface TrackInspectorProps {
  track: Track;
  isPlaying: boolean;
  workspaces: Workspace[];
  isEditing: boolean;
  onClose: () => void;
  onPlay: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onTogglePublic?: (track: Track) => void;
  onMoveWorkspace: (track: Track, workspaceId: string) => void;
  onRename: (track: Track, title: string) => void;
  onReusePrompt: (track: Track) => void;
  onAnotherTake?: (track: Track) => void;
  onMyVoice?: (track: Track) => void;
  onTool?: (track: Track, tool: "chords" | "choir") => void;
  /** Keeps the song on this phone, or removes it from there. */
  kept?: boolean;
  onKeep?: (track: Track) => Promise<void>;
  onAddToService?: (track: Track) => void;
  onRate?: (track: Track, rating: 1 | -1 | 0, why: NonNullable<Track["ratingWhy"]>) => void;
  onDelete: (track: Track) => void;
  onDownload?: (track: Track) => void;
  onOpenInStudio?: (track: Track) => void;
  /** For Sample & Mashup. */
  libraryTracks?: Track[];
  onUseAsReference?: (file: File, label: string) => void;
  onEditTrack: (
    track: Track,
    payload: {
      editType: EditType;
      instruction: string;
      startTime?: string;
      endTime?: string;
      direction?: "extend" | "prepend";
      /** Remaster only: 0 = same song with better sound, 100 = very different. */
      different?: number;
      outputFormat?: OutputFormat;
    }
  ) => Promise<void>;
  onRegenerateCover: (track: Track) => Promise<void>;
  onMasteredSaved?: (track: Track) => void;
  onTimes?: (trackId: string, times: number[]) => void;
  onToast?: (text: string, type?: "ok" | "err") => void;
}

const STEM_QUICK_ACTIONS = [
  "Add rich stacked gospel choir harmonies in the chorus",
  "Isolate the lead vocals as an acapella performance",
  "Remove the drums for an intimate acoustic piano breakdown",
  "Replace the synth lead with a warm Hammond B3 organ solo",
  "Boost the bass groove and add crisp live brass stabs",
];

export function TrackInspector({
  track,
  isPlaying,
  workspaces,
  isEditing,
  onClose,
  onPlay,
  onToggleLike,
  onTogglePublic,
  onMoveWorkspace,
  onRename,
  onReusePrompt,
  onAnotherTake,
  onMyVoice,
  onTool,
  kept = false,
  onKeep,
  onAddToService,
  onRate,
  onDelete,
  onDownload,
  onOpenInStudio,
  libraryTracks,
  onUseAsReference,
  onEditTrack,
  onRegenerateCover,
  onMasteredSaved,
  onTimes,
  onToast,
}: TrackInspectorProps) {
  const [tab, setTab] = useState<"lyrics" | "studio">("lyrics");
  const [editType, setEditType] = useState<EditType>("change");
  const [direction, setDirection] = useState<"extend" | "prepend">("extend");
  const [startTime, setStartTime] = useState("0:30");
  const [endTime, setEndTime] = useState("0:45");
  const [instruction, setInstruction] = useState("");
  const [different, setDifferent] = useState(20);
  const [changes, setChanges] = useState<ChangeChoices>({});
  const [about, setAbout] = useState("");
  const [projecting, setProjecting] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const keep = async () => {
    setKeeping(true);
    await onKeep?.(track).finally(() => setKeeping(false));
  };
  const [editFormat, setEditFormat] = useState<OutputFormat>(track.format);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(track.title);
  const [coverBusy, setCoverBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"lyrics" | "style" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Sync local form state cleanly whenever the selected track changes
  useEffect(() => {
    setDraftTitle(track.title);
    setEditFormat(track.format);
    setEditingTitle(false);
    setEditError(null);
    setInstruction("");
    setChanges({});
    setAbout("");
    setProjecting(false);
    setConfirmDelete(false);
  }, [track.id, track.title, track.format]);

  const handleRunEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    const changeText = editType === "change" ? describeChanges(changes, about) : "";
    if (editType === "change" && !changeText) {
      setEditError("Tap at least one thing to change.");
      return;
    }
    if (!instruction.trim() && editType !== "remaster" && editType !== "change") {
      setEditError("Enter instructions describing how to edit or extend the song.");
      return;
    }
    try {
      await onEditTrack(track, {
        editType,
        instruction: changeText || instruction.trim(),
        startTime: editType === "inpaint" ? startTime.trim() : undefined,
        endTime: editType === "inpaint" ? endTime.trim() : undefined,
        direction: editType === "extend" ? direction : undefined,
        different: editType === "remaster" ? different : undefined,
        outputFormat: editFormat,
      });
      setInstruction("");
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Edit failed.");
    }
  };

  const handleCoverRegen = async () => {
    setCoverBusy(true);
    try {
      await onRegenerateCover(track);
    } finally {
      setCoverBusy(false);
    }
  };

  const handleCopyLyrics = () => {
    navigator.clipboard.writeText(track.lyrics || track.stylePrompt).catch(() => {});
    setCopied("lyrics");
    setTimeout(() => setCopied(null), 1500);
  };

  const handleCopyStyle = () => {
    navigator.clipboard.writeText(track.stylePrompt || track.prompt).catch(() => {});
    setCopied("style");
    setTimeout(() => setCopied(null), 1500);
  };

  const handleDownloadLyricSheet = () => {
    const content = [
      track.title,
      `Style: ${track.stylePrompt || track.prompt}`,
      track.excludeStyles ? `Excluded: ${track.excludeStyles}` : "",
      "",
      track.lyrics || "(Instrumental)",
    ]
      .filter((line) => line !== undefined)
      .join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    saveBlob(blob, `${track.title.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 60) || "lyrics"}.txt`);
  };

  return (
    <aside className="flex flex-col h-full bg-[#0E1219] border-l border-white/[0.08] w-full xl:w-[390px] shrink-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
        <span className="text-xs font-medium text-slate-300">Track Details</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* Hero Info */}
        <div className="flex gap-3.5 items-start">
          <div className="relative group shrink-0">
            <CoverImage
              src={track.coverUrl}
              alt={track.title}
              className="h-20 w-20 rounded-lg border border-white/[0.08]"
            />
            <button
              type="button"
              onClick={handleCoverRegen}
              disabled={coverBusy}
              title="Draw a new cover that fits the words"
              className="absolute bottom-1 right-1 p-1.5 rounded bg-black/75 text-white hover:bg-black opacity-0 group-hover:opacity-100 transition-opacity disabled:opacity-100"
            >
              {coverBusy ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <ImageIcon className="w-3 h-3" />
              )}
            </button>
          </div>
          <div className="flex-1 min-w-0">
            {editingTitle ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draftTitle.trim()) onRename(track, draftTitle.trim());
                  setEditingTitle(false);
                }}
                className="flex gap-1.5"
              >
                <input
                  autoFocus
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onBlur={() => {
                    if (draftTitle.trim() && draftTitle.trim() !== track.title) {
                      onRename(track, draftTitle.trim());
                    }
                    setEditingTitle(false);
                  }}
                  className="w-full bg-[#090C11] border border-[#7DD3FC]/50 rounded px-2 py-0.5 text-sm text-white focus:outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftTitle(track.title);
                  setEditingTitle(true);
                }}
                className="text-left text-base font-display font-semibold text-[#E6ECF5] hover:text-[#7DD3FC] transition-colors line-clamp-2"
                title="Click to rename"
              >
                {track.title}
              </button>
            )}
            <p className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
              {track.model === "ace-step"
                ? "Free singer"
                : track.model === "frost-synth"
                ? "FrostSynth"
                : track.model === "lyria-4"
                ? "Lyria 4"
                : track.model === "lyria-3.5"
                ? "Lyria 3.5"
                : "Lyria 3 Clip"}{" "}
              · {track.format.toUpperCase()}
              {track.editSummary ? ` · ${track.editSummary}` : ""}
            </p>
            <div className="flex items-center gap-1.5 mt-2.5">
              <button
                type="button"
                onClick={() => onPlay(track)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-medium transition-colors whitespace-nowrap"
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                {isPlaying ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                onClick={() => onToggleLike(track)}
                aria-label="Like track"
                className={`p-1.5 rounded-md border border-white/[0.08] transition-colors ${
                  track.liked
                    ? "text-[#7DD3FC] bg-[#7DD3FC]/10 border-[#7DD3FC]/30"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${track.liked ? "fill-[#7DD3FC]" : ""}`} />
              </button>
              {onTogglePublic && (
                <button
                  type="button"
                  onClick={() => onTogglePublic(track)}
                  aria-label={track.isPublic ? "Make song private" : "Share to Community"}
                  title={track.isPublic ? "Shared in Community. Click to make private." : "Share to Community"}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                    track.isPublic
                      ? "text-[#7DD3FC] bg-[#7DD3FC]/10 border-[#7DD3FC]/30"
                      : "border-white/[0.08] text-slate-400 hover:text-white"
                  }`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {track.isPublic ? "Shared" : "Share"}
                </button>
              )}
              <button
 type="button"
                onClick={() => onDownload?.(track)}
                aria-label="Download track"
                className="p-1.5 rounded-md border border-white/[0.08] text-slate-400 hover:text-white transition-colors"
                title={`Download ${track.format.toUpperCase()}`}
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {onRate && <SongRating track={track} onRate={onRate} />}

        {/* Workspace & Quick actions */}
        <div className="space-y-2 pt-2 border-t border-white/[0.06]">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={track.workspaceId}
              onChange={(e) => onMoveWorkspace(track, e.target.value)}
              aria-label="Move to workspace"
              className="rounded-md bg-[#090C11] border border-white/[0.08] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#7DD3FC]/50 focus:outline-none"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onReusePrompt(track)}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/[0.08] text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3 h-3" />
              Reuse prompt
            </button>
          </div>
          {onAnotherTake && track.model === "ace-step" && (
            <button
              type="button"
              onClick={() => onAnotherTake(track)}
              title="Sings the same words again with a new tune. Keep the one you like."
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md border border-white/[0.12] text-xs font-medium text-slate-200 hover:bg-white/[0.06] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Another take (same words, new tune)
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            {onKeep && (
              <button type="button" disabled={keeping} onClick={() => void keep()} className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/[0.12] px-2 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] disabled:opacity-60">
                {kept ? <Check className="h-3.5 w-3.5 text-[#7BE3A4]" /> : <Download className="h-3.5 w-3.5" />}
                {keeping ? "Please wait..." : kept ? "On this phone. Remove" : "Play without internet"}
              </button>
            )}
            {onAddToService && track.lyrics && !track.instrumental && (
              <button type="button" onClick={() => onAddToService(track)} className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/[0.12] px-2 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]">
                <Projector className="h-3.5 w-3.5" />
                Add to church service
              </button>
            )}
          </div>
          {onTool && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => onTool(track, "chords")} className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/[0.12] px-2 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]">
                <Guitar className="h-3.5 w-3.5" />
                Chords for the band
              </button>
              {!track.instrumental && (track.durationSec ?? 0) <= 245 && (
                <button type="button" onClick={() => onTool(track, "choir")} className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/[0.12] px-2 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]">
                  <Users className="h-3.5 w-3.5" />
                  Choir parts
                </button>
              )}
            </div>
          )}
          <WhatsAppShare key={track.id} track={track} onToast={onToast} />
          {onMyVoice && !track.instrumental && (track.durationSec ?? 0) <= 245 && (
            <button
              type="button"
              onClick={() => onMyVoice(track)}
              title="The same song and band, sung with the voice you recorded. It is saved as a new song."
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md border border-white/[0.12] text-xs font-medium text-slate-200 hover:bg-white/[0.06] transition-colors"
            >
              <Mic2 className="w-3.5 h-3.5" />
              Sing this with my voice
            </button>
          )}
          {onOpenInStudio && (
            <button
              type="button"
              onClick={() => onOpenInStudio(track)}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#162538] hover:bg-[#1E334D] border border-[#7DD3FC]/35 text-xs font-medium text-[#7DD3FC] transition-colors"
            >
              <AudioLines className="w-3.5 h-3.5" />
              Open in Multitrack Studio
            </button>
          )}
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#090C11] border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setTab("lyrics")}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === "lyrics" ? "bg-[#192230] text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Lyrics & Style
          </button>
          <button
            type="button"
            onClick={() => setTab("studio")}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === "studio" ? "bg-[#192230] text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Edit & Tools
          </button>
        </div>

        {tab === "lyrics" ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">Style prompt</span>
                <button
                  type="button"
                  onClick={handleCopyStyle}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-[#7DD3FC]"
                >
                  <Copy className="w-3 h-3" />
                  {copied === "style" ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed bg-[#090C11] border border-white/[0.06] rounded-lg p-3">
                {track.stylePrompt || track.prompt}
              </p>
            </div>

            {track.excludeStyles && (
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-400">Excluded</span>
                <p className="text-xs text-slate-400">{track.excludeStyles}</p>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">Lyrics</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleDownloadLyricSheet}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-[#7DD3FC]"
                    title="Download lyrics as .txt"
                  >
                    <Download className="w-3 h-3" />
                    .txt
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLyrics}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-[#7DD3FC]"
                  >
                    <Copy className="w-3 h-3" />
                    {copied === "lyrics" ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              {track.lyrics && (
                <button
                  type="button"
                  onClick={() => setProjecting(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-white/[0.12] py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06]"
                >
                  <Projector className="h-3.5 w-3.5 text-[#7DD3FC]" />
                  Show on projector
                </button>
              )}
              {track.lyrics ? (
                <pre className="text-xs font-sans whitespace-pre-wrap leading-relaxed text-slate-200 bg-[#090C11] border border-white/[0.06] rounded-lg p-3">
                  {track.lyrics}
                </pre>
              ) : (
                <p className="text-xs text-slate-500 italic bg-[#090C11] border border-white/[0.06] rounded-lg p-3">
                  {track.instrumental
                    ? "Instrumental track — no vocal lyrics."
                    : "No lyric sheet stored for this generation."}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <PracticePanel track={track} onToast={onToast} />
            <MasterPanel track={track} onSaved={onMasteredSaved} onToast={onToast} />
            <LyricVideoPanel track={track} onToast={onToast} onTimes={onTimes} />
            {onUseAsReference && (
              <SamplePanel
                track={track}
                libraryTracks={libraryTracks || []}
                onUseAsReference={onUseAsReference}
                onToast={onToast}
              />
            )}
            {!track.canEdit ? (
              <div className="p-4 rounded-lg bg-[#141A24] border border-white/[0.08] space-y-3">
                <p className="text-xs text-slate-300 leading-relaxed">
                  You can cut, pitch-shift, fade, record vocals over, or remix this track inside <strong className="text-white">Multitrack Studio</strong>, or reuse its lyrics and style in the Composer. Multi-turn generative inpainting is available on <strong className="text-white">Lyria 4</strong> songs.
                </p>
                <div className="flex flex-col gap-2">
                  {onOpenInStudio && (
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(track)}
                      className="w-full py-2 px-3 rounded-md bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <AudioLines className="w-3.5 h-3.5" />
                      Edit &amp; Cut in Studio
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onReusePrompt(track)}
                    className="w-full py-2 px-3 rounded-md bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Remix with Lyria 4 in Composer
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRunEdit} className="space-y-4">
                {editError && (
                  <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-md p-2.5">
                    {editError}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "change", label: "Change it up", icon: Shuffle },
                      { id: "extend", label: "Extend", icon: RefreshCw },
                      { id: "inpaint", label: "Replace section", icon: Scissors },
                      { id: "stem", label: "Stems / remix", icon: Sliders },
                      { id: "lyrics", label: "Edit lyrics", icon: Copy },
                      { id: "cover", label: "Make a cover", icon: Mic2 },
                      { id: "remaster", label: "Remaster", icon: Sparkles },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setEditType(item.id)}
                        className={`${item.id === "change" ? "col-span-2 " : ""}flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                          editType === item.id
                            ? "bg-[#192230] border-[#7DD3FC]/40 text-white"
                            : "bg-[#090C11] border-white/[0.08] text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {editType === "extend" && (
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#090C11] border border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => setDirection("extend")}
                      className={`py-1.5 text-xs rounded ${
                        direction === "extend"
                          ? "bg-[#192230] text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Extend end
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirection("prepend")}
                      className={`py-1.5 text-xs rounded ${
                        direction === "prepend"
                          ? "bg-[#192230] text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Prepend intro
                    </button>
                  </div>
                )}

                {editType === "inpaint" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="inpaint-start" className="text-[11px] text-slate-400">
                        Start (M:SS)
                      </label>
                      <input
                        id="inpaint-start"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        placeholder="0:40"
                        className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:border-[#7DD3FC]/50 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="inpaint-end" className="text-[11px] text-slate-400">
                        End (M:SS)
                      </label>
                      <input
                        id="inpaint-end"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        placeholder="0:55"
                        className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:border-[#7DD3FC]/50 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {editType === "remaster" && (
                  <div className="space-y-1.5">
                    <label htmlFor="remaster-different" className="flex items-center justify-between text-xs text-slate-300">
                      <span>How different should it be?</span>
                      <span className="font-mono text-[#7DD3FC]">{different}%</span>
                    </label>
                    <input
                      id="remaster-different"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={different}
                      onChange={(e) => setDifferent(parseInt(e.target.value, 10))}
                      className="studio-slider w-full h-7"
                    />
                    <p aria-live="polite" className="text-[11px] text-slate-400 leading-relaxed">
                      {different <= 15
                        ? "Same song, cleaner and fuller sound."
                        : different <= 45
                        ? "Same song, with richer instruments and singing."
                        : different <= 75
                        ? "Same melody and words, with a refreshed arrangement."
                        : "Same words and chorus. Most of the music may change."}{" "}
                      The AI makes a new recording, so small details can change. Your original song is kept.
                    </p>
                  </div>
                )}

                {editType === "change" && (
                  <>
                    <ChangePicker choices={changes} about={about} onChoices={setChanges} onAbout={setAbout} />
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      Uses 1 credit and makes a new song. Your original is kept. The AI may not sing every language perfectly, so listen before you share.
                    </p>
                  </>
                )}

                {editType !== "change" && (
                <div className="space-y-1.5">
                  <label htmlFor="edit-instruction" className="text-xs text-slate-300">
                    {editType === "extend"
                      ? "How should the new section sound?"
                      : editType === "inpaint"
                      ? "What should replace this section?"
                      : editType === "stem"
                      ? "Describe the stem change"
                      : editType === "remaster"
                      ? "Anything to improve? (optional)"
                      : editType === "cover"
                      ? "What new style should this song be re-recorded in?"
                      : "New or updated lyrics"}
                  </label>
                  <textarea
                    id="edit-instruction"
                    rows={4}
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    placeholder={
                      editType === "extend"
                        ? "Add a soaring gospel choir bridge followed by a gentle piano outro fading into silence..."
                        : editType === "inpaint"
                        ? "Replace the synth lead with an expressive Hammond B3 organ solo..."
                        : editType === "stem"
                        ? "Add stacked choir harmonies in the final chorus or isolate the lead vocal..."
                        : editType === "remaster"
                        ? "Clearer lead vocal, warmer bass, bigger choir..."
                        : editType === "cover"
                        ? "Afrobeats with talking drum and bright guitar, call-and-response vocals..."
                        : "Enter the revised lyrics to sing over the same arrangement..."
                    }
                    className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/50 focus:outline-none resize-none leading-relaxed"
                  />
                </div>
                )}

                {editType === "stem" && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-slate-500">Quick stem prompts</span>
                    <div className="flex flex-col gap-1">
                      {STEM_QUICK_ACTIONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setInstruction(preset)}
                          className="text-left text-[11px] px-2.5 py-1.5 rounded bg-white/[0.03] hover:bg-white/[0.08] text-slate-300 border border-white/[0.05] transition-colors"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-400">Output format</span>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded bg-[#090C11] border border-white/[0.06] w-28">
                    {(["mp3", "wav"] as OutputFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setEditFormat(fmt)}
                        className={`py-1 text-[11px] font-mono uppercase rounded ${
                          editFormat === fmt
                            ? "bg-[#192230] text-white"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isEditing}
                  className="w-full h-10 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:bg-[#1E293B] disabled:text-slate-300 text-[#0A0D12] font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  {isEditing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Rendering new version...
                    </>
                  ) : (
                    <span>Render new version</span>
                  )}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {projecting && track.lyrics && <LyricsProjector title={track.title} lyrics={track.lyrics} onClose={() => setProjecting(false)} />}

      {/* Footer Danger action */}
      <div className="px-4 py-3 border-t border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] text-slate-500">
          {new Date(track.createdAt).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </span>
        {confirmDelete ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-2 py-1 rounded text-[11px] text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onDelete(track)}
              className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white text-[11px] font-medium transition-colors"
            >
              Confirm delete
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-400 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete track
          </button>
        )}
      </div>
    </aside>
  );
}
