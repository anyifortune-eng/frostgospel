import { Headphones, Heart, Loader2, MessageCircle, Play, RefreshCw, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { CreatorStats } from "../../server/stats";
import { readJsonResponse } from "../lib/safeJson";
import { CoverImage } from "./CoverImage";

type Measure = "plays" | "likes" | "comments" | "followers";
const MEASURES: Array<{ id: Measure; label: string; one: string; icon: typeof Play }> = [
  { id: "plays", label: "Plays", one: "play", icon: Play },
  { id: "likes", label: "Likes", one: "like", icon: Heart },
  { id: "comments", label: "Comments", one: "comment", icon: MessageCircle },
  { id: "followers", label: "Followers", one: "follower", icon: UserPlus },
];
const RANGES = [7, 28, 90];

const dayLabel = (day: string, long = false) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: long ? "long" : "short",
    ...(long ? { year: "numeric" } : {}),
  });
const count = (n: number, one: string) => `${n.toLocaleString("en")} ${n === 1 ? one : `${one}s`}`;

/** A round number at or above the highest bar, so the scale is easy to read. */
function niceTop(max: number): number {
  if (max <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 10].map((m) => m * size).find((v) => v >= max)!;
}

function DayChart({ data, measure, since }: { data: CreatorStats["daily"]; measure: (typeof MEASURES)[number]; since: string }) {
  // Comments always had a date. The rest was not recorded per day before `since`, which is not the same as zero.
  const unknown = (day: string, id: Measure, n: number) => day < since && id !== "comments" && n === 0;
  const [active, setActive] = useState<number | null>(null);
  const values = data.map((d) => d[measure.id]);
  const top = niceTop(Math.max(...values));
  const shown = active === null ? null : data[active];
  const middle = Math.floor((data.length - 1) / 2);
  return (
    <div>
      <p className="h-5 text-xs text-slate-300 tabular-nums" aria-live="polite">
        {shown ? (
          <>
            <b className="text-white">{unknown(shown.day, measure.id, shown[measure.id]) ? "Not recorded" : count(shown[measure.id], measure.one)}</b> on {dayLabel(shown.day, true)}
          </>
        ) : (
          <span className="text-slate-500">Tap a bar to see that day.</span>
        )}
      </p>
      <div className="flex gap-2 mt-2">
        <div className="flex flex-col justify-between h-36 text-[10px] text-slate-500 tabular-nums text-right w-7 -my-1.5" aria-hidden="true">
          <span>{top.toLocaleString("en")}</span>
          <span>{(top / 2).toLocaleString("en")}</span>
          <span>0</span>
        </div>
        <div className="relative flex-1 h-36" onPointerLeave={() => setActive(null)}>
          {[0, 50, 100].map((y) => (
            <div key={y} className={`absolute inset-x-0 border-t ${y === 100 ? "border-white/20" : "border-white/[0.06]"}`} style={{ top: `${y}%` }} />
          ))}
          <div className={`absolute inset-0 flex items-end ${data.length > 40 ? "gap-px" : "gap-[2px]"}`}>
            {data.map((d, i) => (
              <button
                key={d.day}
                type="button"
                aria-label={`${dayLabel(d.day, true)}: ${unknown(d.day, measure.id, d[measure.id]) ? "not recorded" : count(d[measure.id], measure.one)}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                className="flex-1 h-full flex items-end justify-center min-w-0 focus:outline-none"
              >
                <span
                  className={`block w-full max-w-6 rounded-t ${active === i ? "bg-white" : "bg-[#7DD3FC]"}`}
                  style={{ height: d[measure.id] === 0 ? 0 : `max(3px, ${(d[measure.id] / top) * 100}%)` }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-between pl-9 mt-1.5 text-[10px] text-slate-500" aria-hidden="true">
        <span>{dayLabel(data[0].day)}</span>
        <span>{dayLabel(data[middle].day)}</span>
        <span>{dayLabel(data[data.length - 1].day)}</span>
      </div>
      <details className="mt-3 text-xs text-slate-400">
        <summary className="cursor-pointer hover:text-white">Show as a table</summary>
        <div className="max-h-56 overflow-y-auto mt-2">
          <table className="w-full text-left tabular-nums">
            <thead className="text-slate-500">
              <tr>
                <th className="font-normal py-1">Day</th>
                {MEASURES.map((m) => (
                  <th key={m.id} className="font-normal py-1 text-right">{m.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.day} className="border-t border-white/[0.05]">
                  <td className="py-1">{dayLabel(d.day)}</td>
                  {MEASURES.map((m) => (
                    <td key={m.id} className="py-1 text-right text-slate-200">{unknown(d.day, m.id, d[m.id]) ? "–" : d[m.id]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** Community > My stats: the signed-in creator's own numbers. */
export function StatsPanel() {
  const [days, setDays] = useState(28);
  const [measure, setMeasure] = useState<Measure>("plays");
  const [stats, setStats] = useState<CreatorStats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/social/stats?days=${days}`);
      const data = await readJsonResponse<CreatorStats & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not load your stats.");
      setStats(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your stats.");
    } finally {
      setLoading(false);
    }
  }, [days]);
  useEffect(() => void load(), [load]);

  if (error) {
    return (
      <div role="alert" className="text-center py-12 border border-dashed border-white/[0.1] rounded-xl space-y-3">
        <p className="text-sm text-slate-300">{error}</p>
        <button type="button" onClick={() => void load()} className="px-3 py-1.5 rounded-md bg-[#E6ECF5] text-[#0A0D12] text-xs font-medium">
          Try again
        </button>
      </div>
    );
  }
  if (!stats) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 py-10 justify-center">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading your stats
      </div>
    );
  }
  if (stats.songs.length === 0) {
    return (
      <div className="text-center py-14 border border-dashed border-white/[0.1] rounded-xl">
        <Headphones className="w-6 h-6 text-slate-600 mx-auto mb-2" />
        <p className="text-sm text-slate-300">You have not shared a song yet.</p>
        <p className="text-xs text-slate-500 mt-1">
          Open a song in your Library and press Share to Community. Plays, likes and comments from other people will show here.
          {stats.totals.followers > 0 && ` You have ${count(stats.totals.followers, "follower")}.`}
        </p>
      </div>
    );
  }

  const current = MEASURES.find((m) => m.id === measure)!;
  const change = stats.previous ? stats.period[measure] - stats.previous[measure] : null;
  const historyNew = stats.from < stats.historySince;

  return (
    <div className="space-y-5" aria-busy={loading}>
      <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {[
          ["Plays", stats.totals.plays],
          ["Listeners", stats.totals.listeners],
          ["Likes", stats.totals.likes],
          ["Comments", stats.totals.comments],
          ["Followers", stats.totals.followers],
        ].map(([label, value], i) => (
          <div key={label} className={`rounded-xl bg-[#0C1016] border border-white/[0.07] px-3.5 py-3 ${i === 0 ? "max-sm:col-span-2" : ""}`}>
            <dt className="text-xs text-slate-400">{label}</dt>
            <dd className="text-2xl font-display font-semibold text-white mt-0.5">{Number(value).toLocaleString("en")}</dd>
          </div>
        ))}
      </dl>

      <section className="rounded-xl bg-[#0C1016] border border-white/[0.07] p-4" aria-label="Day by day">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div role="group" aria-label="What to show" className="flex flex-wrap gap-1">
            {MEASURES.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={measure === id}
                onClick={() => setMeasure(id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs ${
                  measure === id ? "bg-[#192230] text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <div role="group" aria-label="Period" className="flex gap-0.5 p-0.5 rounded-md bg-[#090C11] border border-white/[0.08]">
              {RANGES.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={days === n}
                  onClick={() => setDays(n)}
                  className={`px-2 py-1 rounded text-xs ${days === n ? "bg-[#192230] text-white" : "text-slate-400 hover:text-white"}`}
                >
                  {n} days
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void load()} aria-label="Refresh stats" className="p-1.5 rounded-md text-slate-400 hover:text-white">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
        <p className="text-sm text-white mb-3">
          {measure === "followers" ? "New: " : ""}
          {count(stats.period[measure], current.one)} in the last {stats.days} days
          {change !== null && (
            <span className="text-slate-400">
              {" "}
              ({change === 0 ? "same as" : `${Math.abs(change).toLocaleString("en")} ${change > 0 ? "more" : "fewer"} than`} the {stats.days} days before)
            </span>
          )}
        </p>
        <DayChart key={`${measure}-${stats.days}`} data={stats.daily} measure={current} since={stats.historySince} />
        {(historyNew || (measure === "plays" && stats.undatedPlays > 0)) && (
          <p className="text-[11px] text-slate-500 mt-3">
            {historyNew && `Day by day counting started on ${dayLabel(stats.historySince, true)}. `}
            {measure === "plays" && stats.undatedPlays > 0 && `${count(stats.undatedPlays, "earlier play")} are in your total only.`}
          </p>
        )}
      </section>

      <section aria-label="Your songs" className="space-y-2">
        <h2 className="text-sm font-semibold text-white">Your songs</h2>
        <ul className="rounded-xl bg-[#0C1016] border border-white/[0.07] divide-y divide-white/[0.06]">
          {stats.songs.map((s) => (
            <li key={s.id} className="flex items-center gap-3 p-3">
              <CoverImage src={s.coverUrl} alt="" className="h-11 w-11 rounded-md shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white truncate">{s.title}</p>
                <p className="text-[11px] text-slate-400">
                  {count(s.listeners, "listener")} · {count(s.likes, "like")} · {count(s.comments, "comment")}
                  {!s.isPublic && " · now private"}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-semibold text-white tabular-nums">{count(s.plays, "play")}</p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {s.periodPlays.toLocaleString("en")} in {stats.days} days
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {stats.recentComments.length > 0 && (
        <section aria-label="Latest comments" className="space-y-2">
          <h2 className="text-sm font-semibold text-white">Latest comments</h2>
          <ul className="space-y-2">
            {stats.recentComments.map((c) => (
              <li key={c.id} className="rounded-xl bg-[#0C1016] border border-white/[0.07] p-3">
                <p className="text-sm text-slate-200 break-words">{c.text}</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {c.name} on {c.title}, {dayLabel(c.at.slice(0, 10))}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-[11px] text-slate-500 leading-relaxed">
        How we count: a play is counted after 10 seconds of real listening, or half of a very short song. The same person counts
        again after 5 minutes. Your own plays, likes and replies are not counted.
      </p>
    </div>
  );
}
