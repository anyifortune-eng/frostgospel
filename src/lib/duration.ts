export const FREE_MAX_DURATION_SEC = 240; // 4:00
export const PRO_MAX_DURATION_SEC = 600; // 10:00
export const MIN_DURATION_SEC = 15; // 0:15

export interface ParsedDuration {
  isAuto: boolean;
  totalSec: number;
  minutes: number;
  seconds: number;
  formatted: string;
}

export function formatMinutesSeconds(totalSec: number): string {
  const clamped = Math.max(0, Math.min(PRO_MAX_DURATION_SEC, Math.round(totalSec)));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function parseDurationTarget(raw?: string | null): ParsedDuration {
  const trimmed = (raw || "").trim().toLowerCase();
  if (!trimmed || trimmed === "auto") {
    return {
      isAuto: true,
      totalSec: 90,
      minutes: 1,
      seconds: 30,
      formatted: "Auto",
    };
  }

  let totalSec = 90;
  const colonMatch = trimmed.match(/^(\d{1,2})\s*:\s*(\d{1,2})$/);
  if (colonMatch) {
    const m = Math.max(0, parseInt(colonMatch[1], 10));
    const s = Math.max(0, Math.min(59, parseInt(colonMatch[2], 10)));
    totalSec = m * 60 + s;
  } else {
    const minMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/);
    const secMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/);
    if (minMatch || secMatch) {
      const m = minMatch ? parseFloat(minMatch[1]) : 0;
      const s = secMatch ? parseFloat(secMatch[1]) : 0;
      totalSec = Math.round(m * 60 + s);
    } else {
      const bare = Number(trimmed);
      if (Number.isFinite(bare) && bare > 0) {
        totalSec = Math.round(bare);
      }
    }
  }

  totalSec = Math.max(MIN_DURATION_SEC, Math.min(PRO_MAX_DURATION_SEC, totalSec));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;

  return {
    isAuto: false,
    totalSec,
    minutes,
    seconds,
    formatted: `${minutes}:${String(seconds).padStart(2, "0")}`,
  };
}
