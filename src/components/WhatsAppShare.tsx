import { Loader2, Send } from "lucide-react";
import { useState } from "react";
import { safeFileName, saveBlob } from "../lib/download";
import { smallUrl } from "../lib/liteAudio";
import { getLineTimes } from "../lib/lineTimes";
import { makeLyricVideo } from "../lib/lyricVideo";
import { CLIP_SECONDS, clipStart } from "../lib/songClip";
import type { Track } from "../types";

const size = (bytes: number) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

/**
 * A small song file or a 30 second Status video, sent with the phone's own share menu. It takes two presses on purpose:
 * phones only open the share menu straight after a press, and making the file takes longer than that.
 */
export function WhatsAppShare({ track, onToast }: { track: Track; onToast?: (text: string, type?: "ok" | "err") => void }) {
  const [busy, setBusy] = useState("");
  const [ready, setReady] = useState<File | null>(null);

  const open = async (address: string) => {
    const res = await fetch(address).catch(() => null);
    return res?.ok ? res : null;
  };
  const song = async () => {
    const res = (await open(smallUrl(track.audioUrl))) || (await open(track.audioUrl));
    if (!res) throw new Error("This song could not be opened. Check your internet and try again.");
    return { sound: await res.blob(), type: (res.headers.get("content-type") || "").toLowerCase() };
  };

  const makeSong = async () => {
    setBusy("Getting the song ready...");
    const { sound, type } = await song();
    const [ext, mime] = type.includes("mp4") || type.includes("m4a") ? ["m4a", "audio/mp4"] : type.includes("wav") ? ["wav", "audio/wav"] : ["mp3", "audio/mpeg"];
    return new File([sound], safeFileName(track.title, ext), { type: mime });
  };
  const makeStatus = async () => {
    setBusy("Making the video...");
    const { sound } = await song();
    const words = !track.instrumental && track.lyrics && track.durationSec ? await getLineTimes(track, track.durationSec).catch(() => null) : null;
    const { blob, mimeType } = await makeLyricVideo({
      audio: await sound.arrayBuffer(),
      lineTimes: words?.times,
      title: track.title,
      lyrics: track.instrumental ? "" : track.lyrics,
      coverUrl: track.coverUrl || undefined,
      clip: { from: clipStart(track.lyrics, words?.times ?? null, track.durationSec ?? 0), seconds: CLIP_SECONDS },
      onProgress: (p) => setBusy(`Making the video... ${Math.round(p * 100)}%`),
    });
    const mp4 = mimeType.startsWith("video/mp4");
    return new File([blob], safeFileName(track.title, mp4 ? "mp4" : "webm"), { type: mp4 ? "video/mp4" : "video/webm" });
  };

  const prepare = async (make: () => Promise<File>) => {
    setReady(null);
    try {
      setReady(await make());
    } catch (err) {
      onToast?.(err instanceof Error && err.message ? err.message : "That did not work. Please try again.", "err");
    } finally {
      setBusy("");
    }
  };

  const send = async () => {
    if (!ready) return;
    const pack = { files: [ready], text: `${track.title}. Made with FrostGospel: https://frostgospel.com${track.isPublic ? `/song/${track.id}` : ""}` };
    if (!navigator.canShare?.({ files: [ready] })) {
      saveBlob(ready, ready.name);
      onToast?.("Saved to your device. Open WhatsApp and attach it from there.");
      return;
    }
    try {
      await navigator.share(pack);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return; // the person closed the menu
      saveBlob(ready, ready.name);
      onToast?.("The share menu did not open, so the file was saved to your device.");
    }
  };

  const sendLink = async () => {
    const url = `https://frostgospel.com/song/${track.id}`;
    try {
      if (navigator.share) await navigator.share({ title: track.title, text: `Listen to ${track.title}`, url });
      else {
        await navigator.clipboard.writeText(url);
        onToast?.("The link is copied. Paste it in WhatsApp.");
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError")) onToast?.(`Copy this link: ${url}`);
    }
  };

  const choice = "flex-1 rounded-md border border-white/[0.12] px-2 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] transition-colors";
  return (
    <section aria-label="Share on WhatsApp" className="rounded-lg border border-white/[0.08] bg-[#0C1016] p-3 space-y-2.5">
      <h3 className="text-xs font-semibold text-white">Share on WhatsApp</h3>
      {busy ? (
        <p role="status" className="flex items-center gap-2 text-[11px] text-slate-300">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7DD3FC]" /> {busy}
        </p>
      ) : (
        <div className="flex gap-2">
          <button type="button" className={choice} onClick={() => void prepare(makeSong)}>
            Whole song, small file
          </button>
          <button type="button" className={choice} onClick={() => void prepare(makeStatus)}>
            30-second Status video
          </button>
        </div>
      )}
      {track.isPublic && !busy && (
        <button type="button" onClick={() => void sendLink()} className={`${choice} w-full`}>
          Just the link (uses almost no data)
        </button>
      )}
      {ready && !busy && (
        <button type="button" onClick={() => void send()} className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#25D366] py-2.5 text-xs font-semibold text-[#06281A] hover:bg-[#4BE085]">
          <Send className="w-3.5 h-3.5" /> Ready ({size(ready.size)}). Send it
        </button>
      )}
    </section>
  );
}
