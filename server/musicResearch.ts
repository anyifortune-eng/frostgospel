import type { GoogleGenAI } from "@google/genai";
import { askAi } from "./ai.ts";
import type { SynthInstrumentStyle } from "./synthEngine.ts";

export interface CulturalResearchProfile {
  region: string;
  artistsStudied: string[];
  vocalDelivery: string;
  instrumentationNotes: string;
  recommendedVoice: "Aoede" | "Kore" | "Leda" | "Zephyr" | "Fenrir" | "Puck" | "Charon" | "Orus";
  vocalGender: "female" | "male" | "choir";
  suggestedBpm: number;
  suggestedStyle: SynthInstrumentStyle;
  culturalAdlibs: string[];
  summary: string;
}

export interface VoiceEarAnalysis {
  transcript: string;
  vocalGender: "female" | "male" | "choir";
  recommendedVoice: "Aoede" | "Kore" | "Leda" | "Zephyr" | "Fenrir" | "Puck" | "Charon" | "Orus";
  detectedBpm: number;
  detectedKey: string;
  deliveryProfile: string;
  suggestedTitle: string;
  suggestedLyrics: string;
  suggestedStylePrompt: string;
  melodyContour: number[];
}

interface CacheEntry {
  profile: CulturalResearchProfile;
  expiresAt: number;
}

const researchCache = new Map<string, CacheEntry>();

const CURATED_REGIONAL_PROFILES: Array<{
  match: RegExp;
  region: string;
  artists: string[];
  vocalDelivery: string;
  instrumentationNotes: string;
  recommendedVoice: CulturalResearchProfile["recommendedVoice"];
  vocalGender: CulturalResearchProfile["vocalGender"];
  suggestedBpm: number;
  suggestedStyle: SynthInstrumentStyle;
  culturalAdlibs: string[];
}> = [
  {
    match: /\b(guc|minister\s*guc|nathaniel\s*bassey|dunsin\s*oyekan|moses\s*bliss|victoria\s*orenze|theophilus\s*sunday)\b/i,
    region: "Nigeria (Contemporary Worship)",
    artists: ["Minister GUC", "Nathaniel Bassey", "Dunsin Oyekan", "Moses Bliss"],
    vocalDelivery:
      "Deeply reverent, soulful Nigerian contemporary worship delivery with warm chest-to-head voice swells, heartfelt sustained vowels, dynamic prayerful ad-libs, and resonant gospel choir call-and-response.",
    instrumentationNotes:
      "Lush Nord Stage electric piano, warm ambient clean Stratocaster swells with dotted-eighth shimmer delay, 5-string fretless electric bass, tight live studio snare & pocket kick, expressive brass/trumpet swells, subtle talking drum & shekere texture.",
    recommendedVoice: "Orus",
    vocalGender: "choir",
    suggestedBpm: 74,
    suggestedStyle: "nigerian-gospel",
    culturalAdlibs: ["Oluwa", "Elohim", "Ebube", "Onyeoma", "Hallelujah"],
  },
  {
    match: /\b(mercy\s*chinwo|frank\s*edwards|tim\s*godfrey|sinach|ebenezer\s*obey|alujo|tungba|fuji|juju|highlife|ogene|talking\s*drum|shekere|udu|ekwe|nigerian|naija|yoruba|igbo|hausa|lagos)\b/i,
    region: "Nigeria (Gospel Praise & Highlife)",
    artists: ["Mercy Chinwo", "Frank Edwards", "Tim Godfrey", "Nathaniel Bassey"],
    vocalDelivery:
      "Joyful, radiant Nigerian gospel lead vocals with infectious celebratory phrasing, crisp Nigerian inflection, tight call-and-response hooks, and exuberant stacked Lagos live choir harmonies.",
    instrumentationNotes:
      "Live Nigerian band arrangement with expressive Yoruba talking drum (gangan), beaded shekere, ogene double iron bell, Igbo udu clay pot, sparkling twin highlife electric guitars, punchy Afrobeat brass horn stabs, warm Rhodes chords, and driving 5-string bass pocket.",
    recommendedVoice: "Kore",
    vocalGender: "choir",
    suggestedBpm: 112,
    suggestedStyle: "nigerian-gospel",
    culturalAdlibs: ["Hallelujah", "Igwe", "Oluwa", "Kabiyesi", "Imela"],
  },
  {
    match: /\b(maverick\s*city|tasha\s*cobbs|kirk\s*franklin|elevation\s*worship|cece\s*winans|travis\s*greene|chandler\s*moore|naomi\s*raine|american|usa|united\s*states|southern\s*gospel|black\s*gospel|ccm)\b/i,
    region: "United States (American Gospel & Worship)",
    artists: ["Maverick City Music", "Tasha Cobbs Leonard", "Kirk Franklin", "Elevation Worship"],
    vocalDelivery:
      "Expressive American contemporary gospel vocals featuring rich R&B melismatic runs, soulful gospel belt, dynamic church vamp ad-libs, and lush full-choir four-part harmonies.",
    instrumentationNotes:
      "Wide stereo felt concert grand piano, swirling Hammond B3 rotary organ drawbars, warm Rhodes Mk1 EP, atmospheric shimmer electric guitars, punchy deep acoustic kick & cracked snare, deep pocket sub-bass, and soaring string swells.",
    recommendedVoice: "Aoede",
    vocalGender: "choir",
    suggestedBpm: 78,
    suggestedStyle: "gospel",
    culturalAdlibs: ["Hallelujah", "Oh yes", "Lift Him up", "Glory to God"],
  },
  {
    match: /\b(amapiano|south\s*africa|zulu|xhosa|joyous\s*celebration|soweto)\b/i,
    region: "South Africa (SA Gospel & Amapiano Praise)",
    artists: ["Joyous Celebration", "Soweto Gospel Choir", "Benjamin Dube"],
    vocalDelivery:
      "Rich, resonant Southern African choral harmonies paired with warm rhythmic lead vocals and deep percussive pocket phrasing.",
    instrumentationNotes:
      "Deep woody log drum basslines, warm soulful Rhodes chords, shaker percussion, live kick groove, and soaring choral pads.",
    recommendedVoice: "Leda",
    vocalGender: "choir",
    suggestedBpm: 108,
    suggestedStyle: "afro",
    culturalAdlibs: ["Haleluya", "Yebo", "Ngiyabonga"],
  },
  {
    match: /\b(ghana|accra|kumasi|joe\s*mettle)\b/i,
    region: "Ghana (Ghanaian Highlife Worship)",
    artists: ["Joe Mettle", "Sonnie Badu", "Diana Hamilton"],
    vocalDelivery:
      "Warm, heartfelt Ghanaian gospel delivery blending serene worship phrasing with buoyant West African praise harmonies.",
    instrumentationNotes:
      "Bright twin highlife clean guitars, warm brass swells, gentle talking drum, shekere, Rhodes EP, and rolling live bass groove.",
    recommendedVoice: "Zephyr",
    vocalGender: "choir",
    suggestedBpm: 104,
    suggestedStyle: "nigerian-gospel",
    culturalAdlibs: ["Medaase", "Yesu", "Hallelujah"],
  },
];

function extractExplicitArtists(text: string): string[] {
  const candidates = [
    ["guc", "Minister GUC"],
    ["nathaniel bassey", "Nathaniel Bassey"],
    ["mercy chinwo", "Mercy Chinwo"],
    ["dunsin oyekan", "Dunsin Oyekan"],
    ["moses bliss", "Moses Bliss"],
    ["sinach", "Sinach"],
    ["frank edwards", "Frank Edwards"],
    ["tim godfrey", "Tim Godfrey"],
    ["tasha cobbs", "Tasha Cobbs Leonard"],
    ["maverick city", "Maverick City Music"],
    ["kirk franklin", "Kirk Franklin"],
    ["elevation worship", "Elevation Worship"],
    ["travis greene", "Travis Greene"],
    ["cece winans", "CeCe Winans"],
    ["lauren daigle", "Lauren Daigle"],
    ["joe mettle", "Joe Mettle"],
  ] as const;
  const lower = text.toLowerCase();
  return candidates.filter(([k]) => lower.includes(k)).map(([, label]) => label);
}

export async function researchCulturalArtistStyle(params: {
  ai: GoogleGenAI | null;
  hasKey: boolean;
  promptText: string;
  vocalGender?: string;
}): Promise<CulturalResearchProfile> {
  const combined = params.promptText.trim();
  const cacheKey = `${combined.toLowerCase().slice(0, 180)}|${params.vocalGender || "auto"}`;
  const cached = researchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.profile;
  }

  const matched = CURATED_REGIONAL_PROFILES.find((p) => p.match.test(combined));
  const explicitArtists = extractExplicitArtists(combined);

  const baseProfile: CulturalResearchProfile = matched
    ? {
        region: matched.region,
        artistsStudied:
          explicitArtists.length > 0 ? explicitArtists : matched.artists,
        vocalDelivery: matched.vocalDelivery,
        instrumentationNotes: matched.instrumentationNotes,
        recommendedVoice: matched.recommendedVoice,
        vocalGender: matched.vocalGender,
        suggestedBpm: matched.suggestedBpm,
        suggestedStyle: matched.suggestedStyle,
        culturalAdlibs: matched.culturalAdlibs,
        summary: `Studied ${matched.region} production & vocals (${(explicitArtists.length > 0 ? explicitArtists : matched.artists).join(", ")}).`,
      }
    : {
        region: "Global Contemporary Gospel & Soul",
        artistsStudied:
          explicitArtists.length > 0
            ? explicitArtists
            : ["Modern Studio Gospel Band", "Contemporary Worship Ensemble"],
        vocalDelivery:
          "Expressive, warm studio lead singing with melodic phrasing, controlled vibrato, and stacked backing harmonies.",
        instrumentationNotes:
          "Warm felt grand piano, Hammond B3 rotary organ, lush Rhodes Mk1 EP, ambient stereo guitar swells, fretless 5-string bass, and crisp live acoustic studio drums.",
        recommendedVoice: params.vocalGender === "male" ? "Orus" : "Aoede",
        vocalGender:
          params.vocalGender === "male" || params.vocalGender === "female"
            ? params.vocalGender
            : "choir",
        suggestedBpm: 84,
        suggestedStyle: "gospel",
        culturalAdlibs: ["Hallelujah", "Amen", "Oh Lord"],
        summary: "Applied modern studio gospel vocal phrasing and full live band arrangement.",
      };

  // Optional live Gemini cultural enrichment for custom countries/artists (fast, non-blocking fallback)
  if (params.ai && params.hasKey && combined.length >= 6) {
    try {
      const interaction = await askAi(params.ai, {
        job: "style-research",
        thinking: "minimal",
        timeoutMs: 8_000,
        input: `Music A&R & Producer study for prompt: "${combined.slice(0, 320)}"
Identify the country/regional style and key real reference artists to study before composing & singing this track (for example GUC, Nathaniel Bassey, Mercy Chinwo for Nigerian; Maverick City, Tasha Cobbs, Kirk Franklin for American; or whatever country/artist the user named).
Return concise production guidance as JSON:
{
  "region": string,
  "artistsStudied": string[],
  "vocalDelivery": string,
  "instrumentationNotes": string,
  "suggestedBpm": number,
  "culturalAdlibs": string[]
}`,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              region: { type: "string" },
              artistsStudied: { type: "array", items: { type: "string" } },
              vocalDelivery: { type: "string" },
              instrumentationNotes: { type: "string" },
              suggestedBpm: { type: "integer" },
              culturalAdlibs: { type: "array", items: { type: "string" } },
            },
            required: ["region", "artistsStudied", "vocalDelivery", "instrumentationNotes"],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "";
      if (raw.startsWith("{")) {
        const parsed = JSON.parse(raw) as Partial<CulturalResearchProfile>;
        if (parsed.region) baseProfile.region = parsed.region;
        if (Array.isArray(parsed.artistsStudied) && parsed.artistsStudied.length > 0) {
          baseProfile.artistsStudied = parsed.artistsStudied.slice(0, 5);
        }
        if (parsed.vocalDelivery) baseProfile.vocalDelivery = parsed.vocalDelivery;
        if (parsed.instrumentationNotes) baseProfile.instrumentationNotes = parsed.instrumentationNotes;
        if (typeof parsed.suggestedBpm === "number" && parsed.suggestedBpm >= 56 && parsed.suggestedBpm <= 160) {
          baseProfile.suggestedBpm = Math.round(parsed.suggestedBpm);
        }
        if (Array.isArray(parsed.culturalAdlibs) && parsed.culturalAdlibs.length > 0) {
          baseProfile.culturalAdlibs = parsed.culturalAdlibs.slice(0, 6);
        }
        baseProfile.summary = `Studied ${baseProfile.region} (${baseProfile.artistsStudied.join(", ")}).`;
      }
    } catch {
      // Keep curated research cleanly without failing song generation
    }
  }

  if (researchCache.size > 300) researchCache.clear();
  researchCache.set(cacheKey, {
    profile: baseProfile,
    expiresAt: Date.now() + 30 * 60 * 1000,
  });

  return baseProfile;
}

export async function analyzeVoiceForAiEar(params: {
  ai: GoogleGenAI;
  audioAi: GoogleGenAI;
  audioBuffer: Buffer;
  mimeType: string;
  styleHint?: string;
  userLyrics?: string;
}): Promise<VoiceEarAnalysis> {
  const audioB64 = params.audioBuffer.toString("base64");

  // 1. Transcribe exact words / sung phrases via gemini-3.5-transcribe
  let transcript = "";
  try {
    const tx = await params.audioAi.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        { type: "audio", data: audioB64, mime_type: params.mimeType },
        {
          type: "text",
          text: "Transcribe any sung lyrics, words, or vocalizations heard in this recording accurately.",
        },
      ],
      store: false,
    });
    transcript = (tx.output_text || "").trim();
  } catch {
    // Continue to multimodal ear analysis below
  }

  // 2. Listen directly to the voice audio with gemini-3.5-flash-lite to capture tone, melody, tempo, key & style
  const earPrompt = [
    "Listen carefully to this user's voice recording. They dropped this vocal take as inspiration for the AI to hear and compose/sing a full studio song around it.",
    transcript ? `Heard words/lyrics: "${transcript}"` : "They may be singing, humming a melody, or expressing a vocal cadence.",
    params.styleHint ? `Requested song style/country: ${params.styleHint}` : "",
    params.userLyrics ? `User provided lyrics:\n${params.userLyrics.slice(0, 1200)}` : "",
    "Analyze the voice timbre, gender/register, estimated singing tempo (BPM), musical key, emotional delivery, cultural vocal phrasing, and provide:",
    "- vocalGender: 'female', 'male', or 'choir'",
    "- recommendedVoice: best matching AI singer voice from ['Aoede','Kore','Leda','Zephyr','Fenrir','Puck','Charon','Orus']",
    "- detectedBpm: integer 65..140 matching their rhythmic cadence",
    "- detectedKey: musical key string e.g. 'F major' or 'D minor'",
    "- deliveryProfile: vivid description of how their voice sounds and sings (phrasing, tone, warmth, vibrato, cultural vibe)",
    "- suggestedTitle: 2-5 word song title",
    "- suggestedLyrics: complete structured lyrics with bracketed [Intro], [Verse 1], [Chorus | stacked harmonies], [Outro] tags incorporating their words/melody theme (using real newlines)",
    "- suggestedStylePrompt: studio production style prompt combining their voice vibe + requested genre/country",
    "- melodyContour: array of 8 integers (0..12 scale degrees) capturing the melodic rise/fall of their voice",
  ]
    .filter(Boolean)
    .join("\n");

  const earRes = await askAi(params.ai, {
    job: "ai-ear",
    thinking: "minimal",
    timeoutMs: 15_000,
    input: [
      { type: "audio", data: audioB64, mime_type: params.mimeType },
      { type: "text", text: earPrompt },
    ],
    system_instruction:
      "Senior music producer listening to a vocalist's demo take. Return strictly valid JSON capturing their voice character, melody shape, key, tempo, and full song lyrics.",
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          vocalGender: { type: "string", enum: ["female", "male", "choir"] },
          recommendedVoice: {
            type: "string",
            enum: ["Aoede", "Kore", "Leda", "Zephyr", "Fenrir", "Puck", "Charon", "Orus"],
          },
          detectedBpm: { type: "integer" },
          detectedKey: { type: "string" },
          deliveryProfile: { type: "string" },
          suggestedTitle: { type: "string" },
          suggestedLyrics: { type: "string" },
          suggestedStylePrompt: { type: "string" },
          melodyContour: { type: "array", items: { type: "integer" } },
        },
        required: [
          "vocalGender",
          "recommendedVoice",
          "detectedBpm",
          "detectedKey",
          "deliveryProfile",
          "suggestedTitle",
          "suggestedLyrics",
          "suggestedStylePrompt",
        ],
      },
    },
  });

  const raw = earRes.output_text?.trim() || "{}";
  let parsed: Partial<VoiceEarAnalysis> = {};
  try {
    parsed = JSON.parse(raw) as Partial<VoiceEarAnalysis>;
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<VoiceEarAnalysis>;
      } catch {
        parsed = {};
      }
    }
  }

  const validVoices = new Set(["Aoede", "Kore", "Leda", "Zephyr", "Fenrir", "Puck", "Charon", "Orus"]);
  const recommendedVoice =
    parsed.recommendedVoice && validVoices.has(parsed.recommendedVoice)
      ? parsed.recommendedVoice
      : parsed.vocalGender === "male"
      ? "Orus"
      : "Aoede";

  const formattedLyrics = (parsed.suggestedLyrics || (transcript ? `[Verse 1]\n${transcript}\n\n[Chorus | stacked harmonies]\n${transcript}` : "[Verse 1]\nSinging straight from the heart tonight\nLifting melodies up into the light\n\n[Chorus | soaring choir harmonies]\nEvery note carried on grace and praise\nHallelujah through all of our days"))
    .replace(/\\n/g, "\n")
    .replace(/\s+\/\s+/g, "\n")
    .replace(/\s*(\[[^\]]+\])\s*/g, "\n\n$1\n")
    .replace(/^\s+/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    transcript: transcript || parsed.deliveryProfile || "Melodic vocal reference",
    vocalGender:
      parsed.vocalGender === "male" || parsed.vocalGender === "female"
        ? parsed.vocalGender
        : "choir",
    recommendedVoice,
    detectedBpm:
      typeof parsed.detectedBpm === "number" && Number.isFinite(parsed.detectedBpm)
        ? Math.max(62, Math.min(148, Math.round(parsed.detectedBpm)))
        : 84,
    detectedKey: parsed.detectedKey || "F major",
    deliveryProfile:
      parsed.deliveryProfile ||
      "Expressive heartfelt vocal phrasing with warm sustained tones",
    suggestedTitle: parsed.suggestedTitle || "Voice Inspired Song",
    suggestedLyrics: formattedLyrics,
    suggestedStylePrompt:
      parsed.suggestedStylePrompt ||
      params.styleHint ||
      "Modern studio gospel arrangement tailored to vocal melody",
    melodyContour:
      Array.isArray(parsed.melodyContour) && parsed.melodyContour.length >= 4
        ? parsed.melodyContour.map((n) => Math.max(0, Math.min(14, Number(n) || 0)))
        : [0, 2, 4, 7, 5, 4, 2, 0],
  };
}

const VALID_TTS_VOICES = new Set([
  "Aoede",
  "Kore",
  "Leda",
  "Zephyr",
  "Fenrir",
  "Puck",
  "Charon",
  "Orus",
]);

function pickBestTtsVoice(vocalGender: string, voicePersona?: string): string {
  if (voicePersona && VALID_TTS_VOICES.has(voicePersona)) return voicePersona;
  if (vocalGender === "male") return "Orus";
  if (vocalGender === "female") return "Aoede";
  if (vocalGender === "choir") return "Kore";
  return "Aoede";
}

function parseLyricSectionsForVocals(lyrics: string): Array<{ tag: string; styleCue: string; text: string }> {
  const clean = (lyrics || "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const blocks: Array<{ tag: string; styleCue: string; lines: string[] }> = [];
  let current: { tag: string; styleCue: string; lines: string[] } = {
    tag: "Verse 1",
    styleCue: "melodic expressive lead vocal",
    lines: [],
  };
  for (const rawLine of clean.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const tagMatch = line.match(/^\[([^\]]+)\]$/);
    if (tagMatch) {
      if (current.lines.length > 0) blocks.push(current);
      const parts = tagMatch[1].split("|").map((p) => p.trim());
      current = { tag: parts[0] || "Verse", styleCue: parts.slice(1).join(", ") || "", lines: [] };
      continue;
    }
    const stripped = line.replace(/^\(([^)]+)\)$/, "$1").trim();
    if (stripped) current.lines.push(stripped);
  }
  if (current.lines.length > 0) blocks.push(current);

  const out: Array<{ tag: string; styleCue: string; text: string }> = [];
  const seenKey = new Set<string>();
  for (const b of blocks) {
    if (/^(intro|instrumental|outro|end)/i.test(b.tag) && b.lines.join(" ").length < 18) continue;
    const text = b.lines.join(". ");
    const normKey = `${b.tag.toLowerCase().replace(/\s*\d+$/, "")}:${text.slice(0, 40)}`;
    if (seenKey.has(normKey)) continue;
    seenKey.add(normKey);
    out.push({ tag: b.tag, styleCue: b.styleCue, text });
    if (out.length >= 4) break;
  }
  return out;
}

export async function synthesizeVocalSections(params: {
  audioAi: GoogleGenAI;
  lyrics: string;
  stylePrompt: string;
  vocalGender: string;
  voicePersona?: string;
  culturalResearch?: CulturalResearchProfile;
  voiceDeliveryHint?: string;
}): Promise<Array<{ sectionIndex: number; sectionTag: string; wavBuffer: Buffer; choirDouble: boolean }>> {
  if (!params.lyrics.trim()) return [];
  const parsed = parseLyricSectionsForVocals(params.lyrics);
  if (parsed.length === 0) return [];

  const preferredPersona =
    params.voicePersona && params.voicePersona !== "auto"
      ? params.voicePersona
      : params.culturalResearch?.recommendedVoice || "auto";
  const voice = pickBestTtsVoice(params.vocalGender, preferredPersona);
  const baseVibe = params.stylePrompt ? params.stylePrompt.slice(0, 140) : "modern gospel soul";
  const researchCue = params.culturalResearch
    ? params.culturalResearch.vocalDelivery.slice(0, 160)
    : "";
  const earCue = params.voiceDeliveryHint ? params.voiceDeliveryHint.slice(0, 120) : "";

  const results = await Promise.all(
    parsed.map(async (sec, idx) => {
      try {
        const direction = [
          `Expressive studio singing performance in a ${baseVibe} style with sustained melodic vowels and vibrato`,
          sec.styleCue ? `(${sec.styleCue})` : "",
          researchCue,
          earCue,
        ]
          .filter(Boolean)
          .join(" — ");

        const requestPayload = {
          input: [
            {
              type: "text" as const,
              text: sec.text,
              annotations: [{ type: "speech_metadata" as const, style: direction }],
            },
          ],
          response_format: { type: "audio" as const },
          generation_config: {
            speech_config: [{ language: "en-US", voice }],
          },
          store: false,
        };

        let data: string | undefined;
        for (const ttsModel of ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"] as const) {
          try {
            const interaction = await params.audioAi.interactions.create({
              model: ttsModel,
              ...requestPayload,
            });
            data = interaction.output_audio?.data;
            if (data) break;
          } catch (ttsErr) {
            console.warn(
              `Vocal synthesis (${ttsModel}) failed:`,
              ttsErr instanceof Error ? ttsErr.message : ttsErr
            );
          }
        }
        if (!data) return null;
        return {
          sectionIndex: idx,
          sectionTag: sec.tag,
          wavBuffer: Buffer.from(data, "base64"),
          choirDouble:
            params.vocalGender === "choir" ||
            /chorus|bridge|choir|harmon/i.test(`${sec.tag} ${sec.styleCue}`),
        };
      } catch (err) {
        console.warn("Vocal synthesis step failed:", err instanceof Error ? err.message : err);
        return null;
      }
    })
  );
  return results.filter((r): r is NonNullable<typeof r> => r !== null);
}
