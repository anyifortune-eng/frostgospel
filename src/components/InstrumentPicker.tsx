import { Drum, FileMusic, Mic, Music, Piano, Sparkles, Upload } from "lucide-react";

export type InstrumentChoice = "voice" | "keys" | "drums" | "sounds" | "loops" | "import-audio" | "import-midi";

const CHOICES: Array<{ id: InstrumentChoice; title: string; hint: string; icon: typeof Mic; color: string }> = [
  { id: "voice", title: "Voice / Mic", hint: "Record singing, rap or an instrument", icon: Mic, color: "#FB7185" },
  { id: "keys", title: "Keyboard", hint: "Play piano, organ, pad, bass and record", icon: Piano, color: "#7DD3FC" },
  { id: "drums", title: "Drum machine", hint: "Tap a beat on the grid", icon: Drum, color: "#FBBF24" },
  { id: "sounds", title: "Sounds", hint: "40 free drums, percussion & FX", icon: Sparkles, color: "#A78BFA" },
  { id: "loops", title: "Loops", hint: "Chords and bass in your key", icon: Music, color: "#34D399" },
  { id: "import-audio", title: "Import audio", hint: "MP3 or WAV from your phone", icon: Upload, color: "#94A3B8" },
  { id: "import-midi", title: "Import MIDI", hint: ".mid file from another app", icon: FileMusic, color: "#F472B6" },
];

/** "What do you want to add?" cards, like BandLab's instrument picker. */
export function InstrumentPicker({ onPick, compact }: { onPick: (c: InstrumentChoice) => void; compact?: boolean }) {
  return (
    <div className={compact ? "grid grid-cols-1 gap-1" : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 w-full max-w-3xl"}>
      {CHOICES.map((c) => {
        const Icon = c.icon;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onPick(c.id)}
            className={
              compact
                ? "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left hover:bg-white/[0.07]"
                : "flex flex-col items-start gap-1.5 p-3 rounded-xl bg-[#0E131B] hover:bg-[#141B27] border border-white/[0.08] hover:border-white/[0.18] text-left transition-colors"
            }
          >
            <span
              className={`${compact ? "h-7 w-7" : "h-9 w-9"} rounded-lg flex items-center justify-center shrink-0`}
              style={{ background: `${c.color}22`, color: c.color }}
            >
              <Icon className={compact ? "w-3.5 h-3.5" : "w-4.5 h-4.5"} />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-white">{c.title}</span>
              <span className="block text-[10px] text-slate-400 leading-snug">{c.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
