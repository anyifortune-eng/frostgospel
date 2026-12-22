/**
 * Saves a song to the phone/computer.
 *
 * A plain <a download> link doesn't work everywhere: inside AI Studio's preview
 * it opens without the preview's sign-in cookie and saves AI Studio's
 * "cookie.html" page instead of the song. Fetching the file first (which keeps
 * the cookies) and then saving that file works in AI Studio, Chrome on Android
 * and on the live site.
 */
export interface DownloadableTrack {
  id: string;
  title: string;
  format: string;
  audioUrl: string;
}

function withParam(url: string, key: string, value: string): string {
  const u = new URL(url, window.location.href);
  u.searchParams.set(key, value);
  return u.origin === window.location.origin ? `${u.pathname}${u.search}` : u.toString();
}

export function safeFileName(title: string, ext: string): string {
  const base = title.replace(/[^a-z0-9 _-]+/gi, "").trim().replace(/\s+/g, " ").slice(0, 60) || "FrostGospel song";
  return `${base}.${ext}`;
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadTrackFile(track: DownloadableTrack): Promise<void> {
  const isLocal = track.audioUrl.startsWith("/api/");
  const url = isLocal ? withParam(track.audioUrl, "download", "1") : track.audioUrl;
  let res: Response;
  try {
    res = await fetch(url, isLocal ? { credentials: "same-origin" } : { mode: "cors" });
  } catch {
    res = await fetch(`/api/tracks/${encodeURIComponent(track.id)}/audio?download=1`, {
      credentials: "same-origin",
    });
  }
  if (!res.ok) {
    if (res.status === 401) throw new Error("Please sign in to download tracks.");
    if (res.status === 403) throw new Error("Downloads are paused by the admin right now.");
    if (res.status === 404) throw new Error("This song's file is missing. Try making it again.");
    throw new Error(`Download failed (${res.status}).`);
  }
  const type = (res.headers.get("content-type") || "").toLowerCase();
  if (type.includes("text/html")) {
    throw new Error("The server sent a web page instead of the song. Refresh the page and try again.");
  }
  const blob = await res.blob();
  const ext = track.format === "wav" || type.includes("wav") ? "wav" : "mp3";
  saveBlob(blob, safeFileName(track.title, ext));
}
