import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lyricSlides, type LyricSlide } from "../lib/lyricSlides";

/** Lyrics on the big screen for a church: full screen, a few lines at a time, keys, taps or a clicker. */
export function LyricsProjector({ title, lyrics = "", slides: given, start = 0, onClose }: { title: string; lyrics?: string; slides?: Array<LyricSlide & { title: string }>; start?: number; onClose: () => void }) {
  const slides = useMemo<Array<LyricSlide & { title?: string }>>(() => given || [{ section: "", lines: [title] }, ...lyricSlides(lyrics)], [given, title, lyrics]);
  const [i, setI] = useState(start);
  const [blank, setBlank] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const last = slides.length - 1;

  useEffect(() => {
    const el = box.current;
    el?.focus();
    void el?.requestFullscreen?.().catch(() => {});
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    void navigator.wakeLock?.request("screen").then((l) => (gone ? void l.release() : (lock = l))).catch(() => {});
    return () => {
      gone = true;
      void lock?.release().catch(() => {});
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const next = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key);
      const back = ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key);
      if (e.key === "Escape") onClose();
      else if (e.key.toLowerCase() === "b" || e.key === ".") setBlank((v) => !v);
      else if (next) setI((n) => Math.min(last, n + 1));
      else if (back) setI((n) => Math.max(0, n - 1));
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [last, onClose]);

  const slide = slides[i];
  const longest = Math.max(...slide.lines.map((l) => l.length), 12);
  // Big enough to read from the back, small enough that the longest line and all the lines fit.
  const size = `min(${(150 / longest).toFixed(2)}vw, ${(62 / Math.max(2, slide.lines.length)).toFixed(1)}vh, 9rem)`;
  const btn = "grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-25";

  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Lyrics of ${title} for the projector`} className="fixed inset-0 z-[200] flex flex-col bg-black text-white outline-none">
      <button type="button" aria-label="Next slide" onClick={() => (blank ? setBlank(false) : setI((n) => Math.min(last, n + 1)))} className="flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center px-[4vw] text-center">
        {!blank && (
          <span aria-live="polite" className="block font-display font-bold leading-[1.3]" style={{ fontSize: size }}>
            {slide.lines.map((l, n) => (
              <span key={n} className="block text-balance">
                {l}
              </span>
            ))}
          </span>
        )}
      </button>
      <div className="flex shrink-0 items-center justify-between gap-3 p-3 opacity-60 transition-opacity focus-within:opacity-100 hover:opacity-100">
        <span className="min-w-0 truncate text-sm text-slate-300">
          {slide.title ? `${slide.title}, ` : ""}
          {slide.section ? `${slide.section}, ` : ""}
          {i + 1} of {slides.length}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setBlank((v) => !v)} aria-pressed={blank} className="h-12 rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/20">
            {blank ? "Show words" : "Black screen"}
          </button>
          <button type="button" aria-label="Slide before" disabled={i === 0} onClick={() => setI((n) => n - 1)} className={btn}>
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button type="button" aria-label="Slide after" disabled={i === last} onClick={() => setI((n) => n + 1)} className={btn}>
            <ChevronRight className="h-6 w-6" />
          </button>
          <button type="button" aria-label="Close the projector" onClick={onClose} className={btn}>
            <X className="h-6 w-6" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
