// Free look-ups for the AI helper. Google's own search is not in the free Gemini plan (checked 31 Dec 2026), so:
// 1. Bible verses: bible-api.com, World English Bible (public domain).
// 2. Web: Tavily. Works with no key for light use; TAVILY_API_KEY (free, 1,000 searches a month, no card) gives more.
// 3. Wikipedia when Tavily says no.
// Only the search words leave the server, never who asked.
export interface Found {
  title: string;
  url: string;
  text: string;
}
export interface LookUp {
  from: "Bible" | "web" | "Wikipedia";
  results: Found[];
}
const AGENT = "FrostGospel/1.0 (https://frostgospel.com)";
const VERSE = /^\s*((?:[1-3]\s?)?[a-z]+(?:\s(?:of\s)?[a-z]+){0,2}\s\d{1,3}:\d{1,3}(?:\s?-\s?\d{1,3})?)\s*$/i;

const tidy = (t: unknown, max: number) => (typeof t === "string" ? t.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
export const verseOf = (q: string): string | null => q.replace(/\b(bible|verse|scripture|web|kjv|niv)\b/gi, "").match(VERSE)?.[1].replace(/\s+/g, " ") || null;

async function getJson(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const res = await fetch(url, { ...init, headers: { "User-Agent": AGENT, ...(init.headers || {}) }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} said ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

async function bible(ref: string): Promise<LookUp> {
  const v = await getJson(`https://bible-api.com/${encodeURIComponent(ref)}?translation=web`);
  const text = tidy(v.text, 1500);
  return { from: "Bible", results: text ? [{ title: `${tidy(v.reference, 80)} (World English Bible)`, url: `https://bible-api.com/${encodeURIComponent(ref)}?translation=web`, text }] : [] };
}
async function web(q: string): Promise<LookUp> {
  const key = process.env.TAVILY_API_KEY;
  const v = await getJson("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : { "X-Tavily-Access-Mode": "keyless" }) },
    body: JSON.stringify({ query: q, max_results: 5 }),
  });
  const list = Array.isArray(v.results) ? (v.results as Array<Record<string, unknown>>) : [];
  return { from: "web", results: list.filter((r) => /^https?:\/\//.test(String(r.url))).map((r) => ({ title: tidy(r.title, 120), url: String(r.url), text: tidy(r.content, 700) })) };
}
async function wikipedia(q: string): Promise<LookUp> {
  const v = await getJson(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", generator: "search", gsrsearch: q, gsrlimit: "4", prop: "extracts", exintro: "1", explaintext: "1", exlimit: "4" })}`);
  const pages = Object.values(((v.query as { pages?: Record<string, { index?: number; title?: string; extract?: string }> })?.pages || {})).sort((a, b) => (a.index || 0) - (b.index || 0));
  return { from: "Wikipedia", results: pages.filter((p) => p.title && p.extract).map((p) => ({ title: p.title!, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title!.replace(/ /g, "_"))}`, text: tidy(p.extract, 700) })) };
}

const kept = new Map<string, { at: number; found: LookUp }>();
/** Null when nothing could be reached. The same question within an hour is answered from memory. */
export async function lookUp(question: string): Promise<LookUp | null> {
  const q = question.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!q) return null;
  const old = kept.get(q.toLowerCase());
  if (old && Date.now() - old.at < 3_600_000) return old.found;
  const ref = verseOf(q);
  for (const way of [...(ref ? [() => bible(ref)] : []), () => web(q), () => wikipedia(q)]) {
    try {
      const found = await way();
      if (!found.results.length) continue;
      if (kept.size > 300) kept.clear();
      kept.set(q.toLowerCase(), { at: Date.now(), found });
      return found;
    } catch (err) {
      console.warn("Look-up:", err instanceof Error ? err.message : err);
    }
  }
  return null;
}
