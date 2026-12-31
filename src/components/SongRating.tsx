import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { Track } from "../types";

type Why = NonNullable<Track["ratingWhy"]>[number];
const REASONS: Array<[Why, string]> = [["voice", "Voice"], ["words", "Words"], ["beat", "Beat"], ["instruments", "Instruments"], ["length", "Length"], ["sound", "Sound quality"]];

/** Thumb up or down, then why. The next songs use it. */
export function SongRating({ track, onRate }: { track: Track; onRate: (track: Track, rating: 1 | -1 | 0, why: Why[]) => void }) {
  const why = track.ratingWhy || [];
  const thumb = (value: 1 | -1, label: string, Icon: typeof ThumbsUp) => (
    <button
      type="button"
      aria-pressed={track.rating === value}
      aria-label={label}
      onClick={() => onRate(track, track.rating === value ? 0 : value, track.rating === value ? [] : track.rating ? [] : why)}
      className={`grid h-10 w-10 place-items-center rounded-lg border ${track.rating === value ? "border-[#7DD3FC]/60 bg-[#7DD3FC]/15 text-[#7DD3FC]" : "border-white/[0.1] text-slate-300 hover:text-white"}`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
  return (
    <div className="space-y-2 border-t border-white/[0.06] pt-2">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-xs text-slate-300">{track.rating ? "Thank you. Your next songs will learn from this." : "How is this song?"}</p>
        {thumb(1, "Good song", ThumbsUp)}
        {thumb(-1, "Not good", ThumbsDown)}
      </div>
      {track.rating && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={track.rating === 1 ? "What was good?" : "What was wrong?"}>
          <span className="mr-1 text-xs text-slate-400">{track.rating === 1 ? "What was good?" : "What was wrong?"}</span>
          {REASONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={why.includes(id)}
              onClick={() => onRate(track, track.rating!, why.includes(id) ? why.filter((w) => w !== id) : [...why, id])}
              className={`rounded-full border px-2.5 py-1.5 text-xs ${why.includes(id) ? "border-[#7DD3FC]/60 bg-[#7DD3FC]/15 text-[#7DD3FC]" : "border-white/[0.12] text-slate-300 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
