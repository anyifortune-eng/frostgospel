// When a new version of the site is published, the old version's files are gone. A page that was already open then
// cannot load the parts it has not used yet ("Failed to fetch dynamically imported module"). The page keeps what the
// person was doing, opens again by itself with the new version, and goes on.
const KEY = "fg_updated";
const LAST = "fg_updated_at";

export interface Unfinished {
  composer: unknown;
  nav: string;
  /** The song that was being made, so it can start again. */
  song?: unknown;
  helper: boolean;
}

/** Saves the work and opens the page again. False when it just did that, so it can never go round and round. */
export function reopenWithNewVersion(work: Unfinished): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(LAST) || 0) < 60_000) return false;
    sessionStorage.setItem(LAST, String(Date.now()));
    sessionStorage.setItem(KEY, JSON.stringify(work));
    location.reload();
    return true;
  } catch {
    return false;
  }
}

export function takeUnfinished(): Unfinished | null {
  try {
    const work = JSON.parse(sessionStorage.getItem(KEY) || "null") as Unfinished | null;
    sessionStorage.removeItem(KEY);
    return work;
  } catch {
    return null;
  }
}

export const isMissingPart = (err: unknown) => /dynamically imported module|importing a module script|module script failed|preload CSS/i.test(err instanceof Error ? err.message : String(err));
