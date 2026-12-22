/** Splits lyrics into slides for a projector: a few short lines at a time, never across two sections. */

export interface LyricSlide {
  /** "Verse 1", "Chorus". Empty when the lyrics have no headings. */
  section: string;
  lines: string[];
}

export const SLIDE_LINES = 4;

export function lyricSlides(lyrics: string, perSlide = SLIDE_LINES): LyricSlide[] {
  const slides: LyricSlide[] = [];
  let section = "";
  let group: string[] = [];
  const flush = () => {
    if (!group.length) return;
    // 5 lines become 3 + 2, not 4 + 1: a single line alone looks like a mistake on a big screen.
    const count = Math.ceil(group.length / perSlide);
    const size = Math.ceil(group.length / count);
    for (let i = 0; i < group.length; i += size) slides.push({ section, lines: group.slice(i, i + size) });
    group = [];
  };
  for (const raw of lyrics.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    const tag = /^\[(.+)\]$/.exec(line);
    if (tag) {
      flush();
      section = tag[1].split(/[:|,-]/)[0].trim();
    } else if (!line) {
      flush();
    } else {
      // Stage directions such as [soft piano] or (0:12) are not for the congregation.
      const clean = line.replace(/\[[^\]]*\]/g, "").replace(/\(?\b\d{1,2}:\d{2}(\.\d+)?\b\)?/g, "").trim();
      if (clean) group.push(clean);
    }
  }
  flush();
  return slides;
}
