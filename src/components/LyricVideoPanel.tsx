import { Film, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { saveBlob } from "../lib/download";
import { getLineTimes } from "../lib/lineTimes";
import { makeLyricVideo, pickVideoMimeType } from "../lib/lyricVideo";
import type { Track } from "../types";

interface LyricVideoPanelProps {
  track: Track;
  onToast?: (text: string, type?: "ok" | "err") => void;
  onTimes?: (trackId: string, times: number[]) => void;
}

/** "Make lyric video": makes a 9:16 video of the song with cover, waveform and lit words. Free, on-device. */
export function LyricVideoPanel({ track, onToast, onTimes }: LyricVideoPanelProps) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const supported = typeof window !== "undefined" && (typeof VideoEncoder !== "undefined" || Boolean(pickVideoMimeType()));

  const safeName = track.title.replace(/[^a-z0-9-_ ]+/gi, "").trim().slice(0, 48) || "FrostGospel";

  const run = async () => {
    setBusy(true);
    setStage("Loading the song");
    setError(null);
    setProgress(0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(track.audioUrl);
      if (!res.ok) throw new Error("Could not load this song's audio.");
      const audio = await res.arrayBuffer();
      setStage("Listening for the words");
      const words = !track.instrumental && track.lyrics && track.durationSec ? await getLineTimes(track, track.durationSec) : null;
      if (controller.signal.aborted) throw new Error("Lyric video cancelled.");
      if (words && !words.guessed) onTimes?.(track.id, words.times);
      setStage("Making your video");
      const { blob, mimeType } = await makeLyricVideo({
        audio,
        lineTimes: words?.times,
        title: track.title,
        lyrics: track.instrumental ? "" : track.lyrics,
        coverUrl: track.coverUrl || undefined,
        onProgress: setProgress,
        signal: controller.signal,
      });
      const ext = mimeType.startsWith("video/mp4") ? "mp4" : "webm";
      saveBlob(blob, `${safeName}_lyric_video.${ext}`);
      onToast?.("Lyric video saved to your device.");
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : "Could not make the lyric video.";
      setError(msg);
      if (!controller.signal.aborted) onToast?.(msg, "err");
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  return (
    <section className="rounded-lg border border-white/[0.08] bg-[#0C1016] p-3 space-y-2.5" aria-label="Make lyric video">
      <div className="flex items-center gap-2">
        <Film className="w-3.5 h-3.5 text-[#7DD3FC]" />
        <h3 className="text-xs font-semibold text-white">Lyric video</h3>
        <span className="ml-auto text-[10px] text-slate-500">Free, made on your device</span>
      </div>
      <p className="text-[11px] text-slate-400">
        A tall (9:16) video with the cover and the words lighting up as they are sung, ready for WhatsApp Status, TikTok or
        Reels. Keep this screen open while it is made.
      </p>
      {!supported && (
        <p className="text-[11px] text-amber-300">This browser can't record video. Try Chrome on Android or a computer.</p>
      )}
      {error && !busy && <p className="text-[11px] text-rose-300">{error}</p>}
      {busy ? (
        <div className="space-y-2">
          <div className="h-1.5 rounded bg-white/[0.08] overflow-hidden">
            <div className="h-full bg-[#7DD3FC] transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <div className="flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7DD3FC]" />
            <span className="text-[11px] text-slate-300">{stage}... {Math.round(progress * 100)}%</span>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/[0.1] text-[11px] text-slate-300 hover:text-white"
            >
              <X className="w-3 h-3" /> Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void run()}
          disabled={!supported}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-semibold disabled:opacity-50"
        >
          <Film className="w-3.5 h-3.5" /> Make lyric video
        </button>
      )}
    </section>
  );
}
