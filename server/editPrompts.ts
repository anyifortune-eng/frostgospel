export type EditKind = "extend" | "inpaint" | "stem" | "lyrics" | "cover";
export const EDIT_KINDS: EditKind[] = ["extend", "inpaint", "stem", "lyrics", "cover"];

/** Turns what the person typed into the instruction sent to the music model. */
export function buildEditPrompt(
  kind: EditKind,
  instruction: string,
  opts: { startTime?: string; endTime?: string; direction?: "extend" | "prepend" } = {}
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
  }
}
