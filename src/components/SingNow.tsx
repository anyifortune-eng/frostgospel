import { Loader2, Mic, RotateCcw, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { audioBufferToWavBlob } from "../lib/studioAudio";
import { micErrorText, openMic, startTake, type Take } from "../lib/studioRecorder";
import { loadStudioSettings } from "../lib/studioSettings";

export const MAX_SING_SECONDS = 180;
const SAVE_RATE = 24000;

/** One voice, one channel, 24 000 samples a second: small, clear and the same on every phone. */
export async function toTeachWav(recorded: AudioBuffer): Promise<Blob> {
  const length = Math.max(1, Math.ceil(recorded.duration * SAVE_RATE));
  const offline = new OfflineAudioContext(1, length, SAVE_RATE);
  const source = offline.createBufferSource();
  source.buffer = recorded;
  source.connect(offline.destination);
  source.start();
  return audioBufferToWavBlob(await offline.startRendering());
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

interface Props {
  minSeconds: number;
  onRecorded: (wav: File | null, seconds: number) => void;
}

/** Sing straight into the app: record, listen back, sing again, then use it. */
export function SingNow({ minSeconds, onRecorded }: Props) {
  const [phase, setPhase] = useState<"idle" | "starting" | "recording" | "saving" | "review">("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const ctxRef = useRef<AudioContext | null>(null);
  const takeRef = useRef<Take | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedRef = useRef(0);
  const urlRef = useRef("");

  const stopTimer = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };
  const dropUrl = () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = "";
    setPreviewUrl("");
  };
  useEffect(
    () => () => {
      stopTimer();
      void takeRef.current?.stop().catch(() => {});
      void ctxRef.current?.close().catch(() => {});
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const start = async () => {
    setError("");
    setPhase("starting");
    dropUrl();
    onRecorded(null, 0);
    try {
      // Phone-call clean-up is left off: it spoils singing, and a clean voice is what the AI should hear.
      const stream = await openMic({ micId: loadStudioSettings().micId, micCleanup: false });
      const ctx = new AudioContext();
      await ctx.resume();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      takeRef.current = await startTake(ctx, stream);
      startedRef.current = performance.now();
      setSeconds(0);
      setPhase("recording");
      timerRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - startedRef.current) / 1000;
        setSeconds(elapsed);
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += v * v;
        // The bar falls slowly, so a short sound is still seen.
        const now = Math.min(1, Math.sqrt(sum / samples.length) * 6);
        setLevel((before) => Math.max(now, before * 0.8));
        if (elapsed >= MAX_SING_SECONDS) void finish();
      }, 100);
    } catch (err) {
      stopTimer();
      void ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      setError(micErrorText(err));
      setPhase("idle");
    }
  };

  const finish = async () => {
    const take = takeRef.current;
    if (!take) return;
    takeRef.current = null;
    stopTimer();
    setLevel(0);
    setPhase("saving");
    try {
      const buffer = await take.stop();
      void ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      if (!buffer) throw new Error("empty");
      const wav = await toTeachWav(buffer);
      const url = URL.createObjectURL(wav);
      urlRef.current = url;
      setPreviewUrl(url);
      setSeconds(buffer.duration);
      setPhase("review");
      onRecorded(new File([wav], "singing.wav", { type: "audio/wav" }), buffer.duration);
    } catch {
      setError("We could not save that recording. Please try again.");
      setPhase("idle");
    }
  };

  const again = () => {
    dropUrl();
    onRecorded(null, 0);
    setSeconds(0);
    setPhase("idle");
  };

  return (
    <div className="rounded-xl border border-[#33467F] bg-[#0F1D45] p-4 text-center">
      {phase === "idle" || phase === "starting" ? (
        <>
          <p className="text-[15px] text-[#C9D5EC]">Sing or hum anything you like. It can be a song, a chorus or a prayer in song. Up to {MAX_SING_SECONDS / 60} minutes.</p>
          <button type="button" onClick={() => void start()} disabled={phase === "starting"} className="fg-btn mx-auto mt-4 justify-center disabled:opacity-60">
            {phase === "starting" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mic className="mr-2 h-4 w-4" />}
            {phase === "starting" ? "Opening the microphone" : "Start singing"}
          </button>
        </>
      ) : null}

      {phase === "recording" && (
        <>
          <p className="text-3xl font-bold tabular-nums text-white" role="timer" aria-label="Recording time">{clock(seconds)}</p>
          <div className="mx-auto mt-3 h-2.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10" role="meter" aria-label="Sound level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
            <div className="h-full rounded-full bg-[#7DD3FC] transition-[width] duration-100" style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
          <p className="mt-3 text-sm text-[#B9C7E4]">{seconds < minSeconds ? `Keep singing: ${Math.ceil(minSeconds - seconds)} more seconds to count for today.` : "This is long enough to count for today. Stop when you are done."}</p>
          <button type="button" onClick={() => void finish()} className="fg-btn mx-auto mt-4 justify-center">
            <Square className="mr-2 h-4 w-4" />Stop
          </button>
        </>
      )}

      {phase === "saving" && (
        <p className="flex items-center justify-center gap-2 text-[15px] text-[#C9D5EC]"><Loader2 className="h-4 w-4 animate-spin" />Saving your recording</p>
      )}

      {phase === "review" && (
        <>
          <p className="text-[15px] text-white">Your recording: {clock(seconds)}</p>
          <audio controls src={previewUrl} className="mx-auto mt-3 w-full" />
          {seconds < minSeconds && <p className="mt-2 text-sm text-amber-200">Under {minSeconds} seconds will be saved but will not count for today.</p>}
          <button type="button" onClick={again} className="mx-auto mt-3 inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-[#C9D5EC] hover:bg-white/10">
            <RotateCcw className="h-4 w-4" />Sing again
          </button>
        </>
      )}

      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 px-3 py-2 text-sm text-rose-100">{error}</p>}
    </div>
  );
}
