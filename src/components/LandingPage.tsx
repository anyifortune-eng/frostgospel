import { Pause, Play, Plus } from "lucide-react";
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
  {
    name: "Write",
    text: "Type an idea or paste your own lyrics. Pick a sound such as gospel, Nigerian gospel, afro or soul, set the length, and get a full song.",
  },
  {
    name: "Sing",
    text: "Record with your phone or computer. Tune your voice, clean out the noise, and turn one voice into a duet, a trio or a small choir.",
  },
  {
    name: "Play",
    text: "Add keys, chords and drums on their own tracks, with a talking drum, highlife bell and log drum in the sound library.",
  },
  {
    name: "Finish",
    text: "Master the mix, make a cover and a lyric video, then download the song or share it with the FrostGospel community.",
  },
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

  const startLabel = authUser ? "Open the studio" : "Start free";

  return (
    <div className="fg-landing min-h-screen w-full overflow-x-hidden">
      <header className="sticky top-0 z-40 bg-[#0C1530]/95">
        <div className="fg-wrap flex h-16 items-center justify-between gap-6">
          <a href="#top" className="fg-poster text-[1.35rem] text-white">
            FrostGospel
          </a>
          <nav aria-label="Page sections" className="hidden items-center gap-8 text-[15px] text-[#B9C7E4] md:flex">
            <a href="#make" className="hover:text-white">What you can make</a>
            <a href="#songs" className="hover:text-white">Starter songs</a>
            <a href="#price" className="hover:text-white">Price</a>
            <a href="#questions" className="hover:text-white">Questions</a>
          </nav>
          <button type="button" onClick={handlePrimaryEntry} className="fg-btn-quiet">
            {authUser ? "Open the studio" : "Sign in"}
          </button>
        </div>
      </header>

      <main id="top">
        <section className="fg-wrap grid gap-x-12 gap-y-9 pb-16 pt-8 lg:grid-cols-12 lg:items-center lg:pb-24 lg:pt-12">
          <div className="lg:col-span-5">
            <h1 className="fg-poster text-[clamp(2.7rem,5.3vw,4.6rem)] leading-[1.02] text-white">
              Bring one voice. Leave with a choir.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-[#C9D5EC]">
              FrostGospel is a gospel music studio that opens in your browser. Write a song, sing it, add the harmony, keys and drums, then download it.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="button" onClick={handlePrimaryEntry} className="fg-btn">
                {startLabel}
              </button>
              <p className="text-[15px] text-[#B9C7E4]">Free for everyone until 2 February 2027</p>
            </div>
          </div>
          <div className="lg:col-span-7">
            <ChoirWindows silence={previewPlayingId !== null} />
          </div>
        </section>

        <section id="make" className="bg-[#E4EDF9] text-[#0C1530]">
          <div className="fg-wrap grid gap-10 py-16 lg:grid-cols-12 lg:gap-16 lg:py-24">
            <div className="lg:col-span-5">
              <img
                src="/landing/voice.webp"
                width={800}
                height={1071}
                loading="lazy"
                alt="A microphone in front of a grand piano in a recording room"
                className="h-72 w-full object-cover sm:h-96 lg:h-full lg:max-h-[46rem]"
              />
            </div>
            <div className="lg:col-span-7">
              <h2 className="fg-poster text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.06]">
                From the first line to the finished song
              </h2>
              <dl className="mt-8">
                {STEPS.map((step) => (
                  <div key={step.name} className="grid gap-x-8 gap-y-1 border-t border-[#0C1530]/20 py-6 sm:grid-cols-[8rem_1fr]">
                    <dt className="fg-poster text-2xl text-[#2442A8]">{step.name}</dt>
                    <dd className="max-w-[34rem] text-[17px] leading-relaxed text-[#26355E]">{step.text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        <section id="songs" className="fg-wrap py-16 lg:py-24">
          <h2 className="fg-poster max-w-[16em] text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.06] text-white">
            Not sure where to begin? Take one of these.
          </h2>
          <p className="mt-4 max-w-[36rem] text-lg text-[#C9D5EC]">
            Each one has a style and a mood ready. Play the chords, then make the song your own.
          </p>
          <ul className="fg-sleeves mt-10">
            {EXPLORE_TEMPLATES.map((tpl) => {
              const playing = previewPlayingId === tpl.id;
              return (
                <li key={tpl.id} className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => togglePreviewAudio(tpl)}
                    aria-label={playing ? `Stop ${tpl.title}` : `Play the chords of ${tpl.title}`}
                    className="group relative block aspect-square w-full overflow-hidden bg-[#1B2A4E]"
                  >
                    <img src={`/landing/${tpl.id}.webp`} width={480} height={480} loading="lazy" alt="" className="h-full w-full object-cover" />
                    <span className="absolute bottom-3 left-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FFD67A] text-[#0C1530] group-hover:bg-white">
                      {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
                    </span>
                    {playing && (
                      <span className="absolute inset-x-0 bottom-0 h-1 origin-left bg-[#FFD67A]" style={{ transform: `scaleX(${previewProgress / 100})` }} />
                    )}
                  </button>
                  <h3 className="mt-4 text-lg font-bold text-white">{tpl.title}</h3>
                  <p className="mt-1 text-[15px] leading-snug text-[#B9C7E4]">{tpl.description}</p>
                  <div className="mt-auto flex flex-wrap gap-x-5 gap-y-1 pt-3 text-[15px] font-semibold text-[#FFD67A]">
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

        <section id="price" className="relative isolate">
          <img
            src="/landing/studio.webp"
            width={1376}
            height={768}
            loading="lazy"
            alt=""
            className="absolute inset-0 -z-20 h-full w-full object-cover object-right"
          />
          <div className="absolute inset-0 -z-10 bg-[#0C1530]/75 lg:bg-transparent lg:bg-gradient-to-r lg:from-[#0C1530] lg:via-[#0C1530]/85 lg:to-[#0C1530]/20" />
          <div className="fg-wrap py-20 lg:py-28">
            <h2 className="fg-poster max-w-[13em] text-[clamp(2.2rem,4.6vw,4rem)] leading-[1.04] text-white">
              Everything is free until 2 February 2027
            </h2>
            <div className="mt-10 grid max-w-[56rem] gap-x-16 gap-y-8 text-[17px] leading-relaxed text-[#DCE6F7] md:grid-cols-2">
              <div>
                <h3 className="text-xl font-bold text-white">Free, now and later</h3>
                <p className="mt-2">3 AI songs a day, each up to 4 minutes. The full Studio, your library, and downloads.</p>
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">Pro Weekly, from 2 February</h3>
                <p className="mt-2">More songs every week, each up to 10 minutes. For choir directors, producers and full releases.</p>
              </div>
            </div>
            <button type="button" onClick={handlePrimaryEntry} className="fg-btn mt-10">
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
        <div className="fg-wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-8 text-[15px] text-[#B9C7E4]">
          <span className="fg-poster text-lg text-white">FrostGospel</span>
          <span>Created by Anyi Fortune</span>
        </div>
      </footer>
    </div>
  );
}
