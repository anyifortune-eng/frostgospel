/** Tuner: turns what the microphone hears into a note name and how sharp or flat it is. */
import { getConcertPitch } from "./concertPitch.ts";
import { detectPitch, NOTE_NAMES } from "./pitchCorrect.ts";

export interface TunerReading {
  hz: number;
  /** Note name, for example "E". */
  note: string;
  octave: number;
  midi: number;
  /** -50 (flat) to +50 (sharp). */
  cents: number;
}

/** Strings from low to high, as MIDI numbers. */
export const TUNINGS = {
  any: { label: "Any note / voice", strings: [] as number[] },
  guitar: { label: "Guitar", strings: [40, 45, 50, 55, 59, 64] },
  bass: { label: "Bass guitar", strings: [28, 33, 38, 43] },
  ukulele: { label: "Ukulele", strings: [67, 60, 64, 69] },
  violin: { label: "Violin", strings: [55, 62, 69, 76] },
} as const;
export type TuningId = keyof typeof TUNINGS;

export const noteHz = (midi: number) => getConcertPitch() * Math.pow(2, (midi - 69) / 12);
export const noteLabel = (midi: number) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

/** Reads a frequency. With an instrument chosen, it measures against the nearest string. */
export function readNote(hz: number, tuning: TuningId = "any"): TunerReading {
  const exact = 69 + 12 * Math.log2(hz / getConcertPitch());
  const strings: readonly number[] = TUNINGS[tuning].strings;
  const midi = strings.length
    ? strings.reduce((best, s) => (Math.abs(s - exact) < Math.abs(best - exact) ? s : best), strings[0])
    : Math.round(exact);
  return {
    hz,
    midi,
    note: NOTE_NAMES[((midi % 12) + 12) % 12],
    octave: Math.floor(midi / 12) - 1,
    cents: Math.round((exact - midi) * 100),
  };
}

/** The pitch in a short piece of sound (about 1/5 second), or 0 when there is no clear note. */
export async function pitchOf(samples: Float32Array, sampleRate: number): Promise<number> {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak < 0.004) return 0;
  const track = await detectPitch(samples, sampleRate, undefined, { minHz: 36, windowSec: 0.05, hopSec: 0.02 });
  const heard = Array.from(track.hz).filter(Boolean).sort((a, b) => a - b);
  if (heard.length < track.hz.length / 2) return 0;
  return heard[Math.floor(heard.length / 2)];
}
