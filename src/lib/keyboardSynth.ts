/**
 * Keys: built-in synth sounds, live playing, note recording and rendering.
 * Works with on-screen keys, a computer keyboard, and (where the browser
 * supports Web MIDI, e.g. Chrome on Android/desktop) a real MIDI keyboard.
 * Everything is free and runs on the device.
 */
import { getConcertPitch } from "./concertPitch.ts";

export type SynthPresetId = "piano" | "organ" | "epiano" | "pad" | "bass" | "lead";

export interface SynthPreset {
  id: SynthPresetId;
  name: string;
  color: string;
  /** Oscillator layers: wave, octave offset (semitones), level. */
  layers: Array<{ type: OscillatorType; semis: number; level: number; detune?: number }>;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  filterHz: number;
}

export const SYNTH_PRESETS: SynthPreset[] = [
  { id: "piano", name: "Piano", color: "#7DD3FC", layers: [{ type: "triangle", semis: 0, level: 0.7 }, { type: "sine", semis: 12, level: 0.18 }], attack: 0.004, decay: 1.2, sustain: 0.15, release: 0.35, filterHz: 4500 },
  { id: "organ", name: "Organ", color: "#A78BFA", layers: [{ type: "sine", semis: 0, level: 0.5 }, { type: "sine", semis: 12, level: 0.3 }, { type: "sine", semis: 19, level: 0.15 }, { type: "square", semis: 24, level: 0.04 }], attack: 0.015, decay: 0.1, sustain: 0.9, release: 0.12, filterHz: 5000 },
  { id: "epiano", name: "Electric Piano", color: "#F472B6", layers: [{ type: "sine", semis: 0, level: 0.65 }, { type: "sine", semis: 12, level: 0.12, detune: 4 }], attack: 0.005, decay: 1.6, sustain: 0.25, release: 0.4, filterHz: 3800 },
  { id: "pad", name: "Pad", color: "#34D399", layers: [{ type: "sawtooth", semis: 0, level: 0.25, detune: -8 }, { type: "sawtooth", semis: 0, level: 0.25, detune: 8 }, { type: "sine", semis: -12, level: 0.2 }], attack: 0.5, decay: 0.8, sustain: 0.8, release: 1.2, filterHz: 1600 },
  { id: "bass", name: "Bass", color: "#FB923C", layers: [{ type: "sawtooth", semis: -12, level: 0.45 }, { type: "sine", semis: -24, level: 0.45 }], attack: 0.005, decay: 0.4, sustain: 0.6, release: 0.1, filterHz: 900 },
  { id: "lead", name: "Lead", color: "#FACC15", layers: [{ type: "square", semis: 0, level: 0.3 }, { type: "sawtooth", semis: 0, level: 0.2, detune: 6 }], attack: 0.01, decay: 0.3, sustain: 0.7, release: 0.15, filterHz: 3000 },
];

export function findPreset(id: string): SynthPreset {
  return SYNTH_PRESETS.find((p) => p.id === id) || SYNTH_PRESETS[0];
}

export interface RecordedNote {
  midi: number;
  /** Seconds from the start of the recording. */
  start: number;
  duration: number;
  /** 0..1 */
  velocity: number;
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function midiToHz(midi: number): number {
  return getConcertPitch() * Math.pow(2, (midi - 69) / 12);
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

/** Computer keyboard: A W S E D F T G Y H U J K O L P ; = one octave and a bit, starting at the base note. */
const KEY_ORDER = ["a", "w", "s", "e", "d", "f", "t", "g", "y", "h", "u", "j", "k", "o", "l", "p", ";"];
export function computerKeyToMidi(key: string, baseMidi: number): number | null {
  const i = KEY_ORDER.indexOf(key.toLowerCase());
  return i < 0 ? null : baseMidi + i;
}

/** Snaps note starts (and lengths) to a grid, e.g. 1/16 notes at the Studio BPM. */
export function quantizeNotes(notes: RecordedNote[], bpm: number, division = 16): RecordedNote[] {
  const step = (60 / Math.max(40, Math.min(220, bpm || 90))) * (4 / division);
  return notes.map((n) => {
    const start = Math.max(0, Math.round(n.start / step) * step);
    const duration = Math.max(step, Math.round(n.duration / step) * step);
    return { ...n, start, duration };
  });
}

/** Total length including the release tail of the last note. */
export function notesLength(notes: RecordedNote[], preset: SynthPreset): number {
  let end = 0;
  for (const n of notes) end = Math.max(end, n.start + n.duration);
  return end + preset.release + 0.1;
}

/** Plays (or schedules) one note on any audio context. Returns a function that releases it. */
export function startVoice(
  ctx: BaseAudioContext,
  out: AudioNode,
  preset: SynthPreset,
  midi: number,
  velocity: number,
  when: number
): (releaseAt: number) => void {
  const peak = 0.35 * Math.max(0.05, Math.min(1, velocity));
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.linearRampToValueAtTime(peak, when + preset.attack);
  env.gain.setTargetAtTime(peak * preset.sustain + 0.0001, when + preset.attack, Math.max(0.01, preset.decay / 3));
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = preset.filterHz;
  filter.connect(env);
  env.connect(out);
  const oscs = preset.layers.map((l) => {
    const o = ctx.createOscillator();
    o.type = l.type;
    o.frequency.value = midiToHz(midi + l.semis);
    if (l.detune) o.detune.value = l.detune;
    const g = ctx.createGain();
    g.gain.value = l.level;
    o.connect(g);
    g.connect(filter);
    o.start(when);
    return o;
  });
  let released = false;
  return (releaseAt: number) => {
    if (released) return;
    released = true;
    const t = Math.max(releaseAt, when + 0.01);
    env.gain.cancelScheduledValues(t);
    env.gain.setTargetAtTime(0.0001, t, Math.max(0.01, preset.release / 4));
    for (const o of oscs) o.stop(t + preset.release + 0.05);
  };
}

/** Turns recorded notes into stereo audio for a Studio track. Needs a browser. */
export async function renderNotes(notes: RecordedNote[], presetId: SynthPresetId): Promise<AudioBuffer> {
  const preset = findPreset(presetId);
  const sampleRate = 44100;
  const length = Math.max(0.5, notesLength(notes, preset));
  const offline = new OfflineAudioContext(2, Math.ceil(length * sampleRate), sampleRate);
  const bus = offline.createGain();
  bus.gain.value = 0.9;
  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -8;
  bus.connect(comp);
  comp.connect(offline.destination);
  for (const n of notes) {
    const release = startVoice(offline, bus, preset, n.midi, n.velocity, n.start);
    release(n.start + n.duration);
  }
  return offline.startRendering();
}

/** Keeps track of notes being held while recording. */
export class NoteRecorder {
  private held = new Map<number, { start: number; velocity: number }>();
  notes: RecordedNote[] = [];
  constructor(private startTime: number) {}
  noteOn(midi: number, velocity: number, now: number) {
    if (this.held.has(midi)) this.noteOff(midi, now);
    this.held.set(midi, { start: now - this.startTime, velocity });
  }
  noteOff(midi: number, now: number) {
    const h = this.held.get(midi);
    if (!h) return;
    this.held.delete(midi);
    this.notes.push({ midi, start: Math.max(0, h.start), duration: Math.max(0.05, now - this.startTime - h.start), velocity: h.velocity });
  }
  /** Ends any held notes and returns all notes in time order. */
  finish(now: number): RecordedNote[] {
    for (const midi of [...this.held.keys()]) this.noteOff(midi, now);
    return [...this.notes].sort((a, b) => a.start - b.start);
  }
}
