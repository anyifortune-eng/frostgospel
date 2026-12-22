import { useCallback, useEffect, useRef, useState } from "react";
import { ChoirPlayer, type PartId } from "../lib/choirWindows";

interface Pane {
  id: PartId;
  name: string;
  height: number; // share of the tallest window
  glass: [string, string, string];
}

const PANES: Pane[] = [
  { id: "keys", name: "Organ", height: 74, glass: ["#2FA579", "#7BE0B2", "#146B52"] },
  { id: "bass", name: "Bass", height: 87, glass: ["#3E6BEF", "#8FB4FF", "#2442A8"] },
  { id: "tenor", name: "Tenor", height: 100, glass: ["#E8A02E", "#FFD67A", "#B5641A"] },
  { id: "alto", name: "Alto", height: 100, glass: ["#D2445C", "#FF97A0", "#8E2145"] },
  { id: "soprano", name: "Soprano", height: 87, glass: ["#8D63E0", "#CDB2FF", "#5A379F"] },
  { id: "drums", name: "Drums", height: 74, glass: ["#DE6A34", "#FFB27A", "#943A1C"] },
];

const ARCH = "M3 300V92C3 52 26 22 50 3C74 22 97 52 97 92V300Z";
// Pieces of glass inside one window: [points, which of the three shades]
const PIECES: [string, number][] = [
  ["0,0 100,0 100,78 50,52 0,78", 1],
  ["50,52 82,69 72,108 50,122 28,108 18,69", 0],
  ["0,78 18,69 28,108 0,140", 2],
  ["100,78 82,69 72,108 100,140", 2],
  ["28,108 50,122 50,176 0,176 0,140", 1],
  ["72,108 50,122 50,176 100,176 100,140", 0],
  ["0,176 50,176 50,238 26,206 0,238", 0],
  ["100,176 50,176 50,238 74,206 100,238", 1],
  ["26,206 50,238 26,270 0,238", 2],
  ["74,206 100,238 74,270 50,238", 2],
  ["0,238 26,270 50,238 50,300 0,300", 1],
  ["100,238 74,270 50,238 50,300 100,300", 0],
];

export function ChoirWindows({ silence }: { silence: boolean }) {
  const player = useRef<ChoirPlayer | null>(null);
  const cells = useRef<Partial<Record<PartId, HTMLButtonElement | null>>>({});
  const [singing, setSinging] = useState<PartId[]>([]);
  const [failed, setFailed] = useState(false);

  const stop = useCallback(() => {
    player.current?.close();
    player.current = null;
    setSinging([]);
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      player.current?.close();
      player.current = null;
    };
  }, [stop]);

  // Another preview on the page has started
  useEffect(() => {
    if (silence) stop();
  }, [silence, stop]);

  // The glass brightens with the real sound of each part
  useEffect(() => {
    if (singing.length === 0) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) return;
    let raf = 0;
    const draw = () => {
      for (const id of singing) {
        cells.current[id]?.style.setProperty("--sing", (player.current?.level(id) ?? 0).toFixed(3));
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [singing]);

  const change = (ids: PartId[], on: boolean) => {
    try {
      setFailed(false);
      const p = (player.current ??= new ChoirPlayer());
      for (const id of ids) {
        p.set(id, on).catch((err) => {
          console.warn("Choir window playback failed:", err);
          setFailed(true);
        });
      }
      setSinging((prev) => (on ? [...new Set([...prev, ...ids])] : prev.filter((x) => !ids.includes(x))));
    } catch {
      setFailed(true);
    }
  };

  const all = singing.length === PANES.length;
  const status = failed
    ? "This browser can't play the sound. Try Chrome."
    : singing.length === 0
      ? "Tap a window to hear it sing."
      : all
        ? "That is the whole choir."
        : singing.length === 1
          ? "Now tap another one."
          : `${singing.length} parts singing together.`;

  return (
    <div>
      <div className="fg-windows" role="group" aria-label="Build a choir: turn each part on or off">
        {PANES.map((w) => {
          const on = singing.includes(w.id);
          return (
            <button
              key={w.id}
              type="button"
              ref={(el) => {
                cells.current[w.id] = el;
              }}
              aria-pressed={on}
              onClick={() => change([w.id], !on)}
              className="fg-window"
              style={{ "--h": w.height, "--glow": w.glass[0] } as React.CSSProperties}
            >
              <span className="fg-window-frame">
                <svg viewBox="0 0 100 300" preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <clipPath id={`arch-${w.id}`}>
                      <path d={ARCH} />
                    </clipPath>
                  </defs>
                  <g clipPath={`url(#arch-${w.id})`}>
                    <rect width="100" height="300" fill="#1B2A4E" />
                    <g className="fg-frost">
                      {PIECES.map(([pts, shade], i) => (
                        <polygon key={i} points={pts} fill={["#B9CDEB", "#DCE8F8", "#8FA9D2"][shade]} />
                      ))}
                    </g>
                    <g className="fg-lit">
                      {PIECES.map(([pts, shade], i) => (
                        <polygon key={i} points={pts} fill={w.glass[shade]} />
                      ))}
                    </g>
                    {PIECES.map(([pts], i) => (
                      <polygon key={i} points={pts} fill="none" stroke="#0C1530" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                    ))}
                  </g>
                  <path d={ARCH} fill="none" stroke="#6F86B8" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                </svg>
              </span>
              <span className="fg-floor" aria-hidden="true" />
              <span className="fg-window-name">{w.name}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-[15px] text-[#B9C7E4]" aria-live="polite">
          {status}
        </p>
        <div className="flex gap-2">
          {!all && (
            <button type="button" className="fg-btn-quiet" onClick={() => change(PANES.map((p) => p.id), true)}>
              Sing together
            </button>
          )}
          {singing.length > 0 && (
            <button type="button" className="fg-btn-quiet" onClick={stop}>
              Stop
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
