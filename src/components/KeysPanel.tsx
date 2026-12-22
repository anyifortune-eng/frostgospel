import { Circle, Loader2, Minus, Piano, Plus, Square, Trash2, Wand2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NoteRecorder,
  SYNTH_PRESETS,
  computerKeyToMidi,
  findPreset,
  isBlackKey,
  midiToName,
  quantizeNotes,
  renderNotes,
  startVoice,
  type RecordedNote,
  type SynthPresetId,
} from "../lib/keyboardSynth";

interface KeysPanelProps {
  bpm: number;
  disabled?: boolean;
  onAdd: (name: string, color: string, buffer: AudioBuffer) => void;
  onToast: (text: string, type?: "ok" | "err") => void;
}

type MidiAccessLike = { inputs: Map<string, { name?: string; onmidimessage: ((e: { data: Uint8Array | null }) => void) | null }>; onstatechange: (() => void) | null };

/** Studio "Keys" tab: on-screen piano, computer keys and real MIDI keyboards; record, see, quantize, add as a track. */
export function KeysPanel({ bpm, disabled, onAdd, onToast }: KeysPanelProps) {
  const [presetId, setPresetId] = useState<SynthPresetId>("piano");
  const [baseMidi, setBaseMidi] = useState(60); // C4
  const [down, setDown] = useState<Set<number>>(new Set());
  const [recording, setRecording] = useState(false);
  const [notes, setNotes] = useState<RecordedNote[]>([]);
  const [busy, setBusy] = useState(false);
  const [midiStatus, setMidiStatus] = useState<string>("");
  const ctxRef = useRef<AudioContext | null>(null);
  const outRef = useRef<GainNode | null>(null);
  const voicesRef = useRef(new Map<number, (at: number) => void>());
  const recRef = useRef<NoteRecorder | null>(null);
  const presetRef = useRef(presetId);
  presetRef.current = presetId;

  const ensureCtx = useCallback(() => {
    if (!ctxRef.current) {
      const ctx = new AudioContext();
      const out = ctx.createGain();
      out.gain.value = 0.8;
      out.connect(ctx.destination);
      ctxRef.current = ctx;
      outRef.current = out;
    }
    void ctxRef.current.resume();
    return ctxRef.current;
  }, []);

  const noteOn = useCallback(
    (midi: number, velocity = 0.8) => {
      const ctx = ensureCtx();
      voicesRef.current.get(midi)?.(ctx.currentTime);
      voicesRef.current.set(midi, startVoice(ctx, outRef.current!, findPreset(presetRef.current), midi, velocity, ctx.currentTime));
      recRef.current?.noteOn(midi, velocity, ctx.currentTime);
      setDown((prev) => new Set(prev).add(midi));
    },
    [ensureCtx]
  );

  const noteOff = useCallback((midi: number) => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    voicesRef.current.get(midi)?.(ctx.currentTime);
    voicesRef.current.delete(midi);
    recRef.current?.noteOff(midi, ctx.currentTime);
    setDown((prev) => {
      const next = new Set(prev);
      next.delete(midi);
      return next;
    });
  }, []);

  // Computer keyboard (A W S E D F T G Y H U J K O L P ;), Z/X change octave.
  useEffect(() => {
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return Boolean(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable));
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
      if (e.key === "z") return setBaseMidi((b) => Math.max(24, b - 12));
      if (e.key === "x") return setBaseMidi((b) => Math.min(96, b + 12));
      const midi = computerKeyToMidi(e.key, baseMidi);
      if (midi !== null) {
        e.preventDefault();
        e.stopPropagation();
        noteOn(midi);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const midi = computerKeyToMidi(e.key, baseMidi);
      if (midi !== null) noteOff(midi);
    };
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
    };
  }, [baseMidi, noteOn, noteOff]);

  // Real MIDI keyboards (Chrome on Android/desktop; not available on iPhone).
  const connectMidi = async () => {
    const nav = navigator as Navigator & { requestMIDIAccess?: () => Promise<MidiAccessLike> };
    if (!nav.requestMIDIAccess) {
      setMidiStatus("This browser has no MIDI support. The on-screen keys still work.");
      return;
    }
    try {
      const access = await nav.requestMIDIAccess();
      const bind = () => {
        const names: string[] = [];
        access.inputs.forEach((input) => {
          names.push(input.name || "MIDI keyboard");
          input.onmidimessage = (e) => {
            const data = e.data;
            if (!data || data.length < 3) return;
            const status = data[0];
            const note = data[1];
            const vel = data[2];
            const cmd = status & 0xf0;
            if (cmd === 0x90 && vel > 0) noteOn(note, vel / 127);
            else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) noteOff(note);
          };
        });
        setMidiStatus(names.length ? `Connected: ${names.join(", ")}` : "No MIDI keyboard found. Plug one in (USB/OTG) and tap Connect again.");
      };
      access.onstatechange = bind;
      bind();
    } catch {
      setMidiStatus("MIDI access was not allowed.");
    }
  };

  useEffect(
    () => () => {
      voicesRef.current.forEach((release) => release(ctxRef.current?.currentTime ?? 0));
      void ctxRef.current?.close().catch(() => {});
    },
    []
  );

  const startRecording = () => {
    const ctx = ensureCtx();
    recRef.current = new NoteRecorder(ctx.currentTime);
    setNotes([]);
    setRecording(true);
  };

  const stopRecording = () => {
    const rec = recRef.current;
    recRef.current = null;
    setRecording(false);
    if (!rec) return;
    const got = rec.finish(ctxRef.current?.currentTime ?? 0);
    if (got.length === 0) {
      onToast("Nothing recorded. Tap Record, then play some keys.", "err");
      return;
    }
    // Start the take at the first note.
    const first = got[0].start;
    setNotes(got.map((n) => ({ ...n, start: n.start - first })));
  };

  const addToSession = async () => {
    if (notes.length === 0) return;
    setBusy(true);
    try {
      const preset = findPreset(presetId);
      const buf = await renderNotes(notes, presetId);
      onAdd(`${preset.name} take`, preset.color, buf);
      onToast(`Added your ${preset.name} take (${notes.length} notes) to the session.`);
    } catch {
      onToast("Could not turn the notes into a track.", "err");
    } finally {
      setBusy(false);
    }
  };

  // Two octaves of keys.
  const keys = useMemo(() => Array.from({ length: 25 }, (_, i) => baseMidi + i), [baseMidi]);
  const whites = keys.filter((m) => !isBlackKey(m));
  const whiteIndex = (m: number) => whites.indexOf(m);

  // Piano roll layout.
  const roll = useMemo(() => {
    if (notes.length === 0) return null;
    const end = Math.max(...notes.map((n) => n.start + n.duration), 0.5);
    const lo = Math.min(...notes.map((n) => n.midi));
    const hi = Math.max(...notes.map((n) => n.midi));
    return { end, lo, hi, rows: hi - lo + 1 };
  }, [notes]);

  const press = (midi: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    noteOn(midi);
  };
  const release = (midi: number) => () => {
    if (down.has(midi)) noteOff(midi);
  };

  return (
    <div className="space-y-2.5 max-w-5xl">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={presetId}
          onChange={(e) => setPresetId(e.target.value as SynthPresetId)}
          aria-label="Keys sound"
          className="rounded-md bg-[#090C11] border border-white/[0.1] px-2 py-1 text-xs text-white"
        >
          {SYNTH_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Octave down" onClick={() => setBaseMidi((b) => Math.max(24, b - 12))} className="p-1 rounded bg-white/[0.06] text-slate-300 hover:text-white">
            <Minus className="w-3 h-3" />
          </button>
          <span className="text-[11px] font-mono text-slate-300 w-14 text-center">{midiToName(baseMidi)}</span>
          <button type="button" aria-label="Octave up" onClick={() => setBaseMidi((b) => Math.min(96, b + 12))} className="p-1 rounded bg-white/[0.06] text-slate-300 hover:text-white">
            <Plus className="w-3 h-3" />
          </button>
        </div>
        {recording ? (
          <button type="button" onClick={stopRecording} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500 text-white text-xs font-semibold">
            <Square className="w-3 h-3" /> Stop recording
          </button>
        ) : (
          <button type="button" onClick={startRecording} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white">
            <Circle className="w-3 h-3 text-rose-400 fill-rose-400" /> Record notes
          </button>
        )}
        <button type="button" onClick={() => void connectMidi()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-200">
          <Piano className="w-3 h-3 text-[#7DD3FC]" /> Connect MIDI keyboard
        </button>
        {recording && <span className="text-[11px] text-rose-300 animate-pulse">Recording... play now</span>}
      </div>
      {midiStatus && <p className="text-[11px] text-slate-400">{midiStatus}</p>}

      <div className="relative h-28 select-none touch-none" role="group" aria-label="Piano keys">
        {whites.map((m, i) => (
          <button
            key={m}
            type="button"
            aria-label={`Key ${midiToName(m)}`}
            onPointerDown={press(m)}
            onPointerUp={release(m)}
            onPointerLeave={release(m)}
            onPointerCancel={release(m)}
            className={`absolute top-0 h-full border border-black/40 rounded-b-md ${down.has(m) ? "bg-[#7DD3FC]" : "bg-white"}`}
            style={{ left: `${(i / whites.length) * 100}%`, width: `${100 / whites.length}%` }}
          >
            {m % 12 === 0 && <span className="absolute bottom-1 left-0 right-0 text-[9px] text-slate-500 text-center">{midiToName(m)}</span>}
          </button>
        ))}
        {keys.filter(isBlackKey).map((m) => (
          <button
            key={m}
            type="button"
            aria-label={`Key ${midiToName(m)}`}
            onPointerDown={press(m)}
            onPointerUp={release(m)}
            onPointerLeave={release(m)}
            onPointerCancel={release(m)}
            className={`absolute top-0 h-[60%] z-10 rounded-b-md ${down.has(m) ? "bg-[#38BDF8]" : "bg-[#111827]"}`}
            style={{ left: `${((whiteIndex(m - 1) + 0.68) / whites.length) * 100}%`, width: `${(0.64 / whites.length) * 100}%` }}
          />
        ))}
      </div>
      <p className="text-[10px] text-slate-500">On a computer: keys A W S E D F T G Y H U J K play notes, Z / X change octave.</p>

      {roll && (
        <div className="space-y-2">
          <div
            className="relative w-full rounded-md bg-[#090C11] border border-white/[0.08] overflow-hidden"
            style={{ height: Math.min(160, Math.max(60, roll.rows * 8)) }}
            aria-label="Piano roll"
          >
            {notes.map((n, i) => (
              <div
                key={i}
                className="absolute rounded-sm"
                title={`${midiToName(n.midi)} at ${n.start.toFixed(2)}s`}
                style={{
                  left: `${(n.start / roll.end) * 100}%`,
                  width: `${Math.max(0.6, (n.duration / roll.end) * 100)}%`,
                  top: `${((roll.hi - n.midi) / roll.rows) * 100}%`,
                  height: `${Math.max(4, 100 / roll.rows)}%`,
                  background: findPreset(presetId).color,
                  opacity: 0.4 + n.velocity * 0.6,
                }}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400">
              {notes.length} notes · {roll.end.toFixed(1)}s
            </span>
            <button
              type="button"
              onClick={() => setNotes((prev) => quantizeNotes(prev, bpm))}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200"
            >
              <Wand2 className="w-3 h-3 text-[#7DD3FC]" /> Snap to beat ({bpm} BPM)
            </button>
            <button
              type="button"
              onClick={() => setNotes([])}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200"
            >
              <Trash2 className="w-3 h-3" /> Clear
            </button>
            <button
              type="button"
              onClick={() => void addToSession()}
              disabled={busy || disabled}
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#7DD3FC] text-[#0A0D12] text-xs font-semibold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />} Add to session
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
