/** Works out a creator's own numbers from what was really recorded. Nothing here is estimated or made up. */

/** Plays per day are recorded from this day on. Older plays are only known as a total. */
export const HISTORY_SINCE = "2026-12-22";
const KEEP_DAYS = 400;
export const STAT_RANGES = [7, 28, 90] as const;

export function parseDays(value: unknown): number {
  const n = Number(value);
  return (STAT_RANGES as readonly number[]).includes(n) ? n : 28;
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function bumpDay(days: Record<string, number> | undefined, today: string): Record<string, number> {
  const oldest = addDays(today, -KEEP_DAYS);
  const kept = Object.fromEntries(Object.entries(days || {}).filter(([d]) => d >= oldest));
  return { ...kept, [today]: (kept[today] || 0) + 1 };
}

const lagosDay = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);

interface SongInput {
  track: { id: string; title: string; coverUrl: string; isPublic?: boolean };
  social: {
    plays: number;
    likes: string[];
    comments: Array<{ id: string; pid: string; name: string; text: string; at: string }>;
    playDays?: Record<string, number>;
    listeners?: string[];
    likeDays?: Record<string, string>;
  };
}

export interface DayStats {
  day: string;
  plays: number;
  likes: number;
  comments: number;
  followers: number;
}
type Counts = Omit<DayStats, "day">;

const sum = (rows: DayStats[]): Counts =>
  rows.reduce(
    (t, r) => ({
      plays: t.plays + r.plays,
      likes: t.likes + r.likes,
      comments: t.comments + r.comments,
      followers: t.followers + r.followers,
    }),
    { plays: 0, likes: 0, comments: 0, followers: 0 }
  );

export function buildStats(input: {
  pid: string;
  days: number;
  today: string;
  profile: { followers: string[]; followDays?: Record<string, string> };
  songs: SongInput[];
}) {
  const { pid, days, today, profile, songs } = input;
  const from = addDays(today, 1 - days);
  const previousFrom = addDays(from, -days);

  // Two periods: this one, and the one before it for the comparison.
  const rows = new Map<string, DayStats>();
  for (let i = 0; i < days * 2; i++) {
    const day = addDays(previousFrom, i);
    rows.set(day, { day, plays: 0, likes: 0, comments: 0, followers: 0 });
  }
  const add = (day: string | undefined, what: keyof Counts, n = 1) => {
    const row = day && rows.get(day);
    if (row) row[what] += n;
  };

  const everyone = new Set<string>();
  const totals = { plays: 0, listeners: 0, likes: 0, comments: 0, followers: profile.followers.length };
  let datedPlays = 0;
  const recentComments: Array<{ id: string; pid: string; name: string; text: string; at: string; trackId: string; title: string }> = [];

  const songRows = songs.map(({ track, social }) => {
    // The artist's own likes and replies are not an audience.
    const likes = social.likes.filter((p) => p !== pid);
    const comments = social.comments.filter((c) => c.pid !== pid);
    let periodPlays = 0;
    for (const [day, n] of Object.entries(social.playDays || {})) {
      add(day, "plays", n);
      datedPlays += n;
      if (day >= from && day <= today) periodPlays += n;
    }
    for (const p of likes) add(social.likeDays?.[p], "likes");
    for (const c of comments) {
      add(lagosDay(c.at), "comments");
      recentComments.push({ ...c, trackId: track.id, title: track.title });
    }
    (social.listeners || []).forEach((l) => everyone.add(l));
    totals.plays += social.plays;
    totals.likes += likes.length;
    totals.comments += comments.length;
    return {
      id: track.id,
      title: track.title,
      coverUrl: track.coverUrl,
      isPublic: track.isPublic === true,
      plays: social.plays,
      periodPlays,
      listeners: (social.listeners || []).length,
      likes: likes.length,
      comments: comments.length,
    };
  });
  totals.listeners = everyone.size;
  for (const p of profile.followers) add(profile.followDays?.[p], "followers");

  const all = [...rows.values()];
  const daily = all.filter((r) => r.day >= from);
  return {
    days,
    from,
    to: today,
    historySince: HISTORY_SINCE,
    totals,
    period: sum(daily),
    /** Null until there is a full earlier period to compare with. */
    previous: previousFrom >= HISTORY_SINCE ? sum(all.filter((r) => r.day < from)) : null,
    daily,
    /** Plays from before the daily history began. */
    undatedPlays: Math.max(0, totals.plays - datedPlays),
    songs: songRows.sort((a, b) => b.periodPlays - a.periodPlays || b.plays - a.plays || b.likes - a.likes),
    recentComments: recentComments.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8),
  };
}
export type CreatorStats = ReturnType<typeof buildStats>;
