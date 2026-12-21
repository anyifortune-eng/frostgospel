import type { ExploreTemplate } from "../types";

/** One-line style starters shown as quick chips in the Create panel. */
export const STYLE_PRESETS: string[] = [
  "Modern gospel, Hammond B3 organ, stacked choir, warm drums, 82 BPM",
  "Afro-gospel, talking drum, shekere, bright guitar, call-and-response vocals, 100 BPM",
  "Neo-soul worship, Rhodes piano, deep bass, soft brushed drums, 72 BPM",
  "Cinematic orchestral worship, strings, French horns, big timpani, rising choir, 68 BPM",
  "Arctic acoustic, fingerpicked guitar, soft piano, airy vocals, 78 BPM",
  "Analog synthwave worship, warm pads, gated drums, shimmering arpeggios, 108 BPM",
  "Highlife praise, bright horns, bouncy bass, lively percussion, 112 BPM",
  "Lo-fi prayer beats, dusty keys, vinyl crackle, mellow bass, 70 BPM",
];

/** Song structure tags the user can drop into lyrics. */
export const STRUCTURE_METATAGS: string[] = [
  "[Intro]",
  "[Verse]",
  "[Verse 1]",
  "[Verse 2]",
  "[Pre-Chorus]",
  "[Chorus]",
  "[Bridge]",
  "[Hook]",
  "[Instrumental]",
  "[Guitar Solo]",
  "[Drum Break]",
  "[Breakdown]",
  "[Outro]",
  "[End]",
];

/** Vocal and delivery tags the user can drop into lyrics. */
export const DELIVERY_METATAGS: string[] = [
  "[Whisper]",
  "[Soft vocal]",
  "[Belted vocal]",
  "[Spoken word]",
  "[Choir]",
  "[Call and response]",
  "[Harmonies]",
  "[Ad-libs]",
  "[Female vocal]",
  "[Male vocal]",
  "[Crescendo]",
  "[Fade out]",
];

const IMG = "/src/assets/images/";

/** Ready-made songs people can load into the composer from Explore. */
export const EXPLORE_TEMPLATES: ExploreTemplate[] = [
  {
    id: "frost-gospel-rise",
    title: "Frost Gospel Rise",
    genre: "Gospel",
    mood: "Uplifting",
    bpm: 82,
    coverUrl: `${IMG}cover_frost_gospel_1797812988640.jpg`,
    stylePrompt: STYLE_PRESETS[0],
    excludeStyles: "autotune, trap hi-hats",
    vocalGender: "choir",
    instrumental: false,
    description: "A warm, rising gospel anthem with a full choir and organ.",
    lyrics: `[Verse 1]
Morning breaks over the mountain
Mercy new like falling snow
Every burden that I carried
You have lifted, now I know

[Chorus]
I will rise, I will rise
On the wings of Your praise
Every chain is breaking
Hallelujah, all my days

[Bridge]
[Choir]
You are faithful, You are faithful
Through the night and through the storm

[Chorus]
I will rise, I will rise
On the wings of Your praise`,
  },
  {
    id: "midnight-neosoul",
    title: "Midnight Prayer",
    genre: "Neo-Soul",
    mood: "Intimate",
    bpm: 72,
    coverUrl: `${IMG}cover_midnight_neosoul_1797812989572.jpg`,
    stylePrompt: STYLE_PRESETS[2],
    excludeStyles: "EDM, distorted guitar",
    vocalGender: "female",
    instrumental: false,
    description: "A late-night neo-soul prayer, smooth and close to the ear.",
    lyrics: `[Verse]
The house is quiet, the city sleeps
I bring You everything I keep
No fancy words, just open hands
You hear me when no one understands

[Chorus]
[Soft vocal]
Here I am, here I am
Resting in Your plan
Hold me till the morning comes
Here I am`,
  },
  {
    id: "cinematic-glory",
    title: "Cinematic Glory",
    genre: "Orchestral",
    mood: "Epic",
    bpm: 68,
    coverUrl: `${IMG}cover_cinematic_orchestra_1797812990007.jpg`,
    stylePrompt: STYLE_PRESETS[3],
    excludeStyles: "drum machine",
    vocalGender: "choir",
    instrumental: true,
    description: "A sweeping instrumental for scenes, intros and sermons.",
    lyrics: "[Instrumental]",
  },
  {
    id: "analog-worship",
    title: "Neon Altar",
    genre: "Synthwave",
    mood: "Dreamy",
    bpm: 108,
    coverUrl: `${IMG}cover_analog_synthwave_1797812990538.jpg`,
    stylePrompt: STYLE_PRESETS[5],
    excludeStyles: "acoustic guitar",
    vocalGender: "auto",
    instrumental: false,
    description: "Retro-future worship with glowing pads and a driving beat.",
    lyrics: `[Verse]
Lights come on across the sky
Every star is Yours, my eyes
Wide awake to see Your name

[Chorus]
Shine on me, shine on me
Neon glory, set me free`,
  },
  {
    id: "arctic-acoustic",
    title: "Still Waters",
    genre: "Acoustic",
    mood: "Calm",
    bpm: 78,
    coverUrl: `${IMG}cover_arctic_acoustic_1797812991948.jpg`,
    stylePrompt: STYLE_PRESETS[4],
    excludeStyles: "drums, synths",
    vocalGender: "male",
    instrumental: false,
    description: "Gentle fingerpicked guitar and a quiet, honest vocal.",
    lyrics: `[Verse]
You lead me by the still waters
You restore what I had lost
Every fear that came against me
You have covered at the cost

[Chorus]
I shall not want, I shall not fear
My Shepherd walks with me here`,
  },
];
