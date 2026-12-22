import { Loader2, Search, X } from "lucide-react";
import { useState } from "react";
import {
  guessKeyOfBuffer,
  NOTE_NAMES,
  TUNE_SCALES,
  type NoteName,
  type TuneOptions,
  type TuneScale,
} from "../lib/pitchCorrect";

interface TunePanelProps {
  buffer: AudioBuffer;
  defaultRoot: NoteName;
  busy: boolean;
  onApply: (opts: TuneOptions) => void;
  onClose: () => void;
  onToast: (text: string, type?: "ok" | "err") => void;
}

export const FIELD = "bg-[#0A0D12] border border-white/10 rounded px-2 py-1.5 text-xs text-white";

/** Song key, scale and "Find my key". Shared by Tune voice and Harmony. */
export function KeyPicker<S extends TuneScale>({
  buffer,
  root,
  scale,
  scales,
  busy,
  onChange,
  onToast,
}: {
  buffer: AudioBuffer;
  root: NoteName;
  scale: S;
  scales: readonly S[];
  busy: boolean;
  onChange: (root: NoteName, scale: S | "major" | "minor") => void;
  onToast: TunePanelProps["onToast"];
}) {
  const [finding, setFinding] = useState(false);
  const findKey = async () => {
    setFinding(true);
    try {
      const key = await guessKeyOfBuffer(buffer);
      if (!key) {
        onToast("Not enough clear singing in this clip to find the key.", "err");
        return;
      }
      onChange(key.root, key.scale);
      onToast(`Best guess: ${key.root} ${key.scale}. Change it if you know the key.`);
    } catch {
      onToast("Could not find the key of this clip.", "err");
    } finally {
      setFinding(false);
    }
  };
  return (
    <>
      <label className="flex flex-col gap-1">
        <span>Song key</span>
        <select value={root} onChange={(e) => onChange(e.target.value as NoteName, scale)} className={FIELD}>
          {NOTE_NAMES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span>Scale</span>
        <select value={scale} onChange={(e) => onChange(root, e.target.value as S)} className={FIELD}>
          {scales.map((s) => (
            <option key={s} value={s}>
              {TUNE_SCALES[s].label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => void findKey()}
        disabled={finding || busy}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 disabled:opacity-50"
      >
        {finding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5 text-[#7DD3FC]" />}
        Find my key
      </button>
    </>
  );
}

/** Settings for "Tune voice" (AutoPitch-style pitch correction). */
export function TunePanel({ buffer, defaultRoot, busy, onApply, onClose, onToast }: TunePanelProps) {
  const [root, setRoot] = useState<NoteName>(defaultRoot);
  const [scale, setScale] = useState<TuneScale>("major");
  const [strength, setStrength] = useState(80);
  const [style, setStyle] = useState<TuneOptions["style"]>("natural");
  return (
    <div
      role="region"
      aria-label="Tune voice"
      className="shrink-0 px-3 lg:px-4 py-3 bg-[#0C1016] border-b border-white/[0.06] flex flex-wrap items-end gap-x-4 gap-y-3 text-xs text-slate-400"
    >
      <KeyPicker
        buffer={buffer}
        root={root}
        scale={scale}
        scales={["major", "minor", "chromatic"]}
        busy={busy}
        onChange={(r, sc) => {
          setRoot(r);
          setScale(sc);
        }}
        onToast={onToast}
      />
      <label className="flex flex-col gap-1">
        <span>Style</span>
        <select value={style} onChange={(e) => setStyle(e.target.value as TuneOptions["style"])} className={FIELD}>
          <option value="natural">Natural</option>
          <option value="robot">Robot effect</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span>
          Strength <span className="font-mono text-[#7DD3FC]">{strength}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={strength}
          onChange={(e) => setStrength(parseInt(e.target.value, 10))}
          className="studio-slider w-32 h-7"
        />
      </label>
      <button
        type="button"
        onClick={() => onApply({ root, scale, strength, style })}
        disabled={busy || strength === 0}
        className="px-3 py-1.5 rounded bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] font-semibold disabled:opacity-50"
      >
        Tune this clip
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close Tune voice"
        className="p-1.5 rounded hover:bg-white/[0.08] text-slate-300"
      >
        <X className="w-4 h-4" />
      </button>
      <p className="basis-full text-[11px] text-slate-500">
        For one voice at a time. It cannot tune a choir or a finished song with music in it.
      </p>
    </div>
  );
}
