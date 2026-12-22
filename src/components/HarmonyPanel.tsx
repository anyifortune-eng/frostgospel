import { Users, X } from "lucide-react";
import { useState } from "react";
import { HARMONY_STYLES, type HarmonyOptions, type HarmonyStyle } from "../lib/harmony";
import type { NoteName } from "../lib/pitchCorrect";
import { KeyPicker } from "./TunePanel";

interface HarmonyPanelProps {
  buffer: AudioBuffer;
  defaultRoot: NoteName;
  busy: boolean;
  onApply: (opts: HarmonyOptions) => void;
  onClose: () => void;
  onToast: (text: string, type?: "ok" | "err") => void;
}

/** "Harmony": makes extra singers from one voice, each on its own track. */
export function HarmonyPanel({ buffer, defaultRoot, busy, onApply, onClose, onToast }: HarmonyPanelProps) {
  const [root, setRoot] = useState<NoteName>(defaultRoot);
  const [scale, setScale] = useState<"major" | "minor">("major");
  const [style, setStyle] = useState<HarmonyStyle>("trio");
  return (
    <div
      role="region"
      aria-label="Harmony"
      className="shrink-0 px-3 lg:px-4 py-3 bg-[#0C1016] border-b border-white/[0.06] flex flex-wrap items-end gap-x-4 gap-y-3 text-xs text-slate-400"
    >
      <div role="group" aria-label="Harmony style" className="flex flex-wrap gap-1.5">
        {(Object.keys(HARMONY_STYLES) as HarmonyStyle[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={style === id}
            onClick={() => setStyle(id)}
            className={`px-2.5 py-1.5 rounded border ${
              style === id
                ? "bg-[#7DD3FC]/15 border-[#7DD3FC]/50 text-[#BAE6FD]"
                : "bg-white/[0.04] border-white/[0.08] text-slate-300 hover:text-white"
            }`}
          >
            {HARMONY_STYLES[id].label}
          </button>
        ))}
      </div>
      <KeyPicker
        buffer={buffer}
        root={root}
        scale={scale}
        scales={["major", "minor"]}
        busy={busy}
        onChange={(r, s) => {
          setRoot(r);
          setScale(s);
        }}
        onToast={onToast}
      />
      <button
        type="button"
        onClick={() => onApply({ style, root, scale })}
        disabled={busy}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] font-semibold disabled:opacity-50"
      >
        <Users className="w-3.5 h-3.5" />
        Add harmony
      </button>
      <button type="button" onClick={onClose} aria-label="Close Harmony" className="p-1.5 rounded hover:bg-white/[0.08] text-slate-300">
        <X className="w-4 h-4" />
      </button>
      <p className="basis-full text-[11px] text-slate-500">
        {HARMONY_STYLES[style].hint} Each part gets its own track, so you can change its volume or delete it. Works on one clear
        voice, and the song key must be right.
      </p>
    </div>
  );
}
