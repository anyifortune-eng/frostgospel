/**
 * Harmonies from one voice, free and on the device.
 * Each part follows the singer's melody a few steps higher or lower inside the song's key.
 */
import {
  breathe,
  correctionCurve,
  detectPitch,
  mixToMono,
  NOTE_NAMES,
  shiftPitch,
  TUNE_SCALES,
  type NoteName,
  type PitchTrack,
} from "./pitchCorrect.ts";

export interface HarmonyPart {
  name: string;
  color: string;
  /** Steps of the scale above (+) or below (-) the melody. 2 = a third, 7 = an octave. */
  steps: number;
  pan: number;
  /** Loudness compared with the lead voice. */
  level: number;
}

const HIGH: HarmonyPart = { name: "High harmony", color: "#FBBF24", steps: 2, pan: 0.35, level: 0.6 };
const LOW: HarmonyPart = { name: "Low harmony", color: "#34D399", steps: -3, pan: -0.35, level: 0.6 };
const BASS: HarmonyPart = { name: "Bass voice", color: "#A78BFA", steps: -7, pan: 0, level: 0.55 };

export const HARMONY_STYLES = {
  duetHigh: { label: "Duet, higher", hint: "One voice above you.", parts: [{ ...HIGH, pan: 0.25, level: 0.65 }], singers: 1 },
  duetLow: { label: "Duet, lower", hint: "One voice below you.", parts: [{ ...LOW, steps: -2, pan: -0.25, level: 0.65 }], singers: 1 },
  trio: { label: "Trio", hint: "One voice above and one below.", parts: [HIGH, LOW], singers: 1 },
  choir: { label: "Small choir", hint: "High, low and bass, two singers on each.", parts: [HIGH, LOW, BASS], singers: 2 },
} as const satisfies Record<string, { label: string; hint: string; parts: HarmonyPart[]; singers: number }>;
export type HarmonyStyle = keyof typeof HARMONY_STYLES;

export interface HarmonyOptions {
  style: HarmonyStyle;
  root: NoteName;
  scale: "major" | "minor";
}

/** Moves a note of the key up or down by whole steps of the scale. */
export function stepInScale(note: number, steps: number, root: NoteName, scale: "major" | "minor"): number {
  const tonic = NOTE_NAMES.indexOf(root);
  const ladder: readonly number[] = TUNE_SCALES[scale].steps;
  const above = note - tonic;
  const octave = Math.floor(above / 12);
  const place = ladder.indexOf(above - octave * 12);
  if (place < 0) throw new Error("Note is not in the key");
  const target = place + steps;
  const jump = Math.floor(target / ladder.length);
  return tonic + (octave + jump) * 12 + ladder[target - jump * ladder.length];
}

/** Small differences, so two singers on one part do not sound like one machine. */
const SINGERS = [
  { cents: -7, lateSec: 0.011 },
  { cents: 8, lateSec: 0.026 },
];

/** Breaths and "s" sounds are turned down, or every part would hiss at the same moment. */
function softenBreaths(samples: Float32Array, track: PitchTrack): void {
  const smooth = Math.exp(-1 / (track.sampleRate * 0.008));
  let gain = 0.4;
  for (let i = 0; i < samples.length; i++) {
    const sung = track.hz[Math.min(track.hz.length - 1, Math.round(i / track.hop))] > 0;
    const wanted = sung ? 1 : 0.4;
    gain = wanted + (gain - wanted) * smooth;
    samples[i] *= gain;
  }
}

/** One part: one channel per singer (two singers become left and right). */
export async function renderPart(
  mono: Float32Array,
  track: PitchTrack,
  part: HarmonyPart,
  singers: number,
  opts: Pick<HarmonyOptions, "root" | "scale">
): Promise<Float32Array[]> {
  const base = correctionCurve(
    track,
    { ...opts, strength: 85, style: "natural" },
    (note) => stepInScale(note, part.steps, opts.root, opts.scale)
  );
  const out: Float32Array[] = [];
  for (const singer of SINGERS.slice(0, singers)) {
    await breathe();
    const [voice] = shiftPitch([mono], track, base.map((v) => v + singer.cents / 100));
    softenBreaths(voice, track);
    const late = Math.round(singer.lateSec * track.sampleRate);
    const placed = new Float32Array(voice.length);
    placed.set(voice.subarray(0, Math.max(0, voice.length - late)), Math.min(late, voice.length));
    out.push(placed);
  }
  let peak = 1;
  for (const c of out) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  if (peak > 1) for (const c of out) for (let i = 0; i < c.length; i++) c[i] /= peak;
  return out;
}

export interface HarmonyResult {
  /** Share of the clip with a clear single voice (0..1). Parts are empty when it is too low. */
  voicedShare: number;
  parts: Array<{ part: HarmonyPart; buffer: AudioBuffer }>;
}

export async function makeHarmonies(input: AudioBuffer, opts: HarmonyOptions): Promise<HarmonyResult> {
  const mono = mixToMono(input);
  const track = await detectPitch(mono, input.sampleRate, breathe);
  const voicedShare = track.hz.length ? track.hz.filter(Boolean).length / track.hz.length : 0;
  if (voicedShare < 0.05) return { voicedShare, parts: [] };
  const { parts, singers } = HARMONY_STYLES[opts.style];
  const result: HarmonyResult = { voicedShare, parts: [] };
  for (const part of parts) {
    const channels = await renderPart(mono, track, part, singers, opts);
    const buffer = new AudioBuffer({
      length: input.length,
      numberOfChannels: channels.length,
      sampleRate: input.sampleRate,
    });
    channels.forEach((d, c) => buffer.getChannelData(c).set(d));
    result.parts.push({ part, buffer });
  }
  return result;
}
