import { Circle, Download, FileUp, Loader2, Minus, Piano, Plus, Save, Square, Trash2, Wand2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveBlob } from "../lib/download";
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
import { parseMidi, writeMidi } from "../lib/midiFile";
import { PianoRoll } from "./PianoRoll";

export interface KeysTake {
  name: string;
  color: string;
  buffer: AudioBuffer;
  notes: RecordedNote[];
  instrument: SynthPresetId;
  /** Where the take starts on the timeline (seconds). */
  offsetSec: number;
  /** Set when editing an existing keyboard track. */
  replaceTrackId?: string;
}

export interface KeysEditTarget {
  trackId: string;
  name: string;
  notes: RecordedNote[];
  instrument: SynthPresetId;
  offsetSec: number;
}

interface KeysPanelProps {
  bpm: number;
  playheadSec: number;
  disabled?: boolean;
  /** Starts the song from the playhead so you can play along. */
  onPlayAlongStart?: () => void;
  onPlayAlongStop?: () => void;
  editTarget?: KeysEditTarget | null;
  onCancelEdit?: () => void;
  onSaveTake: (take: KeysTake) => void;
  onToast: (text: string, type?: "ok" | "err") => void;
  /** Bump this number to open the "Import MIDI file" picker (from the Add track menu). */
  midiImportRequest?: number;
}

type MidiAccessLike = {
  inputs: Map<string, { name?: string; onmidimessage: ((e: { data: Uint8Array | null }) => void) | null }>;
  onstatechange: (() => void) | null;
};

/** Studio "Keys": play, record (along with the song), edit notes, import/export MIDI, save as a track. */
export function KeysPanel({
  bpm,
  playheadSec,
  disabled,
  onPlayAlongStart,
  onPlayAlongStop,
  editTarget,
  onCancelEdit,
  onSaveTake,
  onToast,
  midiImportRequest,
}: KeysPanelProps) {
  const [presetId, setPresetId] = useState<SynthPresetId>("piano");
  const [baseMidi, setBaseMidi] = useState(60);
  const [down, setDown] = useState<Set<number>>(new Set());
  const [recording, setRecording] = useState(false);
  const [playAlong, setPlayAlong] = useState(true);
  const [notes, setNotes] = useState<RecordedNote[]>([]);
  const [takeOffset, setTakeOffset] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [snap, setSnap] = useState(true);
  const [busy, setBusy] = useState(false);
  const [midiStatus, setMidiStatus] = useState("");
  const ctxRef = useRef<AudioContext | null>(null);
  const outRef = useRef<GainNode | null>(null);
  const voicesRef = useRef(new Map<number, (at: number) => void>());
  const recRef = useRef<NoteRecorder | null>(null);
  const recModeRef = useRef<{ playAlong: boolean; offset: number }>({ playAlong: true, offset: 0 });
  const presetRef = useRef(presetId);
  presetRef.current = presetId;
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (midiImportRequest) fileRef.current?.click();
  }, [midiImportRequest]);

  // Load a saved keyboard track for editing.
  useEffect(() => {
    if (!editTarget) return;
    setNotes(editTarget.notes.map((n) => ({ ...n })));
    setPresetId(editTarget.instrument);
    setTakeOffset(editTarget.offsetSec);
    setSelected(null);
  }, [editTarget]);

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

  /** Short preview of a note (when tapping notes in the piano roll). */
  const audition = useCallback(
    (midi: number) => {
      const ctx = ensureCtx();
      const release = startVoice(ctx, outRef.current!, findPreset(presetRef.current), midi, 0.6, ctx.currentTime);
      release(ctx.currentTime + 0.25);
    },
    [ensureCtx]
  );

  // Computer keyboard: A W S E D F T G Y H U J K O L P ; play notes, Z / X octave, Delete removes the selected note.
  useEffect(() => {
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return Boolean(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable));
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selected !== null) {
        e.preventDefault();
        e.stopPropagation();
        setNotes((prev) => prev.filter((_, i) => i !== selected));
        setSelected(null);
        return;
      }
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
  }, [baseMidi, noteOn, noteOff, selected]);

  const connectMidi = async () => {
    const nav = navigator as Navigator & { requestMIDIAccess?: () => Promise<MidiAccessLike> };
    if (!nav.requestMIDIAccess) {
      setMidiStatus("This browser has no MIDI support (iPhone). The on-screen keys still work.");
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
            const cmd = data[0] & 0xf0;
            if (cmd === 0x90 && data[2] > 0) noteOn(data[1], data[2] / 127);
            else if (cmd === 0x80 || (cmd === 0x90 && data[2] === 0)) noteOff(data[1]);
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
    recModeRef.current = { playAlong, offset: playheadSec };
    recRef.current = new NoteRecorder(ctx.currentTime);
    setSelected(null);
    setRecording(true);
    if (playAlong) onPlayAlongStart?.();
  };

  const stopRecording = () => {
    const rec = recRef.current;
    recRef.current = null;
    setRecording(false);
    if (recModeRef.current.playAlong) onPlayAlongStop?.();
    if (!rec) return;
    let got = rec.finish(ctxRef.current?.currentTime ?? 0);
    if (got.length === 0) {
      onToast("Nothing recorded. Tap Record, then play some keys.", "err");
      return;
    }
    if (recModeRef.current.playAlong) {
      // Keep the timing exactly as played against the song.
      setTakeOffset(recModeRef.current.offset);
    } else {
      const first = got[0].start;
      got = got.map((n) => ({ ...n, start: n.start - first }));
      setTakeOffset(playheadSec);
    }
    setNotes(got);
  };

  const importMidi = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseMidi(new Uint8Array(await file.arrayBuffer()));
      if (parsed.notes.length === 0) throw new Error("No notes found in this MIDI file.");
      setNotes(parsed.notes);
      setTakeOffset(playheadSec);
      setSelected(null);
      onToast(
        `Imported ${parsed.notes.length} notes from ${file.name}${parsed.bpm !== bpm ? ` (file tempo ${parsed.bpm} BPM, studio ${bpm} BPM)` : ""}.`
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : "Could not read this MIDI file.", "err");
    }
  };

  const exportMidi = () => {
    if (notes.length === 0) return;
    saveBlob(new Blob([writeMidi(notes, bpm) as Uint8Array<ArrayBuffer>], { type: "audio/midi" }), `FrostGospel_${findPreset(presetId).name.replace(/\s+/g, "_")}_${bpm}BPM.mid`);
  };

  const save = async () => {
    if (notes.length === 0) return;
    setBusy(true);
    try {
      const preset = findPreset(presetId);
      const buffer = await renderNotes(notes, presetId);
      onSaveTake({
        name: editTarget ? editTarget.name : `${preset.name} part`,
        color: preset.color,
        buffer,
        notes,
        instrument: presetId,
        offsetSec: takeOffset,
        replaceTrackId: editTarget?.trackId,
      });
      onToast(editTarget ? `Updated "${editTarget.name}".` : `Added your ${preset.name} part (${notes.length} notes) to the session.`);
      if (!editTarget) {
        setNotes([]);
        setSelected(null);
      }
    } catch {
      onToast("Could not turn the notes into a track.", "err");
    } finally {
      setBusy(false);
    }
  };

  const keys = useMemo(() => Array.from({ length: 25 }, (_, i) => baseMidi + i), [baseMidi]);
  const whites = keys.filter((m) => !isBlackKey(m));
  const whiteIndex = (m: number) => whites.indexOf(m);
  const press = (midi: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    noteOn(midi);
  };
  const release = (midi: number) => () => {
    if (down.has(midi)) noteOff(midi);
  };
  const preset = findPreset(presetId);

  return (
    <div className="space-y-2.5 max-w-5xl">
      {editTarget && (
        <div className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-[#7DD3FC]/10 border border-[#7DD3FC]/30">
          <span className="text-[11px] text-[#BAE6FD]">
            Editing <strong className="text-white">{editTarget.name}</strong>. Change the notes, then tap Update track.
          </span>
          <button type="button" onClick={onCancelEdit} aria-label="Stop editing" className="ml-auto p-1 text-slate-300 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={presetId}
          onChange={(e) => setPresetId(e.target.value as SynthPresetId)}
          aria-label="Instrument sound"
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
          <span className="text-[11px] font-mono text-slate-300 w-10 text-center">{midiToName(baseMidi)}</span>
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
        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
          <input type="checkbox" checked={playAlong} onChange={(e) => setPlayAlong(e.target.checked)} disabled={recording} className="accent-[#7DD3FC]" />
          Play along with the song
        </label>
        <button type="button" onClick={() => void connectMidi()} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200">
          <Piano className="w-3 h-3 text-[#7DD3FC]" /> Connect MIDI keyboard
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200">
          <FileUp className="w-3 h-3 text-[#7DD3FC]" /> Import MIDI file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".mid,.midi,audio/midi,audio/x-midi"
          className="hidden"
          aria-label="MIDI file"
          onChange={(e) => {
            void importMidi(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {recording && (
          <span className="text-[11px] text-rose-300 animate-pulse">
            Recording{recModeRef.current.playAlong ? " with the song" : ""}... play now
          </span>
        )}
      </div>
      {midiStatus && <p className="text-[11px] text-slate-400">{midiStatus}</p>}

      <div className="relative h-24 sm:h-28 select-none touch-none" role="group" aria-label="Piano keys">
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
      <p className="text-[10px] text-slate-500">
        Computer: A W S E D F T G Y H U J K play notes, Z / X change octave. In the piano roll: tap empty space to add a note, drag to move, drag the right edge to lengthen.
      </p>

      {(notes.length > 0 || editTarget) && (
        <div className="space-y-2">
          <PianoRoll
            notes={notes}
            onChange={setNotes}
            bpm={bpm}
            color={preset.color}
            snap={snap}
            selected={selected}
            onSelect={setSelected}
            onAudition={audition}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400">
              {notes.length} notes · starts at {takeOffset.toFixed(1)}s
            </span>
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-300">
              <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} className="accent-[#7DD3FC]" /> Snap edits to grid
            </label>
            <button
              type="button"
              onClick={() => setNotes((prev) => quantizeNotes(prev, bpm))}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200"
            >
              <Wand2 className="w-3 h-3 text-[#7DD3FC]" /> Fix timing ({bpm} BPM)
            </button>
            <button
              type="button"
              disabled={selected === null}
              onClick={() => {
                setNotes((prev) => prev.filter((_, i) => i !== selected));
                setSelected(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 disabled:opacity-40"
            >
              <Trash2 className="w-3 h-3" /> Delete note
            </button>
            <button
              type="button"
              onClick={exportMidi}
              disabled={notes.length === 0}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 disabled:opacity-40"
            >
              <Download className="w-3 h-3" /> Export MIDI
            </button>
            <button
              type="button"
              onClick={() => {
                setNotes([]);
                setSelected(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy || disabled || notes.length === 0}
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#7DD3FC] text-[#0A0D12] text-xs font-semibold disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : editTarget ? <Save className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
              {editTarget ? "Update track" : "Add to session"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
