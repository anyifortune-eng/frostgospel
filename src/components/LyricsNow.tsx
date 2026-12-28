import { Hand, Loader2, Pause, Play, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getLineTimes, goodTimes, lineNow, litWords, sungLines } from "../lib/lineTimes";
import type { Track } from "../types";

interface Props {
  track: Track;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onTimes: (trackId: string, times: number[]) => void;
  onClose: () => void;
}

/** The words of the song, full screen. Each word lights up as it is sung. Press a line to jump to it. */
export function LyricsNow({ track, audioRef, isPlaying, onTogglePlay, onTimes, onClose }: Props) {
  const lines = useMemo(() => sungLines(track.lyrics), [track.lyrics]);
  const [times, setTimes] = useState<number[]>(goodTimes(track.lineTimes, lines.length) ? track.lineTimes : []);
  const [guessed, setGuessed] = useState(false);
  const [t, setT] = useState(0);
  // null = normal. A list = the person is pressing once for each line, and these are the times so far.
  const [taps, setTaps] = useState<number[] | null>(null);
  const [note, setNote] = useState("");
  const box = useRef<HTMLDivElement | null>(null);
  const row = useRef<Array<HTMLButtonElement | null>>([]);
  const ready = times.length === lines.length;

  useEffect(() => {
    box.current?.focus();
    let gone = false;
    if (ready) return;
    const audio = audioRef.current;
    const length = track.durationSec || (audio && Number.isFinite(audio.duration) ? audio.duration : 0);
    if (!length) return setNote("Play the song once, then open the words again.");
    void getLineTimes(track, length).then((r) => {
      if (gone) return;
      setTimes(r.times);
      setGuessed(r.guessed);
      if (!r.guessed) onTimes(track.id, r.times);
    });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track.id]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      setT(audioRef.current?.currentTime || 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [audioRef]);

  const now = taps ? taps.length : lineNow(times, t);
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    row.current[Math.max(0, now)]?.scrollIntoView({ block: "center", behavior: quiet ? "auto" : "smooth" });
  }, [now, quiet]);

  const seek = (at: number) => {
    if (audioRef.current) audioRef.current.currentTime = Math.max(0, at);
  };
  const startTaps = () => {
    setNote("");
    setTaps([]);
    seek(0);
    if (!isPlaying) onTogglePlay();
  };
  const tap = () => {
    if (!taps) return;
    // A finger is a little later than the voice.
    const at = Math.max(taps[taps.length - 1] ?? 0, Math.round(((audioRef.current?.currentTime || 0) - 0.15) * 100) / 100);
    const next = [...taps, at];
    if (next.length < lines.length) return setTaps(next);
    setTaps(null);
    setTimes(next);
    setGuessed(false);
    onTimes(track.id, next);
    void fetch(`/api/tracks/${track.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lineTimes: next }) })
      .then((r) => setNote(r.ok ? "Saved. The words now follow your timing." : "The timing works now, but it could not be saved."))
      .catch(() => setNote("The timing works now, but it could not be saved."));
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") (taps ? setTaps(null) : onClose());
    else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (taps) tap();
      else onTogglePlay();
    }
  };

  return createPortal(
    <div ref={box} tabIndex={-1} onKeyDown={onKey} role="dialog" aria-modal="true" aria-label={`Words of ${track.title}`} className="fixed inset-0 z-[150] flex flex-col overflow-hidden bg-[#07090D] text-white outline-none">
      {track.coverUrl && <img src={track.coverUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-20 blur-3xl" />}
      <header className="relative flex shrink-0 items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 truncate font-display text-sm font-semibold">{track.title}</p>
        <button type="button" onClick={onClose} aria-label="Close the words" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-5" style={{ maskImage: "linear-gradient(transparent, black 12%, black 88%, transparent)" }}>
        <div className="mx-auto max-w-2xl space-y-1 py-[38vh]">
          {lines.map((l, i) => {
            const on = i === now;
            const past = i < now || (now < 0 && ready && times[i] < t - 1);
            const lit = on ? (taps ? Infinity : litWords(l.text, t, times[i], times[i + 1] ?? times[i] + 8)) : 0;
            return (
              <button
                key={i}
                ref={(el) => void (row.current[i] = el)}
                type="button"
                disabled={!ready || Boolean(taps)}
                onClick={() => seek(times[i] - 0.1)}
                aria-current={on || undefined}
                className={`block w-full rounded-lg py-1.5 text-left font-display text-[clamp(1.35rem,5.5vw,2.25rem)] font-bold leading-snug ${l.section && i ? "!mt-8" : ""}`}
              >
                {l.text.split(/\s+/).map((w, n) => (
                  <span key={n} className={`transition-colors duration-150 ${on && n < lit ? "text-white" : on ? "text-white/40" : past ? "text-white/45" : "text-white/25"}`}>
                    {w}{" "}
                  </span>
                ))}
              </button>
            );
          })}
        </div>
      </div>
      <footer className="relative shrink-0 space-y-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 text-center">
        <p aria-live="polite" className="min-h-[1.25rem] text-xs text-slate-300">
          {taps ? `Line ${Math.min(lines.length, taps.length + 1)} of ${lines.length}: "${lines[taps.length]?.text}"` : note || (!ready ? "" : guessed ? "This timing is a guess. Press Fix the timing to set it yourself." : "")}
        </p>
        {taps ? (
          <div key="taps" className="flex items-center justify-center gap-3">
            <button type="button" onClick={() => setTaps(null)} className="h-14 rounded-full bg-white/10 px-5 text-sm hover:bg-white/20">
              Cancel
            </button>
            <button type="button" onPointerDown={tap} onClick={(e) => e.detail === 0 && tap()} className="h-14 flex-1 max-w-sm touch-manipulation rounded-full bg-[#7DD3FC] px-6 text-base font-semibold text-[#07131C] active:scale-[0.98]">
              Press when this line starts
            </button>
          </div>
        ) : (
          <div key="play" className="flex items-center justify-center gap-3">
            <button type="button" onClick={onTogglePlay} aria-label={isPlaying ? "Pause" : "Play"} className="grid h-14 w-14 place-items-center rounded-full bg-white text-[#0A0D12] hover:bg-[#7DD3FC]">
              {isPlaying ? <Pause className="h-6 w-6 fill-current" /> : <Play className="ml-0.5 h-6 w-6 fill-current" />}
            </button>
            {ready ? (
              <button type="button" onClick={startTaps} className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm hover:bg-white/20">
                <Hand className="h-4 w-4" /> Fix the timing
              </button>
            ) : (
              !note && (
                <span className="inline-flex items-center gap-2 text-sm text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin" /> Listening for the words
                </span>
              )
            )}
          </div>
        )}
      </footer>
    </div>,
    document.body
  );
}
