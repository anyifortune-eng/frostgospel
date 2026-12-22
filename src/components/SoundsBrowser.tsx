import { Download, Loader2, Play, Plus, Search, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveBlob } from "../lib/download";
import { SOUND_CATEGORIES, renderSound, searchSounds, type SoundCategory, type SoundSpec } from "../lib/soundLibrary";
import { getConcertPitch } from "../lib/concertPitch";
import { audioBufferToWavBlob, type MusicalKey } from "../lib/studioAudio";

interface SoundsBrowserProps {
  bpm: number;
  musicalKey: MusicalKey;
  disabled?: boolean;
  onAdd: (spec: SoundSpec, buffer: AudioBuffer) => void;
  onToast: (text: string, type?: "ok" | "err") => void;
}

/** "Sounds" tab in Studio: free, original sounds made on the device (like BandLab Sounds). */
export function SoundsBrowser({ bpm, musicalKey, disabled, onAdd, onToast }: SoundsBrowserProps) {
  const [category, setCategory] = useState<SoundCategory | "All">("All");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const cacheRef = useRef(new Map<string, AudioBuffer>());

  const list = useMemo(() => searchSounds(query, category), [query, category]);

  useEffect(
    () => () => {
      try {
        srcRef.current?.stop();
      } catch {
        // not playing
      }
      void ctxRef.current?.close().catch(() => {});
    },
    []
  );

  const getBuffer = async (spec: SoundSpec) => {
    const cacheKey = `${spec.id}|${spec.kind === "loop" ? bpm : ""}|${spec.keyed ? musicalKey : ""}|${getConcertPitch()}`;
    const hit = cacheRef.current.get(cacheKey);
    if (hit) return hit;
    const buf = await renderSound(spec.id, { bpm, key: musicalKey });
    cacheRef.current.set(cacheKey, buf);
    return buf;
  };

  const stopPreview = () => {
    try {
      srcRef.current?.stop();
    } catch {
      // already stopped
    }
    srcRef.current = null;
    setPlayingId(null);
  };

  const preview = async (spec: SoundSpec) => {
    if (playingId === spec.id) return stopPreview();
    stopPreview();
    setBusyId(spec.id);
    try {
      const buf = await getBuffer(spec);
      if (!ctxRef.current) ctxRef.current = new AudioContext();
      const ctx = ctxRef.current;
      await ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => {
        if (srcRef.current === src) {
          srcRef.current = null;
          setPlayingId(null);
        }
      };
      src.start();
      srcRef.current = src;
      setPlayingId(spec.id);
    } catch {
      onToast("Could not play this sound.", "err");
    } finally {
      setBusyId(null);
    }
  };

  const add = async (spec: SoundSpec) => {
    setBusyId(spec.id);
    try {
      onAdd(spec, await getBuffer(spec));
      onToast(`Added "${spec.name}" to your session.`);
    } catch {
      onToast("Could not add this sound.", "err");
    } finally {
      setBusyId(null);
    }
  };

  const download = async (spec: SoundSpec) => {
    setBusyId(spec.id);
    try {
      const buf = await getBuffer(spec);
      const suffix = [spec.kind === "loop" ? `${bpm}BPM` : "", spec.keyed ? musicalKey : ""].filter(Boolean).join("_");
      saveBlob(audioBufferToWavBlob(buf), `FrostGospel_${spec.name.replace(/[^a-z0-9]+/gi, "_")}${suffix ? `_${suffix}` : ""}.wav`);
    } catch {
      onToast("Could not save this sound.", "err");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2.5 max-w-5xl">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-slate-300">
          Free original sounds · royalty-free ·{" "}
          <span className="font-mono text-[#7DD3FC]">
            Key of {musicalKey} · {bpm} BPM
          </span>
        </p>
        <label className="ml-auto flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#090C11] border border-white/[0.08]">
          <Search className="w-3.5 h-3.5 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search (kick, afro, piano...)"
            aria-label="Search sounds"
            className="bg-transparent text-xs text-white placeholder:text-slate-500 outline-none w-40"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-1">
        {(["All", ...SOUND_CATEGORIES] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-2 py-0.5 rounded text-[11px] transition-colors ${
              category === c ? "bg-[#7DD3FC] text-[#0A0D12] font-semibold" : "bg-white/[0.05] text-slate-400 hover:text-white"
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="text-[11px] text-slate-500">No sounds match "{query}".</p>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {list.map((s) => {
            const busy = busyId === s.id;
            const playing = playingId === s.id;
            return (
              <li
                key={s.id}
                className="flex items-center gap-2 p-2 rounded-lg bg-[#090C11] border border-white/[0.08]"
                style={{ borderLeftColor: s.color, borderLeftWidth: 3 }}
              >
                <button
                  type="button"
                  onClick={() => void preview(s)}
                  disabled={busy && !playing}
                  aria-label={playing ? `Stop ${s.name}` : `Preview ${s.name}`}
                  className="shrink-0 w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white disabled:opacity-50"
                >
                  {busy && !playing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : playing ? (
                    <Square className="w-3 h-3" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-white truncate">{s.name}</p>
                  <p className="text-[10px] text-slate-500 truncate">
                    {s.category}
                    {s.kind === "loop" ? ` · ${s.bars} bars` : ""}
                    {s.keyed ? ` · ${musicalKey}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void download(s)}
                  disabled={busy}
                  aria-label={`Download ${s.name}`}
                  className="shrink-0 p-1.5 rounded-md text-slate-400 hover:text-white disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void add(s)}
                  disabled={busy || disabled}
                  aria-label={`Add ${s.name} to session`}
                  className="shrink-0 p-1.5 rounded-md bg-[#7DD3FC]/10 text-[#7DD3FC] hover:bg-[#7DD3FC]/20 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
