import { Activity, Loader2, Mic, Music2, Timer, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_A4, MAX_A4, MIN_A4 } from "../lib/concertPitch";
import { micErrorText, openMic, runTimingTest } from "../lib/studioRecorder";
import {
  BEATS_PER_BAR,
  CLICK_SOUNDS,
  MAX_LATENCY_MS,
  playClick,
  type ClickSound,
  type StudioSettings as Settings,
} from "../lib/studioSettings";
import { noteHz, noteLabel, pitchOf, readNote, TUNINGS, type TunerReading, type TuningId } from "../lib/tuner";

export type SettingsTab = "tuner" | "click" | "mic" | "timing";

interface Props {
  tab: SettingsTab;
  settings: Settings;
  bpm: number;
  metronomeOn: boolean;
  onTab: (tab: SettingsTab) => void;
  onChange: (patch: Partial<Settings>) => void;
  onMetronome: (on: boolean) => void;
  getAudioCtx: () => Promise<AudioContext>;
  onClose: () => void;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Mic }> = [
  { id: "tuner", label: "Tuner", icon: Music2 },
  { id: "click", label: "Metronome", icon: Timer },
  { id: "mic", label: "Microphone", icon: Mic },
  { id: "timing", label: "Timing", icon: Activity },
];
const FIELD = "w-full bg-[#0A0D12] border border-white/10 rounded-lg px-3 py-2 text-sm text-white";
const PRIMARY =
  "inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-sm font-semibold disabled:opacity-50";
const QUIET = "px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-sm text-slate-200 disabled:opacity-50";

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-white">{title}</p>
      {children}
      {hint && <p className="text-xs text-slate-400 leading-relaxed">{hint}</p>}
    </div>
  );
}

function Choices<T extends string | number>({
  label, value, options, onPick,
}: { label: string; value: T; options: Array<[T, string]>; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onPick(v)}
          className={`px-3 py-2 rounded-lg text-sm border ${
            v === value
              ? "bg-[#7DD3FC]/15 border-[#7DD3FC]/50 text-[#BAE6FD]"
              : "bg-white/[0.04] border-white/[0.08] text-slate-300 hover:text-white"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Switch({ title, hint, on, onToggle }: { title: string; hint: string; on: boolean; onToggle: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={title}
      onClick={() => onToggle(!on)}
      className="w-full flex items-center justify-between gap-4 text-left"
    >
      <span>
        <span className="block text-sm font-medium text-white">{title}</span>
        <span className="block text-xs text-slate-400 leading-relaxed">{hint}</span>
      </span>
      <span className={`shrink-0 w-10 h-6 rounded-full p-0.5 ${on ? "bg-[#7DD3FC]" : "bg-white/20"}`}>
        <span className={`block w-5 h-5 rounded-full bg-[#0A0D12] ${on ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

/** Opens the microphone while `on`, and hands each piece of sound to `onSound`. */
function useMicListener(
  on: boolean,
  settings: Pick<Settings, "micId" | "micCleanup">,
  getAudioCtx: Props["getAudioCtx"],
  size: number,
  onSound: (samples: Float32Array<ArrayBuffer>, sampleRate: number) => void | Promise<void>,
  onError: (text: string) => void
) {
  const { micId, micCleanup } = settings;
  const handler = useRef(onSound);
  handler.current = onSound;
  const fail = useRef(onError);
  fail.current = onError;
  useEffect(() => {
    if (!on) return;
    let closed = false;
    let stream: MediaStream | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let timer = 0;
    void (async () => {
      try {
        const ctx = await getAudioCtx();
        stream = await openMic({ micId, micCleanup });
        if (closed) return stream.getTracks().forEach((t) => t.stop());
        source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = size;
        source.connect(analyser);
        const samples = new Float32Array(size);
        let busy = false;
        timer = window.setInterval(async () => {
          if (busy) return;
          busy = true;
          analyser.getFloatTimeDomainData(samples);
          await handler.current(samples, ctx.sampleRate);
          busy = false;
        }, 100);
      } catch (err) {
        if (!closed) fail.current(micErrorText(err));
      }
    })();
    return () => {
      closed = true;
      window.clearInterval(timer);
      source?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, micId, micCleanup, size]);
}

function TunerTab({ settings, onChange, getAudioCtx }: Pick<Props, "settings" | "onChange" | "getAudioCtx">) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState("");
  const [tuning, setTuning] = useState<TuningId>("any");
  const [reading, setReading] = useState<TunerReading | null>(null);
  const smoothHz = useRef(0);
  const silent = useRef(0);

  useMicListener(
    on,
    { micId: settings.micId, micCleanup: false },
    getAudioCtx,
    8192,
    async (samples, rate) => {
      const hz = await pitchOf(samples, rate);
      if (!hz) {
        // Keep the last note on screen for a moment, so it can be read after the string fades.
        if (++silent.current > 15) setReading(null);
        return;
      }
      silent.current = 0;
      const near = smoothHz.current > 0 && Math.abs(12 * Math.log2(hz / smoothHz.current)) < 0.6;
      smoothHz.current = near ? smoothHz.current * 0.6 + hz * 0.4 : hz;
      setReading(readNote(smoothHz.current, tuning));
    },
    (text) => {
      setError(text);
      setOn(false);
    }
  );

  const playNote = async (midi: number) => {
    const ctx = await getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = noteHz(midi);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 2);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 2.05);
  };

  const cents = reading?.cents ?? 0;
  const good = reading !== null && Math.abs(cents) <= 5;
  const strings: readonly number[] = TUNINGS[tuning].strings;
  const advice = !on
    ? "Press Start, then sing or play one note."
    : !reading
      ? "Listening... sing or play one note."
      : good
        ? "In tune"
        : tuning === "any"
          ? cents < 0 ? "Too low" : "Too high"
          : cents < 0 ? "Too low: tighten the string" : "Too high: loosen the string";

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#0A0D12] border border-white/[0.08] px-4 pt-4 pb-5 text-center">
        <svg viewBox="0 0 240 96" className="w-full max-w-xs mx-auto" aria-hidden="true">
          <path d="M20 78 A130 130 0 0 1 220 78" fill="none" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
          <path d="M108 31.6 A130 130 0 0 1 132 31.6" fill="none" stroke="#34D399" strokeWidth="5" strokeLinecap="round" />
          <line
            x1="120" y1="94" x2="120" y2="37"
            stroke={reading ? (good ? "#34D399" : "#FBBF24") : "#475569"}
            strokeWidth="3" strokeLinecap="round"
            style={{
              transform: `rotate(${Math.max(-50, Math.min(50, cents))}deg)`,
              transformOrigin: "120px 94px",
              transition: "transform 120ms linear",
            }}
          />
        </svg>
        <p className={`text-5xl font-display font-semibold ${good ? "text-emerald-400" : "text-white"}`} data-testid="tuner-note">
          {reading ? reading.note : "–"}
          {reading && <span className="text-xl text-slate-400">{reading.octave}</span>}
        </p>
        <p className="mt-1 font-mono tabular-nums text-xs text-slate-400">
          {reading ? `${reading.hz.toFixed(1)} Hz · ${cents > 0 ? "+" : ""}${cents} cents` : "\u00a0"}
        </p>
        <p aria-live="polite" className={`mt-2 text-sm ${good ? "text-emerald-300" : "text-slate-300"}`}>{advice}</p>
        <button
          type="button"
          onClick={() => {
            setError("");
            setReading(null);
            setOn((v) => !v);
          }}
          className={`${PRIMARY} mt-4`}
        >
          <Mic className="w-4 h-4" />
          {on ? "Stop tuner" : "Start tuner"}
        </button>
        {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
      </div>

      <Row title="What are you tuning?">
        <Choices
          label="What are you tuning?"
          value={tuning}
          options={(Object.keys(TUNINGS) as TuningId[]).map((id) => [id, TUNINGS[id].label])}
          onPick={(id) => {
            setTuning(id);
            setReading(null);
          }}
        />
        {strings.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1.5">
            {strings.map((midi) => (
              <button
                key={midi}
                type="button"
                onClick={() => void playNote(midi)}
                aria-label={`Play ${noteLabel(midi)}`}
                className={`inline-flex items-center gap-1.5 ${QUIET} ${reading?.midi === midi ? "ring-1 ring-[#7DD3FC]" : ""}`}
              >
                <Volume2 className="w-3.5 h-3.5 text-[#7DD3FC]" />
                {noteLabel(midi)}
              </button>
            ))}
          </div>
        )}
      </Row>

      <Row
        title={`Concert pitch: A = ${settings.a4} Hz`}
        hint="440 is the normal setting. It changes the tuner, Tune voice, the keyboard, and new loops and sounds. Songs already made stay the same."
      >
        <div className="flex items-center gap-2">
          <input
            type="range" min={MIN_A4} max={MAX_A4} step={1} value={settings.a4}
            aria-label="Concert pitch in Hz"
            onChange={(e) => onChange({ a4: parseInt(e.target.value, 10) })}
            className="studio-slider flex-1 h-7"
          />
          <button type="button" className={QUIET} disabled={settings.a4 === DEFAULT_A4} onClick={() => onChange({ a4: DEFAULT_A4 })}>
            Reset
          </button>
        </div>
      </Row>
    </div>
  );
}

function ClickTab({ settings, bpm, metronomeOn, onChange, onMetronome, getAudioCtx }: Omit<Props, "tab" | "onTab" | "onClose">) {
  const preview = async (patch: Partial<Settings> = {}) => {
    const s = { ...settings, ...patch };
    const ctx = await getAudioCtx();
    const beat = 60 / bpm;
    for (let i = 0; i < s.beatsPerBar; i++) {
      playClick(ctx, ctx.currentTime + 0.05 + i * beat, i === 0, s.clickSound, s.clickVolume);
    }
  };
  return (
    <div className="space-y-5">
      <Switch title="Metronome" hint="A steady click while you play and record." on={metronomeOn} onToggle={onMetronome} />
      <Row title="Count-in before recording" hint="Clicks first, so you know when to start singing.">
        <Choices
          label="Count-in before recording"
          value={settings.countInBars}
          options={[[0, "Off"], [1, "1 bar"], [2, "2 bars"]]}
          onPick={(countInBars) => onChange({ countInBars })}
        />
      </Row>
      <Row title="Beats in a bar" hint="4 for most songs, 3 for waltz-time hymns, 6 for 6/8 praise. The drum machine always plays in 4.">
        <Choices
          label="Beats in a bar"
          value={settings.beatsPerBar}
          options={BEATS_PER_BAR.map((n) => [n, String(n)] as [number, string])}
          onPick={(beatsPerBar) => onChange({ beatsPerBar })}
        />
      </Row>
      <Row title="Click sound">
        <Choices
          label="Click sound"
          value={settings.clickSound}
          options={Object.entries(CLICK_SOUNDS) as Array<[ClickSound, string]>}
          onPick={(clickSound) => {
            onChange({ clickSound });
            void preview({ clickSound });
          }}
        />
      </Row>
      <Row title={`Click volume: ${settings.clickVolume}%`}>
        <div className="flex items-center gap-2">
          <input
            type="range" min={0} max={100} step={5} value={settings.clickVolume}
            aria-label="Click volume"
            onChange={(e) => onChange({ clickVolume: parseInt(e.target.value, 10) })}
            className="studio-slider flex-1 h-7"
          />
          <button type="button" className={QUIET} onClick={() => void preview()}>Listen</button>
        </div>
      </Row>
      <Switch
        title="Follow the playhead"
        hint="The timeline scrolls along while the song plays."
        on={settings.followPlayhead}
        onToggle={(followPlayhead) => onChange({ followPlayhead })}
      />
    </div>
  );
}

function MicTab({ settings, onChange, getAudioCtx }: Pick<Props, "settings" | "onChange" | "getAudioCtx">) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);

  const refresh = useCallback(async () => {
    const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []);
    setMics((all || []).filter((d) => d.kind === "audioinput" && d.deviceId));
  }, []);
  useEffect(() => void refresh(), [refresh]);

  useMicListener(
    on, settings, getAudioCtx, 2048,
    (samples) => {
      if (mics.length === 0 || !mics[0].label) void refresh();
      let peak = 0;
      for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
      setLevel((prev) => Math.max(peak, prev * 0.8));
    },
    (text) => {
      setError(text);
      setOn(false);
    }
  );

  const db = 20 * Math.log10(Math.max(level, 0.0001));
  const advice =
    !on ? "Press the button and sing at your normal volume."
    : db < -45 ? "Very quiet. Come closer or sing louder."
    : db < -30 ? "A little quiet. Come a bit closer."
    : db > -2 ? "Too loud. Move back a little."
    : "Good level.";

  return (
    <div className="space-y-5">
      <Row title="Check your microphone">
        <div className="h-3 rounded-full bg-white/[0.08] overflow-hidden" role="meter" aria-label="Microphone level" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(-60, db))}>
          <div
            className={`h-full ${db > -2 ? "bg-rose-400" : db < -30 ? "bg-amber-300" : "bg-emerald-400"}`}
            style={{ width: `${on ? Math.max(0, Math.min(100, ((db + 60) / 60) * 100)) : 0}%`, transition: "width 90ms linear" }}
          />
        </div>
        <p aria-live="polite" className="text-sm text-slate-300">{advice}</p>
        <button
          type="button"
          className={PRIMARY}
          onClick={() => {
            setError("");
            setLevel(0);
            setOn((v) => !v);
          }}
        >
          <Mic className="w-4 h-4" />
          {on ? "Stop checking" : "Check my mic"}
        </button>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      </Row>

      <Row title="Which microphone?" hint={mics.some((m) => m.label) ? undefined : "Names appear after you check your mic once."}>
        <select aria-label="Which microphone?" className={FIELD} value={settings.micId} onChange={(e) => onChange({ micId: e.target.value })}>
          <option value="">Normal microphone</option>
          {mics.filter((m) => m.deviceId !== "default").map((m, i) => (
            <option key={m.deviceId} value={m.deviceId}>{m.label || `Microphone ${i + 1}`}</option>
          ))}
        </select>
      </Row>

      <Row
        title="Sound"
        hint={
          settings.micCleanup
            ? "Removes echo and noise like a phone call. Use it in a noisy place without headphones. Singing can sound thin."
            : "Best for singing and instruments. Use headphones, so the song does not leak into your voice."
        }
      >
        <Choices
          label="Sound"
          value={settings.micCleanup ? "call" : "studio"}
          options={[["studio", "Studio (natural)"], ["call", "Noisy room"]]}
          onPick={(v) => onChange({ micCleanup: v === "call" })}
        />
      </Row>
      <Switch
        title="Hear myself while recording"
        hint="Only with headphones. Without them it can make a loud squeal. Some phones add a small delay."
        on={settings.monitor}
        onToggle={(monitor) => onChange({ monitor })}
      />
    </div>
  );
}

function TimingTab({ settings, onChange, getAudioCtx }: Pick<Props, "settings" | "onChange" | "getAudioCtx">) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const ms = await runTimingTest(await getAudioCtx(), settings.micId);
      if (ms === null) {
        setMessage({ ok: false, text: "Could not hear the beeps clearly. Unplug headphones, turn the volume up, go somewhere quiet, and try again." });
      } else {
        onChange({ latencyMs: ms });
        setMessage({ ok: true, text: `Done. Your recordings arrive ${ms} ms late, and will now be moved back onto the beat.` });
      }
    } catch (err) {
      setMessage({ ok: false, text: micErrorText(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <Row
        title="Does your voice land behind the beat?"
        hint="This plays six short beeps and listens for them, to measure how late this phone or computer records. Unplug headphones, turn the volume up and keep quiet for 6 seconds."
      >
        <button type="button" className={PRIMARY} disabled={busy} onClick={() => void run()}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}
          {busy ? "Listening..." : "Start timing test"}
        </button>
        {message && (
          <p role="status" className={`text-sm ${message.ok ? "text-emerald-300" : "text-rose-300"}`}>{message.text}</p>
        )}
      </Row>
      <Row
        title={settings.latencyMs === null ? "Correction: automatic guess" : `Correction: ${settings.latencyMs} ms`}
        hint="Higher moves new recordings earlier. Bluetooth headphones need much more than wired ones, so set it again when you change headphones."
      >
        <div className="flex items-center gap-2">
          <input
            type="range" min={0} max={MAX_LATENCY_MS} step={5} value={settings.latencyMs ?? 0}
            aria-label="Timing correction in milliseconds"
            onChange={(e) => onChange({ latencyMs: parseInt(e.target.value, 10) })}
            className="studio-slider flex-1 h-7"
          />
          <button type="button" className={QUIET} disabled={settings.latencyMs === null} onClick={() => onChange({ latencyMs: null })}>
            Automatic
          </button>
        </div>
      </Row>
    </div>
  );
}

/** Studio settings: tuner, metronome and count-in, microphone, and recording timing. */
export function StudioSettingsPanel(props: Props) {
  const { tab, onTab, onClose } = props;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    // On the whole page, because a button that turns off (like Start timing test) loses the focus.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[90] bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Studio settings"
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#101620] border border-white/[0.1] text-[#E6ECF5] focus:outline-none"
      >
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <h2 className="text-base font-semibold text-white">Studio settings</h2>
          <button type="button" onClick={onClose} aria-label="Close Studio settings" className="p-2 rounded-lg text-slate-300 hover:bg-white/[0.08]">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div role="tablist" aria-label="Studio settings sections" className="grid grid-cols-4 border-b border-white/[0.08] px-2">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTab(id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2.5 text-[11px] sm:text-sm border-b-2 ${
                tab === id ? "border-[#7DD3FC] text-white" : "border-transparent text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="overflow-y-auto p-4 pb-8 sm:pb-5">
          {tab === "tuner" && <TunerTab {...props} />}
          {tab === "click" && <ClickTab {...props} />}
          {tab === "mic" && <MicTab {...props} />}
          {tab === "timing" && <TimingTab {...props} />}
        </div>
      </div>
    </div>
  );
}
