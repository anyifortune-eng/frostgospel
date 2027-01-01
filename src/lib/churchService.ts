// The order of a church service: songs, Bible readings and your own words, shown one after another on the projector.
// It is kept on this device with all its words inside, so it still works in church without internet.
import { lyricSlides, type LyricSlide } from "./lyricSlides.ts";

export type PartKind = "song" | "reading" | "words";
export interface ServicePart {
  id: string;
  kind: PartKind;
  title: string;
  text: string;
}
export interface ChurchService {
  id: string;
  name: string;
  parts: ServicePart[];
}
export interface ServiceSlide extends LyricSlide {
  title: string;
}

const KEY = "fg_services";
const MAX_PARTS = 40;
export const newId = () => Math.random().toString(36).slice(2, 10);
export const emptyService = (name = "Sunday service"): ChurchService => ({ id: newId(), name, parts: [] });

export function readServices(raw: string | null): ChurchService[] {
  try {
    const list = JSON.parse(raw || "[]") as ChurchService[];
    if (!Array.isArray(list)) return [];
    return list
      .filter((s) => s && typeof s.id === "string" && Array.isArray(s.parts))
      .map((s) => ({
        id: s.id,
        name: String(s.name || "Service").slice(0, 80),
        parts: s.parts.filter((p) => p && typeof p.title === "string" && typeof p.text === "string").slice(0, MAX_PARTS),
      }));
  } catch {
    return [];
  }
}
export const loadServices = (): ChurchService[] => {
  try {
    return readServices(localStorage.getItem(KEY));
  } catch {
    return [];
  }
};
/** False when this device has no room or does not allow saving. */
export function saveServices(list: ChurchService[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function addPart(service: ChurchService, part: Omit<ServicePart, "id">): ChurchService {
  if (service.parts.length >= MAX_PARTS) return service;
  return { ...service, parts: [...service.parts, { ...part, id: newId() }] };
}
export function movePart(service: ChurchService, id: string, by: -1 | 1): ChurchService {
  const from = service.parts.findIndex((p) => p.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= service.parts.length) return service;
  const parts = [...service.parts];
  [parts[from], parts[to]] = [parts[to], parts[from]];
  return { ...service, parts };
}

/** Long sentences are broken into short lines, so people at the back can read them. */
export function shortLines(text: string, most = 40): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\n/)) {
    let line = "";
    for (const word of raw.trim().split(/\s+/).filter(Boolean)) {
      if (line && (line + " " + word).length > most) {
        out.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) out.push(line);
  }
  return out;
}

export function partSlides(part: Omit<ServicePart, "id">): ServiceSlide[] {
  const first: ServiceSlide = { title: part.title, section: "", lines: shortLines(part.title, 28) };
  const body =
    part.kind === "song"
      ? lyricSlides(part.text)
      : // Each verse or paragraph starts a new slide.
        lyricSlides(part.text.split(/\n\s*\n|\n/).map((p) => shortLines(p).join("\n")).join("\n\n"));
  return [first, ...body.map((s) => ({ ...s, title: part.title }))];
}

/** The plain order to send to the choir or the media team. */
export function orderText(service: ChurchService): string {
  const label = { song: "Song", reading: "Reading", words: "" };
  return [`*${service.name}*`, "", ...service.parts.map((p, i) => `${i + 1}. ${label[p.kind] ? `${label[p.kind]}: ` : ""}${p.title}`)].join("\n");
}

export type BibleName = "kjv" | "web";
/** Both Bibles are in the public domain. */
export async function fetchReading(ref: string, bible: BibleName): Promise<{ title: string; text: string }> {
  const res = await fetch(`https://bible-api.com/${encodeURIComponent(ref.trim())}?translation=${bible}`).catch(() => null);
  if (!res) throw new Error("No internet. Type the reading under My own words instead.");
  const data = (await res.json().catch(() => ({}))) as { reference?: string; verses?: Array<{ verse: number; text: string }> };
  if (!res.ok || !data.verses?.length) throw new Error(`"${ref.trim()}" was not found. Write it like John 3:16 or Psalm 23:1-6.`);
  return {
    title: String(data.reference || ref),
    text: data.verses.map((v) => `${v.verse} ${String(v.text).replace(/\s+/g, " ").trim()}`).join("\n"),
  };
}
