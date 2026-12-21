import {
  ArrowRight,
  ChevronDown,
  Mail,
  Music2,
  Pause,
  Play,
  Sliders,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { EXPLORE_TEMPLATES } from "../data/presets";
import type { ExploreTemplate } from "../types";

const HERO_STUDIO_IMG =
  "/src/assets/images/landing_hero_studio_1797820626688.jpg";
const PRODUCER_DESK_IMG =
  "/src/assets/images/landing_producer_desk_1797820627081.jpg";

interface LandingPageProps {
  authUser: User | null;
  onGoSignIn: () => void;
  onContinueAsGuest: () => void;
  onEnterStudioDirect: () => void;
  onOpenTemplateInComposer?: (tpl: ExploreTemplate) => void;
  onOpenTemplateInStudio?: (tpl: ExploreTemplate) => void;
}

interface DemoLane {
  id: string;
  label: string;
  color: string;
  pattern: number[];
}

const STUDIO_DEMO_PRESETS: Record<
  string,
  { name: string; bpm: number; lanes: DemoLane[] }
> = {
  choir: {
    name: "Cathedral Choir",
    bpm: 82,
    lanes: [
      { id: "vox", label: "Lead Vocal", color: "#7DD3FC", pattern: [0.4, 0.85, 0.95, 0.7, 0.9, 0.6, 0.8, 0.95] },
      { id: "organ", label: "Hammond B3", color: "#FBBF24", pattern: [0.75, 0.8, 0.85, 0.9, 0.7, 0.85, 0.9, 0.75] },
      { id: "piano", label: "Felt Piano", color: "#34D399", pattern: [0.65, 0.55, 0.7, 0.8, 0.6, 0.75, 0.65, 0.5] },
      { id: "drums", label: "Live Drums", color: "#F472B6", pattern: [0.9, 0.45, 0.85, 0.55, 0.95, 0.4, 0.85, 0.6] },
    ],
  },
  afro: {
    name: "Afro-Worship",
    bpm: 106,
    lanes: [
      { id: "vox", label: "Choir Hook", color: "#7DD3FC", pattern: [0.8, 0.65, 0.95, 0.85, 0.7, 0.9, 0.85, 0.6] },
      { id: "guitar", label: "Clean Guitar", color: "#34D399", pattern: [0.7, 0.9, 0.5, 0.85, 0.75, 0.9, 0.55, 0.8] },
      { id: "bass", label: "Warm Bass", color: "#FBBF24", pattern: [0.85, 0.75, 0.9, 0.7, 0.85, 0.8, 0.95, 0.7] },
      { id: "drums", label: "Percussion", color: "#F472B6", pattern: [0.95, 0.8, 0.9, 0.85, 0.95, 0.75, 0.9, 0.85] },
    ],
  },
  acoustic: {
    name: "Acoustic Strip",
    bpm: 76,
    lanes: [
      { id: "vox", label: "Intimate Vocal", color: "#7DD3FC", pattern: [0.7, 0.85, 0.6, 0.75, 0.9, 0.65, 0.8, 0.55] },
      { id: "guitar", label: "Steel Guitar", color: "#34D399", pattern: [0.8, 0.7, 0.85, 0.65, 0.8, 0.7, 0.75, 0.6] },
      { id: "cello", label: "Solo Cello", color: "#FBBF24", pattern: [0.5, 0.65, 0.8, 0.9, 0.75, 0.85, 0.7, 0.5] },
      { id: "room", label: "Room Ambience", color: "#94A3B8", pattern: [0.35, 0.4, 0.45, 0.4, 0.35, 0.4, 0.35, 0.3] },
    ],
  },
};

const FAQ_ITEMS = [
  {
    q: "Do I need DAW or music theory experience to start?",
    a: "No. You can type a simple song idea or paste lyrics in the Song Composer, or open the Multitrack Studio and let the built-in Studio Assistant create instrument lanes and starting stems for you.",
  },
  {
    q: "How long can generated songs be?",
    a: "Free Daily accounts can set exact minutes and seconds up to 4:00 per track. Pro Weekly members and verified admins can compose tracks up to 10:00 long.",
  },
  {
    q: "Can I edit or layer my own vocals and stems?",
    a: "Yes. Any track can be opened inside the Multitrack Studio timeline, where you can record live microphone takes, import audio files, adjust lane volume and pan, and save your final mix back to your library.",
  },
  {
    q: "What audio formats are supported for download?",
    a: "Every finished track and studio mix in your Library can be exported cleanly in MP3, lossless WAV, or FLAC directly from your browser.",
  },
];

// Frequency chords (Hz) tailored to each showcase template's harmonic character
const CHORD_MAP: Record<string, number[][]> = {
  "tpl-frost-cathedral": [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 349.23],
    [196.0, 246.94, 293.66, 392.0],
  ],
  "tpl-silver-rhodes": [
    [220.0, 261.63, 329.63, 392.0],
    [196.0, 246.94, 293.66, 349.23],
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
  ],
  "tpl-skylight-elegy": [
    [196.0, 233.08, 293.66, 392.0],
    [174.61, 207.65, 261.63, 349.23],
    [155.56, 196.0, 233.08, 311.13],
    [146.83, 196.0, 246.94, 293.66],
  ],
  "tpl-signal-monitor": [
    [164.81, 246.94, 329.63, 493.88],
    [146.83, 220.0, 293.66, 440.0],
    [130.81, 196.0, 261.63, 392.0],
    [146.83, 220.0, 293.66, 440.0],
  ],
  "tpl-pine-window": [
    [196.0, 246.94, 293.66, 392.0],
    [164.81, 246.94, 329.63, 392.0],
    [130.81, 196.0, 261.63, 329.63],
    [146.83, 220.0, 293.66, 369.99],
  ],
};

function excerptLyrics(lyrics: string): string {
  const lines = lyrics
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("["))
    .slice(0, 4);
  return lines.join(" / ");
}

export function LandingPage({
  authUser,
  onGoSignIn,
  onContinueAsGuest,
  onEnterStudioDirect,
  onOpenTemplateInComposer,
  onOpenTemplateInStudio,
}: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [deskImgFailed, setDeskImgFailed] = useState(false);
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const [selectedTplId, setSelectedTplId] = useState<string>(EXPLORE_TEMPLATES[0].id);

  // Interactive Web Audio preview state
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewTimerRef = useRef<number | null>(null);
  const previewProgressRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Interactive Mini-Studio preset & lane state
  const [studioPresetKey, setStudioPresetKey] = useState<"choir" | "afro" | "acoustic">("choir");
  const [mutedLanes, setMutedLanes] = useState<Record<string, boolean>>({});
  const [soloLane, setSoloLane] = useState<string | null>(null);

  // FAQ open index
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const selectedTemplate = useMemo(
    () => EXPLORE_TEMPLATES.find((t) => t.id === selectedTplId) || EXPLORE_TEMPLATES[0],
    [selectedTplId]
  );

  const stopPreviewAudio = useCallback(() => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (previewProgressRef.current !== null) {
      window.clearInterval(previewProgressRef.current);
      previewProgressRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setPreviewPlayingId(null);
    setPreviewProgress(0);
  }, []);

  useEffect(() => {
    return () => stopPreviewAudio();
  }, [stopPreviewAudio]);

  const togglePreviewAudio = useCallback(
    (tpl: ExploreTemplate) => {
      if (previewPlayingId === tpl.id) {
        stopPreviewAudio();
        return;
      }

      stopPreviewAudio();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const chords = CHORD_MAP[tpl.id] || CHORD_MAP["tpl-frost-cathedral"];
      const stepSec = (60 / Math.max(65, tpl.bpm)) * 2;
      const totalSec = stepSec * chords.length;
      const isSynth = tpl.genre === "Synthwave";
      const isWarmPad = tpl.genre === "Orchestral";

      const master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);

      chords.forEach((chord, idx) => {
        const start = ctx.currentTime + idx * stepSec;
        chord.forEach((freq, noteIdx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const filter = ctx.createBiquadFilter();

          osc.type = isSynth
            ? "sawtooth"
            : isWarmPad
            ? "triangle"
            : noteIdx === 0
            ? "triangle"
            : "sine";
          osc.frequency.setValueAtTime(freq, start);

          filter.type = "lowpass";
          filter.frequency.setValueAtTime(isSynth ? 1150 : 1450, start);

          gain.gain.setValueAtTime(0.001, start);
          gain.gain.exponentialRampToValueAtTime(0.22 / chord.length, start + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, start + stepSec * 0.96);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(master);

          osc.start(start);
          osc.stop(start + stepSec);
        });
      });

      setPreviewPlayingId(tpl.id);
      setPreviewProgress(0);
      const startedAt = Date.now();
      previewProgressRef.current = window.setInterval(() => {
        const pct = Math.min(100, ((Date.now() - startedAt) / (totalSec * 1000)) * 100);
        setPreviewProgress(pct);
      }, 60);
      previewTimerRef.current = window.setTimeout(() => {
        stopPreviewAudio();
      }, totalSec * 1000);
    },
    [previewPlayingId, stopPreviewAudio]
  );

  const handlePrimaryEntry = () => {
    stopPreviewAudio();
    if (authUser) {
      onEnterStudioDirect();
    } else {
      onGoSignIn();
    }
  };

  const handleLoadComposer = (tpl: ExploreTemplate) => {
    stopPreviewAudio();
    if (onOpenTemplateInComposer) {
      onOpenTemplateInComposer(tpl);
    } else {
      handlePrimaryEntry();
    }
  };

  const handleLoadStudio = (tpl: ExploreTemplate) => {
    stopPreviewAudio();
    if (onOpenTemplateInStudio) {
      onOpenTemplateInStudio(tpl);
    } else {
      handlePrimaryEntry();
    }
  };

  const activeStudioPreset = STUDIO_DEMO_PRESETS[studioPresetKey];

  return (
    <div className="min-h-screen w-full bg-[#0A0D12] text-[#E6ECF5] overflow-x-hidden">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#0A0D12]/90 backdrop-blur-md border-b border-white/[0.07]">
        <div className="max-w-7xl mx-auto h-16 px-5 sm:px-8 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            FrostGospel
          </a>

          <nav
            aria-label="Landing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400"
          >
            <a
              href="#showcase"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Showcase
            </a>
            <a
              href="#studio"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Studio
            </a>
            <a
              href="#plans"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Plans
            </a>
            <a
              href="#credits"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Credits
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePrimaryEntry}
              className="px-4 py-2 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {authUser ? "Open Studio" : "Sign in"}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24 space-y-10 lg:space-y-14">
          <div className="max-w-3xl space-y-5">
            <h1 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
              Write, arrange, and master full songs in one studio.
            </h1>
            <p className="text-base sm:text-lg text-slate-400 leading-relaxed max-w-2xl">
              FrostGospel pairs lyrical songwriting with a simplified multitrack studio so you can shape choir harmonies, layer live takes, and export lossless masters up to 10 minutes long.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={handlePrimaryEntry}
                className="px-5 py-3 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{authUser ? "Enter your workspace" : "Start creating"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#showcase"
                className="text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Hear starter grooves
              </a>
              {!authUser && (
                <button
                  type="button"
                  onClick={() => {
                    stopPreviewAudio();
                    onContinueAsGuest();
                  }}
                  className="text-sm font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Continue as guest →
                </button>
              )}
            </div>
          </div>

          {/* 16:9 Studio Visual */}
          <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0F131B] aspect-[16/9]">
            {!heroImgFailed ? (
              <img
                src={HERO_STUDIO_IMG}
                alt="FrostGospel control room with mixing console and grand piano booth"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#121A26] to-[#0A0D12]"
                aria-hidden="true"
              >
                <Music2 className="w-16 h-16 text-[#7DD3FC]/40" />
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0D12]/65 via-transparent to-transparent" />
          </div>
        </section>

        {/* Interactive Starter Blueprints & Live Chord Preview */}
        <section
          id="showcase"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-24 border-t border-white/[0.07] space-y-10"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-medium text-[#7DD3FC]">Interactive showcase</p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                Preview starter grooves before you sign in.
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-sm">
              Select a blueprint to audition its chord feel live in your browser or launch straight into editing it.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Blueprint Selector List */}
            <div className="lg:col-span-5 flex flex-col gap-2">
              {EXPLORE_TEMPLATES.map((tpl) => {
                const active = tpl.id === selectedTemplate.id;
                const isThisPlaying = previewPlayingId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setSelectedTplId(tpl.id);
                      if (previewPlayingId && previewPlayingId !== tpl.id) {
                        togglePreviewAudio(tpl);
                      }
                    }}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center gap-3.5 ${
                      active
                        ? "bg-[#121925] border-[#7DD3FC]/45"
                        : "bg-[#0F131B] border-white/[0.07] hover:border-white/[0.16]"
                    }`}
                  >
                    <div className="h-12 w-12 rounded-lg overflow-hidden shrink-0 bg-[#161E2B] flex items-center justify-center">
                      {!failedCovers[tpl.id] ? (
                        <img
                          src={tpl.coverUrl}
                          alt={tpl.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedCovers((prev) => ({ ...prev, [tpl.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music2 className="w-5 h-5 text-[#7DD3FC]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">{tpl.title}</p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {tpl.genre} · {tpl.mood} ·{" "}
                        <span className="font-mono tabular-nums">{tpl.bpm} BPM</span>
                      </p>
                    </div>
                    {isThisPlaying && (
                      <Volume2 className="w-4 h-4 text-[#7DD3FC] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Blueprint Stage */}
            <div className="lg:col-span-7 rounded-2xl bg-[#0F131B] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                  <div className="h-24 w-24 rounded-xl overflow-hidden shrink-0 bg-[#161E2B] border border-white/[0.08] flex items-center justify-center">
                    {!failedCovers[selectedTemplate.id] ? (
                      <img
                        src={selectedTemplate.coverUrl}
                        alt={selectedTemplate.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedCovers((prev) => ({
                            ...prev,
                            [selectedTemplate.id]: true,
                          }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music2 className="w-8 h-8 text-[#7DD3FC]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-xs text-[#7DD3FC]">
                      {selectedTemplate.genre} · {selectedTemplate.mood} ·{" "}
                      <span className="font-mono tabular-nums">
                        {selectedTemplate.bpm} BPM
                      </span>
                    </p>
                    <h3 className="font-display text-2xl font-bold text-white">
                      {selectedTemplate.title}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {selectedTemplate.description}
                    </p>
                  </div>
                </div>

                {/* Live Chord Audition Bar */}
                <div className="rounded-xl bg-[#090C11] border border-white/[0.07] p-4 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => togglePreviewAudio(selectedTemplate)}
                    aria-label={
                      previewPlayingId === selectedTemplate.id
                        ? "Stop sound preview"
                        : "Play sound preview"
                    }
                    className="h-10 w-10 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] flex items-center justify-center shrink-0 transition-colors"
                  >
                    {previewPlayingId === selectedTemplate.id ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-white">
                        {previewPlayingId === selectedTemplate.id
                          ? "Playing progression preview..."
                          : "Audition chord progression"}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {selectedTemplate.bpm} BPM
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full bg-[#7DD3FC] transition-all duration-75"
                        style={{
                          width: `${
                            previewPlayingId === selectedTemplate.id ? previewProgress : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Style & Lyric Excerpt */}
                <div className="space-y-3 pt-1">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">Arrangement prompt</p>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {selectedTemplate.stylePrompt}
                    </p>
                  </div>
                  {!selectedTemplate.instrumental && (
                    <div className="pt-2 border-t border-white/[0.06]">
                      <p className="text-[11px] font-medium text-slate-500">Lyric excerpt</p>
                      <p className="text-xs italic text-slate-400 mt-1 leading-relaxed">
                        {excerptLyrics(selectedTemplate.lyrics)}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleLoadComposer(selectedTemplate)}
                  className="px-4 py-2.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>Load in Song Composer</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadStudio(selectedTemplate)}
                  className="px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-medium text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5 text-[#7DD3FC]" />
                  <span>Open in Multitrack Studio</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Asymmetric Grid + Interactive Studio Lanes */}
        <section
          id="studio"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-24 border-t border-white/[0.07] space-y-10"
        >
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-medium text-[#7DD3FC]">Production workflow</p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Built for songwriting and multitrack control.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Card 1 */}
            <div className="lg:col-span-6 rounded-2xl bg-[#0F131B] border border-white/[0.08] overflow-hidden flex flex-col justify-between">
              <div className="p-6 sm:p-8 space-y-2.5">
                <p className="text-xs font-mono tabular-nums text-[#7DD3FC]">01. Song Composer</p>
                <h3 className="font-display text-xl font-semibold text-white">
                  Prompt vocals, instrumentation, and exact song length
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Write structured verse, chorus, and choir bridge lyrics, specify instruments and tempo, and dial in exact minutes and seconds.
                </p>
              </div>
              <div className="relative aspect-[16/9] border-t border-white/[0.07] bg-[#0B0F17]">
                {!deskImgFailed ? (
                  <img
                    src={PRODUCER_DESK_IMG}
                    alt="Music producer desk with MIDI keyboard, studio monitors, and audio interface"
                    referrerPolicy="no-referrer"
                    onError={() => setDeskImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <Music2 className="w-12 h-12 text-[#7DD3FC]/35" />
                  </div>
                )}
              </div>
            </div>

            {/* Card 2: Interactive Mini Studio Mockup */}
            <div className="lg:col-span-6 rounded-2xl bg-[#0F131B] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div className="space-y-2.5">
                <p className="text-xs font-mono tabular-nums text-[#7DD3FC]">02. Multitrack Studio</p>
                <h3 className="font-display text-xl font-semibold text-white">
                  Arrange stems manually or scaffold them with the assistant
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Toggle stems below to preview how FrostGospel keeps multitrack layering uncluttered.
                </p>
              </div>

              {/* Interactive Mini Timeline */}
              <div className="rounded-xl bg-[#090C11] border border-white/[0.07] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0F131B] border border-white/[0.06]">
                    {(["choir", "afro", "acoustic"] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setStudioPresetKey(key);
                          setMutedLanes({});
                          setSoloLane(null);
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                          studioPresetKey === key
                            ? "bg-[#192230] text-white"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {STUDIO_DEMO_PRESETS[key].name}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {activeStudioPreset.bpm} BPM
                  </span>
                </div>

                <div className="space-y-2">
                  {activeStudioPreset.lanes.map((lane) => {
                    const isMuted =
                      Boolean(mutedLanes[lane.id]) ||
                      (soloLane !== null && soloLane !== lane.id);
                    const isSolo = soloLane === lane.id;
                    return (
                      <div
                        key={lane.id}
                        className={`flex items-center gap-3 p-2 rounded-lg bg-[#0E131B] transition-opacity ${
                          isMuted ? "opacity-40" : "opacity-100"
                        }`}
                      >
                        <div className="w-28 shrink-0 flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-medium text-slate-200 truncate">
                            {lane.label}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setMutedLanes((prev) => ({
                                  ...prev,
                                  [lane.id]: !prev[lane.id],
                                }))
                              }
                              aria-label={`Mute ${lane.label}`}
                              className={`h-5 w-5 rounded text-[10px] font-mono font-semibold transition-colors ${
                                mutedLanes[lane.id]
                                  ? "bg-rose-500/25 text-rose-200"
                                  : "bg-white/[0.06] text-slate-400 hover:text-white"
                              }`}
                            >
                              M
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSoloLane((prev) => (prev === lane.id ? null : lane.id))
                              }
                              aria-label={`Solo ${lane.label}`}
                              className={`h-5 w-5 rounded text-[10px] font-mono font-semibold transition-colors ${
                                isSolo
                                  ? "bg-[#7DD3FC] text-[#0A0D12]"
                                  : "bg-white/[0.06] text-slate-400 hover:text-white"
                              }`}
                            >
                              S
                            </button>
                          </div>
                        </div>

                        <div className="flex-1 flex items-center gap-1 h-6">
                          {lane.pattern.map((val, barIdx) => (
                            <div
                              key={barIdx}
                              className="flex-1 rounded-sm transition-all"
                              style={{
                                height: `${Math.round(val * 100)}%`,
                                backgroundColor: lane.color,
                                opacity: isMuted ? 0.35 : 0.78,
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-400">
                  Live microphone recording, pan, gain & assistant setup
                </span>
                <button
                  type="button"
                  onClick={handlePrimaryEntry}
                  className="text-xs font-semibold text-[#7DD3FC] hover:text-[#BAE6FD] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Open Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Card 3 */}
            <div className="lg:col-span-5 rounded-2xl bg-[#0F131B] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <p className="text-xs font-mono tabular-nums text-[#7DD3FC]">03. Extended Duration</p>
                <h3 className="font-display text-xl font-semibold text-white">
                  Minutes and seconds up to 10:00
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Type or select exact durations: up to 4:00 on Free Daily and up to 10:00 for Pro Weekly creators and verified admins.
                </p>
              </div>
            </div>

            {/* Card 4 */}
            <div className="lg:col-span-7 rounded-2xl bg-[#0F131B] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <p className="text-xs font-mono tabular-nums text-[#7DD3FC]">04. Workspaces & Export</p>
                <h3 className="font-display text-xl font-semibold text-white">
                  Keep albums organized and download clean masters
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Sort projects by worship service, EP, or client folder, inspect track artwork and lyrics, and download WAV, FLAC, or MP3 renders directly.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Concrete Specifications Strip */}
        <section
          id="formats"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-14 border-t border-white/[0.07]"
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white">3 / day</p>
              <p className="text-xs text-slate-400">Free daily generations with instant audio playback</p>
            </div>
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white">10:00</p>
              <p className="text-xs text-slate-400">Maximum track length for Pro Weekly & Admin</p>
            </div>
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white">WAV / FLAC</p>
              <p className="text-xs text-slate-400">Lossless studio exports alongside compact MP3</p>
            </div>
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white">2 Modes</p>
              <p className="text-xs text-slate-400">Song Composer plus full Multitrack Studio</p>
            </div>
          </div>
        </section>

        {/* Plans Section */}
        <section
          id="plans"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-24 border-t border-white/[0.07] space-y-10"
        >
          <div className="max-w-xl space-y-2">
            <p className="text-xs font-medium text-[#7DD3FC]">Access & plans</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              Start free, expand when you need longer masters.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-[#0F131B] border border-white/[0.08] p-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-white">Free Daily</h3>
                  <span className="font-mono tabular-nums text-xl font-bold text-white">$0</span>
                </div>
                <p className="text-xs text-slate-400">For solo writers and quick song ideas</p>
                <div className="pt-3 border-t border-white/[0.07] space-y-2 text-xs text-slate-300">
                  <p>3 daily song generations (resets every 24 hours)</p>
                  <p>Custom song duration up to 4:00</p>
                  <p>Full Multitrack Studio, Setup Assistant & Library export</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handlePrimaryEntry}
                className="w-full h-10 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                {authUser ? "Open workspace" : "Start free"}
              </button>
            </div>

            <div className="rounded-2xl bg-[#0F131B] border border-[#7DD3FC]/35 p-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-white">Pro Weekly</h3>
                  <span className="font-mono tabular-nums text-xl font-bold text-[#7DD3FC]">Weekly</span>
                </div>
                <p className="text-xs text-slate-400">For choir directors, producers, and full releases</p>
                <div className="pt-3 border-t border-white/[0.07] space-y-2 text-xs text-slate-300">
                  <p>Expanded weekly credit allowance & promo code support</p>
                  <p>Extended song length up to 10:00 (minutes & seconds)</p>
                  <p>Full WAV, FLAC & MP3 studio master downloads</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handlePrimaryEntry}
                className="w-full h-10 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                {authUser ? "Open studio & billing" : "Sign in to get started"}
              </button>
            </div>
          </div>
        </section>

        {/* Creator Credits & Attribution */}
        <section
          id="credits"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-24 border-t border-white/[0.07]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-medium text-[#7DD3FC]">Creator & credits</p>
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-xl bg-[#7DD3FC]/12 border border-[#7DD3FC]/30 flex items-center justify-center font-display text-lg font-bold text-[#7DD3FC] shrink-0">
                  AF
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">Anyi Fortune</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Founder & Creator · FrostGospel
                  </p>
                </div>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                FrostGospel was created and directed by Anyi Fortune to bring expressive gospel choir writing, custom song length composition, and approachable multitrack mixing together in one web studio.
              </p>
              <a
                href="mailto:anyifortune33@gmail.com"
                className="inline-flex items-center gap-2 text-xs font-medium text-[#7DD3FC] hover:text-[#BAE6FD] transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>anyifortune33@gmail.com</span>
              </a>
            </div>

            <div className="lg:col-span-7 divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <span className="text-slate-400">Founder & Creative Direction</span>
                <span className="font-medium text-white">Anyi Fortune</span>
              </div>
              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <span className="text-slate-400">Studio Concept & Workflow</span>
                <span className="font-medium text-white">
                  Song Composer · Multitrack Timeline · Studio Assistant
                </span>
              </div>
              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <span className="text-slate-400">Master Audio Formats</span>
                <span className="font-mono text-xs text-slate-200">WAV · FLAC · MP3</span>
              </div>
              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <span className="text-slate-400">Creator Contact & Inquiries</span>
                <a
                  href="mailto:anyifortune33@gmail.com"
                  className="font-mono text-xs text-[#7DD3FC] hover:text-[#BAE6FD] transition-colors"
                >
                  anyifortune33@gmail.com
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Concise Interactive FAQ */}
        <section
          id="faq"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-14 lg:py-20 border-t border-white/[0.07]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-4 space-y-2">
              <p className="text-xs font-medium text-[#7DD3FC]">Questions</p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
                Common questions
              </h2>
            </div>
            <div className="lg:col-span-8 divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full py-4 flex items-center justify-between gap-4 text-left"
                    >
                      <span className="text-sm font-medium text-white">{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          isOpen ? "rotate-180 text-[#7DD3FC]" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-4 text-xs sm:text-sm text-slate-400 leading-relaxed pr-8">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom Conversion Band */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20 border-t border-white/[0.07]">
          <div className="rounded-2xl bg-[#0F131B] border border-white/[0.08] p-8 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                Ready to open the studio?
              </h2>
              <p className="text-sm text-slate-400">
                Sign in with Google or email to enter your FrostGospel workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={handlePrimaryEntry}
              className="px-6 py-3 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <span>{authUser ? "Enter workspace" : "Continue to sign in"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.07] py-8 px-5 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display font-semibold text-slate-300">FrostGospel</span>
            <span aria-hidden="true">·</span>
            <span>Created by Anyi Fortune</span>
            <span aria-hidden="true">·</span>
            <a
              href="mailto:anyifortune33@gmail.com"
              className="hover:text-slate-300 transition-colors"
            >
              anyifortune33@gmail.com
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#showcase" className="hover:text-slate-300 transition-colors">
              Showcase
            </a>
            <a href="#studio" className="hover:text-slate-300 transition-colors">
              Studio
            </a>
            <a href="#plans" className="hover:text-slate-300 transition-colors">
              Plans
            </a>
            <a href="#credits" className="hover:text-slate-300 transition-colors">
              Credits
            </a>
            <button
              type="button"
              onClick={handlePrimaryEntry}
              className="text-slate-300 hover:text-white transition-colors"
            >
              {authUser ? "Open Studio" : "Sign in"}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
