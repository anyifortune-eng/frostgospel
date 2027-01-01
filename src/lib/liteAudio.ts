// Smaller sound for playing and sharing. Songs are saved at full quality (256 kbit/s, about 2 MB a minute). Cloudinary can
// send the same song at 80 kbit/s AAC, about a third of the size. Downloads always stay full quality.
export type SoundMode = "auto" | "small" | "full";
const KEY = "fg_sound";

export const SMALL = "ac_aac,br_80k";

/** The smaller version of a song kept on Cloudinary. Any other address comes back unchanged. */
export function smallUrl(url: string): string {
  const m = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)((?:v\d+\/)?[^?#,]+)\.(?:mp3|wav)$/i.exec(url);
  return m ? `${m[1]}${SMALL}/${m[2]}.m4a` : url;
}

export function soundMode(): SoundMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "small" || v === "full" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function setSoundMode(mode: SoundMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // private window: the choice lasts until the page closes
  }
}

type Connection = { saveData?: boolean; type?: string; effectiveType?: string };
/** Auto: small on mobile data or a slow line, full on Wi-Fi. Browsers that do not say are treated as Wi-Fi. */
export function wantsSmall(mode: SoundMode, line: Connection | undefined): boolean {
  if (mode !== "auto") return mode === "small";
  return Boolean(line?.saveData || line?.type === "cellular" || /2g|3g/.test(line?.effectiveType || ""));
}

export function playUrl(url: string): string {
  const line = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { connection?: Connection }).connection;
  return wantsSmall(soundMode(), line) ? smallUrl(url) : url;
}

/** When a small version cannot be played, the full one is played instead. */
export function playFullOnError(audio: HTMLAudioElement, full: string): void {
  audio.onerror = () => {
    audio.onerror = null;
    if (!audio.src || audio.src === new URL(full, location.href).href) return;
    audio.src = full;
    void audio.play().catch(() => {});
  };
}
