// Pure Node.js stereo multi-track studio DSP engine & melodic vocal harmonizer for FrostSynth.
// Transforms structured musical scores + vocal clips into warm, spacious studio-mastered WAV tracks
// with stereo hall reverb, open gospel/worship chord voicings, multi-layer instruments,
// authentic Nigerian percussion, and pitch-contoured singing + 3-part choir harmonies.

export type SynthInstrumentStyle =
  | "nigerian-gospel"
  | "gospel"
  | "neosoul"
  | "synthwave"
  | "orchestral"
  | "acoustic"
  | "afro"
  | "lofi"
  | "pop";

export type InstrumentId =
  | "talking_drum"
  | "shekere"
  | "ogene"
  | "udu"
  | "ekwe"
  | "bata"
  | "log_drum"
  | "highlife_guitar"
  | "afro_brass"
  | "piano"
  | "organ"
  | "rhodes"
  | "acoustic_guitar"
  | "strings"
  | "synth"
  | "bass"
  | "drums"
  | "choir";

export interface ScoreSection {
  name: string;
  bars: number; // 2 to 8
  energy: number; // 0.2 to 1.0
  chords: string[]; // e.g. ["Fmaj9", "Dm9", "Bbmaj7", "C9sus4"]
  hasDrums: boolean;
  hasBass: boolean;
  hasMelody: boolean;
  hasArp: boolean;
}

export interface MusicalScore {
  title: string;
  style: SynthInstrumentStyle;
  bpm: number; // 60 to 150
  key: string; // e.g. "F major", "D minor"
  sections: ScoreSection[];
  melodyPattern: number[];
  bassRhythm: number[]; // 16-step velocity pattern 0..1
  kickPattern: number[]; // 16-step 0..1
  snarePattern: number[]; // 16-step 0..1
  hatPattern: number[]; // 16-step 0..1
  lyrics?: string;
  requestedInstruments?: InstrumentId[];
  excludedInstruments?: InstrumentId[];
  strictInstruments?: boolean;
  melodyContour?: number[];
}

export interface VocalSectionClip {
  sectionIndex?: number;
  sectionTag?: string;
  wavBuffer: Buffer;
  choirDouble?: boolean;
}

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function parseChordBassMidi(chordStr: string, octave = 2): number {
  const slashParts = chordStr.trim().split("/");
  const bassRaw = (slashParts[1] || slashParts[0]).trim();
  const match = bassRaw.match(/^([A-G][b#]?)/);
  if (!match) return (octave + 1) * 12;
  const semi = NOTE_SEMITONES[match[1]] ?? 0;
  return (octave + 1) * 12 + semi;
}

function scaleMidisFromKey(keyStr: string, octave = 5): number[] {
  const m = (keyStr || "F major").trim().match(/^([A-G][b#]?)\s*(minor|min|m)?/i);
  const rootName = m?.[1] || "F";
  const isMinor = Boolean(m?.[2]);
  const root = (octave + 1) * 12 + (NOTE_SEMITONES[rootName] ?? 5);
  const steps = isMinor ? [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19] : [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19];
  return steps.map((s) => root + s);
}

function parseChordToMidi(chordStr: string, octave = 4): number[] {
  const clean = chordStr.trim().split("/")[0];
  const match = clean.match(/^([A-G][b#]?)(.*)$/);
  if (!match) return [60, 64, 67, 71];
  const rootName = match[1];
  const quality = (match[2] || "").toLowerCase();
  const rootSemi = NOTE_SEMITONES[rootName] ?? 0;
  const base = (octave + 1) * 12 + rootSemi;

  let intervals = [0, 4, 7, 14];
  if (quality.startsWith("m7b5") || quality.includes("ø")) {
    intervals = [0, 3, 6, 10];
  } else if (quality.startsWith("dim7")) {
    intervals = [0, 3, 6, 9];
  } else if (quality.startsWith("dim")) {
    intervals = [0, 3, 6];
  } else if (quality.startsWith("maj9")) {
    intervals = [0, 7, 11, 14, 16];
  } else if (quality.startsWith("maj7")) {
    intervals = [0, 7, 11, 16];
  } else if (quality.startsWith("m9") || quality.startsWith("min9")) {
    intervals = [0, 7, 10, 14, 15];
  } else if (quality.startsWith("m7") || quality.startsWith("min7")) {
    intervals = [0, 7, 10, 15];
  } else if (quality.startsWith("m") && !quality.startsWith("maj")) {
    intervals = [0, 7, 12, 15];
  } else if (quality.includes("sus2")) {
    intervals = [0, 7, 14, 19];
  } else if (quality.includes("sus4") || quality.includes("sus")) {
    intervals = [0, 7, 12, 17, 14];
  } else if (quality.includes("13")) {
    intervals = [0, 10, 14, 16, 21];
  } else if (quality.includes("9")) {
    intervals = [0, 7, 10, 14, 16];
  } else if (quality.includes("7")) {
    intervals = [0, 7, 10, 16];
  } else if (quality.includes("add9")) {
    intervals = [0, 7, 12, 14, 16];
  } else if (quality.includes("6")) {
    intervals = [0, 7, 9, 16];
  }
  return intervals.map((i) => base + i);
}

function createRng(seed: number) {
  let s = seed | 0;
  if (s === 0) s = 1337;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

function softClip(x: number): number {
  return Math.tanh(x * 0.94);
}

export interface DecodedWav {
  sampleRate: number;
  samples: Float32Array;
}

/** Decode 16-bit (or 8/24/32-float) RIFF WAV buffer into normalized mono Float32Array */
export function decodeWavBuffer(wav: Buffer): DecodedWav | null {
  try {
    if (!wav || wav.length < 44) return null;
    if (wav.subarray(0, 4).toString("ascii") !== "RIFF" || wav.subarray(8, 12).toString("ascii") !== "WAVE") {
      return null;
    }

    let offset = 12;
    let audioFormat = 1;
    let numChannels = 1;
    let sampleRate = 24000;
    let bitsPerSample = 16;
    let dataOffset = -1;
    let dataSize = 0;

    while (offset + 8 <= wav.length) {
      const id = wav.subarray(offset, offset + 4).toString("ascii");
      const size = wav.readUInt32LE(offset + 4);
      const bodyStart = offset + 8;
      if (id === "fmt " && bodyStart + 16 <= wav.length) {
        audioFormat = wav.readUInt16LE(bodyStart);
        numChannels = Math.max(1, wav.readUInt16LE(bodyStart + 2));
        sampleRate = wav.readUInt32LE(bodyStart + 4) || 24000;
        bitsPerSample = wav.readUInt16LE(bodyStart + 14) || 16;
      } else if (id === "data") {
        dataOffset = bodyStart;
        dataSize = Math.min(size, wav.length - bodyStart);
        break;
      }
      offset = bodyStart + size + (size % 2);
    }

    if (dataOffset < 0 || dataSize <= 0) return null;

    const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
    const frameSize = bytesPerSample * numChannels;
    const totalFrames = Math.floor(dataSize / frameSize);
    if (totalFrames <= 0) return null;

    const mono = new Float32Array(totalFrames);
    for (let i = 0; i < totalFrames; i++) {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const pos = dataOffset + i * frameSize + ch * bytesPerSample;
        if (audioFormat === 3 && bitsPerSample === 32) {
          sum += wav.readFloatLE(pos);
        } else if (bitsPerSample === 16) {
          sum += wav.readInt16LE(pos) / 32768;
        } else if (bitsPerSample === 24) {
          const b0 = wav[pos];
          const b1 = wav[pos + 1];
          const b2 = wav[pos + 2];
          let v = (b2 << 16) | (b1 << 8) | b0;
          if (v & 0x800000) v |= ~0xffffff;
          sum += v / 8388608;
        } else if (bitsPerSample === 8) {
          sum += (wav[pos] - 128) / 128;
        } else {
          sum += wav.readInt16LE(pos) / 32768;
        }
      }
      mono[i] = sum / numChannels;
    }

    return { sampleRate, samples: mono };
  } catch {
    return null;
  }
}

function trimSilence(samples: Float32Array, sampleRate: number, threshold = 0.008): Float32Array {
  const padSamples = Math.floor(0.03 * sampleRate);
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]) < threshold) {
    start++;
  }
  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) < threshold) {
    end--;
  }
  if (end <= start) return new Float32Array(0);
  const s = Math.max(0, start - padSamples);
  const e = Math.min(samples.length, end + padSamples);
  return samples.subarray(s, e);
}

/** Smooth fractional-sample resampling with 90Hz HPF + air warmth + optical vocal leveling */
function resampleAndProcessVocal(
  decoded: DecodedWav,
  targetRate: number,
  normalizeTarget = 0.88
): Float32Array {
  const trimmed = trimSilence(decoded.samples, decoded.sampleRate);
  if (trimmed.length === 0) return new Float32Array(0);

  const ratio = decoded.sampleRate / targetRate;
  const outLen = Math.max(1, Math.floor(trimmed.length / ratio));
  const out = new Float32Array(outLen);

  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(trimmed.length - 1, i0 + 1);
    const frac = pos - i0;
    out[i] = trimmed[i0] * (1 - frac) + trimmed[i1] * frac;
  }

  // 90Hz HPF + gentle presence sheen (difference filter emphasis around 3.2kHz) + RMS compressor
  const rc = 1 / (2 * Math.PI * 90);
  const dt = 1 / targetRate;
  const alpha = rc / (rc + dt);
  let prevX = 0;
  let prevY = 0;
  let env = 0.05;
  let lp = 0;

  for (let i = 0; i < outLen; i++) {
    const y = alpha * (prevY + out[i] - prevX);
    prevX = out[i];
    prevY = y;

    // Gentle high-mid presence air boost (+2.5dB) while keeping body warm
    lp = lp * 0.72 + y * 0.28;
    const air = y - lp;
    const shaped = y + air * 0.28;

    const abs = Math.abs(shaped);
    env = abs > env ? env * 0.992 + abs * 0.008 : env * 0.9994 + abs * 0.0006;
    const compGain = env > 0.14 ? 0.14 + (env - 0.14) * 0.42 : env;
    const ratioGain = env > 0.002 ? compGain / env : 1.0;

    out[i] = shaped * ratioGain;
  }

  let maxAbs = 0.01;
  for (let i = 0; i < outLen; i++) {
    const a = Math.abs(out[i]);
    if (a > maxAbs) maxAbs = a;
  }

  const gain = normalizeTarget / maxAbs;
  const fadeSamples = Math.min(Math.floor(0.025 * targetRate), Math.floor(outLen * 0.1));
  for (let i = 0; i < outLen; i++) {
    let f = 1;
    if (i < fadeSamples) f = i / Math.max(1, fadeSamples);
    if (i > outLen - fadeSamples) f = Math.min(f, (outLen - i) / Math.max(1, fadeSamples));
    out[i] = Math.tanh(out[i] * gain * 1.15) * f;
  }

  return out;
}

/**
 * Estimate dominant pitch (Hz) in a mono speech/vocal frame via normalized autocorrelation.
 * Returns null for unvoiced consonants, breaths, or silence so consonant clarity stays crisp.
 */
function detectFramePitchHz(
  buf: Float32Array,
  start: number,
  winLen: number,
  sampleRate: number
): number | null {
  if (start + winLen >= buf.length) return null;
  let energy = 0;
  let zcr = 0;
  for (let i = 0; i < winLen; i++) {
    const v = buf[start + i];
    energy += v * v;
    if (i > 0 && ((v >= 0 && buf[start + i - 1] < 0) || (v < 0 && buf[start + i - 1] >= 0))) {
      zcr += 1;
    }
  }
  const rms = Math.sqrt(energy / winLen);
  if (rms < 0.028) return null; // silence/breath
  if (zcr / winLen > 0.24) return null; // unvoiced consonant ('s', 'sh', 't', 'f')

  const minLag = Math.max(16, Math.floor(sampleRate / 460));
  const maxLag = Math.min(Math.floor(winLen * 0.65), Math.floor(sampleRate / 78));
  let bestLag = 0;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let num = 0;
    let d1 = 0;
    let d2 = 0;
    for (let i = 0; i < winLen - lag; i += 2) {
      const a = buf[start + i];
      const b = buf[start + i + lag];
      num += a * b;
      d1 += a * a;
      d2 += b * b;
    }
    const denom = Math.sqrt(d1 * d2) + 1e-9;
    const corr = num / denom;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestCorr < 0.56 || bestLag <= 0) return null;
  return sampleRate / bestLag;
}

/**
 * Overlap-add granular pitch-contour transformation (singing tuner + subtle vibrato)
 * Gently shapes monotone TTS speech frequencies toward sung melodic chord/scale notes while
 * keeping consonants unshifted for full word intelligibility.
 */
function transformToMelodicSinging(
  vocal: Float32Array,
  sampleRate: number,
  targetMidis: number[],
  beatDur: number,
  strength = 0.72
): Float32Array {
  if (vocal.length < 2048 || targetMidis.length === 0) return vocal;

  const winLen = Math.floor(0.036 * sampleRate);
  const hop = Math.floor(winLen / 2);
  const out = new Float32Array(vocal.length);
  const normWin = new Float32Array(vocal.length);

  const hann = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winLen - 1)));
  }

  // Build target frequency trajectory aligned to half-beat phrases + natural 5.2 Hz vibrato
  let smoothRatio = 1.0;

  for (let pos = 0; pos + winLen < vocal.length; pos += hop) {
    const tSec = pos / sampleRate;
    const phraseStep = Math.floor(tSec / Math.max(0.28, beatDur)) % targetMidis.length;
    const baseMidi = targetMidis[phraseStep];
    const vibratoSemi = 0.11 * Math.sin(2 * Math.PI * 5.0 * tSec);
    const targetHz = midiToFreq(baseMidi + vibratoSemi);

    const detectedHz = detectFramePitchHz(vocal, pos, winLen, sampleRate);
    let desiredRatio = 1.0;
    if (detectedHz !== null) {
      // Fold targetHz into closest octave near speaker's natural pitch to prevent chipmunk/monster shift
      let foldedTarget = targetHz;
      while (foldedTarget < detectedHz * 0.72) foldedTarget *= 2;
      while (foldedTarget > detectedHz * 1.38) foldedTarget *= 0.5;
      const rawRatio = foldedTarget / detectedHz;
      const clampedRatio = Math.max(0.82, Math.min(1.24, rawRatio));
      desiredRatio = 1 + (clampedRatio - 1) * strength;
    }

    smoothRatio = smoothRatio * 0.8 + desiredRatio * 0.2;

    const half = winLen / 2;
    for (let i = 0; i < winLen; i++) {
      // Center-anchored resampling inside Hann window preserves phrase timing 100%
      const srcOffset = (i - half) * smoothRatio + half;
      const idx0 = pos + Math.floor(srcOffset);
      if (idx0 >= 0 && idx0 + 1 < vocal.length) {
        const frac = srcOffset - Math.floor(srcOffset);
        const s = vocal[idx0] * (1 - frac) + vocal[idx0 + 1] * frac;
        const w = hann[i];
        out[pos + i] += s * w;
        normWin[pos + i] += w;
      }
    }
  }

  for (let i = 0; i < vocal.length; i++) {
    out[i] = normWin[i] > 0.05 ? out[i] / normWin[i] : vocal[i];
  }
  return out;
}

/** Generate a shifted choir harmony voice (+3rd / +5th interval) via overlap-add pitch shifting */
function pitchShiftChoirPart(vocal: Float32Array, sampleRate: number, semitones: number): Float32Array {
  const ratio = Math.pow(2, semitones / 12);
  const winLen = Math.floor(0.038 * sampleRate);
  const hop = Math.floor(winLen / 2);
  const out = new Float32Array(vocal.length);
  const norm = new Float32Array(vocal.length);
  const hann = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winLen - 1)));
  }

  const half = winLen / 2;
  for (let pos = 0; pos + winLen < vocal.length; pos += hop) {
    for (let i = 0; i < winLen; i++) {
      const srcOffset = (i - half) * ratio + half;
      const idx0 = pos + Math.floor(srcOffset);
      if (idx0 >= 0 && idx0 + 1 < vocal.length) {
        const frac = srcOffset - Math.floor(srcOffset);
        const s = vocal[idx0] * (1 - frac) + vocal[idx0 + 1] * frac;
        const w = hann[i];
        out[pos + i] += s * w;
        norm[pos + i] += w;
      }
    }
  }

  // Soft low-pass at ~3.2kHz so backing harmonies sit behind lead vocal warmly
  let lp = 0;
  for (let i = 0; i < vocal.length; i++) {
    const raw = norm[i] > 0.05 ? out[i] / norm[i] : 0;
    lp = lp * 0.65 + raw * 0.35;
    out[i] = lp;
  }
  return out;
}

/** Schroeder/Freeverb-style lush stereo studio hall reverb diffuser */
function applyStereoHallReverb(
  dryL: Float32Array,
  dryR: Float32Array,
  sampleRate: number,
  wetMix: number,
  roomSize = 0.8
): void {
  const len = dryL.length;
  if (len === 0 || wetMix <= 0.005) return;

  const combDelaysL = [1116, 1188, 1277, 1356].map((d) => Math.max(64, Math.round((d * sampleRate) / 44100)));
  const combDelaysR = [1139, 1211, 1300, 1379].map((d) => Math.max(64, Math.round((d * sampleRate) / 44100)));
  const allpassDelays = [225, 556].map((d) => Math.max(32, Math.round((d * sampleRate) / 44100)));

  const combBufsL = combDelaysL.map((d) => new Float32Array(d));
  const combBufsR = combDelaysR.map((d) => new Float32Array(d));
  const combIdxL = new Int32Array(4);
  const combIdxR = new Int32Array(4);
  const combLpL = new Float32Array(4);
  const combLpR = new Float32Array(4);

  const apBufsL = allpassDelays.map((d) => new Float32Array(d));
  const apBufsR = allpassDelays.map((d) => new Float32Array(d));
  const apIdxL = new Int32Array(2);
  const apIdxR = new Int32Array(2);

  const fb = 0.68 + roomSize * 0.16;
  const damp = 0.32;
  const oneMinusDamp = 1 - damp;

  for (let i = 0; i < len; i++) {
    const inL = dryL[i];
    const inR = dryR[i];
    const monoFeed = (inL + inR) * 0.18;

    let accL = 0;
    let accR = 0;

    for (let c = 0; c < 4; c++) {
      const bL = combBufsL[c];
      const pL = combIdxL[c];
      const outL = bL[pL];
      combLpL[c] = outL * oneMinusDamp + combLpL[c] * damp;
      bL[pL] = monoFeed + combLpL[c] * fb;
      combIdxL[c] = (pL + 1) % bL.length;
      accL += outL;

      const bR = combBufsR[c];
      const pR = combIdxR[c];
      const outR = bR[pR];
      combLpR[c] = outR * oneMinusDamp + combLpR[c] * damp;
      bR[pR] = monoFeed + combLpR[c] * fb;
      combIdxR[c] = (pR + 1) % bR.length;
      accR += outR;
    }

    for (let a = 0; a < 2; a++) {
      const apL = apBufsL[a];
      const idxL = apIdxL[a];
      const bufOutL = apL[idxL];
      apL[idxL] = accL + bufOutL * 0.5;
      accL = bufOutL - accL;
      apIdxL[a] = (idxL + 1) % apL.length;

      const apR = apBufsR[a];
      const idxR = apIdxR[a];
      const bufOutR = apR[idxR];
      apR[idxR] = accR + bufOutR * 0.5;
      accR = bufOutR - accR;
      apIdxR[a] = (idxR + 1) % apR.length;
    }

    dryL[i] = inL + accL * wetMix;
    dryR[i] = inR + accR * wetMix;
  }
}

export function renderScoreToWav(
  score: MusicalScore,
  options?: {
    maxDurationSec?: number;
    instrumental?: boolean;
    vocalClips?: VocalSectionClip[];
    userVoiceWav?: Buffer;
    choirMode?: boolean;
  }
): { buffer: Buffer; durationSec: number } {
  const maxSec = Math.max(15, Math.min(600, options?.maxDurationSec ?? 90));
  const sampleRate = maxSec > 240 ? 24000 : 32000;
  const bpm = Math.max(60, Math.min(152, Math.round(score.bpm || 86)));
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;
  const stepDur = beatDur / 4;

  const sections =
    Array.isArray(score.sections) && score.sections.length > 0
      ? score.sections
      : [
          {
            name: "Intro",
            bars: 2,
            energy: 0.4,
            chords: ["Fmaj9", "Dm9"],
            hasDrums: false,
            hasBass: false,
            hasMelody: true,
            hasArp: true,
          },
          {
            name: "Verse 1",
            bars: 4,
            energy: 0.65,
            chords: ["Fmaj9", "Dm9", "Bbmaj7", "C9sus4"],
            hasDrums: true,
            hasBass: true,
            hasMelody: true,
            hasArp: false,
          },
          {
            name: "Chorus",
            bars: 4,
            energy: 0.95,
            chords: ["Bbmaj7", "C9", "Am7", "Dm9"],
            hasDrums: true,
            hasBass: true,
            hasMelody: true,
            hasArp: true,
          },
          {
            name: "Outro",
            bars: 2,
            energy: 0.35,
            chords: ["Bbmaj7", "Fmaj9"],
            hasDrums: false,
            hasBass: true,
            hasMelody: true,
            hasArp: false,
          },
        ];

  const tailSec = 2.6;
  const targetPlayBars = Math.max(4, Math.floor((maxSec - tailSec) / barDur));
  const hasMultiple = sections.length >= 3;
  const introSection = sections[0];
  const outroSection = sections[sections.length - 1];
  const bodySections = hasMultiple ? sections.slice(1, -1) : sections;
  const outroBars = Math.min(4, Math.max(2, Math.round(outroSection.bars || 2)));

  let totalBars = 0;
  const timeline: { startBar: number; endBar: number; section: ScoreSection }[] = [];

  const pushSection = (sec: ScoreSection, maxAllowBars: number) => {
    const desiredBars = Math.max(2, Math.min(8, Math.round(sec.bars || 4)));
    const actualBars = Math.min(desiredBars, maxAllowBars);
    if (actualBars <= 0) return;
    timeline.push({ startBar: totalBars, endBar: totalBars + actualBars, section: sec });
    totalBars += actualBars;
  };

  if (sections.length >= 2) {
    pushSection(introSection, Math.max(1, targetPlayBars - outroBars));
  }

  let bodyCursor = 0;
  while (totalBars < targetPlayBars - outroBars) {
    const nextSec = bodySections[bodyCursor % bodySections.length];
    const remainingForBody = targetPlayBars - outroBars - totalBars;
    if (remainingForBody <= 0) break;
    pushSection(nextSec, remainingForBody);
    bodyCursor += 1;
  }

  if (totalBars < targetPlayBars) {
    pushSection(outroSection, targetPlayBars - totalBars);
  }

  const totalSec = totalBars * barDur + tailSec;
  const totalSamples = Math.floor(totalSec * sampleRate);

  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  // Dedicated Aux Reverb Send Bus so keys/guitars/snare sit inside a real live room!
  const reverbSendL = new Float32Array(totalSamples);
  const reverbSendR = new Float32Array(totalSamples);

  const rng = createRng((score.title?.length || 5) * 997 + bpm * 31);
  const style = score.style || "gospel";

  const requested = new Set<InstrumentId>(score.requestedInstruments || []);
  const excluded = new Set<InstrumentId>(score.excludedInstruments || []);
  const hasExplicitRequest = requested.size > 0;
  const strict = Boolean(score.strictInstruments && hasExplicitRequest);

  const hasInst = (id: InstrumentId, defaultInStyle: boolean): boolean => {
    if (excluded.has(id)) return false;
    if (requested.has(id)) return true;
    if (strict) return false;
    return defaultInStyle;
  };

  const isNigerian =
    style === "nigerian-gospel" ||
    requested.has("talking_drum") ||
    requested.has("shekere") ||
    requested.has("ogene") ||
    requested.has("udu") ||
    requested.has("ekwe") ||
    requested.has("bata") ||
    requested.has("highlife_guitar");

  const useTalkingDrum = hasInst("talking_drum", isNigerian);
  const useShekere = hasInst("shekere", isNigerian || style === "afro");
  const useOgene = hasInst("ogene", isNigerian);
  const useUdu = hasInst("udu", isNigerian);
  const useEkwe = hasInst("ekwe", false);
  const useBata = hasInst("bata", false);
  const useLogDrum = hasInst("log_drum", style === "afro");
  const useHighlifeGuitar = hasInst("highlife_guitar", isNigerian || style === "afro");
  const useAfroBrass = hasInst("afro_brass", isNigerian || style === "afro");
  const useStandardDrums = hasInst("drums", !(strict && !requested.has("drums")));
  const useBass = hasInst("bass", !(strict && !requested.has("bass") && !requested.has("log_drum")));

  const wantsAnyKeys =
    hasInst("piano", style === "gospel" || style === "pop" || style === "nigerian-gospel") ||
    hasInst("organ", style === "gospel" || style === "nigerian-gospel") ||
    hasInst("rhodes", style === "neosoul" || style === "lofi" || style === "nigerian-gospel") ||
    hasInst("strings", style === "orchestral" || style === "gospel" || style === "nigerian-gospel") ||
    hasInst("acoustic_guitar", style === "acoustic") ||
    hasInst("synth", style === "synthwave" || style === "pop") ||
    useHighlifeGuitar;

  const pickPadTimbre = (): "organ" | "rhodes" | "strings" | "synth" | "pluck" | "piano" => {
    if (requested.has("organ") && !excluded.has("organ")) return "organ";
    if (requested.has("rhodes") && !excluded.has("rhodes")) return "rhodes";
    if (requested.has("piano") && !excluded.has("piano")) return "piano";
    if (requested.has("strings") && !excluded.has("strings")) return "strings";
    if (requested.has("acoustic_guitar") && !excluded.has("acoustic_guitar")) return "pluck";
    if (requested.has("highlife_guitar") && !excluded.has("highlife_guitar")) return "rhodes";
    if (requested.has("synth") && !excluded.has("synth")) return "synth";

    if (style === "nigerian-gospel") return excluded.has("rhodes") ? "piano" : "rhodes";
    if (style === "gospel") return excluded.has("piano") ? "organ" : "piano";
    if (style === "neosoul" || style === "lofi") return "rhodes";
    if (style === "orchestral") return "strings";
    if (style === "acoustic" || style === "afro") return "pluck";
    if (style === "synthwave") return "synth";
    return excluded.has("synth") ? "piano" : "synth";
  };

  const padTimbre = pickPadTimbre();
  const leadTimbre =
    useAfroBrass && !useHighlifeGuitar
      ? "brass"
      : useHighlifeGuitar
      ? "highlife"
      : requested.has("piano") && !excluded.has("piano")
      ? "piano"
      : padTimbre === "strings"
      ? "strings"
      : padTimbre === "pluck"
      ? "pluck"
      : "rhodes";

  /** Studio multi-layered harmonic voices routed with stereo pan + aux reverb send + warm lowpass envelope */
  const addStudioVoice = (
    startSample: number,
    lengthSamples: number,
    freq: number,
    amp: number,
    pan: number,
    attackSec: number,
    releaseSec: number,
    timbre: "organ" | "rhodes" | "strings" | "synth" | "pluck" | "piano" | "highlife" | "brass",
    reverbAmt = 0.28
  ) => {
    if (startSample >= totalSamples || startSample < 0 || amp <= 0.0005) return;
    const attack = Math.max(1, Math.floor(attackSec * sampleRate));
    const release = Math.max(1, Math.floor(releaseSec * sampleRate));
    const end = Math.min(totalSamples, startSample + lengthSamples + release);
    const lGain = Math.cos((pan + 1) * Math.PI * 0.25);
    const rGain = Math.sin((pan + 1) * Math.PI * 0.25);
    const twoPi = Math.PI * 2;
    const detune = timbre === "strings" || timbre === "synth" || timbre === "brass" ? 1.0036 : 1.0018;

    let lpState = 0;

    for (let i = startSample; i < end; i++) {
      const rel = i - startSample;
      let env = 1.0;
      if (rel < attack) {
        env = rel / attack;
      } else if (rel > lengthSamples) {
        const r = (rel - lengthSamples) / release;
        env = Math.max(0, 1 - r);
        env = env * env;
      }
      const t = rel / sampleRate;
      let sample = 0;

      if (timbre === "organ") {
        // Classic Hammond B3 9-drawbar tonewheel + Leslie stereo swirl
        const lesliePhase = twoPi * 5.8 * t;
        const leslieAmp = 0.86 + 0.14 * Math.sin(lesliePhase);
        const w = twoPi * freq * t;
        const tone =
          Math.sin(w * 0.5) * 0.34 +
          Math.sin(w) * 0.58 +
          Math.sin(w * 1.5) * 0.26 +
          Math.sin(w * 2) * 0.28 +
          Math.sin(w * 3) * 0.18 +
          Math.sin(w * 4) * 0.11 +
          Math.sin(w * 6) * 0.05;
        sample = Math.tanh(tone * 1.25) * leslieAmp * 0.78;
      } else if (timbre === "piano") {
        // Rich studio concert/felt grand piano with warm felted hammer & sympathetic body decay
        const w = twoPi * freq * t;
        const hammer = Math.exp(-t * 36);
        const stringBody = Math.exp(-t * 1.15);
        const brightness = Math.exp(-t * 2.9);
        const raw =
          Math.sin(w) * 0.66 +
          Math.sin(w * 1.0007) * 0.22 +
          Math.sin(w * 2) * 0.28 * brightness +
          Math.sin(w * 3) * 0.14 * brightness +
          Math.sin(w * 4) * 0.07 * hammer +
          (rng() * 2 - 1) * 0.03 * hammer;
        lpState = lpState * 0.22 + raw * 0.78;
        sample = lpState * stringBody;
      } else if (timbre === "rhodes") {
        // Lush Nord Stage / Fender Rhodes Mk1 with warm tine bell bark & stereo chorus swirl
        const w = twoPi * freq * t;
        const wCh = twoPi * freq * 1.0024 * t;
        const tine = Math.exp(-t * 5.2);
        const body = Math.exp(-t * 0.75);
        const trem = 0.87 + 0.13 * Math.sin(twoPi * 3.8 * t);
        const fmBell = Math.sin(w * 4 + Math.sin(w) * 0.55 * tine) * tine * 0.22;
        const warmBody = (Math.sin(w) * 0.64 + Math.sin(wCh) * 0.28 + Math.sin(w * 2) * 0.14 * Math.exp(-t * 2.2)) * body;
        sample = Math.tanh((warmBody + fmBell) * 1.18) * trem;
      } else if (timbre === "strings") {
        // Unison symphonic string section with bow ensemble & natural vibrato
        const vib = 0.0028 * Math.sin(twoPi * 4.9 * t) * Math.min(1, t * 1.6);
        const w1 = twoPi * freq * (1 + vib) * t;
        const w2 = twoPi * freq * detune * t;
        const w3 = twoPi * freq * (1 / detune) * t;
        const sawWarm =
          Math.sin(w1) * 0.55 +
          Math.sin(w2) * 0.45 +
          Math.sin(w3) * 0.45 +
          Math.sin(w1 * 2) * 0.18 +
          Math.sin(w2 * 3) * 0.08;
        lpState = lpState * 0.48 + sawWarm * 0.52;
        sample = lpState * 0.52;
      } else if (timbre === "highlife") {
        // Warm chorused West African clean Fender Stratocaster twin-coil guitar
        const w = twoPi * freq * t;
        const wCh = twoPi * freq * 1.0032 * t;
        const pick = Math.exp(-t * 52);
        const bodyDecay = Math.exp(-t * 2.9);
        const g =
          Math.sin(w) * 0.54 +
          Math.sin(wCh) * 0.28 +
          Math.sin(w * 2) * 0.26 * Math.exp(-t * 4.2) +
          Math.sin(w * 3) * 0.14 * Math.exp(-t * 7.5) +
          Math.sin(w * 5) * 0.09 * pick;
        sample = Math.tanh(g * 1.15) * bodyDecay;
      } else if (timbre === "brass") {
        // Warm live studio horn & trumpet ensemble swell
        const w = twoPi * freq * t;
        const w2 = twoPi * freq * detune * t;
        const lipBuzz = 0.55 + 0.45 * Math.min(1, t * 9) * Math.exp(-t * 1.3);
        const raw =
          Math.sin(w) * 0.52 +
          Math.sin(w2 * 2) * 0.28 * lipBuzz +
          Math.sin(w * 3) * 0.18 * lipBuzz +
          Math.sin(w2 * 4) * 0.11 * lipBuzz +
          Math.sin(w * 5) * 0.05 * lipBuzz;
        lpState = lpState * 0.34 + raw * 0.66;
        sample = Math.tanh(lpState * 1.15) * Math.exp(-t * 0.9);
      } else if (timbre === "pluck") {
        // Warm steel-string acoustic guitar with resonant spruce body decay
        const w = twoPi * freq * t;
        const pickNoise = (rng() * 2 - 1) * Math.exp(-t * 85) * 0.12;
        const decay = Math.exp(-t * 2.3);
        const stringRaw =
          Math.sin(w) * 0.64 +
          Math.sin(w * 2) * 0.26 * Math.exp(-t * 3.8) +
          Math.sin(w * 3) * 0.14 * Math.exp(-t * 6.5) +
          pickNoise;
        lpState = lpState * 0.28 + stringRaw * 0.72;
        sample = lpState * decay;
      } else {
        // Warm analog Juno/Prophet polysynth pad with filter sweep
        const w1 = twoPi * freq * t;
        const w2 = twoPi * freq * detune * t;
        const raw =
          Math.sin(w1) * 0.5 +
          Math.sin(w2) * 0.4 +
          Math.sin(w1 * 2) * 0.22 * Math.exp(-t * 1.5) +
          Math.sin(w1 * 0.5) * 0.25;
        lpState = lpState * 0.42 + raw * 0.58;
        sample = lpState;
      }

      const v = sample * env * amp;
      const outL = v * lGain;
      const outR = v * rGain;
      left[i] += outL;
      right[i] += outR;
      reverbSendL[i] += outL * reverbAmt;
      reverbSendR[i] += outR * reverbAmt;
    }
  };

  /** Layered studio acoustic drum kit with kick beater, tuned snare room crack, ghost notes, and crash cymbals */
  const addDrumHit = (
    startSample: number,
    type: "kick" | "snare" | "hat" | "clap" | "crash",
    vel: number
  ) => {
    if (startSample >= totalSamples || startSample < 0 || vel <= 0.02) return;
    const dur =
      type === "crash"
        ? 1.45
        : type === "kick"
        ? 0.34
        : type === "snare"
        ? 0.24
        : type === "clap"
        ? 0.17
        : 0.08;
    const len = Math.floor(dur * sampleRate);
    const end = Math.min(totalSamples, startSample + len);
    const pan = type === "hat" ? 0.28 : type === "crash" ? -0.35 : type === "clap" ? -0.16 : 0;
    const lG = Math.cos((pan + 1) * Math.PI * 0.25);
    const rG = Math.sin((pan + 1) * Math.PI * 0.25);
    const revSend = type === "snare" || type === "clap" || type === "crash" ? 0.34 : 0.05;
    const twoPi = Math.PI * 2;
    let phase = 0;
    let hpPrev = 0;

    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      let s = 0;
      if (type === "kick") {
        const pitchEnv = 44 + 135 * Math.exp(-t * 32);
        phase += (twoPi * pitchEnv) / sampleRate;
        const click = (rng() * 2 - 1) * Math.exp(-t * 140) * 0.16;
        s = (Math.sin(phase) * Math.exp(-t * 9.5) * 0.78 + click);
      } else if (type === "snare") {
        const body = Math.sin(twoPi * (186 - 58 * t) * t) * Math.exp(-t * 16) * 0.42;
        const overtone = Math.sin(twoPi * 318 * t) * Math.exp(-t * 24) * 0.14;
        const rawN = rng() * 2 - 1;
        const wireNoise = (rawN - hpPrev * 0.45) * Math.exp(-t * 13) * 0.32;
        hpPrev = rawN;
        s = Math.tanh((body + overtone + wireNoise) * 1.15);
      } else if (type === "clap") {
        const burst =
          (t < 0.012 ? 0.85 : t < 0.025 ? 0.5 : t < 0.04 ? 0.95 : 1) * Math.exp(-t * 16);
        s = (rng() * 2 - 1) * burst * 0.24;
      } else if (type === "crash") {
        const rawN = rng() * 2 - 1;
        const shimmer = (rawN - hpPrev * 0.78) * 0.65;
        hpPrev = rawN;
        const metallic =
          Math.sin(twoPi * 520 * t) * 0.12 +
          Math.sin(twoPi * 785 * t) * 0.1 +
          Math.sin(twoPi * 1160 * t) * 0.08;
        const env = Math.min(1, t / 0.008) * Math.exp(-t * 2.1);
        s = (shimmer + metallic) * env * 0.22;
      } else {
        const rawN = rng() * 2 - 1;
        const hp = rawN - hpPrev * 0.75;
        hpPrev = rawN;
        s = hp * Math.exp(-t * 46) * 0.13;
      }
      const v = s * vel;
      left[i] += v * lG;
      right[i] += v * rG;
      if (revSend > 0) {
        reverbSendL[i] += v * lG * revSend;
        reverbSendR[i] += v * rG * revSend;
      }
    }
  };

  // Authentic Talking Drum (Gangan / Dundun)
  const addTalkingDrumHit = (
    startSample: number,
    phrase: "low" | "bendUp" | "riseFall" | "slap",
    vel: number,
    pan = -0.22
  ) => {
    const dur = phrase === "slap" ? 0.15 : 0.31;
    const len = Math.floor(dur * sampleRate);
    const end = Math.min(totalSamples, startSample + len);
    const lG = Math.cos((pan + 1) * Math.PI * 0.25);
    const rG = Math.sin((pan + 1) * Math.PI * 0.25);
    const twoPi = Math.PI * 2;
    let phase = 0;

    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const norm = t / dur;
      let f = 132;
      if (phrase === "low") {
        f = 136 - 30 * Math.min(1, norm * 2.2);
      } else if (phrase === "bendUp") {
        f = 122 + 95 * Math.sin(Math.min(1, norm * 1.45) * (Math.PI * 0.5));
      } else if (phrase === "riseFall") {
        f = 128 + 88 * Math.sin(norm * Math.PI);
      } else {
        f = 225 - 65 * norm;
      }
      phase += (twoPi * f) / sampleRate;
      const drumEnv = Math.min(1, t / 0.004) * Math.exp(-t * (phrase === "slap" ? 15 : 7.8));
      const stickAttack = (rng() * 2 - 1) * Math.exp(-t * 95) * 0.22;
      const tone =
        (Math.sin(phase) * 0.72 + Math.sin(phase * 1.58) * 0.24 + Math.sin(phase * 2.15) * 0.1) *
        drumEnv;
      const s = (tone + stickAttack) * 0.62 * vel;
      left[i] += s * lG;
      right[i] += s * rG;
      reverbSendL[i] += s * lG * 0.18;
      reverbSendR[i] += s * rG * 0.18;
    }
  };

  const addShekereHit = (startSample: number, accent: boolean, vel: number, pan = 0.28) => {
    const dur = accent ? 0.13 : 0.068;
    const len = Math.floor(dur * sampleRate);
    const end = Math.min(totalSamples, startSample + len);
    const lG = Math.cos((pan + 1) * Math.PI * 0.25);
    const rG = Math.sin((pan + 1) * Math.PI * 0.25);
    let prev = 0;

    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const raw = rng() * 2 - 1;
      const hp = raw - prev * 0.72;
      prev = raw;
      const grain = 0.72 + 0.28 * Math.sin(2 * Math.PI * 120 * t);
      const env = Math.min(1, t / 0.004) * Math.exp(-t * (accent ? 21 : 38));
      const s = hp * grain * env * (accent ? 0.26 : 0.15) * vel;
      left[i] += s * lG;
      right[i] += s * rG;
    }
  };

  const addOgeneHit = (startSample: number, highBell: boolean, vel: number, pan = 0.34) => {
    const dur = 0.24;
    const len = Math.floor(dur * sampleRate);
    const end = Math.min(totalSamples, startSample + len);
    const lG = Math.cos((pan + 1) * Math.PI * 0.25);
    const rG = Math.sin((pan + 1) * Math.PI * 0.25);
    const twoPi = Math.PI * 2;
    const baseF = highBell ? 1245 : 855;

    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const env = Math.min(1, t / 0.002) * Math.exp(-t * 14);
      const s =
        (Math.sin(twoPi * baseF * t) * 0.58 +
          Math.sin(twoPi * baseF * 2.34 * t) * 0.25 * Math.exp(-t * 12) +
          Math.sin(twoPi * baseF * 3.91 * t) * 0.12 * Math.exp(-t * 24)) *
        env *
        0.22 *
        vel;
      left[i] += s * lG;
      right[i] += s * rG;
      reverbSendL[i] += s * lG * 0.22;
      reverbSendR[i] += s * rG * 0.22;
    }
  };

  const addUduHit = (startSample: number, chamber: boolean, vel: number, pan = -0.15) => {
    const dur = chamber ? 0.26 : 0.12;
    const len = Math.floor(dur * sampleRate);
    const end = Math.min(totalSamples, startSample + len);
    const lG = Math.cos((pan + 1) * Math.PI * 0.25);
    const rG = Math.sin((pan + 1) * Math.PI * 0.25);
    const twoPi = Math.PI * 2;
    let phase = 0;

    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const f = chamber ? 62 + 88 * Math.exp(-t * 22) : 280 - 90 * (t / dur);
      phase += (twoPi * f) / sampleRate;
      const env = Math.exp(-t * (chamber ? 11 : 28));
      const slapNoise = chamber ? 0 : (rng() * 2 - 1) * Math.exp(-t * 45) * 0.18;
      const s = (Math.sin(phase) * env * (chamber ? 0.65 : 0.35) + slapNoise) * vel;
      left[i] += s * lG;
      right[i] += s * rG;
    }
  };

  const addEkweHit = (startSample: number, high: boolean, vel: number, pan = -0.3) => {
    const dur = 0.16;
    const len = Math.floor(dur * sampleRate);
    const end = Math.min(totalSamples, startSample + len);
    const lG = Math.cos((pan + 1) * Math.PI * 0.25);
    const rG = Math.sin((pan + 1) * Math.PI * 0.25);
    const twoPi = Math.PI * 2;
    const f = high ? 465 : 320;
    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const env = Math.min(1, t / 0.002) * Math.exp(-t * 22);
      const s =
        (Math.sin(twoPi * f * t) * 0.65 + Math.sin(twoPi * f * 2.02 * t) * 0.28 * Math.exp(-t * 35)) *
        env *
        0.34 *
        vel;
      left[i] += s * lG;
      right[i] += s * rG;
    }
  };

  const addLogDrumHit = (startSample: number, midi: number, vel: number) => {
    const dur = 0.26;
    const len = Math.floor(dur * sampleRate);
    const end = Math.min(totalSamples, startSample + len);
    const freq = midiToFreq(midi);
    const twoPi = Math.PI * 2;
    let phase = 0;
    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const pitchBend = freq * (1 + 0.9 * Math.exp(-t * 55));
      phase += (twoPi * pitchBend) / sampleRate;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 10);
      const s = (Math.sin(phase) * 0.74 + Math.sin(phase * 2.5) * 0.18 * Math.exp(-t * 42)) * env * 0.5 * vel;
      left[i] += s * 0.707;
      right[i] += s * 0.707;
    }
  };

  // Normalize 16-step patterns
  const kickPat =
    score.kickPattern?.length === 16
      ? score.kickPattern
      : style === "synthwave" || style === "pop"
      ? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
      : style === "afro" || style === "nigerian-gospel"
      ? [1, 0, 0, 0.72, 0, 0, 0.86, 0, 1, 0, 0, 0.68, 0, 0, 0.82, 0]
      : [1, 0, 0, 0, 0, 0, 0.6, 0, 0.9, 0, 0.48, 0, 0, 0, 0.35, 0];

  const snarePat =
    score.snarePattern?.length === 16
      ? score.snarePattern
      : [0, 0, 0, 0, 0.9, 0, 0, 0.22, 0, 0, 0, 0, 0.92, 0, 0, 0.28];

  const hatPat =
    score.hatPattern?.length === 16
      ? score.hatPattern
      : [0.65, 0.22, 0.45, 0.25, 0.65, 0.22, 0.48, 0.32, 0.65, 0.22, 0.45, 0.25, 0.65, 0.24, 0.52, 0.34];

  const bassRhythm =
    score.bassRhythm?.length === 16
      ? score.bassRhythm
      : isNigerian || style === "afro"
      ? [0.95, 0, 0, 0.78, 0, 0, 0.88, 0, 0.92, 0, 0.68, 0, 0, 0.62, 0, 0]
      : [0.94, 0, 0, 0.52, 0, 0, 0.64, 0, 0.88, 0, 0, 0.48, 0, 0, 0.56, 0];

  const ogenePattern: Array<{ vel: number; high: boolean }> = [
    { vel: 0.95, high: true },
    { vel: 0, high: false },
    { vel: 0, high: false },
    { vel: 0.82, high: false },
    { vel: 0, high: false },
    { vel: 0, high: false },
    { vel: 0.88, high: true },
    { vel: 0, high: false },
    { vel: 0, high: false },
    { vel: 0, high: false },
    { vel: 0.86, high: false },
    { vel: 0, high: false },
    { vel: 0.92, high: true },
    { vel: 0, high: false },
    { vel: 0.55, high: false },
    { vel: 0, high: false },
  ];

  const talkingDrumPhrases: Array<{ vel: number; phrase: "low" | "bendUp" | "riseFall" | "slap" }> = [
    { vel: 0.95, phrase: "low" },
    { vel: 0, phrase: "low" },
    { vel: 0.65, phrase: "slap" },
    { vel: 0.9, phrase: "bendUp" },
    { vel: 0, phrase: "low" },
    { vel: 0, phrase: "low" },
    { vel: 0.85, phrase: "riseFall" },
    { vel: 0, phrase: "low" },
    { vel: 0.82, phrase: "low" },
    { vel: 0, phrase: "low" },
    { vel: 0.72, phrase: "bendUp" },
    { vel: 0, phrase: "low" },
    { vel: 0.95, phrase: "riseFall" },
    { vel: 0, phrase: "low" },
    { vel: 0.78, phrase: "bendUp" },
    { vel: 0.55, phrase: "slap" },
  ];

  // Build global melodic contour per bar so both instruments & singing voice lock tightly together
  const customContour = Array.isArray(score.melodyContour) && score.melodyContour.length > 0 ? score.melodyContour : null;
  const keyScale = scaleMidisFromKey(score.key || "F major", 5);
  const scoreMotif =
    Array.isArray(score.melodyPattern) && score.melodyPattern.length >= 4
      ? score.melodyPattern
      : [4, 2, 4, 5, -1, 4, 2, 0];

  // Render multi-track studio arrangement bar by bar
  for (const block of timeline) {
    const { startBar, endBar, section } = block;
    const chords = section.chords?.length > 0 ? section.chords : ["Fmaj9", "Dm9", "Bbmaj7", "C9sus4"];
    const energy = Math.max(0.25, Math.min(1.0, section.energy ?? 0.75));
    const isChorusOrBridge = /chorus|bridge|climax|praise/i.test(section.name);
    const isTurnaroundSection = /pre-chorus|verse|bridge/i.test(section.name);

    // Warm crash cymbal impact on Chorus / high-energy section starts
    if (section.hasDrums && useStandardDrums && isChorusOrBridge) {
      addDrumHit(Math.floor(startBar * barDur * sampleRate), "crash", 0.78 * energy);
    }

    for (let bar = startBar; bar < endBar; bar++) {
      const barInSec = bar - startBar;
      const chordStr = chords[barInSec % chords.length];
      const nextChordStr = chords[(barInSec + 1) % chords.length];
      const chordNotes = parseChordToMidi(chordStr, 3);
      const bassMidi = parseChordBassMidi(chordStr, 2);
      const nextBassMidi = parseChordBassMidi(nextChordStr, 2);
      const barStartSec = bar * barDur;
      const barStartSample = Math.floor(barStartSec * sampleRate);
      const barLenSamples = Math.floor(barDur * sampleRate);

      // 1. Harmonic Keys (Rhodes / Felt Grand / Hammond B3 / Highlife Electric Guitar) with humanized chord roll
      if (wantsAnyKeys) {
        const padAmp = (0.095 + energy * 0.065) / Math.max(2, Math.sqrt(chordNotes.length));
        if (useHighlifeGuitar) {
          const hlSteps = [0, 3, 6, 8, 11, 14];
          hlSteps.forEach((step, idx) => {
            const sStart = barStartSample + Math.floor(step * stepDur * sampleRate);
            const n1 = chordNotes[idx % chordNotes.length] + 12;
            const n2 = chordNotes[(idx + 1) % chordNotes.length] + 12;
            addStudioVoice(sStart, Math.floor(stepDur * 2.1 * sampleRate), midiToFreq(n1), 0.068 * energy, -0.42, 0.004, 0.34, "highlife", 0.36);
            addStudioVoice(sStart, Math.floor(stepDur * 2.1 * sampleRate), midiToFreq(n2), 0.058 * energy, 0.42, 0.004, 0.34, "highlife", 0.36);
          });
        }

        // Secondary Ambient Worship Clean Guitar / Gospel Organ Layer for Studio Depth
        if (!strict && (style === "gospel" || style === "nigerian-gospel") && energy >= 0.55) {
          // Swelling Hammond B3 behind piano/Rhodes
          if (padTimbre !== "organ" && !excluded.has("organ")) {
            chordNotes.slice(0, 3).forEach((midi, idx) => {
              addStudioVoice(
                barStartSample,
                barLenSamples,
                midiToFreq(midi + 12),
                0.032 * energy,
                idx === 0 ? -0.45 : idx === 1 ? 0 : 0.45,
                0.14,
                0.5,
                "organ",
                0.35
              );
            });
          }
        }

        if (padTimbre !== "pluck" || requested.has("acoustic_guitar") || style === "acoustic") {
          chordNotes.forEach((midi, idx) => {
            const pan = (idx / Math.max(1, chordNotes.length - 1)) * 0.9 - 0.45;
            if (padTimbre === "pluck") {
              for (let beat = 0; beat < 4; beat++) {
                const strumStart = barStartSample + Math.floor((beat * beatDur + idx * 0.024) * sampleRate);
                addStudioVoice(
                  strumStart,
                  Math.floor(beatDur * 0.92 * sampleRate),
                  midiToFreq(midi),
                  padAmp * 1.15,
                  pan,
                  0.006,
                  0.42,
                  "pluck",
                  0.32
                );
              }
            } else {
              // Subtle human roll across fingers (0ms, 14ms, 28ms...)
              const rollOffset = Math.floor(idx * 0.014 * sampleRate);
              const attack = padTimbre === "strings" ? 0.34 : padTimbre === "organ" ? 0.07 : 0.012;
              const release = padTimbre === "strings" ? 0.68 : 0.52;
              addStudioVoice(
                barStartSample + rollOffset,
                barLenSamples,
                midiToFreq(midi + (idx === 0 ? 0 : 12)),
                padAmp * (useHighlifeGuitar ? 0.72 : 1.05),
                pan,
                attack,
                release,
                padTimbre,
                padTimbre === "strings" ? 0.48 : 0.3
              );
            }
          });
        }
      }

      // 2. Lush Unison String / Pad Air Swell on high-energy sections
      if (
        !excluded.has("strings") &&
        !strict &&
        energy >= 0.72 &&
        (style === "gospel" || style === "nigerian-gospel" || style === "orchestral" || style === "pop")
      ) {
        chordNotes.slice(0, 3).forEach((midi, idx) => {
          addStudioVoice(
            barStartSample,
            barLenSamples,
            midiToFreq(midi + 24),
            0.028 * energy,
            idx === 0 ? -0.62 : idx === 1 ? 0 : 0.62,
            0.38,
            0.78,
            "strings",
            0.52
          );
        });
      }

      // 3. Ambient Shimmer Guitar / Arpeggio / Afrobeat Brass Stabs
      if (section.hasArp && (wantsAnyKeys || useAfroBrass)) {
        if (useAfroBrass) {
          [0, 2.5].forEach((bOff) => {
            const bStart = barStartSample + Math.floor(bOff * beatDur * sampleRate);
            chordNotes.slice(0, 3).forEach((n, idx) => {
              addStudioVoice(
                bStart,
                Math.floor(beatDur * 0.62 * sampleRate),
                midiToFreq(n + 12),
                0.048 * energy,
                idx === 0 ? -0.45 : idx === 1 ? 0 : 0.45,
                0.024,
                0.28,
                "brass",
                0.34
              );
            });
          });
        } else {
          // Dotted-eighth ambient clean electric guitar shimmer / arpeggio
          const arpSteps = style === "synthwave" ? 8 : 6;
          const arpDur = barDur / arpSteps;
          for (let a = 0; a < arpSteps; a++) {
            const note = chordNotes[a % chordNotes.length] + 12 + (a >= chordNotes.length ? 12 : 0);
            const start = barStartSample + Math.floor(a * arpDur * sampleRate);
            const pan = a % 2 === 0 ? -0.42 : 0.42;
            addStudioVoice(
              start,
              Math.floor(arpDur * 0.85 * sampleRate),
              midiToFreq(note),
              0.044 * energy,
              pan,
              0.008,
              0.38,
              style === "synthwave" ? "synth" : "highlife",
              0.46
            );
          }
        }
      }

      // 4. Warm 5-String Gospel Fretless / Electric Bass Guitar + Approach Walk-Ups
      if (section.hasBass && (useBass || useLogDrum)) {
        for (let step = 0; step < 16; step++) {
          const vel = bassRhythm[step] || 0;
          if (vel <= 0.05) continue;
          const stepStart = barStartSample + Math.floor(step * stepDur * sampleRate);
          // On last beat of the bar walk smoothly toward the next chord's bass root!
          let bassNote = bassMidi;
          if (step === 6 || step === 7) {
            bassNote = bassMidi + 7;
          } else if (step >= 14 && nextBassMidi !== bassMidi) {
            bassNote = nextBassMidi > bassMidi ? nextBassMidi - 2 : nextBassMidi + 2;
          }
          if (useLogDrum && step % 4 !== 0) {
            addLogDrumHit(stepStart, bassNote + 12, vel * energy);
          }
          if (useBass) {
            const freq = midiToFreq(bassNote);
            const len = Math.floor(stepDur * 2.8 * sampleRate);
            const end = Math.min(totalSamples, stepStart + len);
            const twoPi = Math.PI * 2;
            for (let i = stepStart; i < end; i++) {
              const t = (i - stepStart) / sampleRate;
              const pluckHarm = Math.exp(-t * 14);
              const env = Math.min(1, t / 0.008) * Math.exp(-t * 2.6);
              const tone =
                Math.sin(twoPi * freq * t) * 0.78 +
                Math.sin(twoPi * freq * 2 * t) * (0.28 + 0.16 * pluckHarm) +
                Math.sin(twoPi * freq * 3 * t) * 0.12 * pluckHarm;
              const s = Math.tanh(tone * 1.15) * env * vel * (0.19 + 0.08 * energy);
              left[i] += s * 0.707;
              right[i] += s * 0.707;
            }
          }
        }
      }

      // 5. Expressive Singing Lead Motif & Call-and-Response Phrasing
      if (section.hasMelody && wantsAnyKeys) {
        const hasVocalMix =
          (!options?.instrumental && Array.isArray(options?.vocalClips) && options.vocalClips.length > 0) ||
          Boolean(options?.userVoiceWav);
        const motif =
          scoreMotif.length >= 8
            ? scoreMotif
            : isChorusOrBridge
            ? [4, 5, 7, -1, 7, 5, 4, 2]
            : [2, 4, 2, 0, -1, 2, 3, 2];

        // Rhythmic phrasing varies across odd (Call) vs even (Response) bars so phrases breathe cleanly
        const phraseSlots: Array<{ beat: number; dur: number; stepOffset: number; accent: number }> =
          barInSec % 2 === 0
            ? [
                { beat: 0, dur: 0.9, stepOffset: 0, accent: 1.0 },
                { beat: 1, dur: 0.7, stepOffset: 1, accent: 0.85 },
                { beat: 1.75, dur: 1.05, stepOffset: 2, accent: 0.95 },
                { beat: 3, dur: 0.85, stepOffset: 3, accent: 0.78 },
              ]
            : [
                { beat: 0.25, dur: 0.7, stepOffset: 4, accent: 0.92 },
                { beat: 1, dur: 1.1, stepOffset: 5, accent: 1.0 },
                { beat: 2.25, dur: 1.5, stepOffset: 6, accent: 0.88 },
              ];

        const secOctaveLift = isChorusOrBridge ? 0 : -12;
        const melodyVoices: "organ" | "rhodes" | "strings" | "synth" | "pluck" | "piano" | "highlife" | "brass" =
          isChorusOrBridge && !excluded.has("piano") && leadTimbre === "highlife"
            ? "piano"
            : leadTimbre;

        phraseSlots.forEach((slot, idx) => {
          // On active vocal verses leave extra room on alternating phrases so the voice shines
          if (hasVocalMix && !isChorusOrBridge && idx % 2 === 0) return;

          const degRaw = motif[(slot.stepOffset + barInSec * 2) % motif.length];
          if (typeof degRaw !== "number" || degRaw < 0) return;

          const scaleTone = keyScale[((degRaw % keyScale.length) + keyScale.length) % keyScale.length] + secOctaveLift;
          // Snap note smoothly toward nearest chord color tone on strong beats (beat 0 or long sustain)
          const nearestChordTone = chordNotes.reduce((best, cn) => {
            const cUp = cn + (isChorusOrBridge ? 24 : 12);
            return Math.abs(cUp - scaleTone) < Math.abs(best - scaleTone) ? cUp : best;
          }, scaleTone);
          const leadMidi =
            slot.beat === 0 || slot.dur >= 1.1
              ? Math.abs(nearestChordTone - scaleTone) <= 3
                ? nearestChordTone
                : scaleTone
              : scaleTone;

          const mStart = barStartSample + Math.floor(slot.beat * beatDur * sampleRate);
          const mLen = Math.floor(slot.dur * beatDur * sampleRate);
          const pan = Math.sin(bar * 0.55 + idx * 0.9) * 0.25;
          const baseAmp = (hasVocalMix ? 0.032 : 0.078) * (0.72 + energy * 0.4) * slot.accent;

          // Subtle gospel grace-note scoop entering sustained chorus notes
          if (slot.dur >= 1.0 && !hasVocalMix) {
            const graceLen = Math.floor(0.055 * sampleRate);
            addStudioVoice(
              Math.max(barStartSample, mStart - graceLen),
              graceLen,
              midiToFreq(leadMidi - 2),
              baseAmp * 0.55,
              pan,
              0.006,
              0.03,
              melodyVoices,
              0.38
            );
          }

          addStudioVoice(
            mStart,
            mLen,
            midiToFreq(leadMidi),
            baseAmp,
            pan,
            melodyVoices === "strings" ? 0.14 : 0.012,
            0.34,
            melodyVoices,
            0.46
          );

          // Lush warm 3rd choir/pad harmony double during big chorus hooks!
          if (isChorusOrBridge && !hasVocalMix && slot.dur >= 0.95) {
            addStudioVoice(
              mStart,
              mLen,
              midiToFreq(leadMidi - 4),
              baseAmp * 0.48,
              -pan,
              0.025,
              0.36,
              melodyVoices === "piano" ? "rhodes" : melodyVoices,
              0.5
            );
          }
        });
      }

      // 6. Drums & Nigerian Percussion
      const allowPercussion = section.hasDrums || isNigerian || useTalkingDrum || useOgene || useShekere;
      if (allowPercussion) {
        const percEnergy = section.hasDrums ? energy : energy * 0.65;
        const isSectionFillBar = bar === endBar - 1 && isTurnaroundSection && section.hasDrums && useStandardDrums;
        for (let step = 0; step < 16; step++) {
          const swingOffset =
            step % 2 === 1 && (style === "lofi" || style === "neosoul" || isNigerian)
              ? stepDur * (isNigerian ? 0.12 : 0.16)
              : 0;
          const start = barStartSample + Math.floor((step * stepDur + swingOffset) * sampleRate);

          if (section.hasDrums && useStandardDrums) {
            const k = kickPat[step] || 0;
            const sn = snarePat[step] || 0;
            const h = hatPat[step] || 0;
            if (isSectionFillBar && step >= 12) {
              // Crisp gospel snare turnaround into the Chorus/Bridge
              addDrumHit(start, step === 15 ? "clap" : "snare", (0.55 + (step - 12) * 0.13) * energy);
            } else {
              if (k > 0.05) addDrumHit(start, "kick", k * energy * (isNigerian ? 0.88 : 1));
              if (sn > 0.05) {
                addDrumHit(start, "snare", sn * energy * (isNigerian ? 0.8 : 1));
                if ((style === "gospel" || style === "nigerian-gospel") && energy >= 0.76 && (step === 4 || step === 12)) {
                  addDrumHit(start, "clap", sn * 0.45 * energy);
                }
              }
            }
            if (h > 0.05 && !useShekere) {
              addDrumHit(start, "hat", h * energy * 0.78);
            }
          }

          if (useTalkingDrum) {
            const td = talkingDrumPhrases[step];
            if (td.vel > 0.05 && (step % 2 === 0 || energy >= 0.55 || bar % 2 === 1)) {
              addTalkingDrumHit(start, td.phrase, td.vel * percEnergy, bar % 2 === 0 ? -0.24 : -0.14);
            }
          }

          if (useShekere) {
            const accent = step % 4 === 2 || step % 4 === 0;
            addShekereHit(start, accent, (accent ? 0.92 : 0.48) * percEnergy, 0.28);
          }

          if (useOgene) {
            const og = ogenePattern[step];
            if (og.vel > 0.05) {
              addOgeneHit(start, og.high, og.vel * percEnergy, 0.35);
            }
          }

          if (useUdu) {
            if (step === 0 || step === 6 || step === 10) {
              addUduHit(start, true, percEnergy * 0.85, -0.12);
            } else if (step === 4 || step === 12) {
              addUduHit(start, false, percEnergy * 0.75, -0.18);
            }
          }

          if (useEkwe) {
            if (step === 0 || step === 3 || step === 8 || step === 11) {
              addEkweHit(start, step === 3 || step === 11, percEnergy * 0.85, -0.32);
            }
          }

          if (useBata) {
            if (step === 2 || step === 6 || step === 9 || step === 14) {
              addTalkingDrumHit(start, step === 9 ? "slap" : "low", percEnergy * 0.78, 0.18);
            }
          }
        }
      }
    }
  }

  if (style === "lofi") {
    for (let i = 0; i < totalSamples; i++) {
      const n = (rng() * 2 - 1) * 0.004;
      const pop = rng() > 0.99965 ? (rng() * 2 - 1) * 0.04 : 0;
      left[i] += n + pop;
      right[i] += n + pop;
    }
  }

  // Apply lush Schroeder stereo hall reverb to instrumental reverb bus
  applyStereoHallReverb(
    reverbSendL,
    reverbSendR,
    sampleRate,
    style === "gospel" || style === "nigerian-gospel" || style === "orchestral" ? 0.56 : 0.38,
    0.84
  );

  // Subtle dotted-eighth stereo delay on instrumental reverb return for wide ambient depth
  const delaySamplesL = Math.floor(beatDur * 0.75 * sampleRate);
  const delaySamplesR = Math.floor(beatDur * 0.5 * sampleRate);
  for (let i = 0; i < totalSamples; i++) {
    const revL = reverbSendL[i] + (i >= delaySamplesL ? reverbSendR[i - delaySamplesL] * 0.14 : 0);
    const revR = reverbSendR[i] + (i >= delaySamplesR ? reverbSendL[i - delaySamplesR] * 0.14 : 0);
    left[i] += revL * 0.62;
    right[i] += revR * 0.62;
  }

  // Balance instrumental bus cleanly before mixing singing vocals
  let instPeak = 0.001;
  for (let i = 0; i < totalSamples; i++) {
    const m = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (m > instPeak) instPeak = m;
  }
  const hasVocals =
    (!options?.instrumental && Array.isArray(options?.vocalClips) && options.vocalClips.length > 0) ||
    Boolean(options?.userVoiceWav);
  const instTarget = hasVocals ? 0.66 / instPeak : 0.92 / instPeak;
  for (let i = 0; i < totalSamples; i++) {
    left[i] *= instTarget;
    right[i] *= instTarget;
  }

  // Melodic Vocal Tuner, 3-Part Stereo Choir Harmonies & Cathedral Plate Reverb Bus
  if (hasVocals) {
    const vocalL = new Float32Array(totalSamples);
    const vocalR = new Float32Array(totalSamples);
    const vReverbL = new Float32Array(totalSamples);
    const vReverbR = new Float32Array(totalSamples);

    const mixClipIntoVocals = (
      rawSamples: Float32Array,
      startSample: number,
      maxWindowSamples: number,
      chordsForSection: string[],
      choirDouble: boolean,
      gain = 0.96
    ) => {
      const len = Math.min(rawSamples.length, maxWindowSamples, totalSamples - startSample);
      if (len <= 0 || startSample < 0) return;

      const slice = rawSamples.subarray(0, len);
      // Map spoken/vocal frame frequencies onto the song's exact musical chord tones so it sings on key!
      const chordToneMidis: number[] = [];
      for (const ch of chordsForSection) {
        const parsed = parseChordToMidi(ch, 3);
        chordToneMidis.push(parsed[0] + 12, parsed[1] + 12, parsed[2] + 12, parsed[3] ? parsed[3] + 12 : parsed[0] + 19);
      }
      if (customContour) {
        const rootBase = parseChordToMidi(chordsForSection[0] || "Fmaj9", 4)[0];
        customContour.forEach((deg, idx) => {
          if (idx < chordToneMidis.length) chordToneMidis[idx] = rootBase + deg;
        });
      }

      const sungLead = transformToMelodicSinging(slice, sampleRate, chordToneMidis, beatDur, 0.60);
      const harmUpThird = choirDouble ? pitchShiftChoirPart(sungLead, sampleRate, 4) : null;
      const harmUpFifth = choirDouble ? pitchShiftChoirPart(sungLead, sampleRate, 7) : null;

      const choirOffsetSamples = Math.floor(0.016 * sampleRate);
      const fadeEnd = Math.min(Math.floor(0.07 * sampleRate), Math.floor(len * 0.14));

      for (let i = 0; i < len; i++) {
        const env = i > len - fadeEnd ? Math.max(0, (len - i) / Math.max(1, fadeEnd)) : 1;
        const leadSample = sungLead[i] * gain * env;
        vocalL[startSample + i] += leadSample;
        vocalR[startSample + i] += leadSample;
        vReverbL[startSample + i] += leadSample * 0.42;
        vReverbR[startSample + i] += leadSample * 0.42;

        if (choirDouble && harmUpThird && harmUpFifth) {
          const iL = Math.max(0, i - choirOffsetSamples);
          const iR = Math.max(0, i - Math.floor(choirOffsetSamples * 1.35));
          const choirL = (harmUpThird[iL] * 0.28 + sungLead[iL] * 0.18) * gain * env;
          const choirR = (harmUpFifth[iR] * 0.24 + sungLead[iR] * 0.18) * gain * env;
          vocalL[startSample + i] += choirL;
          vocalR[startSample + i] += choirR;
          vReverbL[startSample + i] += choirL * 0.52;
          vReverbR[startSample + i] += choirR * 0.52;
        }
      }
    };

    if (options?.userVoiceWav) {
      const decoded = decodeWavBuffer(options.userVoiceWav);
      if (decoded) {
        const userSamples = resampleAndProcessVocal(decoded, sampleRate, 0.9);
        if (userSamples.length > 0) {
          const entryOffset = Math.min(Math.floor(barDur * sampleRate), Math.floor(totalSamples * 0.12));
          mixClipIntoVocals(
            userSamples,
            entryOffset,
            totalSamples - entryOffset - Math.floor(tailSec * 0.5 * sampleRate),
            sections[0]?.chords || ["Fmaj9", "Dm9", "Bbmaj7", "C9"],
            Boolean(options.choirMode),
            1.02
          );
        }
      }
    }

    if (!options?.instrumental && Array.isArray(options?.vocalClips) && options.vocalClips.length > 0) {
      const decodedClips = options.vocalClips
        .map((c) => {
          const dec = decodeWavBuffer(c.wavBuffer);
          if (!dec) return null;
          return {
            tag: (c.sectionTag || "").toLowerCase(),
            choirDouble: Boolean(c.choirDouble || options.choirMode),
            samples: resampleAndProcessVocal(dec, sampleRate, 0.9),
          };
        })
        .filter((c): c is NonNullable<typeof c> => Boolean(c && c.samples.length > 0));

      if (decodedClips.length > 0) {
        let clipCursor = 0;
        for (const block of timeline) {
          const secName = block.section.name.toLowerCase();
          let chosen =
            decodedClips.find((c) => c.tag && secName.includes(c.tag)) ||
            decodedClips.find((c) => c.tag && c.tag.includes("chorus") && secName.includes("chorus")) ||
            decodedClips.find((c) => c.tag && c.tag.includes("verse") && secName.includes("verse")) ||
            decodedClips.find((c) => c.tag && c.tag.includes("bridge") && secName.includes("bridge"));

          if (!chosen) {
            if (secName.includes("intro") && !decodedClips.some((c) => c.tag.includes("intro"))) {
              continue;
            }
            if (secName.includes("outro") && decodedClips.length > 1) {
              chosen = decodedClips[decodedClips.length - 1];
            } else {
              chosen = decodedClips[clipCursor % decodedClips.length];
              clipCursor += 1;
            }
          }

          const startSample = Math.floor((block.startBar * barDur + beatDur * 0.12) * sampleRate);
          const windowSamples = Math.floor((block.endBar - block.startBar) * barDur * sampleRate);
          const isBig = secName.includes("chorus") || secName.includes("bridge") || secName.includes("praise") || chosen.choirDouble;
          mixClipIntoVocals(
            chosen.samples,
            startSample,
            windowSamples,
            block.section.chords || ["Fmaj9", "Dm9", "Bbmaj7", "C9"],
            isBig,
            isBig ? 1.0 : 0.94
          );
        }
      }
    }

    // Lush plate/hall reverb + stereo vocal echo + musical band ducking
    applyStereoHallReverb(vReverbL, vReverbR, sampleRate, 0.55, 0.88);
    const vDelayL = Math.floor(beatDur * 0.75 * sampleRate);
    const vDelayR = Math.floor(beatDur * 0.5 * sampleRate);
    let duckEnv = 1.0;

    for (let i = 0; i < totalSamples; i++) {
      const vl = vocalL[i];
      const vr = vocalR[i];
      const echoL = i >= vDelayL ? vocalR[i - vDelayL] * 0.13 : 0;
      const echoR = i >= vDelayR ? vocalL[i - vDelayR] * 0.12 : 0;
      const vSumL = vl + vReverbL[i] * 0.34 + echoL;
      const vSumR = vr + vReverbR[i] * 0.34 + echoR;

      const activity = Math.min(1, (Math.abs(vl) + Math.abs(vr)) * 2.1);
      const targetDuck = 1 - activity * 0.28;
      duckEnv = duckEnv * 0.996 + targetDuck * 0.004;

      left[i] = left[i] * duckEnv + vSumL * 0.9;
      right[i] = right[i] * duckEnv + vSumR * 0.9;
    }
  }

  // Gentle Fade-in / Fade-out + Bus Glue Saturation + Peak Normalization
  const fadeIn = Math.floor(0.12 * sampleRate);
  const fadeOut = Math.floor(2.2 * sampleRate);
  let maxAbs = 0.001;
  for (let i = 0; i < totalSamples; i++) {
    let env = 1;
    if (i < fadeIn) env = i / fadeIn;
    if (i > totalSamples - fadeOut) env = Math.max(0, (totalSamples - i) / fadeOut);
    left[i] *= env;
    right[i] *= env;
    const m = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (m > maxAbs) maxAbs = m;
  }

  const targetGain = 0.93 / maxAbs;
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = totalSamples * numChannels * bytesPerSample;
  const wav = Buffer.alloc(44 + dataSize);

  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(numChannels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * numChannels * bytesPerSample, 28);
  wav.writeUInt16LE(numChannels * bytesPerSample, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const l = softClip(left[i] * targetGain);
    const r = softClip(right[i] * targetGain);
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(l * 32767))), offset);
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r * 32767))), offset + 2);
    offset += 4;
  }

  return {
    buffer: wav,
    durationSec: Math.round(totalSamples / sampleRate),
  };
}
