/**
 * Voice Cleaner (like BandLab's Voice Cleaner), free and on the device.
 *
 *  1. High-pass filter at 80 Hz: removes rumble, wind, fan hum and mic handling.
 *  2. De-esser: a gentle cut around 6.5 kHz that softens sharp "s" and "sh" sounds.
 *  3. Noise gate: finds how loud the background noise is (the quietest parts of the
 *     clip) and turns the gaps between phrases down, smoothly, so breaths and room
 *     noise drop away without chopping words.
 */

export interface GateOptions {
  /** Analysis window in ms. */
  windowMs?: number;
  /** How far above the measured noise floor the gate opens, in dB. */
  openAboveNoiseDb?: number;
  /** How much the gate turns noise down, in dB (not full silence, which sounds unnatural). */
  reductionDb?: number;
  /** How fast the gate opens / closes, in ms. */
  attackMs?: number;
  releaseMs?: number;
}

export interface GateResult {
  /** Gain for every sample (0..1). */
  gains: Float32Array;
  noiseFloorDb: number;
  thresholdDb: number;
  /** Share of the clip the gate turned down (0..1). */
  gatedShare: number;
}

const toDb = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));

/** Loudness (RMS) of each analysis window. */
export function windowRms(samples: Float32Array, windowSize: number): Float32Array {
  const n = Math.max(1, Math.ceil(samples.length / windowSize));
  const out = new Float32Array(n);
  for (let w = 0; w < n; w++) {
    let sum = 0;
    const start = w * windowSize;
    const end = Math.min(samples.length, start + windowSize);
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    out[w] = Math.sqrt(sum / Math.max(1, end - start));
  }
  return out;
}

/** Noise floor = the 10th-percentile window loudness (the quiet gaps). */
export function estimateNoiseFloor(rms: Float32Array): number {
  const sorted = Array.from(rms).filter((v) => v > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  return sorted[Math.floor(sorted.length * 0.1)];
}

/** Works out a smooth gain curve that turns the gaps between phrases down. */
export function computeGateGains(samples: Float32Array, sampleRate: number, opts: GateOptions = {}): GateResult {
  const windowMs = opts.windowMs ?? 20;
  const openAbove = opts.openAboveNoiseDb ?? 8;
  const reduction = Math.pow(10, -(opts.reductionDb ?? 18) / 20);
  const windowSize = Math.max(16, Math.round((sampleRate * windowMs) / 1000));
  const rms = windowRms(samples, windowSize);
  const floor = estimateNoiseFloor(rms);
  const floorDb = toDb(floor);
  // Keep the threshold well below the loudest part so quiet singing is never gated.
  let peakRms = 0;
  for (const v of rms) peakRms = Math.max(peakRms, v);
  const thresholdDb = Math.min(floorDb + openAbove, toDb(peakRms) - 20);

  // Open/closed per window, with a little hold so word endings are kept.
  const holdWindows = Math.max(1, Math.round(120 / windowMs));
  const targets = new Float32Array(rms.length);
  let hold = 0;
  let gated = 0;
  for (let w = 0; w < rms.length; w++) {
    const open = toDb(rms[w]) >= thresholdDb;
    if (open) hold = holdWindows;
    else if (hold > 0) hold--;
    targets[w] = open || hold > 0 ? 1 : reduction;
    if (targets[w] < 1) gated++;
  }

  // Smooth per sample: fast attack, slower release, so nothing clicks.
  const attack = Math.exp(-1 / ((sampleRate * (opts.attackMs ?? 5)) / 1000));
  const release = Math.exp(-1 / ((sampleRate * (opts.releaseMs ?? 80)) / 1000));
  const gains = new Float32Array(samples.length);
  let g = targets.length ? targets[0] : 1;
  for (let i = 0; i < samples.length; i++) {
    const target = targets[Math.min(targets.length - 1, Math.floor(i / windowSize))];
    const coef = target > g ? attack : release;
    g = target + (g - target) * coef;
    gains[i] = g;
  }
  return { gains, noiseFloorDb: floorDb, thresholdDb, gatedShare: rms.length ? gated / rms.length : 0 };
}

export interface CleanResult {
  buffer: AudioBuffer;
  noiseFloorDb: number;
  gatedShare: number;
}

/** Cleans a vocal clip. Needs a browser (OfflineAudioContext). Returns a new buffer; the original is untouched. */
export async function cleanVoiceBuffer(input: AudioBuffer): Promise<CleanResult> {
  const offline = new OfflineAudioContext(input.numberOfChannels, input.length, input.sampleRate);
  const src = offline.createBufferSource();
  src.buffer = input;
  const highpass = offline.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 80;
  highpass.Q.value = 0.707;
  const deEss = offline.createBiquadFilter();
  deEss.type = "peaking";
  deEss.frequency.value = 6500;
  deEss.Q.value = 2;
  deEss.gain.value = -4;
  src.connect(highpass);
  highpass.connect(deEss);
  deEss.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();

  // One gate curve from the mix of all channels, applied to every channel.
  const mono = new Float32Array(rendered.length);
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    const d = rendered.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / rendered.numberOfChannels;
  }
  const gate = computeGateGains(mono, rendered.sampleRate);
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    const d = rendered.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= gate.gains[i];
  }
  return { buffer: rendered, noiseFloorDb: gate.noiseFloorDb, gatedShare: gate.gatedShare };
}
