import { Check, Copy, Loader2, Minus, Pause, Play, Plus, Send, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { chordName, keyTitle, makeSheet, sheetText } from "../lib/chordSheet";
import { playFullOnError, playUrl } from "../lib/liteAudio";
import { getLineTimes, sungLines } from "../lib/lineTimes";
import { songMusic } from "../lib/songMusic";
import type { SongMusic } from "../lib/chordFinder";
import type { Track } from "../types";

interface Props {
  track: Track;
  onTimes: (trackId: string, times: number[]) => void;
  onToast: (text: string, type?: "ok" | "err") => void;
  onClose: () => void;
}

/** The chords of a song over its words, for the church band. They light up as the song plays. */
export function ChordChart({ track, onTimes, onToast, onClose }: Props) {
  const [music, setMusic] = useState<SongMusic | null>(null);
  const [times, setTimes] = useState<number[]>([]);
  const [guessed, setGuessed] = useState(false);
  const [problem, setProblem] = useState("");
  const [move, setMove] = useState(0);
  const [numbers, setNumbers] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [copied, setCopied] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const rows = useRef<Array<HTMLDivElement | null>>([]);
  const words = track.instrumental ? "" : track.lyrics || "";

  const load = () => {
    setProblem("");
    void (async () => {
      try {
        const found = await songMusic(track);
        if (words && sungLines(words).length) {
          const r = await getLineTimes(track, track.durationSec || found.seconds);
          setTimes(r.times);
          setGuessed(r.guessed);
          if (!r.guessed) onTimes(track.id, r.times);
        }
        setMusic(found.music);
      } catch (err) {
        setProblem(err instanceof Error ? err.message : "The chords could not be found. Please try again.");
      }
    })();
  };
  useEffect(() => {
    box.current?.focus();
    load();
    const el = audio.current;
    if (el) {
      el.src = playUrl(track.audioUrl);
      playFullOnError(el, track.audioUrl);
    }
    return () => el?.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track.id]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      setT(audio.current?.currentTime || 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const sheet = useMemo(() => (music ? makeSheet(words, times, music) : []), [music, times, words]);
  const look = { move, numbers };
  const now = music ? music.chords.findIndex((c) => c.start <= t && c.end > t) : -1;
  const next = music ? music.chords.findIndex((c) => c.start > t) : -1;
  let row = -1;
  sheet.forEach((l, i) => l.start <= t + 0.3 && (row = i));
  useEffect(() => {
    if (playing && row >= 0) rows.current[row]?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [row, playing]);

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => onToast("This song could not be played.", "err"));
    else el.pause();
  };
  const jump = (at: number) => {
    if (audio.current) audio.current.currentTime = Math.max(0, at);
    setT(Math.max(0, at));
  };
  const text = () => (music ? sheetText(track.title, sheet, music, look) : "");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast("Your browser did not allow copying. Use Send instead.", "err");
    }
  };
  const send = async () => {
    if (!navigator.share) return void window.open(`https://wa.me/?text=${encodeURIComponent(text())}`, "_blank", "noopener");
    await navigator.share({ text: text() }).catch((err: unknown) => {
      if (!(err instanceof DOMException && err.name === "AbortError")) onToast("The share menu did not open. Use Copy instead.", "err");
    });
  };

  const small = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40";
  return createPortal(
    <div
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Chords of ${track.title}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          toggle();
        }
      }}
      className="fixed inset-0 z-[150] flex flex-col overflow-hidden bg-[#07090D] text-white outline-none"
    >
      <audio ref={audio} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      <header className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] px-4 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-sm font-semibold">{track.title}</h2>
          <p className="text-xs text-slate-400">{music ? `${keyTitle(music, move)}, ${Math.round(music.bpm)} BPM` : "Chords for the band"}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close the chords" className={small}>
          <X className="h-5 w-5" />
        </button>
      </header>

      {!music ? (
        <div className="grid flex-1 place-items-center px-6 text-center">
          {problem ? (
            <div className="space-y-3">
              <p role="alert" className="text-sm text-slate-200">{problem}</p>
              <button type="button" onClick={load} className="h-11 rounded-full bg-[#7DD3FC] px-5 text-sm font-semibold text-[#07131C]">
                Try again
              </button>
            </div>
          ) : (
            <p role="status" className="inline-flex items-center gap-2 text-sm text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Listening for the chords
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-2 px-4 py-2">
            <button type="button" aria-label="Key down" disabled={move <= -6} onClick={() => setMove((m) => m - 1)} className={small}>
              <Minus className="h-4 w-4" />
            </button>
            <p aria-live="polite" className="w-20 text-center text-xs text-slate-200">
              {move ? `Key ${move > 0 ? "+" : "−"}${Math.abs(move)}` : "Song key"}
            </p>
            <button type="button" aria-label="Key up" disabled={move >= 6} onClick={() => setMove((m) => m + 1)} className={small}>
              <Plus className="h-4 w-4" />
            </button>
            <div role="group" aria-label="Show chords as" className="ml-auto flex rounded-full bg-white/10 p-1">
              {[false, true].map((n) => (
                <button key={String(n)} type="button" aria-pressed={numbers === n} onClick={() => setNumbers(n)} className={`h-9 rounded-full px-3 text-xs font-medium ${numbers === n ? "bg-white text-[#0A0D12]" : "text-slate-200"}`}>
                  {n ? "1 4 5" : "C F G"}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10">
            <div className="mx-auto max-w-2xl">
              {sheet.map((l, i) => (
                <div key={i} ref={(el) => void (rows.current[i] = el)} className={`scroll-my-24 rounded-lg px-2 py-1 ${playing && i === row ? "bg-white/[0.07]" : ""}`}>
                  {l.section && <h3 className="pb-1 pt-4 text-xs font-semibold text-[#FBBF24]">{l.section}</h3>}
                  <button type="button" onClick={() => jump(l.start - 0.1)} className="flex w-full flex-wrap items-end text-left" aria-label={l.pieces.map((p) => `${p.chord >= 0 ? `${chordName(music.chords[p.chord], music, look)} ` : ""}${p.text}`).join("")}>
                    {l.pieces.map((p, n) => (
                      <span key={n} className="inline-flex flex-col" aria-hidden="true">
                        <span className={`min-h-[1.5rem] pr-3 text-base font-bold ${p.chord >= 0 && p.chord === now ? "text-white underline decoration-2 underline-offset-4" : "text-[#7DD3FC]"}`}>{p.chord >= 0 ? chordName(music.chords[p.chord], music, look) : ""}</span>
                        {l.line >= 0 && <span className="whitespace-pre-wrap text-base leading-snug text-slate-100">{p.text || " "}</span>}
                      </span>
                    ))}
                  </button>
                </div>
              ))}
              <p className="px-2 pt-6 text-xs leading-relaxed text-slate-400">
                FrostGospel heard these chords in the song. Play through them once before the service, because one or two can be wrong.
                {guessed ? " The places over the words are a guess. To set them, open the words of the song and press Fix the timing." : ""}
                {move ? " The key change is for your band. The song here still plays in its own key." : ""}
              </p>
            </div>
          </div>
          <footer className="flex shrink-0 items-center gap-3 border-t border-white/[0.08] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
            <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-[#0A0D12] hover:bg-[#7DD3FC]">
              {playing ? <Pause className="h-6 w-6 fill-current" /> : <Play className="ml-0.5 h-6 w-6 fill-current" />}
            </button>
            <p className="min-w-0 flex-1 leading-none">
              <span className="text-4xl font-bold">{now >= 0 ? chordName(music.chords[now], music, look) : "–"}</span>
              {next >= 0 && <span className="ml-3 text-sm text-slate-400">next {chordName(music.chords[next], music, look)}</span>}
            </p>
            <button type="button" onClick={() => void copy()} aria-label="Copy the chords" className={small}>
              {copied ? <Check className="h-5 w-5 text-[#7BE3A4]" /> : <Copy className="h-5 w-5" />}
            </button>
            <button type="button" onClick={() => void send()} className="inline-flex h-11 items-center gap-2 rounded-full bg-[#7DD3FC] px-4 text-sm font-semibold text-[#07131C]">
              <Send className="h-4 w-4" /> Send
            </button>
          </footer>
        </>
      )}
    </div>,
    document.body
  );
}
