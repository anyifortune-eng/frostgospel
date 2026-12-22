// Browser-side audio conversion helpers: decode any microphone recording (WebM/Opus/M4A/MP3/WAV)
// into a compact, studio-clean 16-bit mono WAV File ready for AI transcription or beat mixing.

export async function blobToWavFile(
  blobOrFile: Blob,
  filename = "voice-clip.wav",
  targetSampleRate = 24000
): Promise<{ file: File; durationSec: number }> {
  const AC =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  try {
    const arr = await blobOrFile.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    const numChannels = decoded.numberOfChannels;
    const srcRate = decoded.sampleRate;
    const srcLen = decoded.length;

    // Mix down to mono
    const mono = new Float32Array(srcLen);
    for (let ch = 0; ch < numChannels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < srcLen; i++) {
        mono[i] += data[i] / numChannels;
      }
    }

    // Resample with linear interpolation to compact targetSampleRate
    const ratio = srcRate / targetSampleRate;
    const dstLen = Math.max(1, Math.floor(srcLen / ratio));
    const resampled = new Float32Array(dstLen);
    for (let i = 0; i < dstLen; i++) {
      const pos = i * ratio;
      const i0 = Math.floor(pos);
      const i1 = Math.min(srcLen - 1, i0 + 1);
      const frac = pos - i0;
      resampled[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
    }

    // Peak-normalize safely to -1 dB headroom
    let maxAmp = 0;
    for (let i = 0; i < dstLen; i++) {
      const a = Math.abs(resampled[i]);
      if (a > maxAmp) maxAmp = a;
    }
    const gain = maxAmp > 0.01 ? 0.9 / maxAmp : 1;

    // Encode mono 16-bit PCM WAV
    const dataSize = dstLen * 2;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    let pos = 0;
    const writeStr = (s: string) => {
      for (let i = 0; i < s.length; i++) view.setUint8(pos++, s.charCodeAt(i));
    };
    writeStr("RIFF");
    view.setUint32(pos, 36 + dataSize, true); pos += 4;
    writeStr("WAVE");
    writeStr("fmt ");
    view.setUint32(pos, 16, true); pos += 4;
    view.setUint16(pos, 1, true); pos += 2;
    view.setUint16(pos, 1, true); pos += 2;
    view.setUint32(pos, targetSampleRate, true); pos += 4;
    view.setUint32(pos, targetSampleRate * 2, true); pos += 4;
    view.setUint16(pos, 2, true); pos += 2;
    view.setUint16(pos, 16, true); pos += 2;
    writeStr("data");
    view.setUint32(pos, dataSize, true); pos += 4;

    for (let i = 0; i < dstLen; i++) {
      const s = Math.max(-1, Math.min(1, resampled[i] * gain));
      view.setInt16(pos, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
      pos += 2;
    }

    const finalName = filename.replace(/\.[^.]+$/, "") + ".wav";
    return {
      file: new File([buffer], finalName, { type: "audio/wav" }),
      durationSec: Math.round((dstLen / targetSampleRate) * 10) / 10,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}
