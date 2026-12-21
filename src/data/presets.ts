import type { ExploreTemplate } from "../types";

export const STRUCTURE_METATAGS = [
  "[Intro]",
  "[Verse 1]",
  "[Pre-Chorus]",
  "[Chorus]",
  "[Verse 2]",
  "[Bridge]",
  "[Guitar Solo]",
  "[Organ Solo]",
  "[Instrumental Break]",
  "[Drop]",
  "[Outro]",
  "[End]",
];

export const DELIVERY_METATAGS = [
  "[stacked gospel harmonies]",
  "[raspy lead vocal]",
  "[soaring falsetto]",
  "[whispered verse]",
  "[spoken word]",
  "[call and response]",
  "[anthemic chorus | wide stereo]",
  "[stripped acoustic breakdown]",
];

export const STYLE_PRESETS = [
  "Atmospheric modern gospel, soaring choir harmonies, Hammond B3 organ, warm Rhodes, deep sub bass, crisp live snare, 82 BPM",
  "Late-night neo-soul, dusty Rhodes electric piano, brushed drums, muted trumpet, intimate smooth vocals, 90 BPM",
  "Indie pop anthem, shimmering acoustic guitar strums, driving synth bass, punchy kick, bright stacked vocal hooks, 118 BPM",
  "Cinematic orchestral score, swelling cellos, distant Nordic choir, subtle felt piano, thunderous timpani, wide hall reverb",
  "Nocturnal analog synthwave, arpeggiated Moog bass, gated reverb snare, airy pad textures, melancholic lead, 112 BPM",
  "Afro-fusion groove, syncopated log drums, clean electric guitar plucks, warm horn stabs, uplifting percussion, 108 BPM",
  "Nordic acoustic folk, fingerpicked steel guitar, soft cello drone, fragile airy vocals, close-mic room tone, 76 BPM",
  "Lo-fi chill beats, vinyl crackle, jazzy guitar chords, relaxed boom-bap drums, warm upright bass, 84 BPM",
];

export const EXPLORE_TEMPLATES: ExploreTemplate[] = [
  {
    id: "tpl-frost-cathedral",
    title: "Cathedral of Frost",
    genre: "Frost Gospel",
    mood: "Transcendent",
    bpm: 82,
    coverUrl: "/src/assets/images/cover_frost_gospel_1797812988640.jpg",
    stylePrompt:
      "Atmospheric modern gospel, cathedral reverb, soaring lead vocal, stacked choir harmonies, Hammond B3 organ swells, warm upright piano, steady live drums, 82 BPM",
    excludeStyles: "autotune, distorted guitar, hyperpop",
    vocalGender: "choir",
    instrumental: false,
    description:
      "Expansive modern gospel ballad moving from quiet frosted piano into a full cathedral choir climax.",
    lyrics: `[Intro | soft felt piano and distant hum]
Mmm, yeah

[Verse 1 | intimate lead vocal]
Cold glass windows hold the morning grey
Every heavy shadow slowly slips away
Through the quiet stillness, I can hear Your name
Warming up the embers in a steady flame

[Pre-Chorus | organ swells gently]
Let the winter break apart
Steady pulse inside my heart

[Chorus | soaring stacked gospel harmonies | full live drums]
Raise the roof until the rafters sing
Grace is pouring like the early spring
Every broken note made crystal clear
Frost dissolves whenever love is near

[Verse 2 | warm groove enters]
Footsteps echo down the granite hall
Turning every stumble into standing tall
Hands are lifted through the silver air
Every voice becomes a living prayer

[Bridge | call and response | handclaps]
Oh, the morning light is breaking
(Breaking through the dark)
Every silent soul is waking
(Rising like a spark)

[Chorus | anthemic full choir | key change up]
Raise the roof until the rafters sing
Grace is pouring like the early spring
Every broken note made crystal clear
Frost dissolves whenever love is near

[Outro | whispered harmony and warm organ fade]
Yeah, love is near
[End]`,
  },
  {
    id: "tpl-silver-rhodes",
    title: "Silver After Hours",
    genre: "Neo-Soul",
    mood: "Intimate",
    bpm: 88,
    coverUrl: "/src/assets/images/cover_midnight_neosoul_1797812989572.jpg",
    stylePrompt:
      "Warm late-night neo-soul, vintage Rhodes electric piano, mellow tenor saxophone fills, pocket drum groove, round fretless bass, silky close-mic vocals, 88 BPM",
    excludeStyles: "harsh synths, fast trap hi-hats, heavy metal",
    vocalGender: "female",
    instrumental: false,
    description:
      "Velvet midnight groove anchored by electric piano chords and responsive horn phrasing.",
    lyrics: `[Intro | Rhodes chords and subtle rimshot]

[Verse 1 | relaxed close-mic vocal]
Streetlights paint the floorboards pale and blue
Needle hits the groove at half past two
Say the word and time begins to slow
Everything we need, we already know

[Chorus | layered smooth harmonies]
Stay right here beneath the silver glow
Let the quiet brass begin to blow
No rush to chase the morning sun away
I just want to linger where we stay

[Verse 2 | bass walks forward]
Coffee cooling by the window frame
Every soft refrain still sounds the same
Shadows stretch across the cedar floor
Always finding room for one song more

[Instrumental Break | mellow tenor saxophone solo]

[Chorus | stacked soulful harmonies]
Stay right here beneath the silver glow
Let the quiet brass begin to blow
No rush to chase the morning sun away
I just want to linger where we stay

[Outro | Rhodes vamp fading softly]
[End]`,
  },
  {
    id: "tpl-skylight-elegy",
    title: "Skylight Elegy",
    genre: "Orchestral",
    mood: "Cinematic",
    bpm: 72,
    coverUrl: "/src/assets/images/cover_cinematic_orchestra_1797812990007.jpg",
    stylePrompt:
      "Modern cinematic orchestral score, solo resonant cello melody, sweeping string ensemble, subtle French horn swells, airy concert hall acoustics, felt piano ostinato, 72 BPM",
    excludeStyles: "drums, vocals, electronic beats, guitar",
    vocalGender: "auto",
    instrumental: true,
    description:
      "Wordless dramatic orchestral piece suited for film openings, documentary cues, or reflective moments.",
    lyrics: `[Intro | delicate felt piano ostinato in minor key]
[Section A | solo cello enters with long mournful line]
[Section B | warm string section swells underneath]
[Climax | full orchestra and distant French horns soaring]
[Outro | strings thin back to single cello and room echo]
[End]`,
  },
  {
    id: "tpl-signal-monitor",
    title: "Signal at 3AM",
    genre: "Synthwave",
    mood: "Nocturnal",
    bpm: 112,
    coverUrl: "/src/assets/images/cover_analog_synthwave_1797812990538.jpg",
    stylePrompt:
      "Crisp analog synthwave, driving modular arpeggio, warm sawtooth bassline, tight gated snare, crystalline glassy pads, restrained moody male vocal, 112 BPM",
    excludeStyles: "acoustic guitar, country twang, choir",
    vocalGender: "male",
    instrumental: false,
    description:
      "Hypnotic late-night electronic drive built on modular synth pulses and atmospheric reverb.",
    lyrics: `[Intro | pulsing modular bass and soft white noise sweep]

[Verse 1 | restrained cool vocal]
Dashboard gauges blinking white and cold
Empty highway stories left untold
Static whispers through the radio
Tracing lines across the midnight snow

[Pre-Chorus | filter opens slowly]
Hold the frequency until it locks
Counting down the silence on the clock

[Chorus | wide stereo synth chords | driving kick]
We are signals crossing in the dark
Every pulse ignites a quiet spark
Keep the wire open through the night
Watch the phosphor flicker into light

[Instrumental Break | glassy analog synth lead solo]

[Chorus | anthemic synth drop]
We are signals crossing in the dark
Every pulse ignites a quiet spark
Keep the wire open through the night
Watch the phosphor flicker into light

[Outro | arpeggio slows and fades]
[End]`,
  },
  {
    id: "tpl-pine-window",
    title: "Blue Hour Timber",
    genre: "Nordic Folk",
    mood: "Peaceful",
    bpm: 76,
    coverUrl: "/src/assets/images/cover_arctic_acoustic_1797812991948.jpg",
    stylePrompt:
      "Intimate Nordic acoustic folk, fingerpicked steel-string guitar, sparse warm cello drone, hushed double-tracked vocal, natural cabin acoustics, 76 BPM",
    excludeStyles: "drums, bass drop, autotune, brass",
    vocalGender: "auto",
    instrumental: false,
    description:
      "Quiet fireside acoustic arrangement with natural fingerpicking and fragile whispered harmonies.",
    lyrics: `[Intro | solo fingerpicked acoustic guitar]

[Verse 1 | quiet breathy vocal]
Mist is climbing up the northern ridge
Frozen water underneath the bridge
Kettle humming softly by the door
Woolen coat left drying on the floor

[Chorus | double-tracked tender harmony]
Winter teaches how to breathe it slow
Listen close to what the evergreens know
Nothing rushes in the falling blue
Every quiet mile leads back to you

[Verse 2 | gentle cello drone enters]
Notebook open on the cedar sill
Evening settling steady on the hill
One bright lantern on the distant bend
Calling weary travelers home again

[Outro | stripped acoustic guitar harmonics]
[End]`,
  },
];
