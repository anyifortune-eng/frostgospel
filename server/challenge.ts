/** The Daily Song Challenge: one theme a day, the same for everyone (Lagos day). */
export interface Challenge {
  day: string;
  theme: string;
  brief: string;
  stylePrompt: string;
}

const THEMES: Array<Omit<Challenge, "day">> = [
  { theme: "Morning mercies", brief: "A song of thanks for a brand new day.", stylePrompt: "Uplifting gospel, bright piano, claps, choir, 96 BPM" },
  { theme: "Wait on the Lord", brief: "Patience and trust while the answer is on the way.", stylePrompt: "Slow worship ballad, felt piano, soft strings, 64 BPM" },
  { theme: "Praise break", brief: "A fast, joyful celebration people can dance to.", stylePrompt: "Afro-gospel praise, talking drum, bass, call-and-response, 112 BPM" },
  { theme: "Still waters", brief: "Peace in the middle of a storm.", stylePrompt: "Acoustic worship, fingerpicked guitar, airy pads, 72 BPM" },
  { theme: "Testimony", brief: "Tell what God did, in your own story.", stylePrompt: "Soulful gospel, Hammond organ, warm drums, 84 BPM" },
  { theme: "Family altar", brief: "A prayer song for the home.", stylePrompt: "Gentle neo-soul worship, Rhodes piano, soft vocals, 70 BPM" },
  { theme: "Open doors", brief: "Faith for a new season and new opportunities.", stylePrompt: "Modern gospel pop, synth pads, driving drums, 100 BPM" },
  { theme: "Hymn reborn", brief: "Make an old hymn sound brand new.", stylePrompt: "Cinematic hymn, strings, choir, big build, 76 BPM" },
  { theme: "Fire in my bones", brief: "Revival, zeal, a song that lights a room.", stylePrompt: "Powerful gospel rock, electric guitar, stacked choir, 118 BPM" },
  { theme: "Grace like rain", brief: "Mercy that comes when we did not earn it.", stylePrompt: "Atmospheric worship, reverb guitar, warm bass, 68 BPM" },
  { theme: "Songs for the children", brief: "Simple, happy and easy to sing along.", stylePrompt: "Playful gospel kids song, ukulele, handclaps, 104 BPM" },
  { theme: "Midnight prayer", brief: "A quiet song for the late hours.", stylePrompt: "Lo-fi worship, dusty keys, soft drums, 66 BPM" },
  { theme: "Victory is ours", brief: "A bold song of overcoming.", stylePrompt: "Triumphant gospel, brass, choir, marching drums, 108 BPM" },
  { theme: "Home at last", brief: "Longing for heaven and the end of the road.", stylePrompt: "Country gospel, steel guitar, warm vocals, 80 BPM" },
  { theme: "Naija praise", brief: "Highlife and Afrobeats joy for the Lord.", stylePrompt: "Highlife praise, bright horns, bouncy bass, 110 BPM" },
  { theme: "Broken and healed", brief: "A song for anyone who is hurting.", stylePrompt: "Tender piano ballad, cello, simple melody, 62 BPM" },
  { theme: "Thanksgiving", brief: "Count your blessings out loud.", stylePrompt: "Joyful gospel shuffle, piano, upright bass, 92 BPM" },
  { theme: "Light in the dark", brief: "Hope when things look bad.", stylePrompt: "Cinematic worship, rising synths, big drums, 86 BPM" },
  { theme: "Generations", brief: "A blessing song from parents to children.", stylePrompt: "Warm folk gospel, acoustic guitar, harmonies, 74 BPM" },
  { theme: "Walk by faith", brief: "Step forward when you cannot see the road.", stylePrompt: "Steady gospel groove, organ, bass, light choir, 90 BPM" },
  { theme: "Jubilee", brief: "Freedom, release and celebration.", stylePrompt: "Upbeat gospel funk, clavinet, horns, 114 BPM" },
  { theme: "Lamentation to praise", brief: "Start in sorrow, end in worship.", stylePrompt: "Dynamic worship build, piano to full band, 70 BPM" },
  { theme: "Shepherd's voice", brief: "A song of being led and cared for.", stylePrompt: "Pastoral acoustic, flute, guitar, gentle choir, 76 BPM" },
  { theme: "Marketplace worship", brief: "Faith at work, in business and in daily life.", stylePrompt: "Smooth gospel R&B, warm bass, soft drums, 88 BPM" },
  { theme: "Alleluia", brief: "One word, sung many ways.", stylePrompt: "Choral gospel, big choir, organ, 98 BPM" },
  { theme: "Faithful God", brief: "He has never failed, and He will not start now.", stylePrompt: "Anthemic worship, piano, strings, soaring chorus, 78 BPM" },
  { theme: "Sunday is coming", brief: "Hope that waits through the hard Friday.", stylePrompt: "Building gospel, quiet verses, explosive chorus, 82 BPM" },
  { theme: "Under His wings", brief: "Safety and covering.", stylePrompt: "Soft acoustic lullaby worship, guitar, hum vocals, 60 BPM" },
  { theme: "Nations sing", brief: "A song for every tribe and tongue.", stylePrompt: "World gospel, djembe, kora, choir, 102 BPM" },
  { theme: "New song", brief: "Anything new. Surprise us.", stylePrompt: "Your own style: pick sounds nobody expects, 90 BPM" },
];

/** Whole days since 1970 for a YYYY-MM-DD string. */
function dayNumber(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
}

export function lagosDayOf(now: Date = new Date()): string {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function challengeForDay(day: string): Challenge {
  const n = dayNumber(day);
  const t = THEMES[((n % THEMES.length) + THEMES.length) % THEMES.length];
  return { day, ...t };
}

export const CHALLENGE_THEME_COUNT = THEMES.length;
