// The singing windows on the landing page. Every part is synthesized on the visitor's device:
// no recordings, no downloads, no AI credits. All parts share one 4-bar loop, so any mix stays in time.

export type PartId = "keys" | "bass" | "tenor" | "alto" | "soprano" | "drums";

export const LOOP_BPM = 76;
const BEAT = 60 / LOOP_BPM;
export const LOOP_SEC = BEAT * 16;
const RATE = 32000;

/** [start beat, length in beats, midi note] */
type Note = [number, number, number];

// E flat: Eb | Cm7 | Abmaj7 | Bbsus to Bb
export const VOICE_NOTES: Record<"bass" | "tenor" | "alto" | "soprano", Note[]> = {
  bass: [[0, 3, 51], [3, 1, 50], [4, 3, 48], [7, 1, 46], [8, 4, 44], [12, 2, 46], [14, 2, 46]],
  tenor: [[0, 4, 58], [4, 4, 58], [8, 4, 60], [12, 2, 58], [14, 2, 56]],
  alto: [[0, 4, 63], [4, 4, 63], [8, 4, 63], [12, 2, 63], [14, 2, 62]],
  soprano: [[0, 2, 67], [2, 2, 70], [4, 3, 70], [7, 1, 67], [8, 2, 68], [10, 2, 67], [12, 2, 65], [14, 2, 65]],
};

const KEY_CHORDS = [
  [51, 58, 63, 67],
  [48, 58, 63, 67],
  [44, 60, 63, 67],
  [46, 60, 63, 65],
];

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function sing(ctx: OfflineAudioContext, notes: Note[], formants: number[], gain: number) {
  const out = ctx.createGain();
  out.gain.value = gain;
  out.connect(ctx.destination);
  const mouth = ctx.createGain();
  formants.forEach((f, i) => {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = [5, 7, 9][i];
    const g = ctx.createGain();
    g.gain.value = [1, 0.6, 0.22][i];
    mouth.connect(bp).connect(g).connect(out);
  });
  const chest = ctx.createBiquadFilter();
  chest.type = "lowpass";
  chest.frequency.value = 520;
  const chestGain = ctx.createGain();
  chestGain.gain.value = 0.35;
  mouth.connect(chest).connect(chestGain).connect(out);

  for (const [beat, len, midi] of notes) {
    const t = beat * BEAT;
    const end = Math.min(LOOP_SEC - 0.02, t + len * BEAT);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.3, t + 0.14);
    env.gain.setValueAtTime(0.3, Math.max(t + 0.15, end - 0.16));
    env.gain.linearRampToValueAtTime(0, end);
    env.connect(mouth);
    // Three singers who never agree perfectly
    [-9, 1, 8].forEach((cents, i) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz(midi);
      o.detune.setValueAtTime(cents - 35, t);
      o.detune.linearRampToValueAtTime(cents, t + 0.1);
      const vib = ctx.createOscillator();
      vib.frequency.value = 4.9 + i * 0.35;
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(14, t + 0.6);
      vib.connect(depth).connect(o.detune);
      o.connect(env);
      o.start(t);
      o.stop(end);
      vib.start(t);
      vib.stop(end);
    });
  }
}

function playKeys(ctx: OfflineAudioContext) {
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2200;
  const out = ctx.createGain();
  out.gain.value = 0.32;
  lp.connect(out).connect(ctx.destination);
  KEY_CHORDS.forEach((chord, bar) => {
    // Pushed second hit gives it the gospel lean
    [[0, 1.4], [1.5, 1.4], [3, 0.9]].forEach(([b, len], hit) => {
      const t = (bar * 4 + b) * BEAT;
      const end = t + len * BEAT;
      chord.slice(hit === 0 ? 0 : 1).forEach((m, n) => {
        [[1, 0.2], [2, 0.09], [3, 0.03]].forEach(([mul, g]) => {
          const o = ctx.createOscillator();
          o.frequency.value = hz(m + 0) * mul;
          const e = ctx.createGain();
          const at = t + n * 0.012;
          e.gain.setValueAtTime(0, at);
          e.gain.linearRampToValueAtTime(g, at + 0.008);
          e.gain.exponentialRampToValueAtTime(g * 0.12, end - 0.03);
          e.gain.linearRampToValueAtTime(0, end);
          o.connect(e).connect(lp);
          o.start(at);
          o.stop(end + 0.01);
        });
      });
    });
  });
}

function playDrums(ctx: OfflineAudioContext) {
  const noise = ctx.createBuffer(1, RATE, RATE);
  const d = noise.getChannelData(0);
  let s = 7;
  for (let i = 0; i < d.length; i++) {
    s = (s * 16807) % 2147483647;
    d[i] = (s / 2147483647) * 2 - 1;
  }
  const hit = (beat: number, freq: number, q: number, len: number, g: number) => {
    const t = beat * BEAT;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    const e = ctx.createGain();
    e.gain.setValueAtTime(g, t);
    e.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f).connect(e).connect(ctx.destination);
    src.start(t, (beat * 0.13) % 0.5, len);
  };
  const skin = (beat: number, from: number, to: number, len: number, g: number) => {
    const t = beat * BEAT;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len * 0.6);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(g, t + 0.004);
    e.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(e).connect(ctx.destination);
    o.start(t);
    o.stop(t + len);
  };
  for (let bar = 0; bar < 4; bar++) {
    const b = bar * 4;
    [0, 1.5, 2].forEach((k) => skin(b + k, 130, 46, 0.32, 0.6));
    [1, 3].forEach((c) => {
      hit(b + c, 1500, 1.1, 0.16, 0.7);
      hit(b + c + 0.03, 1900, 1.2, 0.1, 0.4);
    });
    for (let e = 0; e < 8; e++) hit(b + e / 2, 7600, 1.5, 0.055, e % 2 ? 0.34 : 0.18);
    // Talking drum: squeezed up, then let go
    skin(b + 2.5, 170, 255, 0.26, 0.3);
    skin(b + 3.25, 260, 165, 0.3, 0.3);
    if (bar === 3) skin(b + 3.7, 180, 290, 0.18, 0.28);
  }
}

export async function renderPart(id: PartId): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.round(LOOP_SEC * RATE), RATE);
  if (id === "keys") playKeys(ctx);
  else if (id === "drums") playDrums(ctx);
  else {
    const low = id === "bass" || id === "tenor";
    sing(ctx, VOICE_NOTES[id], low ? [620, 1080, 2550] : [820, 1220, 2850], { bass: 1.1, tenor: 0.85, alto: 0.75, soprano: 0.7 }[id]);
  }
  return ctx.startRendering();
}

interface Voice {
  gain: GainNode;
  analyser: AnalyserNode;
}

export class ChoirPlayer {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private t0 = 0;
  private voices = new Map<PartId, Voice>();
  private pending = new Map<PartId, Promise<void>>();
  private wanted = new Set<PartId>();
  private scratch = new Float32Array(512);

  private open(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.ratio.value = 6;
    limit.connect(ctx.destination);
    const bus = ctx.createGain();
    bus.gain.value = 0.85;
    bus.connect(limit);
    // A stone room, about two seconds
    const room = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = room.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    const reverb = ctx.createConvolver();
    reverb.buffer = room;
    const wet = ctx.createGain();
    wet.gain.value = 0.38;
    bus.connect(reverb).connect(wet).connect(limit);
    this.ctx = ctx;
    this.bus = bus;
    this.t0 = ctx.currentTime + 0.05;
    return ctx;
  }

  /** Call from a tap or key press, or the browser keeps the sound off. */
  async set(id: PartId, on: boolean): Promise<void> {
    if (on) this.wanted.add(id);
    else this.wanted.delete(id);
    if (!on && !this.ctx) return;
    const ctx = this.open();
    void ctx.resume();
    if (on && !this.voices.has(id)) {
      let job = this.pending.get(id);
      if (!job) {
        job = renderPart(id).then((buffer) => {
          if (this.ctx !== ctx || !this.bus) return;
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          const gain = ctx.createGain();
          gain.gain.value = 0;
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(gain).connect(analyser).connect(this.bus);
          const at = Math.max(ctx.currentTime + 0.03, this.t0);
          src.start(at, (at - this.t0) % buffer.duration);
          this.voices.set(id, { gain, analyser });
        }).finally(() => this.pending.delete(id));
        this.pending.set(id, job);
      }
      await job;
    }
    const v = this.voices.get(id);
    if (v && this.ctx) v.gain.gain.setTargetAtTime(this.wanted.has(id) ? 1 : 0, this.ctx.currentTime, 0.06);
  }

  /** 0 to 1, how loudly this part is singing right now. */
  level(id: PartId): number {
    const v = this.voices.get(id);
    if (!v) return 0;
    v.analyser.getFloatTimeDomainData(this.scratch);
    let sum = 0;
    for (const x of this.scratch) sum += x * x;
    return Math.min(1, Math.sqrt(sum / this.scratch.length) * 5);
  }

  close() {
    this.wanted.clear();
    this.voices.clear();
    this.pending.clear();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.bus = null;
  }
}
