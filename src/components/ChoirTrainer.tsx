import { Loader2, Pause, Play, Send, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SongMusic } from "../lib/chordFinder";
import { fixOctaves, guideTone, PART_NAMES, PARTS, singPart, solfaLine, sungNotes, writeParts, type ChoirNote, type Part } from "../lib/choirParts";
import { getStems } from "../lib/choirStems";
import { keyTitle, namedLines } from "../lib/chordSheet";
import { safeFileName, saveBlob } from "../lib/download";
import { limitWait, wavToMp3 } from "../lib/freeSinger";
import { getLineTimes, lineNow } from "../lib/lineTimes";
import { breathe, detectPitch, mixToMono } from "../lib/pitchCorrect";
import { decodeAt, songMusic, WORK_RATE } from "../lib/songMusic";
import { audioBufferToWavBlob } from "../lib/studioAudio";
import { practiceChannels } from "../lib/timeStretch";
import type { Track } from "../types";

interface Props {
  track: Track;
  onTimes: (trackId: string, times: number[]) => void;
  onToast: (text: string, type?: "ok" | "err") => void;
  onConnect: () => void;
  onClose: () => void;
}
interface Ready {
  music: SongMusic;
  choir: ChoirNote[];
  band: AudioBuffer;
  sung: Record<Part, Float32Array>;
}

const formatTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const MODES = {
  learn: { name: "Learn my part", hint: "Your part is loud. The others and the band are soft." },
  sing: { name: "I sing it", hint: "Your part is silent, so you sing it with the others." },
  all: { name: "All four", hint: "The whole choir with the band." },
  band: { name: "Band only", hint: "No voices. Good for singing in church." },
} as const;
type Mode = keyof typeof MODES;
const SIDE: Record<Part, number> = { soprano: -0.45, alto: 0.45, tenor: -0.2, bass: 0.15 };

/** Teaches the four choir parts of a song: hear your part, see it in sol-fa, then sing it with the others. */
export function ChoirTrainer({ track, onTimes, onToast, onConnect, onClose }: Props) {
  const [ready, setReady] = useState<Ready | null>(null);
  const [status, setStatus] = useState("Opening the song");
  const [problem, setProblem] = useState<{ text: string; connect: boolean } | null>(null);
  const [times, setTimes] = useState<number[]>([]);
  const [part, setPart] = useState<Part>("soprano");
  const [mode, setMode] = useState<Mode>("learn");
  const [guide, setGuide] = useState(true);
  const [speed, setSpeed] = useState(100);
  const [section, setSection] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState("");
  const [t, setT] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const clock = useRef({ began: 0, start: 0, from: 0, to: 0, rate: 1 });
  const made = useRef<{ id: string; buffer: AudioBuffer } | null>(null);
  const job = useRef(0);
  const gone = useRef(false);
  const box = useRef<HTMLDivElement | null>(null);
  const rows = useRef<Array<HTMLLIElement | null>>([]);

  const lines = useMemo(() => namedLines(track.lyrics || ""), [track.lyrics]);
  const timed = times.length === lines.length && lines.length > 0;
  const length = ready?.band.duration || track.durationSec || 0;
  const sections = useMemo(() => {
    if (!timed) return [];
    const starts = lines.map((l, i) => ({ name: l.section, i })).filter((l) => l.name);
    return starts.map((s, n) => ({ name: s.name, from: Math.max(0, times[s.i] - 0.4), to: n + 1 < starts.length ? times[starts[n + 1].i] - 0.3 : length }));
  }, [timed, lines, times, length]);

  const load = async () => {
    setProblem(null);
    const say = (s: string) => !gone.current && setStatus(s);
    try {
      const [{ singer, band: bandFile }, whole] = await Promise.all([getStems(track.audioUrl, say), songMusic(track)]);
      if (gone.current) return;
      say("Finding the notes");
      const [lead, band] = [await decodeAt(await singer.arrayBuffer()), await decodeAt(await bandFile.arrayBuffer())];
      const mono = mixToMono(lead);
      const pitch = fixOctaves(await detectPitch(mono, WORK_RATE, breathe));
      if (pitch.hz.filter(Boolean).length < 300) throw new Error("No clear singing was heard in this song, so the parts cannot be made.");
      const choir = writeParts(sungNotes(pitch, whole.music), whole.music);
      const sung = {} as Record<Part, Float32Array>;
      for (const p of PARTS) {
        say(`Singing the ${PART_NAMES[p].toLowerCase()}`);
        sung[p] = await singPart(mono, pitch, choir, p);
        if (gone.current) return;
      }
      if (lines.length) {
        say("Placing the words");
        const r = await getLineTimes(track, track.durationSec || band.duration);
        if (gone.current) return;
        setTimes(r.times);
        if (!r.guessed) onTimes(track.id, r.times);
      }
      setReady({ music: whole.music, choir, band, sung });
    } catch (err) {
      if (gone.current) return;
      const why = err instanceof Error ? err.message : "";
      const wait = limitWait(why);
      setProblem(
        wait !== null
          ? { text: `Today's free time for splitting songs is finished.${wait ? ` More in about ${wait}.` : ""} Connect a free Hugging Face account to get more now.`, connect: true }
          : { text: why || "The parts could not be made. Please try again.", connect: false }
      );
    }
  };
  const quiet = () => {
    const s = src.current;
    src.current = null;
    if (s) {
      s.onended = null;
      s.stop();
      s.disconnect();
    }
  };
  useEffect(() => {
    gone.current = false;
    box.current?.focus();
    void load();
    return () => {
      gone.current = true;
      job.current++;
      quiet();
      void ctx.current?.close().catch(() => {});
      ctx.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track.id]);

  /** The chosen voices and the band in one sound, at the chosen speed. */
  const mix = async (r: Ready, mine: number): Promise<AudioBuffer | null> => {
    const id = `${part}/${mode}/${guide}/${speed}`;
    if (made.current?.id === id) return made.current.buffer;
    setBusy("Getting ready");
    await breathe();
    const n = r.band.length;
    const out = [new Float32Array(n), new Float32Array(n)];
    const add = (sound: Float32Array, gain: number, side = 0) => {
      const l = gain * Math.min(1, 1 - side);
      const q = gain * Math.min(1, 1 + side);
      for (let i = 0, end = Math.min(n, sound.length); i < end; i++) {
        out[0][i] += sound[i] * l;
        out[1][i] += sound[i] * q;
      }
    };
    const bandLevel = { learn: 0.28, sing: 0.7, all: 0.6, band: 1 }[mode];
    for (const c of [0, 1]) {
      const d = r.band.getChannelData(Math.min(c, r.band.numberOfChannels - 1));
      for (let i = 0; i < n; i++) out[c][i] += d[i] * bandLevel;
    }
    if (mode !== "band")
      for (const p of PARTS) {
        const own = p === part;
        const level = mode === "learn" ? (own ? 1.5 : 0.2) : mode === "sing" ? (own ? 0 : 0.8) : 0.9;
        if (level) add(r.sung[p], level, mode === "learn" && own ? 0 : SIDE[p]);
      }
    if (guide && mode === "learn") add(guideTone(r.choir, part, n, WORK_RATE), 0.55);
    let peak = 0.95;
    for (const c of out) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(c[i]));
    if (peak > 0.95) for (const c of out) for (let i = 0; i < n; i++) c[i] *= 0.95 / peak;
    const slow = speed === 100 ? out : await practiceChannels(out, WORK_RATE, { speed: speed / 100, semitones: 0 }, (d) => mine === job.current && setBusy(`Getting ready ${Math.round(d * 100)}%`), () => mine !== job.current);
    if (mine !== job.current) return null;
    const buffer = new AudioBuffer({ length: slow[0].length, numberOfChannels: 2, sampleRate: WORK_RATE });
    slow.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    made.current = { id, buffer };
    return buffer;
  };

  const start = async (at: number) => {
    if (!ready) return;
    const mine = ++job.current;
    // Opened on the tap, or phones keep the sound off.
    const c = (ctx.current ??= new AudioContext());
    void c.resume();
    quiet();
    try {
      const buffer = await mix(ready, mine);
      if (!buffer || mine !== job.current) return;
      const rate = buffer.duration / ready.band.duration;
      const loop = sections[section];
      const from = loop ? loop.from : 0;
      const to = loop ? loop.to : ready.band.duration;
      const begin = at >= from && at < to - 0.5 ? at : from;
      const s = c.createBufferSource();
      s.buffer = buffer;
      s.loop = Boolean(loop);
      s.loopStart = from * rate;
      s.loopEnd = to * rate;
      s.connect(c.destination);
      s.onended = () => {
        src.current = null;
        setPlaying(false);
        setT(0);
      };
      s.start(0, begin * rate);
      src.current = s;
      clock.current = { began: c.currentTime, start: begin, from, to, rate };
      setPlaying(true);
    } catch {
      if (mine === job.current) onToast("The sound could not be made on this phone. Close other apps and try again.", "err");
      setPlaying(false);
    } finally {
      if (mine === job.current) setBusy("");
    }
  };
  const stop = () => {
    job.current++;
    quiet();
    setBusy("");
    setPlaying(false);
  };

  // A change while it plays is heard at once, from the same place in the song.
  const first = useRef(true);
  useEffect(() => {
    setFile(null);
    if (first.current) return void (first.current = false);
    if (playing) void start(t);
    else if (sections[section]) setT(sections[section].from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part, mode, guide, speed, section]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const k = clock.current;
      const c = ctx.current;
      if (c && src.current) {
        let at = k.start + (c.currentTime - k.began) / k.rate;
        if (at >= k.to) at = k.from + ((at - k.from) % (k.to - k.from));
        setT(at);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const now = timed ? lineNow(times, t) : -1;
  useEffect(() => {
    if (playing && now >= 0) rows.current[now]?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [now, playing]);
  const notes = useMemo(() => (ready && timed ? lines.map((_, i) => solfaLine(ready.choir, part, ready.music, times[i] - 0.3, i + 1 < lines.length ? times[i + 1] - 0.3 : Infinity)) : []), [ready, timed, lines, times, part]);

  const makeFile = async () => {
    if (!ready) return;
    const mine = ++job.current;
    quiet();
    setPlaying(false);
    try {
      const buffer = await mix(ready, mine);
      if (!buffer) return;
      setBusy("Making the file");
      const { mp3 } = await wavToMp3(await audioBufferToWavBlob(buffer).arrayBuffer(), 96);
      if (mine !== job.current) return;
      const what = mode === "band" ? "band" : mode === "all" ? "choir" : mode === "sing" ? `without ${part}` : part;
      setFile(new File([mp3], safeFileName(`${track.title} ${what}`, "mp3"), { type: "audio/mpeg" }));
    } catch {
      onToast("The file could not be made. Please try again.", "err");
    } finally {
      if (mine === job.current) setBusy("");
    }
  };
  const send = async () => {
    if (!file) return;
    if (!navigator.canShare?.({ files: [file] })) {
      saveBlob(file, file.name);
      return onToast("Saved to your device. Open WhatsApp and attach it from there.");
    }
    await navigator.share({ files: [file], text: `${track.title}, ${mode === "learn" ? `${PART_NAMES[part]} part` : MODES[mode].name.toLowerCase()}. Made with FrostGospel: https://frostgospel.com` }).catch((err: unknown) => {
      if (!(err instanceof DOMException && err.name === "AbortError")) saveBlob(file, file.name);
    });
  };

  const pick = (on: boolean) => `h-11 rounded-lg text-xs font-medium ${on ? "bg-white text-[#0A0D12]" : "bg-white/[0.08] text-slate-200 hover:bg-white/[0.14]"}`;
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Choir parts of ${track.title}`} onKeyDown={(e) => e.key === "Escape" && onClose()} className="fixed inset-0 z-[150] flex flex-col overflow-hidden bg-[#07090D] text-white outline-none">
      <header className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] px-4 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-sm font-semibold">{track.title}</h2>
          <p className="text-xs text-slate-400">{ready ? `Choir parts, ${keyTitle(ready.music, 0)}` : "Choir parts"}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close the choir parts" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </header>

      {!ready ? (
        <div className="grid flex-1 place-items-center px-6 text-center">
          {problem ? (
            <div className="max-w-sm space-y-4">
              <p role="alert" className="text-sm leading-relaxed text-slate-200">{problem.text}</p>
              <div className="flex justify-center gap-2">
                {problem.connect && (
                  <button type="button" onClick={onConnect} className="h-11 rounded-full bg-[#7DD3FC] px-5 text-sm font-semibold text-[#07131C]">
                    Connect Hugging Face
                  </button>
                )}
                <button type="button" onClick={() => void load()} className="h-11 rounded-full bg-white/10 px-5 text-sm hover:bg-white/20">
                  Try again
                </button>
              </div>
            </div>
          ) : (
            <div role="status" className="space-y-2">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#7DD3FC]" />
              <p className="text-sm text-slate-200">{status}</p>
              <p className="text-xs text-slate-400">The first time takes about a minute. After that this song opens quickly.</p>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="shrink-0 space-y-2 px-4 py-3">
            <div role="group" aria-label="Your part" className="mx-auto grid max-w-2xl grid-cols-4 gap-1.5">
              {PARTS.map((p) => (
                <button key={p} type="button" aria-pressed={part === p} onClick={() => setPart(p)} className={pick(part === p)}>
                  {PART_NAMES[p]}
                </button>
              ))}
            </div>
            <div role="group" aria-label="How to practise" className="mx-auto grid max-w-2xl grid-cols-4 gap-1.5">
              {(Object.keys(MODES) as Mode[]).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`${pick(mode === m)} px-1 leading-tight`}>
                  {MODES[m].name}
                </button>
              ))}
            </div>
            <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-200">
              <label className="flex items-center gap-2">
                Speed
                <select value={speed} onChange={(e) => setSpeed(+e.target.value)} className="h-10 rounded-lg border border-white/[0.14] bg-[#11151D] px-2">
                  {[100, 90, 80, 70, 60].map((s) => (
                    <option key={s} value={s}>
                      {s === 100 ? "Normal" : `${s}%`}
                    </option>
                  ))}
                </select>
              </label>
              {sections.length > 1 && (
                <label className="flex min-w-0 items-center gap-2">
                  Repeat
                  <select value={section} onChange={(e) => setSection(+e.target.value)} className="h-10 max-w-[9rem] rounded-lg border border-white/[0.14] bg-[#11151D] px-2">
                    <option value={-1}>Nothing</option>
                    {sections.map((s, i) => (
                      <option key={i} value={i}>
                        {s.name} {formatTime(s.from)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {mode === "learn" && (
                <label className="flex h-10 items-center gap-2">
                  <input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} className="h-5 w-5 accent-[#7DD3FC]" />
                  Helping tone
                </label>
              )}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
            {timed ? (
              <ol className="mx-auto max-w-2xl space-y-1">
                {lines.map((l, i) => (
                  <li key={i} ref={(el) => void (rows.current[i] = el)} className={`rounded-lg px-2 py-1.5 ${i === now && playing ? "bg-white/[0.08]" : ""}`}>
                    {l.section && <h3 className="pb-1 pt-3 text-xs font-semibold text-[#FBBF24]">{l.section}</h3>}
                    <button type="button" onClick={() => (playing ? void start(times[i] - 0.1) : setT(Math.max(0, times[i] - 0.1)))} className="block w-full text-left">
                      <span className="block text-base leading-snug text-slate-100">{l.text}</span>
                      {mode !== "band" && <span className="block text-base font-semibold leading-snug text-[#7DD3FC]">{notes[i]}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mx-auto max-w-2xl break-words text-base font-semibold leading-loose text-[#7DD3FC]">{solfaLine(ready.choir, part, ready.music, 0, Infinity)}</p>
            )}
            <p className="mx-auto max-w-2xl px-2 pt-5 text-xs leading-relaxed text-slate-400">
              The blue letters are tonic sol-fa for {PART_NAMES[part].toLowerCase()}. A mark above (d') is the higher one, a comma (s,) is the lower one. FrostGospel writes the parts from the tune and the chords, so your choir master can still change a note.
            </p>
          </div>
          <footer className="shrink-0 space-y-2 border-t border-white/[0.08] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
            <p aria-live="polite" className="text-center text-xs text-slate-300">{busy || MODES[mode].hint}</p>
            <div className="mx-auto flex max-w-2xl items-center gap-3">
              <button type="button" onClick={() => (playing || busy ? stop() : void start(t))} aria-label={busy ? "Stop" : playing ? "Pause" : "Play"} className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-[#0A0D12] hover:bg-[#7DD3FC]">
                {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : playing ? <Pause className="h-6 w-6 fill-current" /> : <Play className="ml-0.5 h-6 w-6 fill-current" />}
              </button>
              <input
                type="range"
                aria-label="Place in the song"
                min={0}
                max={Math.floor(length)}
                step={1}
                value={Math.min(t, length)}
                onChange={(e) => (playing ? void start(+e.target.value) : setT(+e.target.value))}
                className="studio-slider h-7 min-w-0 flex-1"
              />
              <span className="w-10 text-right font-mono text-xs text-slate-300">{formatTime(t)}</span>
              {file ? (
                <button type="button" onClick={() => void send()} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-[#7DD3FC] px-4 text-sm font-semibold text-[#07131C]">
                  <Send className="h-4 w-4" /> Send it
                </button>
              ) : (
                <button type="button" disabled={Boolean(busy)} onClick={() => void makeFile()} className="h-11 shrink-0 rounded-full bg-white/10 px-4 text-sm hover:bg-white/20 disabled:opacity-40">
                  Make MP3
                </button>
              )}
            </div>
          </footer>
        </>
      )}
    </div>,
    document.body
  );
}
