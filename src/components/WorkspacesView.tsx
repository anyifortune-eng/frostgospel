import { Check, FolderPlus, Pencil, Play, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Track, Workspace } from "../types";
import { TrackCard } from "./TrackCard";

interface WorkspacesViewProps {
  workspaces: Workspace[];
  tracks: Track[];
  activeWorkspaceId?: string;
  activeTrackId: string | null;
  isPlaying: boolean;
  onSelectWorkspace?: (id: string) => void;
  onCreateWorkspace: (name: string) => Promise<void>;
  onRenameWorkspace?: (id: string, name: string) => Promise<void>;
  onDeleteWorkspace: (id: string) => Promise<void>;
  onPlay: (track: Track) => void;
  onPlaySetlist?: (tracks: Track[]) => void;
  onSelect: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onTogglePin: (track: Track) => void;
  onDeleteTrack: (track: Track) => void;
  onDownload?: (track: Track) => void;
  onReusePrompt?: (track: Track) => void;
  onOpenInStudio?: (track: Track) => void;
}

export function WorkspacesView({
  workspaces,
  tracks,
  activeWorkspaceId,
  activeTrackId,
  isPlaying,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onPlay,
  onPlaySetlist,
  onSelect,
  onToggleLike,
  onTogglePin,
  onDeleteTrack,
  onDownload,
  onReusePrompt,
  onOpenInStudio,
}: WorkspacesViewProps) {
  const [selectedWs, setSelectedWs] = useState<string>(
    activeWorkspaceId || workspaces[0]?.id || "default"
  );
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!armedDeleteId) return;
    const t = window.setTimeout(() => setArmedDeleteId(null), 3500);
    return () => window.clearTimeout(t);
  }, [armedDeleteId]);

  useEffect(() => {
    if (activeWorkspaceId && workspaces.some((w) => w.id === activeWorkspaceId)) {
      setSelectedWs(activeWorkspaceId);
    } else if (!workspaces.some((w) => w.id === selectedWs)) {
      setSelectedWs(workspaces[0]?.id || "default");
    }
  }, [activeWorkspaceId, workspaces, selectedWs]);

  const activeWs = workspaces.find((w) => w.id === selectedWs) || workspaces[0];
  const wsTracks = tracks
    .filter((t) => t.workspaceId === activeWs?.id)
    .sort((a, b) => (a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1));
  const totalSec = Math.round(wsTracks.reduce((sum, t) => sum + (t.durationSec || 0), 0));
  const totalRuntimeLabel =
    totalSec > 0 ? `${Math.floor(totalSec / 60)}m ${(totalSec % 60).toString().padStart(2, "0")}s` : "";

  const handleSelectFolder = (id: string) => {
    setSelectedWs(id);
    onSelectWorkspace?.(id);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      await onCreateWorkspace(newName.trim());
      setNewName("");
    } finally {
      setCreating(false);
    }
  };

  const commitRename = async (id: string) => {
    const clean = renameDraft.trim();
    if (clean && onRenameWorkspace) {
      await onRenameWorkspace(id, clean);
    }
    setRenamingId(null);
  };

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-white">Workspaces</h1>
          <p className="text-xs text-slate-400 mt-1">
            Organize albums, choir sessions, and studio mixes into separate project folders.
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New workspace name..."
            maxLength={48}
            className="rounded-lg bg-[#0E1219] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/50 focus:outline-none w-48"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-40 text-[#0A0D12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Create
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Folders list */}
        <div className="md:col-span-4 space-y-1.5">
          {workspaces.map((ws) => {
            const count = tracks.filter((t) => t.workspaceId === ws.id).length;
            const active = activeWs?.id === ws.id;
            const isRenaming = renamingId === ws.id;
            return (
              <div
                key={ws.id}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border transition-colors ${
                  active
                    ? "bg-[#151C28] border-[#7DD3FC]/35 text-white"
                    : "bg-[#0E1219] border-white/[0.06] text-slate-300 hover:bg-[#131822]"
                }`}
              >
                {isRenaming ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void commitRename(ws.id);
                    }}
                    className="flex-1 flex items-center gap-1 min-w-0"
                  >
                    <input
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      maxLength={48}
                      className="flex-1 min-w-0 rounded bg-[#090C11] border border-[#7DD3FC]/50 px-2 py-1 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Save name"
                      className="p-1 text-[#7DD3FC] hover:text-white"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      aria-label="Cancel rename"
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleSelectFolder(ws.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <p className="text-sm font-medium truncate">{ws.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {count} {count === 1 ? "track" : "tracks"}
                      </p>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onRenameWorkspace && (
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(ws.id);
                            setRenameDraft(ws.name);
                          }}
                          aria-label={`Rename ${ws.name}`}
                          className="p-1.5 text-slate-500 hover:text-white transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {ws.id !== "default" &&
                        (armedDeleteId === ws.id ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setArmedDeleteId(null);
                                void onDeleteWorkspace(ws.id);
                              }}
                              className="px-2 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500 text-rose-100 text-[10px] font-medium transition-colors"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setArmedDeleteId(null)}
                              aria-label="Cancel delete workspace"
                              className="p-1 text-slate-400 hover:text-white"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setArmedDeleteId(ws.id)}
                            aria-label={`Delete ${ws.name}`}
                            className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Workspace tracks */}
        <div className="md:col-span-8 space-y-2">
          {activeWs && (
            <div className="pb-2 border-b border-white/[0.06] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-semibold text-white">
                  {activeWs.name}
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {wsTracks.length} {wsTracks.length === 1 ? "item" : "items"}
                  {totalRuntimeLabel ? ` · ${totalRuntimeLabel} total` : ""}
                </span>
              </div>
              {wsTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => (onPlaySetlist ? onPlaySetlist(wsTracks) : onPlay(wsTracks[0]))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play Setlist
                </button>
              )}
            </div>
          )}

          {wsTracks.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-lg border border-dashed border-white/[0.08] text-xs text-slate-500">
              No tracks in this workspace yet. Select this folder in Create or reassign any track from Track Details.
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              {wsTracks.map((track) => (
                <TrackCard
                  key={track.id}
                  track={track}
                  isActive={activeTrackId === track.id}
                  isPlaying={activeTrackId === track.id && isPlaying}
                  onPlay={onPlay}
                  onSelect={onSelect}
                  onToggleLike={onToggleLike}
                  onTogglePin={onTogglePin}
                  onDelete={onDeleteTrack}
                  onDownload={onDownload}
                  onReusePrompt={onReusePrompt}
                  onOpenInStudio={onOpenInStudio}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
