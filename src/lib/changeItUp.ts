/** "Change it up": new versions of a song by tapping choices, with no prompt to write. */

export const CHANGE_GROUPS = [
  {
    id: "style",
    label: "Style",
    max: 2,
    options: ["Praise break", "Slow worship", "Highlife", "Afrobeats", "Amapiano", "Choir anthem", "Reggae", "Soul", "Acoustic", "Orchestra"],
  },
  { id: "singer", label: "Who sings", max: 1, options: ["Man", "Woman", "Man and woman", "Choir", "Children's choir", "No singing"] },
  { id: "language", label: "Language", max: 1, options: ["English", "Pidgin", "Yoruba", "Igbo", "Hausa", "French", "Swahili"] },
  { id: "add", label: "Add", max: 3, options: ["Talking drum", "Organ", "Piano", "Saxophone", "Trumpets", "Guitar", "Strings", "Clapping"] },
  { id: "mood", label: "Mood", max: 1, options: ["Calm", "Joyful", "Powerful", "Tender", "Celebration"] },
  { id: "speed", label: "Speed", max: 1, options: ["Slower", "Faster"] },
] as const;

export type ChangeGroupId = (typeof CHANGE_GROUPS)[number]["id"];
export type ChangeChoices = Partial<Record<ChangeGroupId, string[]>>;

/** Adds or removes a choice. A full group drops its oldest choice. */
export function toggleChoice(choices: ChangeChoices, group: ChangeGroupId, option: string): ChangeChoices {
  const max = CHANGE_GROUPS.find((g) => g.id === group)!.max;
  const now = choices[group] ?? [];
  const next = now.includes(option) ? now.filter((o) => o !== option) : [...now, option].slice(-max);
  return { ...choices, [group]: next };
}

const LANGUAGE_NAME: Record<string, string> = { Pidgin: "Nigerian Pidgin English" };

/** The words sent to the music model. Empty when nothing is chosen. */
export function describeChanges(choices: ChangeChoices, about = ""): string {
  const pick = (id: ChangeGroupId) => (choices[id] ?? []).filter((o) => CHANGE_GROUPS.some((g) => g.id === id && (g.options as readonly string[]).includes(o)));
  const parts: string[] = [];
  const style = pick("style");
  if (style.length) parts.push(`Style: ${style.join(" mixed with ").toLowerCase()} gospel.`);
  const singer = pick("singer")[0];
  if (singer === "No singing") parts.push("Make it fully instrumental, with no singing.");
  else if (singer) parts.push(`Vocals: sung by ${{ Man: "a man", Woman: "a woman", "Man and woman": "a man and a woman as a duet", Choir: "a full gospel choir", "Children's choir": "a children's choir" }[singer]}.`);
  const language = pick("language")[0];
  if (language && singer !== "No singing") parts.push(`Language: sing it in ${LANGUAGE_NAME[language] ?? language}, translated naturally so it keeps its meaning and fits the melody.`);
  const add = pick("add");
  if (add.length) parts.push(`Add these instruments and let them be heard clearly: ${add.join(", ").toLowerCase()}.`);
  const mood = pick("mood")[0];
  if (mood) parts.push(`Mood: ${mood.toLowerCase()}.`);
  const speed = pick("speed")[0];
  if (speed) parts.push(speed === "Slower" ? "Tempo: clearly slower than before." : "Tempo: clearly faster than before.");
  const topic = about.trim().replace(/\s+/g, " ").slice(0, 200);
  if (topic) parts.push(`Lyrics: rewrite the words so the song is about: ${topic}.`);
  return parts.join(" ");
}
