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
import { NOTE_NAMES, type NoteName } from "../lib/pitchCorrect";
import {
  CHORD_COLORS,
  CHORD_PATTERNS,
  chordPads,
  keyName,
  notesAtStep,
  padForMidi,
  stepBeats,
  type ChordColor,
  type ChordPattern,
  type ChordScale,
} from "../lib/smartChords";
import { PianoRoll } from "./PianoRoll";

/** Computer keys for the eight chord pads. */
const PAD_KEYS = ["a", "s", "d", "f", "g", "h", "j", "k"];
const SELECT = "rounded-md bg-[#090C11] border border-white/[0.1] px-2 py-1 text-xs text-white";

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
  /** Key of the Studio session, used for the chord pads. */
  songKey: NoteName;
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
  songKey,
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

  // Chord pads.
  const [mode, setMode] = useState<"piano" | "chords">("piano");
  const [chordRoot, setChordRoot] = useState<NoteName>(songKey);
  const [chordScale, setChordScale] = useState<ChordScale>("major");
  const [chordColor, setChordColor] = useState<ChordColor>("simple");
  const [pattern, setPattern] = useState<ChordPattern>("together");
  const [bassOn, setBassOn] = useState(true);
  const [sustain, setSustain] = useState(false);
  const [activePad, setActivePad] = useState<number | null>(null);
  const chordRef = useRef<{ pad: number; held: number[]; timer: number } | null>(null);
  const pedalRef = useRef(new Set<number>());
  const sustainRef = useRef(sustain);
  sustainRef.current = sustain;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const pads = useMemo(
    () => chordPads(chordRoot, chordScale, chordColor, bassOn, baseMidi),
    [chordRoot, chordScale, chordColor, bassOn, baseMidi]
  );

  useEffect(() => setChordRoot(songKey), [songKey]);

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
    (midi: number, velocity = 0.8, when?: number) => {
      const ctx = ensureCtx();
      const at = when ?? ctx.currentTime;
      voicesRef.current.get(midi)?.(at);
      voicesRef.current.set(midi, startVoice(ctx, outRef.current!, findPreset(presetRef.current), midi, velocity, at));
      recRef.current?.noteOn(midi, velocity, at);
      setDown((prev) => new Set(prev).add(midi));
    },
    [ensureCtx]
  );

  const noteOff = useCallback((midi: number, when?: number) => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const at = when ?? ctx.currentTime;
    voicesRef.current.get(midi)?.(at);
    voicesRef.current.delete(midi);
    recRef.current?.noteOff(midi, at);
    setDown((prev) => {
      const next = new Set(prev);
      next.delete(midi);
      return next;
    });
  }, []);

  /** Lets go of a piano key. With Sustain on, the note keeps ringing until Sustain is turned off. */
  const keyUp = useCallback(
    (midi: number) => {
      if (sustainRef.current) pedalRef.current.add(midi);
      else noteOff(midi);
    },
    [noteOff]
  );

  const stopChord = useCallback(() => {
    const chord = chordRef.current;
    if (!chord) return;
    chordRef.current = null;
    window.clearInterval(chord.timer);
    chord.held.forEach((m) => noteOff(m));
    setActivePad(null);
  }, [noteOff]);

  const startChord = useCallback(
    (index: number) => {
      const pad = pads[index];
      if (!pad) return;
      stopChord();
      const now = ensureCtx().currentTime;
      const held = pad.bass === null ? [] : [pad.bass];
      if (pad.bass !== null) noteOn(pad.bass, 0.6, now);
      const beats = stepBeats(pattern);
      let timer = 0;
      if (beats === 0) {
        pad.upper.forEach((m, i) => noteOn(m, 0.5, now + (pattern === "strum" ? i * 0.03 : 0)));
        held.push(...pad.upper);
      } else {
        // Notes are placed a moment ahead on the audio clock, so the rhythm stays exact.
        let step = 0;
        let next = now;
        const run = () => {
          const ctx = ctxRef.current;
          if (!ctx) return;
          while (next < ctx.currentTime + 0.05) {
            const length = beats * (60 / bpmRef.current);
            for (const m of notesAtStep(pattern, pad.upper, step)) {
              noteOn(m, 0.55, next);
              noteOff(m, next + length * 0.9);
            }
            step += 1;
            next += length;
          }
        };
        run();
        timer = window.setInterval(run, 20);
      }
      chordRef.current = { pad: index, held, timer };
      setActivePad(index);
    },
    [pads, pattern, stopChord, ensureCtx, noteOn, noteOff]
  );

  /** Press and let go of a pad. With Sustain on, a chord rings until the next one, or until its pad is pressed again. */
  const padDown = (index: number) => {
    if (sustainRef.current && chordRef.current?.pad === index) stopChord();
    else startChord(index);
  };
  const padUp = (index: number) => {
    if (!sustainRef.current && chordRef.current?.pad === index) stopChord();
  };

  const releasePedal = useCallback(() => {
    pedalRef.current.forEach((m) => noteOff(m));
    pedalRef.current.clear();
  }, [noteOff]);

  const toggleSustain = () => {
    if (sustain) {
      releasePedal();
      stopChord();
    }
    setSustain(!sustain);
  };

  const changeMode = (next: "piano" | "chords") => {
    releasePedal();
    stopChord();
    setMode(next);
  };

  // A real MIDI keyboard is connected once, so it always calls the newest version of these.
  const midiInRef = useRef({ on: (_midi: number, _velocity: number) => {}, off: (_midi: number) => {} });
  midiInRef.current =
    mode === "chords"
      ? { on: (m) => padDown(padForMidi(m, chordRoot, chordScale)), off: (m) => padUp(padForMidi(m, chordRoot, chordScale)) }
      : { on: (m, v) => noteOn(m, v), off: keyUp };
  const padRef = useRef({ padDown, padUp });
  padRef.current = { padDown, padUp };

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
      if (mode === "chords") {
        const pad = PAD_KEYS.indexOf(e.key.toLowerCase());
        if (pad < 0) return;
        e.preventDefault();
        e.stopPropagation();
        padRef.current.padDown(pad);
        return;
      }
      const midi = computerKeyToMidi(e.key, baseMidi);
      if (midi !== null) {
        e.preventDefault();
        e.stopPropagation();
        noteOn(midi);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (mode === "chords") {
        const pad = PAD_KEYS.indexOf(e.key.toLowerCase());
        if (pad >= 0) padRef.current.padUp(pad);
        return;
      }
      const midi = computerKeyToMidi(e.key, baseMidi);
      if (midi !== null) keyUp(midi);
    };
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
    };
  }, [baseMidi, noteOn, keyUp, selected, mode]);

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
            if (cmd === 0x90 && data[2] > 0) midiInRef.current.on(data[1], data[2] / 127);
            else if (cmd === 0x80 || (cmd === 0x90 && data[2] === 0)) midiInRef.current.off(data[1]);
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
      window.clearInterval(chordRef.current?.timer);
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
    releasePedal();
    stopChord();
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
    if (down.has(midi)) keyUp(midi);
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
        <div role="group" aria-label="How to play" className="grid grid-cols-2 p-0.5 rounded-md bg-[#090C11] border border-white/[0.1]">
          {(["piano", "chords"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => changeMode(m)}
              className={`px-2.5 py-1 rounded text-xs font-medium ${mode === m ? "bg-[#7DD3FC] text-[#0A0D12]" : "text-slate-300 hover:text-white"}`}
            >
              {m === "piano" ? "Piano" : "Chord pads"}
            </button>
          ))}
        </div>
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
        <button
          type="button"
          aria-pressed={sustain}
          onClick={toggleSustain}
          title={mode === "chords" ? "The chord keeps ringing until you press the next one" : "Notes keep ringing until you turn this off"}
          className={`px-2.5 py-1 rounded-md text-xs border ${
            sustain ? "bg-[#7DD3FC]/15 border-[#7DD3FC]/50 text-[#BAE6FD]" : "bg-white/[0.06] border-transparent text-slate-200 hover:bg-white/[0.12]"
          }`}
        >
          Sustain
        </button>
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

      {mode === "chords" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <select value={chordRoot} onChange={(e) => setChordRoot(e.target.value as NoteName)} aria-label="Chord key" className={SELECT}>
              {NOTE_NAMES.map((n) => (
                <option key={n} value={n}>
                  Key {keyName(n, chordScale)}
                </option>
              ))}
            </select>
            <select value={chordScale} onChange={(e) => setChordScale(e.target.value as ChordScale)} aria-label="Chord scale" className={SELECT}>
              <option value="major">Major (bright)</option>
              <option value="minor">Minor (sad)</option>
            </select>
            <select value={chordColor} onChange={(e) => setChordColor(e.target.value as ChordColor)} aria-label="Chord sound" className={SELECT}>
              {(Object.keys(CHORD_COLORS) as ChordColor[]).map((c) => (
                <option key={c} value={c}>
                  {CHORD_COLORS[c]}
                </option>
              ))}
            </select>
            <select value={pattern} onChange={(e) => setPattern(e.target.value as ChordPattern)} aria-label="Playing pattern" className={SELECT}>
              {(Object.keys(CHORD_PATTERNS) as ChordPattern[]).map((p) => (
                <option key={p} value={p}>
                  {CHORD_PATTERNS[p]}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 text-slate-300">
              <input type="checkbox" checked={bassOn} onChange={(e) => setBassOn(e.target.checked)} className="accent-[#7DD3FC]" />
              Bass note
            </label>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 select-none touch-none" role="group" aria-label="Chord pads">
            {pads.map((pad, i) => (
              <button
                key={pad.number}
                type="button"
                aria-label={`Chord ${pad.label}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  (e.target as Element).releasePointerCapture?.(e.pointerId);
                  padDown(i);
                }}
                onPointerUp={() => padUp(i)}
                onPointerLeave={() => padUp(i)}
                onPointerCancel={() => padUp(i)}
                onContextMenu={(e) => e.preventDefault()}
                className={`h-14 sm:h-16 rounded-lg border flex flex-col items-center justify-center ${
                  activePad === i
                    ? "bg-[#7DD3FC] border-[#7DD3FC] text-[#0A0D12]"
                    : pad.number === "1"
                    ? "bg-[#192230] border-[#7DD3FC]/40 text-white"
                    : "bg-[#121823] border-white/[0.1] text-white hover:border-white/[0.25]"
                }`}
              >
                <span className="text-sm font-semibold pointer-events-none">{pad.label}</span>
                <span className={`text-[10px] pointer-events-none ${activePad === i ? "text-[#0A0D12]/70" : "text-slate-400"}`}>{pad.number}</span>
              </button>
            ))}
          </div>
          <p className="text-[10px] text-slate-500">
            Hold a pad to play. Every chord fits your key. Try 1 5 6 4, or 2 5 1. Computer: A S D F G H J K play the pads, Z / X change octave.
          </p>
        </div>
      )}

      {mode === "piano" && (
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
      )}
      <p className="text-[10px] text-slate-500">
        {mode === "piano" && "Computer: A W S E D F T G Y H U J K play notes, Z / X change octave. "}In the piano roll: tap empty space to add a note, drag to move, drag the right edge to lengthen.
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
