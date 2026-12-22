import { Download, Loader2, Music4, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { saveBlob } from "../lib/download";
import { decodeSongAudio, formatTime } from "../lib/sampleSlice";
import { audioBufferToWavBlob } from "../lib/studioAudio";
import { practiceChannels } from "../lib/timeStretch";
import type { Track } from "../types";

interface PracticePanelProps {
  track: Track;
  onToast?: (text: string, type?: "ok" | "err") => void;
}

/** Choir practice: hear the song slower or in another key, repeat one part, and save it for the choir. */
export function PracticePanel({ track, onToast }: PracticePanelProps) {
  const [open, setOpen] = useState(false);
  const [speed, setSpeed] = useState(100);
  const [key, setKey] = useState(0);
  const [length, setLength] = useState(track.durationSec || 0);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(track.durationSec || 0);
  const [busy, setBusy] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const original = useRef<AudioBuffer | null>(null);
  const made = useRef<{ id: string; buffer: AudioBuffer } | null>(null);
  const player = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode } | null>(null);
  const job = useRef(0);

  const stop = () => {
    const p = player.current;
    player.current = null;
    if (p) {
      p.src.onended = null;
      void p.ctx.close().catch(() => {});
    }
    setPlaying(false);
  };

  useEffect(() => {
    job.current++;
    stop();
    original.current = null;
    made.current = null;
    setOpen(false);
    setBusy(null);
    setSpeed(100);
    setKey(0);
    setLength(track.durationSec || 0);
    setFrom(0);
    setTo(track.durationSec || 0);
    return () => {
      job.current++;
      stop();
    };
  }, [track.id, track.durationSec]);

  /** The song at the chosen speed and key. Kept until one of them changes. */
  const make = async (): Promise<AudioBuffer | null> => {
    const id = `${speed}/${key}`;
    if (made.current?.id === id) return made.current.buffer;
    const mine = ++job.current;
    setBusy(0);
    try {
      const song = (original.current ??= await decodeSongAudio(track.audioUrl));
      if (mine !== job.current) return null;
      setLength(song.duration);
      setTo((t) => (t <= 0 || t > song.duration ? song.duration : t));
      const channels = Array.from({ length: Math.min(2, song.numberOfChannels) }, (_, c) => song.getChannelData(c));
      const out = await practiceChannels(channels, song.sampleRate, { speed: speed / 100, semitones: key }, (d) => mine === job.current && setBusy(d), () => mine !== job.current);
      const buffer = new AudioBuffer({ length: out[0].length, numberOfChannels: out.length, sampleRate: song.sampleRate });
      out.forEach((c, i) => buffer.copyToChannel(c, i));
      made.current = { id, buffer };
      return buffer;
    } catch (err) {
      if (mine === job.current) onToast?.(err instanceof Error ? err.message : "Could not open this song.", "err");
      return null;
    } finally {
      if (mine === job.current) setBusy(null);
    }
  };

  const play = async () => {
    if (playing) return stop();
    // Opened on the tap, or phones keep the sound off.
    const ctx = new AudioContext();
    const buffer = await make();
    if (!buffer) return void ctx.close();
    await ctx.resume();
    const rate = buffer.duration / (original.current?.duration || buffer.duration);
    const start = Math.min(from, Math.max(0, length - 1)) * rate;
    const end = Math.max(start + 1, Math.min(buffer.duration, (to || length) * rate));
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = start;
    src.loopEnd = end;
    src.connect(ctx.destination);
    src.start(0, start);
    player.current = { ctx, src };
    setPlaying(true);
    const began = ctx.currentTime;
    const tick = () => {
      if (player.current?.src !== src) return;
      setAt((start + ((ctx.currentTime - began) % (end - start))) / rate);
      requestAnimationFrame(tick);
    };
    tick();
  };

  const save = async () => {
    const buffer = await make();
    if (!buffer) return;
    const notes = [speed !== 100 ? `${speed} percent speed` : "", key ? `key ${key > 0 ? "up" : "down"} ${Math.abs(key)}` : ""].filter(Boolean).join(" ");
    saveBlob(audioBufferToWavBlob(buffer), `${track.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) || "song"} practice ${notes}`.trim() + ".wav");
    onToast?.("Practice track saved.");
  };

  const change = (fn: () => void) => {
    stop();
    fn();
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full flex items-center gap-3 rounded-lg border border-white/[0.08] bg-[#090C11] p-3 text-left hover:bg-white/[0.04]">
        <Music4 className="h-4 w-4 shrink-0 text-[#7DD3FC]" />
        <span>
          <span className="block text-xs font-semibold text-white">Choir practice</span>
          <span className="block text-[11px] text-slate-400">Slow it down, change the key, repeat one part</span>
        </span>
      </button>
    );
  }

  const slider = "studio-slider w-full h-7";
  return (
    <section aria-label="Choir practice" className="space-y-3 rounded-lg border border-white/[0.08] bg-[#090C11] p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-white">Choir practice</h3>
        <button type="button" onClick={() => change(() => setOpen(false))} className="text-[11px] text-slate-400 hover:text-white">
          Close
        </button>
      </div>
      <label className="block text-xs text-slate-300">
        <span className="flex justify-between">
          <span>Speed</span>
          <span className="font-mono text-[#7DD3FC]">{speed}%</span>
        </span>
        <input type="range" min={50} max={125} step={5} value={speed} onChange={(e) => change(() => setSpeed(+e.target.value))} className={slider} />
      </label>
      <label className="block text-xs text-slate-300">
        <span className="flex justify-between">
          <span>Key</span>
          <span className="font-mono text-[#7DD3FC]">{key === 0 ? "same" : `${key > 0 ? "+" : "−"}${Math.abs(key)} ${Math.abs(key) === 1 ? "half step" : "half steps"}`}</span>
        </span>
        <input type="range" min={-6} max={6} step={1} value={key} onChange={(e) => change(() => setKey(+e.target.value))} className={slider} />
      </label>
      {length > 4 && (
        <fieldset className="space-y-1">
          <legend className="text-xs text-slate-300">
            Repeat from {formatTime(from)} to {formatTime(to || length)}
          </legend>
          <input type="range" aria-label="Repeat from" min={0} max={Math.floor(length)} step={1} value={from} onChange={(e) => change(() => setFrom(Math.min(+e.target.value, (to || length) - 2)))} className={slider} />
          <input type="range" aria-label="Repeat to" min={0} max={Math.ceil(length)} step={1} value={to || length} onChange={(e) => change(() => setTo(Math.min(length, Math.max(+e.target.value, from + 2))))} className={slider} />
        </fieldset>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => void play()} disabled={busy !== null} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#7DD3FC] text-xs font-semibold text-[#0A0D12] hover:bg-[#BAE6FD] disabled:bg-[#1E293B] disabled:text-slate-300">
          {busy !== null ? <Loader2 className="h-4 w-4 animate-spin" /> : playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          {busy !== null ? `Getting ready ${Math.round(busy * 100)}%` : playing ? `Stop ${formatTime(at)}` : "Play practice"}
        </button>
        <button type="button" onClick={() => void save()} disabled={busy !== null} className="flex h-10 items-center justify-center gap-2 rounded-lg border border-white/[0.12] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.06] disabled:opacity-50">
          <Download className="h-4 w-4" />
          Save for choir
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-slate-400">Made on your device. It uses no credits, and your song stays as it is.</p>
    </section>
  );
}
