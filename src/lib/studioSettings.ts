/** Studio settings (click, count-in, microphone, timing, tuning). Kept on the device. */
import { DEFAULT_A4, MAX_A4, MIN_A4 } from "./concertPitch.ts";

export const CLICK_SOUNDS = {
  beep: "Beep",
  wood: "Wood block",
  hat: "Hi-hat",
  bell: "Cowbell",
} as const;
export type ClickSound = keyof typeof CLICK_SOUNDS;

export const BEATS_PER_BAR = [2, 3, 4, 6] as const;

export interface StudioSettings {
  clickSound: ClickSound;
  /** 0 to 100. */
  clickVolume: number;
  /** Bars counted before recording starts: 0, 1 or 2. */
  countInBars: number;
  /** Beats in each bar: 4 for most songs, 3 for waltz-time hymns, 6 for 6/8 praise. */
  beatsPerBar: number;
  /** Microphone to use. Empty = the device's normal one. */
  micId: string;
  /** false = natural sound for singing. true = the phone-call clean-up (echo and noise removal). */
  micCleanup: boolean;
  /** Hear yourself while recording. Only safe with headphones. */
  monitor: boolean;
  /** How late recordings arrive, in ms. null = estimate it. */
  latencyMs: number | null;
  /** Concert pitch in Hz. */
  a4: number;
  /** Keep the playhead in view while playing. */
  followPlayhead: boolean;
}

export const DEFAULT_SETTINGS: StudioSettings = {
  clickSound: "beep",
  clickVolume: 60,
  countInBars: 1,
  beatsPerBar: 4,
  micId: "",
  micCleanup: false,
  monitor: false,
  latencyMs: null,
  a4: DEFAULT_A4,
  followPlayhead: true,
};

export const MAX_LATENCY_MS = 600;
const KEY = "frostgospel_studio_settings_v1";

function within(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

/** Repairs anything missing or out of range, so an old or damaged save can never break the Studio. */
export function cleanSettings(raw: unknown): StudioSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  return {
    clickSound: Object.keys(CLICK_SOUNDS).includes(r.clickSound as string) ? (r.clickSound as ClickSound) : d.clickSound,
    clickVolume: within(r.clickVolume, 0, 100, d.clickVolume),
    countInBars: Math.round(within(r.countInBars, 0, 2, d.countInBars)),
    beatsPerBar: (BEATS_PER_BAR as readonly number[]).includes(r.beatsPerBar as number) ? (r.beatsPerBar as number) : d.beatsPerBar,
    micId: typeof r.micId === "string" ? r.micId : d.micId,
    micCleanup: bool(r.micCleanup, d.micCleanup),
    monitor: bool(r.monitor, d.monitor),
    latencyMs: r.latencyMs == null ? null : within(r.latencyMs, 0, MAX_LATENCY_MS, 0),
    a4: within(r.a4, MIN_A4, MAX_A4, d.a4),
    followPlayhead: bool(r.followPlayhead, d.followPlayhead),
  };
}

export function loadStudioSettings(): StudioSettings {
  try {
    return cleanSettings(JSON.parse(window.localStorage.getItem(KEY) || "null"));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveStudioSettings(settings: StudioSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private mode or full storage: settings still work until the page closes.
  }
}

/** One click of the metronome. Accent = first beat of the bar. */
export function playClick(ctx: BaseAudioContext, time: number, accent: boolean, sound: ClickSound, volume: number): void {
  if (volume <= 0) return;
  const level = (accent ? 0.55 : 0.32) * (volume / 100);
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  const length = sound === "bell" ? 0.12 : sound === "hat" ? 0.045 : 0.055;
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.0008, time + length);

  if (sound === "hat") {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = accent ? 6000 : 8000;
    src.connect(filter).connect(gain);
    src.start(time);
    return;
  }
  const tones: Array<[OscillatorType, number]> =
    sound === "wood" ? [["sine", accent ? 1250 : 900]]
    : sound === "bell" ? [["square", accent ? 800 : 620], ["square", accent ? 1185 : 918]]
    : [["triangle", accent ? 1320 : 880]];
  for (const [type, hz] of tones) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(sound === "wood" ? hz * 1.6 : hz, time);
    if (sound === "wood") osc.frequency.exponentialRampToValueAtTime(hz, time + 0.012);
    osc.connect(gain);
    osc.start(time);
    osc.stop(time + length + 0.01);
  }
}
