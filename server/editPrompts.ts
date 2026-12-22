export type EditKind = "extend" | "inpaint" | "stem" | "lyrics" | "cover" | "remaster" | "change";
export const EDIT_KINDS: EditKind[] = ["extend", "inpaint", "stem", "lyrics", "cover", "remaster", "change"];

const TITLE_ENDING: Record<EditKind, string> = {
  extend: "Extended",
  inpaint: "Edited",
  stem: "Remix",
  lyrics: "New Lyrics",
  cover: "Cover",
  remaster: "Remaster",
  change: "New Version",
};

/** "My Song (Cover)" remastered becomes "My Song (Remaster)", not "My Song (Cover) (Remaster)". */
export function editedTitle(title: string, kind: EditKind): string {
  const base = title.replace(new RegExp(`\\s*\\((${Object.values(TITLE_ENDING).join("|")})\\)$`, "i"), "");
  return `${base} (${TITLE_ENDING[kind]})`;
}

/** How far a remaster may move away from the original. */
function remasterText(different: number): string {
  if (different <= 15) {
    return (
      "Change nothing musical: keep the same melody, lyrics, singer, instruments, arrangement, tempo and key. " +
      "Only make the sound cleaner, fuller and better balanced."
    );
  }
  if (different <= 45) {
    return (
      "Keep the same melody, lyrics, singer, tempo, key and structure. " +
      "Use richer, more natural versions of the same instruments and a more expressive vocal performance."
    );
  }
  if (different <= 75) {
    return (
      "Keep the same melody, lyrics, key and structure, and stay in the same genre. " +
      "Refresh the arrangement with new instrument parts, new backing vocals and stronger dynamics."
    );
  }
  return (
    "Keep the lyrics and the main chorus melody so the song is still recognisable, and stay in the same genre. " +
    "Everything else may be new: arrangement, instruments, groove and vocal delivery."
  );
}

/** Turns what the person typed into the instruction sent to the music model. */
export function buildEditPrompt(
  kind: EditKind,
  instruction: string,
  opts: { startTime?: string; endTime?: string; direction?: "extend" | "prepend"; different?: number } = {}
): { prompt: string; summary: string } {
  switch (kind) {
    case "extend":
      return opts.direction === "prepend"
        ? { prompt: `Prepend a new opening section before the start of the song: ${instruction}`, summary: "Prepended intro" }
        : { prompt: `Extend the song seamlessly from the end: ${instruction}`, summary: "Extended song" };
    case "inpaint": {
      const range = opts.startTime && opts.endTime ? `Between ${opts.startTime} and ${opts.endTime}, ` : "";
      return {
        prompt: `${range}${instruction}`,
        summary: opts.startTime && opts.endTime ? `Replaced ${opts.startTime}–${opts.endTime}` : "Section replaced",
      };
    }
    case "stem":
      return { prompt: instruction, summary: "Stem edit" };
    case "lyrics":
      return {
        prompt: `Update the vocals and lyrics while preserving the musical arrangement: ${instruction}`,
        summary: "Lyric edit",
      };
    case "cover":
      return {
        prompt:
          `Re-record this exact song as a cover in a new style. Keep the same melody, chord progression, ` +
          `song structure and lyrics, but change the arrangement, instruments and vocal delivery to: ${instruction}`,
        summary: `Cover: ${instruction.slice(0, 60)}`,
      };
    case "change":
      return {
        prompt:
          "Make a new version of this same song. Change only what is listed here, and make each change easy to hear. " +
          `Keep the main melody, the chords, the song structure and everything else that is not listed. ${instruction}`,
        summary: `Changed: ${instruction.slice(0, 60)}`,
      };
    case "remaster": {
      const different = opts.different ?? 20;
      return {
        prompt:
          "Make a new, higher quality recording of this exact song, from the first bar to the last, at the same length. " +
          `${remasterText(different)}${instruction ? ` Also: ${instruction}` : ""}`,
        summary: `Remaster (${different}% different)`,
      };
    }
  }
}
