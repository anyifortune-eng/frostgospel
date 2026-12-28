import { Bell, Check, ChevronLeft, ChevronRight, Heart, MessageCircle, Pause, Play, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { EXPLORE_TEMPLATES } from "../data/presets";
import { EMPTY_PUBLIC_LINKS, fetchPublicLinks, type PublicLinks } from "../lib/publicLinks";
import type { ExploreTemplate } from "../types";
import { ADD_TO_CLAUDE_URL, CONNECTOR_ADDRESS } from "../lib/claudeLink";
import { ChoirWindows } from "./ChoirWindows";
import { DonateModal } from "./DonateModal";

interface LandingPageProps {
  authUser: User | null;
  onGoSignIn: () => void;
  onContinueAsGuest: () => void;
  onEnterStudioDirect: () => void;
  onTeachAi: () => void;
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
  onTeachAi,
  onOpenTemplateInComposer,
  onOpenTemplateInStudio,
}: LandingPageProps) {
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [publicLinks, setPublicLinks] = useState<PublicLinks>(EMPTY_PUBLIC_LINKS);
  const [showDonateModal, setShowDonateModal] = useState(false);
  const previewTimerRef = useRef<number | null>(null);
  const previewProgressRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPublicLinks().then((data) => {
      if (active) setPublicLinks(data);
    });
    void fetch("/api/social/founder")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { followers?: number; subscribers?: number } | null) => {
        if (active && d) setFounderCounts({ followers: d.followers || 0, subscribers: d.subscribers || 0 });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const [founderCounts, setFounderCounts] = useState<{ followers: number; subscribers: number } | null>(null);
  const [subEmail, setSubEmail] = useState("");
  const [subBusy, setSubBusy] = useState(false);
  const [subMsg, setSubMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = subEmail.trim();
    if (!email) return;
    setSubBusy(true);
    setSubMsg(null);
    try {
      const res = await fetch("/api/social/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; subscribers?: number; alreadySubscribed?: boolean };
      if (!res.ok) throw new Error(data.error || "Could not subscribe right now.");
      setSubEmail("");
      setFounderCounts((prev) => ({
        followers: prev?.followers || 0,
        subscribers: typeof data.subscribers === "number" ? data.subscribers : (prev?.subscribers || 0) + 1,
      }));
      setSubMsg({
        ok: true,
        text: data.alreadySubscribed ? "You are already subscribed." : "Subscribed. You'll hear about new songs and updates.",
      });
    } catch (err) {
      setSubMsg({ ok: false, text: err instanceof Error ? err.message : "Could not subscribe right now." });
    } finally {
      setSubBusy(false);
    }
  };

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

      try {
        const unlock = ctx.createBuffer(1, 1, Math.min(48000, Math.max(22050, ctx.sampleRate || 44100)));
        const uSrc = ctx.createBufferSource();
        uSrc.buffer = unlock;
        uSrc.connect(ctx.destination);
        uSrc.start(0);
      } catch {
        // Ignore if context already active
      }

      const startSequence = () => {
        if (audioCtxRef.current !== ctx) return;
        const chords = CHORD_MAP[tpl.id] || CHORD_MAP["frost-gospel-rise"];
        const beatSec = 60 / Math.max(65, tpl.bpm);
        const stepSec = beatSec * 2;
        const totalSec = stepSec * chords.length;
        const isSynth = tpl.genre === "Synthwave";
        const isWarmPad = tpl.genre === "Orchestral";

        const master = ctx.createGain();
        master.gain.value = 0.24;
        master.connect(ctx.destination);

        const baseTime = ctx.currentTime + 0.03;
        chords.forEach((chord, idx) => {
          const start = baseTime + idx * stepSec;
          // Warm bass root
          const bassOsc = ctx.createOscillator();
          const bassGain = ctx.createGain();
          bassOsc.type = "triangle";
          bassOsc.frequency.setValueAtTime(chord[0] * 0.5, start);
          bassGain.gain.setValueAtTime(0.001, start);
          bassGain.gain.exponentialRampToValueAtTime(0.24, start + 0.025);
          bassGain.gain.exponentialRampToValueAtTime(0.001, start + stepSec * 0.96);
          bassOsc.connect(bassGain).connect(master);
          bassOsc.start(start);
          bassOsc.stop(start + stepSec);

          // Rolled electric piano / gospel pad voicing + gentle top melody shimmer
          chord.forEach((freq, noteIdx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const filter = ctx.createBiquadFilter();
            const rollAt = start + noteIdx * 0.032;

            osc.type = isSynth
              ? "sawtooth"
              : isWarmPad
              ? "triangle"
              : noteIdx === 0
              ? "triangle"
              : "sine";
            osc.frequency.setValueAtTime(freq, rollAt);

            filter.type = "lowpass";
            filter.frequency.setValueAtTime(isSynth ? 1350 : 1850, rollAt);

            gain.gain.setValueAtTime(0.001, rollAt);
            gain.gain.exponentialRampToValueAtTime(0.24 / chord.length, rollAt + 0.022);
            gain.gain.exponentialRampToValueAtTime(0.001, start + stepSec * 0.95);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(master);

            osc.start(rollAt);
            osc.stop(start + stepSec);
          });

          // Expressive rhythmic re-strike / top melodic answer in the second half of the chord bar
          const answerAt = start + beatSec * 1.0;
          const answerFreq = chord[chord.length - 1] * (idx % 2 === 1 ? 2 : 1);
          const leadOsc = ctx.createOscillator();
          const leadGain = ctx.createGain();
          leadOsc.type = "sine";
          leadOsc.frequency.setValueAtTime(answerFreq, answerAt);
          leadGain.gain.setValueAtTime(0.001, answerAt);
          leadGain.gain.exponentialRampToValueAtTime(0.11, answerAt + 0.02);
          leadGain.gain.exponentialRampToValueAtTime(0.001, start + stepSec * 0.92);
          leadOsc.connect(leadGain).connect(master);
          leadOsc.start(answerAt);
          leadOsc.stop(start + stepSec);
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
      };

      if (ctx.state === "running") {
        startSequence();
      } else {
        void ctx.resume().then(startSequence).catch(() => startSequence());
      }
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

  const [addressCopied, setAddressCopied] = useState(false);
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
            <a href="#claude" className="hover:text-white">Use it from Claude</a>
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

        <section id="teach" className="scroll-mt-16 bg-[#FFD67A] text-[#0B1636]">
          <div className="fg-wrap grid gap-8 py-16 lg:grid-cols-12 lg:gap-16 lg:py-20">
            <h2 className="fg-poster text-[clamp(2.2rem,4.4vw,3.8rem)] leading-[1.04] lg:col-span-7">Teach our AI how your church sings</h2>
            <div className="lg:col-span-5">
              <p className="text-[17px] leading-relaxed">
                We are building a music AI that knows our own gospel sound. Sing into the app, or give a song your choir or group sang. The words are not needed. It learns from you, you keep your song, and you can take it back.
              </p>
              <button type="button" onClick={onTeachAi} className="mt-7 rounded-full bg-[#0B1636] px-7 py-3.5 text-[17px] font-semibold text-white hover:bg-[#16255A]">
                Sing or give a song
              </button>
              <p className="mt-4 text-[15px]">Your own songs and old hymns only. Everyone who sang must agree.</p>
            </div>
          </div>
        </section>

        <section id="claude" className="scroll-mt-16 bg-[#16255A]">
          <div className="fg-wrap grid gap-10 py-16 lg:grid-cols-12 lg:gap-16 lg:py-20">
            <div className="lg:col-span-7">
              <h2 className="fg-poster text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.06] text-white">Make songs from Claude</h2>
              <p className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-[#C9D5EC]">
                Do you use Claude? Add FrostGospel to it, then just chat about the song you want. Claude writes the words and sends the song here, ready to be sung.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a href={ADD_TO_CLAUDE_URL} target="_blank" rel="noopener noreferrer" className="fg-btn">
                  Add to Claude
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(CONNECTOR_ADDRESS).then(
                      () => setAddressCopied(true),
                      () => setAddressCopied(false)
                    );
                  }}
                  className="fg-btn-quiet"
                >
                  <span aria-live="polite">{addressCopied ? "Address copied" : "Copy the MCP address"}</span>
                </button>
              </div>
              <p className="mt-5 text-[15px] text-[#B9C7E4]">
                For other apps that take MCP connections: <code className="select-all break-all text-white">{CONNECTOR_ADDRESS}</code>
              </p>
            </div>
            <ol className="list-decimal space-y-4 self-center pl-5 text-[17px] leading-relaxed text-[#E6ECFA] lg:col-span-5">
              <li>Press Add to Claude. The name and address are already filled in.</li>
              <li>In Claude, press Continue or Add.</li>
              <li>In a new chat, type: Use FrostGospel to write a praise song for my mother.</li>
              <li>Open the link Claude gives you and press Create Custom Song.</li>
            </ol>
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
            <form onSubmit={(e) => void handleSubscribe(e)} className="mt-5 max-w-[26rem] space-y-2">
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={subEmail}
                  onChange={(e) => setSubEmail(e.target.value)}
                  placeholder="Enter your email to subscribe"
                  aria-label="Email address to subscribe"
                  className="min-w-0 flex-1 rounded-full bg-white/10 border border-white/20 px-4 py-2 text-[14px] text-white placeholder:text-[#9FB0CE] focus:border-[#FFD67A] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={subBusy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FFD67A] px-4 py-2 text-[14px] font-bold text-[#0A0D12] hover:bg-white transition-colors disabled:opacity-60 shrink-0"
                >
                  {subMsg?.ok ? <Check className="h-4 w-4" aria-hidden="true" /> : <Bell className="h-4 w-4" aria-hidden="true" />}
                  {subBusy ? "Saving" : "Subscribe"}
                </button>
              </div>
              {subMsg && (
                <p className={`text-[13px] ${subMsg.ok ? "text-[#9EE7B8]" : "text-rose-300"}`}>{subMsg.text}</p>
              )}
              {founderCounts && (founderCounts.followers > 0 || founderCounts.subscribers > 0) && (
                <p className="text-[13px] text-[#B9C7E4]">
                  {founderCounts.followers} {founderCounts.followers === 1 ? "follower" : "followers"} ·{" "}
                  {founderCounts.subscribers} {founderCounts.subscribers === 1 ? "subscriber" : "subscribers"}
                </p>
              )}
            </form>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowDonateModal(true)}
                className="fg-btn inline-flex items-center gap-2 !py-2.5 !px-5 !text-[15px]"
              >
                <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
                Donate
              </button>
              {publicLinks.whatsappUrl && (
                <a
                  href={publicLinks.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-[15px] font-bold text-[#052010] hover:bg-[#49E382] transition-colors"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  Chat on WhatsApp
                </a>
              )}
            </div>
            {!publicLinks.whatsappUrl && (
              <p className="mt-4 text-[15px] text-[#C9D5EC]">
                Reach Fortune at{" "}
                <a href="mailto:anyifortune33@gmail.com" className="fg-link font-semibold text-[#FFD67A]">
                  anyifortune33@gmail.com
                </a>
              </p>
            )}
            {(publicLinks.facebookUrl || publicLinks.youtubeUrl) && (
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-semibold text-[#FFD67A]">
                {publicLinks.facebookUrl && (
                  <a href={publicLinks.facebookUrl} target="_blank" rel="noopener noreferrer" className="fg-link">
                    Facebook
                  </a>
                )}
                {publicLinks.youtubeUrl && (
                  <a href={publicLinks.youtubeUrl} target="_blank" rel="noopener noreferrer" className="fg-link">
                    YouTube
                  </a>
                )}
              </div>
            )}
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
            <a href="/guide.html" className="hover:text-white">Guide</a>
            <a href="#teach" className="hover:text-white">Teach our AI</a>
            <a href="/about.html" className="hover:text-white">About</a>
            <a href="/privacy.html" className="hover:text-white">Privacy Policy</a>
            <a href="/terms.html" className="hover:text-white">Terms of Service</a>
            <button type="button" onClick={() => setShowDonateModal(true)} className="text-left hover:text-white">
              Donate
            </button>
            {publicLinks.whatsappUrl ? (
              <a href={publicLinks.whatsappUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                WhatsApp
              </a>
            ) : (
              <a href="mailto:anyifortune33@gmail.com" className="hover:text-white">Contact</a>
            )}
            {publicLinks.facebookUrl && (
              <a href={publicLinks.facebookUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                Facebook
              </a>
            )}
            {publicLinks.youtubeUrl && (
              <a href={publicLinks.youtubeUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                YouTube
              </a>
            )}
            <button type="button" onClick={handlePrimaryEntry} className="text-left hover:text-white">
              {authUser ? "Open the studio" : "Sign in"}
            </button>
          </nav>
        </div>
      </footer>

      {showDonateModal && (
        <DonateModal links={publicLinks} onClose={() => setShowDonateModal(false)} />
      )}
    </div>
  );
}
