import { ChevronLeft, ChevronRight, Pause, Play, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { EXPLORE_TEMPLATES } from "../data/presets";
import type { ExploreTemplate } from "../types";
import { ChoirWindows } from "./ChoirWindows";

interface LandingPageProps {
  authUser: User | null;
  onGoSignIn: () => void;
  onContinueAsGuest: () => void;
  onEnterStudioDirect: () => void;
  onOpenTemplateInComposer?: (tpl: ExploreTemplate) => void;
  onOpenTemplateInStudio?: (tpl: ExploreTemplate) => void;
}

const FAQ_ITEMS = [
  {
    q: "Do I need to know music or studio software?",
    a: "No. Type a song idea or paste your lyrics and FrostGospel makes the song. When you want more control, open the Studio and change one part at a time.",
  },
  {
    q: "How long can a song be?",
    a: "Up to 4 minutes on a free account. Pro Weekly, which opens on 2 February 2027, goes up to 10 minutes.",
  },
  {
    q: "Can I sing on my own songs?",
    a: "Yes. Open any song in the Studio, record with your microphone or bring in an audio file, set the volume of each part, and save the mix to your library.",
  },
  {
    q: "What can I download?",
    a: "Finished songs and Studio mixes download as MP3, or as WAV for full quality.",
  },
];

const STEPS = [
  { id: "write", name: "Write it", text: "Type an idea or paste your lyrics. Get a full song.", focus: "60% 40%" },
  { id: "sing", name: "Sing it", text: "Record, tune your voice, and turn it into a choir.", focus: "40% 40%" },
  { id: "play", name: "Play it", text: "Add keys, chords and drums, talking drum included.", focus: "70% 40%" },
  { id: "finish", name: "Finish it", text: "Master it, give it a cover, and download it.", focus: "40% 30%" },
];

// Frequency chords (Hz) tailored to each showcase template's harmonic character
const CHORD_MAP: Record<string, number[][]> = {
  "frost-gospel-rise": [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 349.23],
    [196.0, 246.94, 293.66, 392.0],
  ],
  "midnight-neosoul": [
    [220.0, 261.63, 329.63, 392.0],
    [196.0, 246.94, 293.66, 349.23],
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
  ],
  "cinematic-glory": [
    [196.0, 233.08, 293.66, 392.0],
    [174.61, 207.65, 261.63, 349.23],
    [155.56, 196.0, 233.08, 311.13],
    [146.83, 196.0, 246.94, 293.66],
  ],
  "analog-worship": [
    [164.81, 246.94, 329.63, 493.88],
    [146.83, 220.0, 293.66, 440.0],
    [130.81, 196.0, 261.63, 392.0],
    [146.83, 220.0, 293.66, 440.0],
  ],
  "arctic-acoustic": [
    [196.0, 246.94, 293.66, 392.0],
    [164.81, 246.94, 329.63, 392.0],
    [130.81, 196.0, 261.63, 329.63],
    [146.83, 220.0, 293.66, 369.99],
  ],
};

export function LandingPage({
  authUser,
  onGoSignIn,
  onEnterStudioDirect,
  onOpenTemplateInComposer,
  onOpenTemplateInStudio,
}: LandingPageProps) {
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewTimerRef = useRef<number | null>(null);
  const previewProgressRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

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

      const chords = CHORD_MAP[tpl.id] || CHORD_MAP["frost-gospel-rise"];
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

  const railRef = useRef<HTMLUListElement | null>(null);
  const slideRail = (dir: 1 | -1) => {
    const rail = railRef.current;
    if (!rail) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollBy({ left: dir * rail.clientWidth * 0.8, behavior: calm ? "auto" : "smooth" });
  };

  const startLabel = authUser ? "Open the studio" : "Start free";

  return (
    <div className="fg-landing min-h-screen w-full overflow-x-hidden">
      <header className="sticky top-0 z-40 bg-[#0C1530]">
        <div className="fg-wrap flex h-16 items-center justify-between gap-6">
          <a href="#top" className="fg-poster text-[1.35rem] text-white">
            FrostGospel
          </a>
          <nav aria-label="Page sections" className="hidden items-center gap-8 text-[15px] text-[#B9C7E4] md:flex">
            <a href="#hear" className="hover:text-white">Hear it</a>
            <a href="#make" className="hover:text-white">What you can make</a>
            <a href="#songs" className="hover:text-white">Starter songs</a>
            <a href="#price" className="hover:text-white">Price</a>
            <a href="#questions" className="hover:text-white">Questions</a>
            <a href="/guide.html" className="hover:text-white">Guide</a>
            <a href="/guide.html#use-frostgospel-from-claude" className="hover:text-white">Use it from Claude</a>
          </nav>
          <button type="button" onClick={handlePrimaryEntry} className="fg-btn-quiet">
            {authUser ? "Open the studio" : "Sign in"}
          </button>
        </div>
      </header>

      <main id="top">
        <section className="fg-hero">
          <picture>
            <source media="(max-width: 47.99rem)" srcSet="/landing/choir-phone.webp" />
            <img src="/landing/choir.webp" width={1768} height={1000} alt="A gospel choir in blue and gold robes singing in front of stained-glass windows" />
          </picture>
          <div className="fg-hero-words">
            <h1 className="fg-poster text-[clamp(3.1rem,7.2vw,7rem)] leading-[0.95] text-white">
              Bring one voice. Leave with a choir.
            </h1>
            <p className="mt-5 max-w-[30rem] text-lg leading-snug text-white sm:text-xl">
              The gospel music studio in your browser. Free for everyone until 2 February 2027.
            </p>
            <button type="button" onClick={handlePrimaryEntry} className="fg-btn mt-7">
              {startLabel}
            </button>
          </div>
        </section>

        <section id="hear" className="fg-wrap py-16 lg:py-24">
          <h2 className="fg-poster mb-10 text-[clamp(2.6rem,6vw,5.5rem)] leading-[0.98] text-white">Tap a window. Hear it sing.</h2>
          <ChoirWindows silence={previewPlayingId !== null} />
        </section>

        <section id="make" aria-label="What you can make" className="grid md:grid-cols-2">
          {STEPS.map((step) => (
            <div key={step.id} className="fg-tile">
              <img src={`/landing/${step.id}.webp`} width={1100} height={733} loading="lazy" alt="" style={{ objectPosition: step.focus }} />
              <div className="fg-tile-words">
                <h2 className="fg-poster text-[clamp(2.8rem,5.6vw,5.2rem)] leading-none text-white">{step.name}</h2>
                <p className="mt-3 max-w-[24rem] text-lg leading-snug text-white">{step.text}</p>
              </div>
            </div>
          ))}
        </section>

        <section id="songs" className="py-16 lg:py-24">
          <div className="fg-wrap flex items-end justify-between gap-6">
            <h2 className="fg-poster text-[clamp(2.2rem,4.6vw,4.2rem)] leading-none text-white">Start from a song</h2>
            <div className="hidden gap-2 sm:flex">
              <button type="button" onClick={() => slideRail(-1)} aria-label="Slide back" className="fg-arrow">
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button type="button" onClick={() => slideRail(1)} aria-label="Slide forward" className="fg-arrow">
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>
          </div>
          <ul ref={railRef} className="fg-rail mt-8">
            {EXPLORE_TEMPLATES.map((tpl) => {
              const playing = previewPlayingId === tpl.id;
              return (
                <li key={tpl.id}>
                  <button
                    type="button"
                    onClick={() => togglePreviewAudio(tpl)}
                    aria-label={playing ? `Stop ${tpl.title}` : `Play the chords of ${tpl.title}`}
                    className="group relative block aspect-square w-full overflow-hidden bg-[#1B2A4E]"
                  >
                    <img src={`/landing/${tpl.id}.webp`} width={480} height={480} loading="lazy" alt="" className="h-full w-full object-cover" />
                    <span className="absolute bottom-4 left-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#FFD67A] text-[#0C1530] group-hover:bg-white">
                      {playing ? <Pause className="h-6 w-6 fill-current" /> : <Play className="ml-0.5 h-6 w-6 fill-current" />}
                    </span>
                    {playing && (
                      <span className="absolute inset-x-0 bottom-0 h-1.5 origin-left bg-[#FFD67A]" style={{ transform: `scaleX(${previewProgress / 100})` }} />
                    )}
                  </button>
                  <h3 className="mt-4 text-xl font-bold text-white">{tpl.title}</h3>
                  <p className="mt-1 text-[#B9C7E4]">{tpl.genre}</p>
                  <div className="mt-2 flex flex-wrap gap-x-5 font-semibold text-[#FFD67A]">
                    <button type="button" onClick={() => handleLoadComposer(tpl)} className="fg-link">
                      Write with it
                    </button>
                    <button type="button" onClick={() => handleLoadStudio(tpl)} className="fg-link">
                      Open in Studio
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section id="price" className="fg-price">
          <img src="/landing/worship.webp" width={1500} height={1001} loading="lazy" alt="" />
          <div className="fg-wrap relative w-full pb-12 pt-72 lg:pb-16">
            <h2 className="fg-poster text-[clamp(2.8rem,7vw,6.5rem)] leading-[0.95] text-white">Free for everyone until 2 February</h2>
            <div className="mt-7 grid max-w-[58rem] gap-x-14 gap-y-6 text-lg leading-snug text-white md:grid-cols-2">
              <p>
                <strong className="block text-xl">Free, now and later</strong>
                3 AI songs a day, each up to 4 minutes. The full Studio, your library, and downloads.
              </p>
              <p>
                <strong className="block text-xl">Pro Weekly, from 2 February 2027</strong>
                More songs every week, each up to 10 minutes.
              </p>
            </div>
            <button type="button" onClick={handlePrimaryEntry} className="fg-btn mt-8">
              {startLabel}
            </button>
          </div>
        </section>

        <section id="questions" className="fg-wrap grid gap-10 py-16 lg:grid-cols-12 lg:gap-16 lg:py-24">
          <div className="lg:col-span-7">
            <h2 className="fg-poster text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.06] text-white">Questions people ask</h2>
            <div className="mt-8 border-b border-white/20">
              {FAQ_ITEMS.map((item) => (
                <details key={item.q} className="fg-faq border-t border-white/20">
                  <summary className="flex cursor-pointer items-center justify-between gap-6 py-5 text-lg font-semibold text-white">
                    {item.q}
                    <Plus className="h-5 w-5 shrink-0 text-[#FFD67A]" aria-hidden="true" />
                  </summary>
                  <p className="max-w-[36rem] pb-6 text-[17px] leading-relaxed text-[#C9D5EC]">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
          <div id="credits" className="lg:col-span-5 lg:pt-2">
            <h2 className="fg-poster text-2xl text-white">Who makes FrostGospel</h2>
            <p className="mt-4 max-w-[30rem] text-[17px] leading-relaxed text-[#C9D5EC]">
              Anyi Fortune founded FrostGospel and directs it, to put choir writing, songwriting and mixing in one place that anyone can open.
            </p>
            <p className="mt-4 text-[17px] text-[#C9D5EC]">
              Write to him at{" "}
              <a href="mailto:anyifortune33@gmail.com" className="fg-link font-semibold text-[#FFD67A]">
                anyifortune33@gmail.com
              </a>
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/20">
        <div className="fg-wrap grid gap-10 py-12 text-[15px] text-[#B9C7E4] sm:grid-cols-[1fr_auto_auto] sm:gap-20">
          <p className="fg-poster text-4xl text-white">FrostGospel</p>
          <nav aria-label="Page links" className="flex flex-col gap-3">
            <a href="#hear" className="hover:text-white">Hear the choir</a>
            <a href="#make" className="hover:text-white">What you can make</a>
            <a href="#songs" className="hover:text-white">Starter songs</a>
            <a href="#price" className="hover:text-white">Price</a>
          </nav>
          <nav aria-label="Help" className="flex flex-col gap-3">
            <a href="#questions" className="hover:text-white">Questions</a>
            <a href="mailto:anyifortune33@gmail.com" className="hover:text-white">Contact</a>
            <button type="button" onClick={handlePrimaryEntry} className="text-left hover:text-white">
              {authUser ? "Open the studio" : "Sign in"}
            </button>
          </nav>
        </div>
      </footer>
    </div>
  );
}
