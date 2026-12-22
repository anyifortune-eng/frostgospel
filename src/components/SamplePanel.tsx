import { Loader2, Pause, Play, Scissors, Shuffle, Wand2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  SAMPLE_MAX_SEC,
  buildSampleFile,
  clampSlice,
  decodeSongAudio,
  formatTime,
  type MashupMode,
} from "../lib/sampleSlice";
import { extractPeaks } from "../lib/studioAudio";
import type { Track } from "../types";

interface SamplePanelProps {
  track: Track;
  libraryTracks: Track[];
  /** Sends the clip to Create > Reference. */
  onUseAsReference: (file: File, label: string) => void;
  onToast?: (text: string, type?: "ok" | "err") => void;
}

interface Loaded {
  buffer: AudioBuffer;
  peaks: number[];
  start: number;
  end: number;
}

function SliceEditor({
  label,
  loaded,
  onChange,
}: {
  label: string;
  loaded: Loaded;
  onChange: (start: number, end: number) => void;
}) {
  const dur = loaded.buffer.duration;
  return (
    <div className="space-y-1">
      <div className="relative h-12 rounded bg-[#090C11] border border-white/[0.08] overflow-hidden" aria-label={`${label} waveform`}>
        <div
          className="absolute inset-y-0 bg-[#7DD3FC]/15 border-x border-[#7DD3FC]"
          style={{ left: `${(loaded.start / dur) * 100}%`, width: `${((loaded.end - loaded.start) / dur) * 100}%` }}
        />
        <div className="absolute inset-0 flex items-center gap-px px-0.5">
          {loaded.peaks.map((p, i) => (
            <div key={i} className="flex-1 bg-slate-400/60 rounded-sm" style={{ height: `${Math.max(6, p * 100)}%` }} />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[10px] text-slate-400 space-y-0.5">
          <span>Start {formatTime(loaded.start)}</span>
          <input
            type="range"
            min={0}
            max={dur}
            step={0.1}
            value={loaded.start}
            aria-label={`${label} start`}
            onChange={(e) => onChange(Number(e.target.value), loaded.end + (Number(e.target.value) - loaded.start))}
            className="w-full accent-[#7DD3FC]"
          />
        </label>
        <label className="text-[10px] text-slate-400 space-y-0.5">
          <span>End {formatTime(loaded.end)} · {(loaded.end - loaded.start).toFixed(1)}s</span>
          <input
            type="range"
            min={0}
            max={dur}
            step={0.1}
            value={loaded.end}
            aria-label={`${label} end`}
            onChange={(e) => onChange(loaded.start, Number(e.target.value))}
            className="w-full accent-[#7DD3FC]"
          />
        </label>
      </div>
    </div>
  );
}

/** "Sample & Mashup": cut a slice (or blend two songs) and make a new song from it. */
export function SamplePanel({ track, libraryTracks, onUseAsReference, onToast }: SamplePanelProps) {
  const [open, setOpen] = useState(false);
  const [main, setMain] = useState<Loaded | null>(null);
  const [secondId, setSecondId] = useState("");
  const [second, setSecond] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<MashupMode>("blend");
  const [busy, setBusy] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const others = libraryTracks.filter((t) => t.id !== track.id && t.audioUrl);

  const load = async (t: Track): Promise<Loaded> => {
    const buffer = await decodeSongAudio(t.audioUrl);
    const first = clampSlice(Math.min(10, buffer.duration * 0.25), Math.min(10, buffer.duration * 0.25) + 15, buffer.duration);
    return { buffer, peaks: extractPeaks(buffer, 80), ...first };
  };

  useEffect(() => {
    setMain(null);
    setSecond(null);
    setSecondId("");
    setOpen(false);
  }, [track.id]);

  useEffect(() => () => audioRef.current?.pause(), []);

  const openPanel = async () => {
    setOpen(true);
    if (main) return;
    setBusy("Loading song...");
    try {
      setMain(await load(track));
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : "Could not load this song.", "err");
      setOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const pickSecond = async (id: string) => {
    setSecondId(id);
    setSecond(null);
    const t = others.find((o) => o.id === id);
    if (!t) return;
    setBusy("Loading second song...");
    try {
      setSecond(await load(t));
    } catch {
      onToast?.("Could not load that song.", "err");
      setSecondId("");
    } finally {
      setBusy(null);
    }
  };

  const makeFile = () => {
    if (!main) return null;
    const base = track.title.replace(/[^a-z0-9]+/gi, "_").slice(0, 30) || "sample";
    return buildSampleFile(main, second, mode, `${second ? "mashup" : "sample"}_${base}.wav`);
  };

  const preview = () => {
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    const file = makeFile();
    if (!file) return;
    const url = URL.createObjectURL(file);
    audioRef.current?.pause();
    const a = new Audio(url);
    a.onended = () => {
      setPlaying(false);
      URL.revokeObjectURL(url);
    };
    audioRef.current = a;
    void a.play().then(() => setPlaying(true)).catch(() => onToast?.("Could not play the preview.", "err"));
  };

  const use = () => {
    const file = makeFile();
    if (!file) return;
    audioRef.current?.pause();
    setPlaying(false);
    const secondTitle = others.find((o) => o.id === secondId)?.title;
    onUseAsReference(file, secondTitle ? `Mashup of "${track.title}" + "${secondTitle}"` : `Sample from "${track.title}"`);
  };

  const update = (setter: typeof setMain) => (start: number, end: number) =>
    setter((prev) => (prev ? { ...prev, ...clampSlice(start, end, prev.buffer.duration) } : prev));

  return (
    <section className="rounded-lg border border-white/[0.08] bg-[#0C1016] p-3 space-y-2.5" aria-label="Sample and mashup">
      <div className="flex items-center gap-2">
        <Scissors className="w-3.5 h-3.5 text-[#7DD3FC]" />
        <h3 className="text-xs font-semibold text-white">Sample & Mashup</h3>
        <span className="ml-auto text-[10px] text-slate-500">Free, on your device</span>
      </div>
      {!open ? (
        <>
          <p className="text-[11px] text-slate-400">
            Cut your favourite part of this song (or blend it with another song) and make a brand-new song from it.
          </p>
          <button
            type="button"
            onClick={() => void openPanel()}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-semibold"
          >
            <Scissors className="w-3.5 h-3.5" /> Use as sample
          </button>
        </>
      ) : !main ? (
        <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> {busy || "Loading..."}
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-[11px] text-slate-400">1. Drag Start and End to choose the part you like (up to {SAMPLE_MAX_SEC}s).</p>
          <SliceEditor label="This song" loaded={main} onChange={update(setMain)} />

          <div className="space-y-1.5">
            <p className="text-[11px] text-slate-400">2. Optional: mash it up with another of your songs.</p>
            <select
              value={secondId}
              onChange={(e) => void pickSecond(e.target.value)}
              aria-label="Second song for mashup"
              className="w-full rounded-md bg-[#090C11] border border-white/[0.1] px-2 py-1.5 text-xs text-white"
            >
              <option value="">No mashup, just this sample</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
            {busy && (
              <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" /> {busy}
              </p>
            )}
            {second && (
              <>
                <SliceEditor label="Second song" loaded={second} onChange={update(setSecond)} />
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ["blend", "Blend (play together)"],
                      ["sequence", "Back to back"],
                    ] as const
                  ).map(([m, l]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`py-1.5 rounded-md border text-[11px] ${
                        mode === m ? "bg-[#192230] border-[#7DD3FC]/40 text-white" : "bg-[#090C11] border-white/[0.08] text-slate-400"
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <p className="text-[11px] text-slate-400">3. Listen, then make a new song from it.</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={preview}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-white/[0.1] text-xs text-slate-200 hover:text-white"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {playing ? "Stop" : "Preview"}
            </button>
            <button
              type="button"
              onClick={use}
              disabled={Boolean(busy)}
              className="flex-[2] inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#7DD3FC] text-[#0A0D12] text-xs font-semibold disabled:opacity-50"
            >
              {second ? <Shuffle className="w-3.5 h-3.5" /> : <Wand2 className="w-3.5 h-3.5" />} Make a new song from this
            </button>
          </div>
          <p className="text-[10px] text-slate-500">
            Tip: the AI works best with music-only parts. If the part has singing, it may be refused. Use Stems first to get the music only.
          </p>
        </div>
      )}
    </section>
  );
}
