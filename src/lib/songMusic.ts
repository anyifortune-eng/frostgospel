// Opens a song on the device and finds its chords. The answer is remembered while the app is open.
import { findMusic, type SongMusic } from "./chordFinder.ts";
import { settleKey, toldMusic } from "./chordSheet.ts";
import { smallUrl } from "./liteAudio.ts";
import { mixToMono } from "./pitchCorrect.ts";

/** Enough for voices and chords, and light on a phone's memory. */
export const WORK_RATE = 24000;

export async function decodeAt(data: ArrayBuffer, rate = WORK_RATE): Promise<AudioBuffer> {
  return new OfflineAudioContext(2, 1, rate).decodeAudioData(data);
}

const known = new Map<string, Promise<{ music: SongMusic; seconds: number }>>();
export function songMusic(song: { audioUrl: string; stylePrompt?: string; prompt?: string }): Promise<{ music: SongMusic; seconds: number }> {
  const old = known.get(song.audioUrl);
  if (old) return old;
  const work = (async () => {
    const open = async (url: string) => {
      const res = await fetch(url).catch(() => null);
      return res?.ok ? res.arrayBuffer() : null;
    };
    const data = (await open(smallUrl(song.audioUrl))) || (await open(song.audioUrl));
    if (!data) throw new Error("This song could not be opened. Check your internet and try again.");
    const sound = await decodeAt(data);
    const style = `${song.stylePrompt || ""} ${song.prompt || ""}`;
    const music = settleKey(await findMusic(mixToMono(sound), sound.sampleRate, toldMusic(style).bpm), style);
    return { music, seconds: sound.duration };
  })();
  known.set(song.audioUrl, work);
  work.catch(() => known.delete(song.audioUrl));
  return work;
}
