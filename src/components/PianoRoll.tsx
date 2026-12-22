import { useEffect, useMemo, useRef, useState } from "react";
import { isBlackKey, midiToName, type RecordedNote } from "../lib/keyboardSynth";

interface PianoRollProps {
  notes: RecordedNote[];
  onChange: (notes: RecordedNote[]) => void;
  bpm: number;
  color: string;
  snap: boolean;
  selected: number | null;
  onSelect: (index: number | null) => void;
  onAudition?: (midi: number) => void;
}

const ROW_H = 14;
const LABEL_W = 34;

/**
 * Simple piano roll:
 *  - tap an empty spot to add a note (1/8 long)
 *  - drag a note to move it (time and pitch)
 *  - drag the right edge of a note to make it longer or shorter
 *  - selected note: Delete key or the Delete button removes it
 */
export function PianoRoll({ notes, onChange, bpm, color, snap, selected, onSelect, onAudition }: PianoRollProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(600);
  const beat = 60 / Math.max(40, Math.min(220, bpm || 90));
  const step = beat / 4;

  const view = useMemo(() => {
    const lo0 = notes.length ? Math.min(...notes.map((n) => n.midi)) : 60;
    const hi0 = notes.length ? Math.max(...notes.map((n) => n.midi)) : 72;
    let lo = lo0 - 2;
    let hi = hi0 + 2;
    if (hi - lo < 12) {
      const mid = Math.round((lo + hi) / 2);
      lo = mid - 6;
      hi = mid + 6;
    }
    const end = Math.max(beat * 8, ...notes.map((n) => n.start + n.duration)) + beat * 2;
    return { lo, hi, rows: hi - lo + 1, end };
  }, [notes, beat]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const gridW = Math.max(100, width - LABEL_W);
  const pxPerSec = gridW / view.end;
  const q = (t: number) => (snap ? Math.round(t / step) * step : Math.round(t * 100) / 100);

  const posFromEvent = (e: { clientX: number; clientY: number }) => {
    // Measured from the note grid itself, so scrolling the roll never shifts pitches.
    const rect = gridRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return { t: Math.max(0, x / pxPerSec), midi: view.hi - Math.floor(y / ROW_H) };
  };

  const drag = useRef<{ i: number; mode: "move" | "resize"; t0: number; m0: number; orig: RecordedNote } | null>(null);

  const onNoteDown = (i: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const mode = e.clientX > rect.right - Math.min(10, rect.width / 3) ? "resize" : "move";
    const p = posFromEvent(e);
    drag.current = { i, mode, t0: p.t, m0: p.midi, orig: notes[i] };
    onSelect(i);
    onAudition?.(notes[i].midi);
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = posFromEvent(e);
    const next = notes.slice();
    if (d.mode === "move") {
      const midi = Math.max(21, Math.min(108, d.orig.midi + (p.midi - d.m0)));
      next[d.i] = { ...d.orig, start: Math.max(0, q(d.orig.start + (p.t - d.t0))), midi };
      if (midi !== notes[d.i].midi) onAudition?.(midi);
    } else {
      next[d.i] = { ...d.orig, duration: Math.max(snap ? step : 0.05, q(d.orig.duration + (p.t - d.t0))) };
    }
    onChange(next);
  };

  const onUp = () => {
    drag.current = null;
  };

  const onEmptyDown = (e: React.PointerEvent) => {
    if (drag.current) return;
    const p = posFromEvent(e);
    if (p.midi < view.lo || p.midi > view.hi) return;
    const start = snap ? Math.floor(p.t / step) * step : Math.round(p.t * 100) / 100;
    const note: RecordedNote = { midi: p.midi, start, duration: step * 2, velocity: 0.8 };
    const next = [...notes, note].sort((a, b) => a.start - b.start);
    onChange(next);
    onSelect(next.indexOf(note));
    onAudition?.(p.midi);
  };

  const rows = Array.from({ length: view.rows }, (_, r) => view.hi - r);
  const beats = Math.ceil(view.end / beat);

  return (
    <div
      ref={ref}
      className="relative w-full rounded-md bg-[#090C11] border border-white/[0.08] overflow-hidden select-none touch-none"
      style={{ height: Math.min(260, view.rows * ROW_H) }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      aria-label="Piano roll editor"
    >
      <div className="absolute inset-0 overflow-y-auto">
        <div className="relative" style={{ height: view.rows * ROW_H }}>
          {rows.map((m, r) => (
            <div
              key={m}
              className={`absolute left-0 right-0 border-b border-white/[0.04] ${isBlackKey(m) ? "bg-white/[0.02]" : ""}`}
              style={{ top: r * ROW_H, height: ROW_H }}
            >
              <span className="absolute left-1 text-[8px] leading-[14px] text-slate-500 font-mono">
                {m % 12 === 0 || r === 0 ? midiToName(m) : ""}
              </span>
            </div>
          ))}
          <div ref={gridRef} className="absolute top-0 bottom-0" style={{ left: LABEL_W, right: 0 }} onPointerDown={onEmptyDown} data-testid="roll-grid">
            {Array.from({ length: beats + 1 }, (_, b) => (
              <div
                key={b}
                className={`absolute top-0 bottom-0 ${b % 4 === 0 ? "bg-white/[0.12]" : "bg-white/[0.05]"}`}
                style={{ left: b * beat * pxPerSec, width: 1 }}
              />
            ))}
            {notes.map((n, i) => (
              <div
                key={i}
                role="button"
                aria-label={`Note ${midiToName(n.midi)} at ${n.start.toFixed(2)}s`}
                onPointerDown={onNoteDown(i)}
                className={`absolute rounded-sm cursor-grab ${selected === i ? "ring-2 ring-white" : ""}`}
                style={{
                  left: n.start * pxPerSec,
                  width: Math.max(6, n.duration * pxPerSec),
                  top: (view.hi - n.midi) * ROW_H + 1,
                  height: ROW_H - 2,
                  background: color,
                  opacity: 0.45 + n.velocity * 0.55,
                }}
              >
                <span className="absolute right-0 top-0 bottom-0 w-1.5 bg-black/30 rounded-r-sm cursor-ew-resize" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
