import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CopyPlus,
  Download,
  Drum,
  FlipHorizontal2,
  HelpCircle,
  Loader2,
  Magnet,
  MessageSquare,
  Mic,
  Music,
  NotebookPen,
  Pause,
  Piano,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Send,
  SkipBack,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Users,
  Upload,
  Volume2,
  Wand2,
} from "lucide-react";
import { saveBlob } from "../lib/download";
import { SoundsBrowser } from "./SoundsBrowser";
import { KeysPanel, type KeysEditTarget, type KeysTake } from "./KeysPanel";
import { InstrumentPicker, type InstrumentChoice } from "./InstrumentPicker";
import type { SynthPresetId } from "../lib/keyboardSynth";
import { cleanVoiceBuffer } from "../lib/voiceCleaner";
import { tuneVoiceBuffer, type TuneOptions } from "../lib/pitchCorrect";
import { TunePanel } from "./TunePanel";
import { HarmonyPanel } from "./HarmonyPanel";
import { makeHarmonies, type HarmonyOptions } from "../lib/harmony";
import { StudioSettingsPanel, type SettingsTab } from "./StudioSettings";
import { setConcertPitch } from "../lib/concertPitch";
import { dropLeadIn, estimateLatencySec, micErrorText, openMic, startTake, type Take } from "../lib/studioRecorder";
import { loadStudioSettings, playClick, saveStudioSettings, type StudioSettings } from "../lib/studioSettings";
import { loadStudioAudio, syncStudioAudio } from "../lib/studioStore";
import type { SoundSpec } from "../lib/soundLibrary";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readJsonResponse } from "../lib/safeJson";
import {
  applyClipFades,
  buildMasteringBus,
  connectTrackChain,
  createHallImpulseResponse,
  DEFAULT_FX,
  DRUM_PRESETS,
  extractPeaks,
  FX_PRESETS,
  MASTER_PROFILES,
  MUSICAL_KEYS,
  normalizeAudioBuffer,
  previewDrumHit,
  renderDrumPatternToBuffer,
  renderMixdownToWav,
  renderStudioLoopToBuffer,
  reverseAudioBuffer,
  sliceTrackAtPlayhead,
  STUDIO_LOOPS,
  TRACK_COLORS,
  type DrumRowId,
  type FxPreset,
  type MasterProfileId,
  type MusicalKey,
  type StudioLoopKind,
  type StudioTrack,
  type StudioTrackFx,
} from "../lib/studioAudio";
import type { ExploreTemplate, Track } from "../types";

interface StudioViewProps {
  isActive?: boolean;
  workspaceId?: string;
  libraryTracks: Track[];
  initialTrackToLoad: Track | null;
  onInitialTrackConsumed: () => void;
  /** One instruction from the AI helper for the Studio producer. */
  command?: string | null;
  onCommandTaken?: () => void;
  initialBlueprint?: ExploreTemplate | null;
  onInitialBlueprintConsumed?: () => void;
  onTrackSaved?: (track: Track) => void;
  onToast: (text: string, type?: "ok" | "err") => void;
}

type StudioRoom = "workbench" | "producer";
type DockTab = "mixer" | "fx" | "drums" | "loops" | "sounds" | "keys" | "words";
type SnapMode = "off" | "beat" | "bar";

interface ProducerLogEntry {
  id: string;
  role: "user" | "producer";
  text: string;
  tags?: string[];
}

interface StudioInstructResponse {
  reply?: string;
  error?: string;
  clearExisting?: boolean;
  bpm?: number;
  musicalKey?: MusicalKey;
  masterProfile?: MasterProfileId;
  bars?: number;
  drumPresetId?: string;
  addLoops?: StudioLoopKind[];
  mixUpdates?: Array<{
    target: string;
    gain?: number;
    pan?: number;
    presetId?: string;
    eqLow?: number;
    eqMid?: number;
    eqHigh?: number;
    reverbMix?: number;
    delayMix?: number;
    semitones?: number;
    muted?: boolean;
  }>;
}

interface ActiveNodeHandle {
  source: AudioBufferSourceNode;
  envNode: GainNode;
  gainNode: GainNode;
  panNode: StereoPannerNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  reverbSend: GainNode | null;
  delaySend: GainNode | null;
  delayNode: DelayNode | null;
}

const STUDIO_DRAFT_KEY = "frostgospel_studio_draft_v1";
const TIMELINE_HEADER_WIDTH = 212;

interface SerializedStudioTrack {
  id: string;
  name: string;
  source: StudioTrack["source"];
  color: string;
  gain: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  offsetSec: number;
  trimStartSec: number;
  trimEndSec?: number;
  durationSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  semitones: number;
  fx: StudioTrackFx;
  presetName?: string;
  loopKind?: StudioLoopKind;
  sourceAudioUrl?: string;
  keysNotes?: StudioTrack["keysNotes"];
  keysInstrument?: string;
  /** Where the audio is stored on this device (see lib/studioStore.ts). */
  audioKey?: string;
}

interface StudioDraftSnapshot {
  projectTitle: string;
  /** Lyrics and notes for the singer. */
  words?: string;
  bpm: number;
  musicalKey: MusicalKey;
  masterProfile: MasterProfileId;
  drumPresetId: string;
  drumBars: number;
  drumRows: Record<DrumRowId, number[]>;
  tracks: SerializedStudioTrack[];
}

const QUICK_SETUP_STARTERS = [
  {
    label: "Gospel Ballad · 76 BPM Eb",
    prompt: "Set up a fresh gospel worship ballad at 76 BPM in Eb with felt piano, organ pad, gospel drums, and Warm Gospel mastering.",
  },
  {
    label: "Afrobeat Praise · 108 BPM F",
    prompt: "Set up a fresh Afrobeat praise session at 108 BPM in F with afrobeat drums, sub bass, felt piano, and Punchy Fire mastering.",
  },
  {
    label: "Acoustic Devotion · 82 BPM G",
    prompt: "Set up a fresh intimate acoustic devotion at 82 BPM in G with plucked arpeggio, organ pad, and Clarity mastering.",
  },
  {
    label: "Polish Current Mix",
    prompt: "Make the vocals brighter with smooth hall reverb, keep bass tight, and soften the drums slightly.",
  },
];

function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenths}`;
}

function gainToDb(g: number): string {
  if (g <= 0.001) return "-∞ dB";
  const db = 20 * Math.log10(g);
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)} dB`;
}

export function StudioView({
  isActive = true,
  workspaceId = "default",
  libraryTracks,
  initialTrackToLoad,
  onInitialTrackConsumed,
  command,
  onCommandTaken,
  initialBlueprint,
  onInitialBlueprintConsumed,
  onTrackSaved,
  onToast,
}: StudioViewProps) {
  const [room, setRoom] = useState<StudioRoom>("workbench");
  const [projectTitle, setProjectTitle] = useState("FrostGospel Session");
  const [words, setWords] = useState("");
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [tracks, setTracks] = useState<StudioTrack[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dockTab, setDockTab] = useState<DockTab>("mixer");

  const [bpm, setBpm] = useState(84);
  const [musicalKey, setMusicalKey] = useState<MusicalKey>("C");
  const [tuneOpen, setTuneOpen] = useState(false);
  const [harmonyOpen, setHarmonyOpen] = useState(false);
  const [settings, setSettings] = useState<StudioSettings>(() => {
    const saved = loadStudioSettings();
    setConcertPitch(saved.a4);
    return saved;
  });
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  /** Beats left in the count-in, 0 when not counting. */
  const [countIn, setCountIn] = useState(0);
  const [snapMode, setSnapMode] = useState<SnapMode>("beat");
  const [masterProfile, setMasterProfile] = useState<MasterProfileId>("warm-gospel");
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(26);
  const [masterGain, setMasterGain] = useState(0.95);
  const [meterLevel, setMeterLevel] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Assistant / Producer Command State
  const [commandInput, setCommandInput] = useState("");
  const [commandBusy, setCommandBusy] = useState(false);
  const [producerLog, setProducerLog] = useState<ProducerLogEntry[]>([
    {
      id: "intro",
      role: "producer",
      text: "Describe the session you want — tempo, key, instruments, drum groove, or mix tweaks — and I will build and configure it directly on your timeline.",
    },
  ]);

  // Drum Machine State
  const [drumPresetId, setDrumPresetId] = useState(DRUM_PRESETS[0].id);
  const [drumBars, setDrumBars] = useState(4);
  const [drumRows, setDrumRows] = useState<Record<DrumRowId, number[]>>(() => ({
    kick: [...DRUM_PRESETS[0].rows.kick],
    snare: [...DRUM_PRESETS[0].rows.snare],
    clap: [...DRUM_PRESETS[0].rows.clap],
    hat: [...DRUM_PRESETS[0].rows.hat],
  }));

  const dragRef = useRef<{ trackId: string; startX: number; origOffset: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const undoStackRef = useRef<StudioTrack[][]>([]);
  const redoStackRef = useRef<StudioTrack[][]>([]);
  const hasRestoredDraftRef = useRef(false);
  const isRestoringDraftRef = useRef(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterBusRef = useRef<ReturnType<typeof buildMasteringBus> | null>(null);
  const reverbNodeRef = useRef<ConvolverNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const activeNodesRef = useRef<Map<string, ActiveNodeHandle>>(new Map());
  const playStartCtxTimeRef = useRef(0);
  const playStartOffsetRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const metroTimerRef = useRef<number | null>(null);
  const nextMetroTimeRef = useRef(0);
  const metroBeatRef = useRef(0);
  const countInLeftRef = useRef(0);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recPhaseRef = useRef<"idle" | "starting" | "on" | "saving">("idle");
  const takeRef = useRef<{ take: Take; offsetSec: number; leadSec: number } | null>(null);
  const monitorRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);

  // Saving audio on the device: a name for each piece of audio, and the library songs that need no copy.
  const audioKeysRef = useRef(new WeakMap<AudioBuffer, string>());
  const untouchedSongsRef = useRef(new WeakSet<AudioBuffer>());
  const notLoadedRef = useRef<SerializedStudioTrack[]>([]);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveTurnRef = useRef(0);
  const saveWarnedRef = useRef(false);

  // Always the newest values, for timers that keep running while settings change.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const metronomeOnRef = useRef(metronomeOn);
  metronomeOnRef.current = metronomeOn;

  const updateSettings = useCallback((patch: Partial<StudioSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setConcertPitch(next.a4);
    saveStudioSettings(next);
    setSettings(next);
  }, []);

  const tracksRef = useRef<StudioTrack[]>(tracks);
  tracksRef.current = tracks;

  const ensureAudioCtx = useCallback(async () => {
    if (!audioCtxRef.current) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(ctx.destination);

      const masterBus = buildMasteringBus(ctx, analyser, masterProfile, masterGain);
      const reverb = ctx.createConvolver();
      reverb.buffer = createHallImpulseResponse(ctx, 2.0, 2.6);
      reverb.connect(masterBus.input);

      audioCtxRef.current = ctx;
      masterBusRef.current = masterBus;
      reverbNodeRef.current = reverb;
      analyserRef.current = analyser;
    }
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, [masterGain, masterProfile]);

  const projectDurationSec = useMemo(() => {
    const maxEnd = tracks.reduce((max, t) => Math.max(max, t.offsetSec + t.durationSec), 0);
    return Math.max(24, Math.ceil(maxEnd + 4));
  }, [tracks]);

  const selectedTrack = useMemo(
    () => tracks.find((t) => t.id === selectedId) || tracks[0] || null,
    [tracks, selectedId]
  );

  const snapSeconds = useCallback(
    (sec: number): number => {
      const clamped = Math.max(0, sec);
      if (snapMode === "off") return Math.round(clamped * 20) / 20;
      const step = snapMode === "bar" ? (60 / bpm) * settings.beatsPerBar : 60 / bpm;
      return Math.max(0, Math.round(clamped / step) * step);
    },
    [snapMode, bpm, settings.beatsPerBar]
  );

  const copyTracks = () => tracksRef.current.map((t) => ({ ...t, fx: { ...t.fx } }));
  const countHistory = () => setHistory({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });

  const pushUndo = useCallback(() => {
    undoStackRef.current = [...undoStackRef.current.slice(-29), copyTracks()];
    redoStackRef.current = [];
    countHistory();
  }, []);

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) {
      onToast("Nothing to undo.");
      return;
    }
    redoStackRef.current.push(copyTracks());
    countHistory();
    setTracks(prev);
    onToast("Undid last studio change.");
  }, [onToast]);

  const handleRedo = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) {
      onToast("Nothing to redo.");
      return;
    }
    undoStackRef.current.push(copyTracks());
    countHistory();
    setTracks(next);
    onToast("Put the change back.");
  }, [onToast]);

  /** Moves a track one place up or down in the list. */
  const moveTrack = (id: string, by: -1 | 1) => {
    const from = tracksRef.current.findIndex((t) => t.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= tracksRef.current.length) return;
    pushUndo();
    setTracks((prev) => {
      const next = [...prev];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  };

  const nextColor = (id: string) => {
    const now = tracksRef.current.find((t) => t.id === id);
    if (!now) return;
    pushUndo();
    updateTrack(id, { color: TRACK_COLORS[(TRACK_COLORS.indexOf(now.color) + 1) % TRACK_COLORS.length] });
  };

  const stopPlayback = useCallback(() => {
    activeNodesRef.current.forEach((h) => {
      try {
        h.source.stop();
        h.source.disconnect();
      } catch {
        // already stopped
      }
    });
    activeNodesRef.current.clear();
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (metroTimerRef.current !== null) {
      window.clearInterval(metroTimerRef.current);
      metroTimerRef.current = null;
    }
    countInLeftRef.current = 0;
    setCountIn(0);
    setIsPlaying(false);
    setMeterLevel(0);
  }, []);

  const startPlaybackAt = useCallback(
    async (startSec: number, countInBeats = 0) => {
      stopPlayback();
      const ctx = await ensureAudioCtx();
      const masterBus = masterBusRef.current!;
      const reverb = reverbNodeRef.current!;
      const currentTracks = tracksRef.current;
      const anySolo = currentTracks.some((t) => t.solo);

      const beatLen = 60 / bpm;
      const clicksFrom = ctx.currentTime + (countInBeats > 0 ? 0.12 : 0);
      // The song starts after the count-in.
      const now = clicksFrom + countInBeats * beatLen;
      playStartCtxTimeRef.current = now;
      playStartOffsetRef.current = startSec;

      for (const track of currentTracks) {
        if (!track.buffer) continue;
        const rate = Math.pow(2, (track.semitones || 0) / 12);
        const clipStart = track.offsetSec;
        const clipEnd = clipStart + track.durationSec;
        if (clipEnd <= startSec) continue;

        const src = ctx.createBufferSource();
        src.buffer = track.buffer;
        src.playbackRate.value = rate;

        const chain = connectTrackChain(ctx, src, masterBus.input, reverb, {
          ...track,
          gain: track.muted || (anySolo && !track.solo) ? 0 : track.gain,
        });

        const delayBeforeStart = Math.max(0, clipStart - startSec);
        const offsetInsideClip = Math.max(0, startSec - clipStart);
        const bufferOffset = track.trimStartSec + offsetInsideClip * rate;
        const bufWindowEnd = track.trimEndSec ?? track.buffer.duration;
        const bufferRemaining = Math.max(0.02, bufWindowEnd - bufferOffset);

        applyClipFades(
          chain.envNode,
          now + delayBeforeStart,
          clipStart,
          track.durationSec,
          offsetInsideClip,
          track.fadeInSec || 0,
          track.fadeOutSec || 0
        );

        src.start(now + delayBeforeStart, bufferOffset, bufferRemaining);
        activeNodesRef.current.set(track.id, { source: src, ...chain });
      }

      // First click on the next whole beat, even when playback starts between two beats.
      const firstBeat = Math.ceil(startSec / beatLen - 1e-6);
      const firstBeatAt = now + firstBeat * beatLen - startSec;
      countInLeftRef.current = countInBeats;
      nextMetroTimeRef.current = countInBeats > 0 ? clicksFrom : firstBeatAt;
      metroBeatRef.current = firstBeat;
      metroTimerRef.current = window.setInterval(() => {
        if (!audioCtxRef.current) return;
        const lookahead = 0.12;
        while (nextMetroTimeRef.current < audioCtxRef.current.currentTime + lookahead) {
          const { beatsPerBar, clickSound, clickVolume } = settingsRef.current;
          const click = (accent: boolean, volume: number) =>
            playClick(audioCtxRef.current!, nextMetroTimeRef.current, accent, clickSound, volume);
          if (countInLeftRef.current > 0) {
            // The count-in is always heard, even with the metronome turned down.
            click((countInBeats - countInLeftRef.current) % beatsPerBar === 0, Math.max(30, clickVolume));
            countInLeftRef.current -= 1;
            nextMetroTimeRef.current = countInLeftRef.current > 0 ? nextMetroTimeRef.current + beatLen : firstBeatAt;
            continue;
          }
          if (metronomeOnRef.current) click(metroBeatRef.current % beatsPerBar === 0, clickVolume);
          nextMetroTimeRef.current += beatLen;
          metroBeatRef.current += 1;
        }
      }, 28);

      setIsPlaying(true);

      const dataArr = new Uint8Array(analyserRef.current?.frequencyBinCount || 64);
      const loopEnd = Math.max(
        4,
        currentTracks.reduce((m, t) => Math.max(m, t.offsetSec + t.durationSec), 0)
      );

      const tick = () => {
        if (!audioCtxRef.current) return;
        const elapsed = audioCtxRef.current.currentTime - playStartCtxTimeRef.current;
        if (elapsed < 0) {
          setCountIn(Math.max(1, Math.min(countInBeats, Math.ceil(-elapsed / beatLen))));
          rafRef.current = requestAnimationFrame(tick);
          return;
        }
        setCountIn(0);
        const nextPos = playStartOffsetRef.current + elapsed;

        if (analyserRef.current) {
          analyserRef.current.getByteTimeDomainData(dataArr);
          let peak = 0;
          for (let i = 0; i < dataArr.length; i++) {
            const amp = Math.abs((dataArr[i] - 128) / 128);
            if (amp > peak) peak = amp;
          }
          setMeterLevel(Math.min(1, peak * 1.4));
        }

        if (nextPos >= loopEnd && currentTracks.length > 0 && recPhaseRef.current !== "on") {
          if (loopEnabled) {
            void startPlaybackAt(0);
            return;
          }
          stopPlayback();
          setPlayheadSec(0);
          return;
        }

        setPlayheadSec(nextPos);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [stopPlayback, ensureAudioCtx, bpm, loopEnabled]
  );

  useEffect(() => {
    const bus = masterBusRef.current;
    if (!bus) return;
    const p = MASTER_PROFILES.find((m) => m.id === masterProfile) || MASTER_PROFILES[0];
    bus.lowFilter.gain.value = p.lowDb;
    bus.midFilter.gain.value = p.midDb;
    bus.highFilter.gain.value = p.highDb;
    bus.comp.threshold.value = p.compThreshold;
    bus.comp.ratio.value = p.compRatio;
    bus.masterGain.gain.value = masterGain * p.makeupGain;
  }, [masterGain, masterProfile]);

  useEffect(() => {
    const anySolo = tracks.some((t) => t.solo);
    for (const t of tracks) {
      const h = activeNodesRef.current.get(t.id);
      if (!h) continue;
      h.gainNode.gain.value = t.muted || (anySolo && !t.solo) ? 0 : t.gain;
      h.panNode.pan.value = t.pan;
      h.source.playbackRate.value = Math.pow(2, (t.semitones || 0) / 12);
      h.eqLow.gain.value = t.fx.eqLow;
      h.eqMid.gain.value = t.fx.eqMid;
      h.eqHigh.gain.value = t.fx.eqHigh;
      h.comp.threshold.value = t.fx.compThreshold;
      if (h.reverbSend) h.reverbSend.gain.value = t.fx.reverbMix;
      if (h.delaySend) h.delaySend.gain.value = t.fx.delayMix;
      if (h.delayNode) h.delayNode.delayTime.value = Math.max(0.06, Math.min(0.8, t.fx.delayTime));
    }
  }, [tracks]);

  useEffect(() => {
    return () => {
      stopPlayback();
      recStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [stopPlayback]);

  const importLibraryTrack = useCallback(
    async (libTrack: Track) => {
      setBusyLabel(`Loading "${libTrack.title}"...`);
      setShowAddMenu(false);
      try {
        const ctx = await ensureAudioCtx();
        const res = await fetch(libTrack.audioUrl);
        if (!res.ok) throw new Error("Could not fetch audio file.");
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        untouchedSongsRef.current.add(decoded);
        const peaks = extractPeaks(decoded, 160);
        const newTrack: StudioTrack = {
          id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: libTrack.title.slice(0, 36),
          source: "library",
          color: TRACK_COLORS[tracksRef.current.length % TRACK_COLORS.length],
          gain: 0.9,
          pan: 0,
          muted: false,
          solo: false,
          armed: false,
          offsetSec: 0,
          trimStartSec: 0,
          durationSec: decoded.duration,
          fadeInSec: 0,
          fadeOutSec: 0,
          semitones: 0,
          peaks,
          buffer: decoded,
          fx: { ...DEFAULT_FX },
          sourceAudioUrl: libTrack.audioUrl,
        };
        pushUndo();
        setTracks((prev) => [...prev, newTrack]);
        setSelectedId(newTrack.id);
        onToast(`Added "${libTrack.title}" to Studio.`);
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Failed to load track into Studio.", "err");
      } finally {
        setBusyLabel(null);
      }
    },
    [ensureAudioCtx, onToast, pushUndo]
  );

  useEffect(() => {
    if (!initialTrackToLoad) return;
    void importLibraryTrack(initialTrackToLoad);
    onInitialTrackConsumed();
  }, [initialTrackToLoad, importLibraryTrack, onInitialTrackConsumed]);

  const handleUploadFile = async (file: File | null) => {
    if (!file) return;
    setBusyLabel(`Decoding ${file.name}...`);
    setShowAddMenu(false);
    try {
      const ctx = await ensureAudioCtx();
      const arr = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      const newTrack: StudioTrack = {
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 32),
        source: "upload",
        color: TRACK_COLORS[tracksRef.current.length % TRACK_COLORS.length],
        gain: 0.92,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        offsetSec: 0,
        trimStartSec: 0,
        durationSec: decoded.duration,
        fadeInSec: 0,
        fadeOutSec: 0,
        semitones: 0,
        peaks: extractPeaks(decoded, 160),
        buffer: decoded,
        fx: { ...DEFAULT_FX },
      };
      pushUndo();
      setTracks((prev) => [...prev, newTrack]);
      setSelectedId(newTrack.id);
      onToast(`Imported "${newTrack.name}".`);
    } catch {
      onToast("Could not decode that audio file. Use MP3, WAV, M4A, or OGG.", "err");
    } finally {
      setBusyLabel(null);
    }
  };

  const closeMic = useCallback(() => {
    monitorRef.current?.disconnect();
    monitorRef.current = null;
    recStreamRef.current = null;
    takeRef.current = null;
    recPhaseRef.current = "idle";
  }, []);

  /** Stops recording and puts the take on the timeline, lined up with the song. */
  const finishTake = useCallback(async () => {
    const current = takeRef.current;
    if (!current) return;
    recPhaseRef.current = "saving";
    setIsRecording(false);
    stopPlayback();
    setBusyLabel("Processing recording...");
    try {
      const ctx = await ensureAudioCtx();
      const raw = await current.take.stop();
      const buf = raw && dropLeadIn(ctx, raw, current.leadSec);
      if (!buf) {
        onToast("Stopped before the song started, so nothing was recorded.", "err");
        return;
      }
      const vocalPreset = FX_PRESETS.find((p) => p.id === "gospel-vocal");
      const newTrack: StudioTrack = {
        id: `st_mic_${Date.now()}`,
        name: `Vocal Take ${tracksRef.current.filter((t) => t.source === "mic").length + 1}`,
        source: "mic",
        color: "#F472B6",
        gain: 1.0,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        offsetSec: current.offsetSec,
        trimStartSec: 0,
        durationSec: buf.duration,
        fadeInSec: 0.02,
        fadeOutSec: 0.05,
        semitones: 0,
        peaks: extractPeaks(buf, 160),
        buffer: buf,
        fx: vocalPreset ? { ...vocalPreset.fx } : { ...DEFAULT_FX },
        presetName: vocalPreset?.name,
      };
      pushUndo();
      setTracks((prev) => [...prev, newTrack]);
      setSelectedId(newTrack.id);
      onToast("Recorded vocal take added with Warm Gospel Vocal FX.");
    } catch {
      onToast("Could not decode recorded audio.", "err");
    } finally {
      closeMic();
      setBusyLabel(null);
    }
  }, [stopPlayback, ensureAudioCtx, onToast, pushUndo, closeMic]);

  const handleToggleRecord = useCallback(async () => {
    if (recPhaseRef.current === "on") return finishTake();
    if (recPhaseRef.current !== "idle") return;

    setShowAddMenu(false);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onToast("Microphone recording is not supported in this browser.", "err");
      return;
    }

    recPhaseRef.current = "starting";
    const s = settingsRef.current;
    let stream: MediaStream | null = null;
    try {
      const ctx = await ensureAudioCtx();
      stream = await openMic(s);
      recStreamRef.current = stream;
      if (s.monitor) {
        const monitor = ctx.createMediaStreamSource(stream);
        monitor.connect(ctx.destination);
        monitorRef.current = monitor;
      }
      const take = await startTake(ctx, stream);
      const startSec = playheadSec;
      setIsRecording(true);
      await startPlaybackAt(startSec, s.countInBars * s.beatsPerBar);
      const delaySec = s.latencyMs === null ? estimateLatencySec(ctx) : s.latencyMs / 1000;
      takeRef.current = {
        take,
        offsetSec: startSec,
        // Everything before the song started (count-in), plus the delay of this device, is cut off.
        leadSec: playStartCtxTimeRef.current - take.startedAt + delaySec,
      };
      recPhaseRef.current = "on";
      onToast(s.countInBars > 0 ? "Count-in... then sing." : "Recording live microphone...");
    } catch (err) {
      stream?.getTracks().forEach((t) => t.stop());
      closeMic();
      setIsRecording(false);
      stopPlayback();
      onToast(micErrorText(err), "err");
    }
  }, [stopPlayback, playheadSec, ensureAudioCtx, startPlaybackAt, onToast, finishTake, closeMic]);

  const handleBounceDrums = async (overrideBpm = bpm, overrideBars = drumBars, overrideRows = drumRows) => {
    setBusyLabel("Rendering drum stem...");
    try {
      const buf = await renderDrumPatternToBuffer(overrideRows, overrideBpm, overrideBars);
      const preset = FX_PRESETS.find((p) => p.id === "punchy-drums");
      const newTrack: StudioTrack = {
        id: `st_drum_${Date.now()}_${Math.random().toString(36).slice(2, 4)}`,
        name: `Drums · ${overrideBpm} BPM`,
        source: "drums",
        color: "#FBBF24",
        gain: 0.92,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        offsetSec: 0,
        trimStartSec: 0,
        durationSec: buf.duration,
        fadeInSec: 0,
        fadeOutSec: 0.05,
        semitones: 0,
        peaks: extractPeaks(buf, 160),
        buffer: buf,
        fx: preset ? { ...preset.fx } : { ...DEFAULT_FX },
        presetName: preset?.name,
      };
      pushUndo();
      setTracks((prev) => [...prev, newTrack]);
      setSelectedId(newTrack.id);
      return newTrack;
    } catch {
      onToast("Failed to render drum track.", "err");
      return null;
    } finally {
      setBusyLabel(null);
    }
  };

  /** Adds a sound from the Sounds tab as a new track at the start of the timeline. */
  const handleAddSound = (spec: SoundSpec, buf: AudioBuffer) =>
    addBufferTrack(spec.keyed ? `${spec.name} (${musicalKey})` : spec.name, spec.color, buf);

  // Keys: editing a saved keyboard track, and the "Import MIDI" shortcut.
  const [keysEdit, setKeysEdit] = useState<KeysEditTarget | null>(null);
  const [midiImportRequest, setMidiImportRequest] = useState(0);

  /** Saves a Keys take: a new track at its start time, or an update of the track being edited. */
  const handleSaveKeysTake = (take: KeysTake) => {
    const peaks = extractPeaks(take.buffer, 160);
    pushUndo();
    if (take.replaceTrackId) {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === take.replaceTrackId
            ? {
                ...t,
                buffer: take.buffer,
                peaks,
                durationSec: take.buffer.duration,
                trimStartSec: 0,
                trimEndSec: undefined,
                keysNotes: take.notes,
                keysInstrument: take.instrument,
                color: take.color,
              }
            : t
        )
      );
      setKeysEdit(null);
      return;
    }
    const id = addBufferTrack(take.name, take.color, take.buffer, take.offsetSec, {
      keysNotes: take.notes,
      keysInstrument: take.instrument,
    });
    setSelectedId(id);
  };

  /** Instrument picker (empty Studio and Add track menu). */
  const handlePickInstrument = (choice: InstrumentChoice) => {
    setShowAddMenu(false);
    setRoom("workbench");
    if (choice === "voice") return void handleToggleRecord();
    if (choice === "import-audio") return fileInputRef.current?.click();
    if (choice === "import-midi") {
      setDockTab("keys");
      setMidiImportRequest((n) => n + 1);
      return;
    }
    setDockTab(choice === "keys" ? "keys" : choice === "drums" ? "drums" : choice === "sounds" ? "sounds" : "loops");
  };

  /** Adds any rendered audio (Sounds tab, Keys takes) as a new track. Returns the new track id. */
  const addBufferTrack = (
    name: string,
    color: string,
    buf: AudioBuffer,
    offsetSec = 0,
    extra: Partial<StudioTrack> = {}
  ) => {
    const newTrack: StudioTrack = {
      id: `st_snd_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name,
      source: "loop",
      color,
      gain: 0.85,
      pan: 0,
      muted: false,
      solo: false,
      armed: false,
      offsetSec: Math.max(0, offsetSec),
      trimStartSec: 0,
      durationSec: buf.duration,
      fadeInSec: 0.005,
      fadeOutSec: 0.05,
      semitones: 0,
      peaks: extractPeaks(buf, 160),
      buffer: buf,
      fx: { ...DEFAULT_FX },
      ...extra,
    };
    pushUndo();
    setTracks((prev) => [...prev, newTrack]);
    setSelectedId(newTrack.id);
    return newTrack.id;
  };

  const handleAddStudioLoop = async (
    kind: StudioLoopKind,
    overrideKey = musicalKey,
    overrideBpm = bpm,
    overrideBars = drumBars
  ) => {
    const spec = STUDIO_LOOPS.find((l) => l.id === kind)!;
    setBusyLabel(`Building ${spec.name} (${overrideKey})...`);
    setShowAddMenu(false);
    try {
      const buf = await renderStudioLoopToBuffer(kind, overrideKey, overrideBpm, overrideBars);
      const preset = FX_PRESETS.find((p) => p.id === spec.presetId);
      const newTrack: StudioTrack = {
        id: `st_loop_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: `${spec.name} (${overrideKey})`,
        source: "loop",
        color: spec.color,
        gain: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        offsetSec: 0,
        trimStartSec: 0,
        durationSec: buf.duration,
        fadeInSec: 0.02,
        fadeOutSec: 0.15,
        semitones: 0,
        peaks: extractPeaks(buf, 160),
        buffer: buf,
        fx: preset ? { ...preset.fx } : { ...DEFAULT_FX },
        presetName: preset?.name,
        loopKind: kind,
      };
      pushUndo();
      setTracks((prev) => [...prev, newTrack]);
      setSelectedId(newTrack.id);
      return newTrack;
    } catch {
      onToast("Could not create studio loop.", "err");
      return null;
    } finally {
      setBusyLabel(null);
    }
  };

  const runStudioInstruction = async (rawInstruction: string) => {
    const text = rawInstruction.trim();
    if (!text || commandBusy) return;
    setCommandInput("");
    setCommandBusy(true);
    setBusyLabel("Setting up studio session...");

    const userEntry: ProducerLogEntry = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
    };
    setProducerLog((prev) => [...prev, userEntry]);

    try {
      const res = await fetch("/api/studio/instruct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instruction: text,
          bpm,
          musicalKey,
          tracks: tracksRef.current.map((t) => ({ id: t.id, name: t.name, source: t.source })),
        }),
      });
      const plan = await readJsonResponse<StudioInstructResponse>(res);
      if (!res.ok) throw new Error(plan.error || "Could not process instruction.");

      pushUndo();

      const nextBpm =
        typeof plan.bpm === "number" && plan.bpm >= 50 && plan.bpm <= 200 ? Math.round(plan.bpm) : bpm;
      const nextKey =
        plan.musicalKey && MUSICAL_KEYS.includes(plan.musicalKey) ? plan.musicalKey : musicalKey;
      const nextBars =
        typeof plan.bars === "number" && [4, 8, 16].includes(plan.bars) ? plan.bars : drumBars;

      setBpm(nextBpm);
      setMusicalKey(nextKey);
      setDrumBars(nextBars);

      if (plan.masterProfile && MASTER_PROFILES.some((m) => m.id === plan.masterProfile)) {
        setMasterProfile(plan.masterProfile);
      }

      const appliedTags: string[] = [];
      if (plan.bpm) appliedTags.push(`${nextBpm} BPM`);
      if (plan.musicalKey) appliedTags.push(`Key ${nextKey}`);
      if (plan.masterProfile) appliedTags.push(`Master: ${plan.masterProfile}`);

      const generatedTracks: StudioTrack[] = [];

      if (plan.drumPresetId) {
        const dp = DRUM_PRESETS.find((d) => d.id === plan.drumPresetId);
        if (dp) {
          setDrumPresetId(dp.id);
          const nextRows = {
            kick: [...dp.rows.kick],
            snare: [...dp.rows.snare],
            clap: [...dp.rows.clap],
            hat: [...dp.rows.hat],
          };
          setDrumRows(nextRows);
          const buf = await renderDrumPatternToBuffer(nextRows, nextBpm, nextBars);
          const pFx = FX_PRESETS.find((f) => f.id === "punchy-drums");
          generatedTracks.push({
            id: `st_drum_${Date.now()}_0`,
            name: `${dp.name} Drums`,
            source: "drums",
            color: "#FBBF24",
            gain: 0.9,
            pan: 0,
            muted: false,
            solo: false,
            armed: false,
            offsetSec: 0,
            trimStartSec: 0,
            durationSec: buf.duration,
            fadeInSec: 0,
            fadeOutSec: 0.05,
            semitones: 0,
            peaks: extractPeaks(buf, 160),
            buffer: buf,
            fx: pFx ? { ...pFx.fx } : { ...DEFAULT_FX },
            presetName: pFx?.name,
          });
          appliedTags.push(dp.name);
        }
      }

      if (Array.isArray(plan.addLoops)) {
        for (const kind of plan.addLoops) {
          const spec = STUDIO_LOOPS.find((l) => l.id === kind);
          if (!spec) continue;
          const buf = await renderStudioLoopToBuffer(kind, nextKey, nextBpm, nextBars);
          const pFx = FX_PRESETS.find((f) => f.id === spec.presetId);
          generatedTracks.push({
            id: `st_loop_${Date.now()}_${kind}`,
            name: `${spec.name} (${nextKey})`,
            source: "loop",
            color: spec.color,
            gain: 0.82,
            pan: kind === "organ-pad" ? -0.18 : kind === "acoustic-arp" ? 0.18 : 0,
            muted: false,
            solo: false,
            armed: false,
            offsetSec: 0,
            trimStartSec: 0,
            durationSec: buf.duration,
            fadeInSec: 0.02,
            fadeOutSec: 0.15,
            semitones: 0,
            peaks: extractPeaks(buf, 160),
            buffer: buf,
            fx: pFx ? { ...pFx.fx } : { ...DEFAULT_FX },
            presetName: pFx?.name,
            loopKind: kind,
          });
          appliedTags.push(spec.name);
        }
      }

      setTracks((prev) => {
        const base = plan.clearExisting ? [] : [...prev];
        const combined = [...base, ...generatedTracks];
        if (!Array.isArray(plan.mixUpdates) || plan.mixUpdates.length === 0) {
          return combined;
        }
        return combined.map((t) => {
          let nextTrack = t;
          for (const upd of plan.mixUpdates!) {
            const tgt = String(upd.target || "").toLowerCase();
            const match =
              tgt === "all" ||
              t.name.toLowerCase().includes(tgt) ||
              t.source.toLowerCase().includes(tgt) ||
              t.id === upd.target;
            if (!match) continue;
            const preset = upd.presetId ? FX_PRESETS.find((p) => p.id === upd.presetId) : undefined;
            const baseFx = preset ? { ...preset.fx } : { ...nextTrack.fx };
            nextTrack = {
              ...nextTrack,
              gain: upd.gain !== undefined ? Math.max(0.1, Math.min(1.4, upd.gain)) : nextTrack.gain,
              pan: upd.pan !== undefined ? Math.max(-1, Math.min(1, upd.pan)) : nextTrack.pan,
              muted: upd.muted !== undefined ? upd.muted : nextTrack.muted,
              semitones:
                upd.semitones !== undefined
                  ? Math.max(-12, Math.min(12, Math.round(upd.semitones)))
                  : nextTrack.semitones,
              presetName: preset ? preset.name : nextTrack.presetName,
              fx: {
                ...baseFx,
                eqLow: upd.eqLow !== undefined ? upd.eqLow : baseFx.eqLow,
                eqMid: upd.eqMid !== undefined ? upd.eqMid : baseFx.eqMid,
                eqHigh: upd.eqHigh !== undefined ? upd.eqHigh : baseFx.eqHigh,
                reverbMix: upd.reverbMix !== undefined ? upd.reverbMix : baseFx.reverbMix,
                delayMix: upd.delayMix !== undefined ? upd.delayMix : baseFx.delayMix,
              },
            };
          }
          return nextTrack;
        });
      });

      if (generatedTracks.length > 0) {
        setSelectedId(generatedTracks[0].id);
      }

      const replyText = plan.reply || "Studio updated.";
      setProducerLog((prev) => [
        ...prev,
        {
          id: `p_${Date.now()}`,
          role: "producer",
          text: replyText,
          tags: appliedTags,
        },
      ]);
      setStatusNote(replyText);
      onToast(replyText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not run instruction.";
      setProducerLog((prev) => [
        ...prev,
        { id: `err_${Date.now()}`, role: "producer", text: msg },
      ]);
      onToast(msg, "err");
    } finally {
      setCommandBusy(false);
      setBusyLabel(null);
    }
  };

  const handleSplitSelected = useCallback(() => {
    if (!selectedTrack) {
      onToast("Select a track first to split at the playhead.", "err");
      return;
    }
    const sliced = sliceTrackAtPlayhead(selectedTrack, playheadSec);
    if (!sliced) {
      onToast("Move the playhead inside the clip before splitting.", "err");
      return;
    }
    pushUndo();
    const [left, right] = sliced;
    setTracks((prev) => {
      const idx = prev.findIndex((t) => t.id === selectedTrack.id);
      if (idx === -1) return prev;
      const next = [...prev];
      next.splice(idx, 1, left, right);
      return next;
    });
    setSelectedId(right.id);
    onToast(`Split "${selectedTrack.name}" at ${formatTimecode(playheadSec)}.`);
  }, [selectedTrack, playheadSec, pushUndo, onToast]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedTrack) return;
    pushUndo();
    const clone: StudioTrack = {
      ...selectedTrack,
      id: `st_dup_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${selectedTrack.name.slice(0, 26)} (Copy)`,
      offsetSec: Math.round((selectedTrack.offsetSec + Math.min(4, selectedTrack.durationSec)) * 10) / 10,
      fx: { ...selectedTrack.fx },
    };
    setTracks((prev) => [...prev, clone]);
    setSelectedId(clone.id);
    onToast(`Duplicated "${selectedTrack.name}".`);
  }, [selectedTrack, pushUndo, onToast]);

  const handleNormalizeSelected = useCallback(async () => {
    if (!selectedTrack?.buffer) return;
    const ctx = await ensureAudioCtx();
    pushUndo();
    const nextBuf = normalizeAudioBuffer(ctx, selectedTrack.buffer);
    const nextPeaks = extractPeaks(nextBuf, 160);
    setTracks((prev) =>
      prev.map((t) =>
        t.id === selectedTrack.id ? { ...t, buffer: nextBuf, peaks: nextPeaks } : t
      )
    );
    onToast(`Normalized "${selectedTrack.name}" volume.`);
  }, [selectedTrack, ensureAudioCtx, pushUndo, onToast]);

  /** Voice Cleaner: removes rumble, softens harsh "s" sounds, turns noise down between phrases. Undo restores it. */
  const handleCleanVoiceSelected = useCallback(async () => {
    if (!selectedTrack?.buffer) return;
    setBusyLabel("Cleaning voice...");
    try {
      const { buffer: nextBuf, noiseFloorDb, gatedShare } = await cleanVoiceBuffer(selectedTrack.buffer);
      pushUndo();
      const nextPeaks = extractPeaks(nextBuf, 160);
      setTracks((prev) =>
        prev.map((t) => (t.id === selectedTrack.id ? { ...t, buffer: nextBuf, peaks: nextPeaks } : t))
      );
      const quietPart = Math.round(gatedShare * 100);
      onToast(
        `Cleaned "${selectedTrack.name}": rumble and harsh "s" sounds reduced${
          quietPart > 0 ? `, background noise lowered in ${quietPart}% of the clip` : ""
        } (noise level was ${noiseFloorDb.toFixed(0)} dB). Undo to compare.`
      );
    } catch {
      onToast("Could not clean this clip.", "err");
    } finally {
      setBusyLabel(null);
    }
  }, [selectedTrack, pushUndo, onToast]);

  /** Tune voice: pulls a single sung part onto the notes of the key. Undo restores it. */
  const handleTuneVoiceSelected = useCallback(
    async (opts: TuneOptions) => {
      if (!selectedTrack?.buffer) return;
      setBusyLabel("Tuning voice...");
      try {
        const { buffer: nextBuf, voicedShare, averageOffCents } = await tuneVoiceBuffer(selectedTrack.buffer, opts);
        if (voicedShare < 0.05) {
          onToast("No clear single voice found in this clip, so nothing was changed.", "err");
          return;
        }
        pushUndo();
        const nextPeaks = extractPeaks(nextBuf, 160);
        setTracks((prev) =>
          prev.map((t) => (t.id === selectedTrack.id ? { ...t, buffer: nextBuf, peaks: nextPeaks } : t))
        );
        setTuneOpen(false);
        onToast(
          `Tuned "${selectedTrack.name}" to ${opts.root} ${opts.scale === "chromatic" ? "(any note)" : opts.scale}. It was about ${Math.round(averageOffCents)}% of a semitone off. Undo to compare.`
        );
      } catch {
        onToast("Could not tune this clip.", "err");
      } finally {
        setBusyLabel(null);
      }
    },
    [selectedTrack, pushUndo, onToast]
  );

  /** Harmony: adds extra singers made from the selected voice, one track per part, lined up with it. */
  const handleAddHarmony = useCallback(
    async (opts: HarmonyOptions) => {
      const lead = selectedTrack;
      if (!lead?.buffer) return;
      setBusyLabel("Adding harmony...");
      try {
        const { parts } = await makeHarmonies(lead.buffer, opts);
        if (parts.length === 0) {
          onToast("No clear single voice found in this clip, so no harmony was added.", "err");
          return;
        }
        const stamp = Date.now();
        const added: StudioTrack[] = parts.map(({ part, buffer }, i) => ({
          ...lead,
          id: `st_harm_${stamp}_${i}`,
          name: `${part.name} (${lead.name.slice(0, 16)})`,
          source: "upload",
          color: part.color,
          gain: lead.gain * part.level,
          pan: part.pan,
          muted: false,
          solo: false,
          armed: false,
          peaks: extractPeaks(buffer, 160),
          buffer,
          fx: { ...lead.fx },
          loopKind: undefined,
          sourceAudioUrl: undefined,
          keysNotes: undefined,
          keysInstrument: undefined,
        }));
        pushUndo();
        // Right under the lead voice, so the singers stay together.
        setTracks((prev) => {
          const at = prev.findIndex((t) => t.id === lead.id);
          return at < 0 ? [...prev, ...added] : [...prev.slice(0, at + 1), ...added, ...prev.slice(at + 1)];
        });
        setHarmonyOpen(false);
        onToast(`Added ${added.length} harmony ${added.length === 1 ? "track" : "tracks"} in ${opts.root} ${opts.scale}. Undo removes them.`);
      } catch {
        onToast("Could not make harmonies for this clip.", "err");
      } finally {
        setBusyLabel(null);
      }
    },
    [selectedTrack, pushUndo, onToast]
  );

  const handleReverseSelected = useCallback(async () => {
    if (!selectedTrack?.buffer) return;
    const ctx = await ensureAudioCtx();
    pushUndo();
    const nextBuf = reverseAudioBuffer(ctx, selectedTrack.buffer);
    const nextPeaks = extractPeaks(nextBuf, 160);
    setTracks((prev) =>
      prev.map((t) =>
        t.id === selectedTrack.id
          ? {
              ...t,
              buffer: nextBuf,
              peaks: nextPeaks,
              name: t.name.endsWith("(Rev)") ? t.name : `${t.name.slice(0, 24)} (Rev)`,
            }
          : t
      )
    );
    onToast(`Reversed "${selectedTrack.name}".`);
  }, [selectedTrack, ensureAudioCtx, pushUndo, onToast]);

  const handleNudgeSelected = useCallback(
    (direction: -1 | 1) => {
      if (!selectedTrack) return;
      const stepSec = snapMode === "bar" ? (60 / bpm) * settings.beatsPerBar : 60 / bpm;
      const nextOffset = Math.max(0, Math.round((selectedTrack.offsetSec + direction * stepSec) * 100) / 100);
      pushUndo();
      setTracks((prev) =>
        prev.map((t) => (t.id === selectedTrack.id ? { ...t, offsetSec: nextOffset } : t))
      );
    },
    [selectedTrack, snapMode, bpm, pushUndo]
  );

  const handleClearSession = () => {
    stopPlayback();
    pushUndo();
    setTracks([]);
    notLoadedRef.current = [];
    setSelectedId(null);
    setPlayheadSec(0);
    setStatusNote(null);
    setConfirmClear(false);
    try {
      window.localStorage.removeItem(STUDIO_DRAFT_KEY);
    } catch {
      // ignore storage errors
    }
    setWords("");
    onToast("Started a clean Studio session.");
  };

  useEffect(() => {
    if (isActive) return;
    setSettingsTab(null);
    // Leaving the Studio while recording keeps the take.
    if (isRecording) void finishTake();
    else if (isPlaying) stopPlayback();
  }, [isActive, isPlaying, isRecording, stopPlayback, finishTake]);

  // Closing the page in the middle of a recording would lose it, so the browser asks first.
  useEffect(() => {
    if (!isRecording) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isRecording]);

  // Keep the playhead in view while the song plays.
  useEffect(() => {
    const el = timelineRef.current;
    if (!el || !isPlaying || !settings.followPlayhead) return;
    const x = playheadSec * zoomPxPerSec;
    const room = el.clientWidth - TIMELINE_HEADER_WIDTH;
    if (x > el.scrollLeft + room - 24 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 24);
  }, [playheadSec, isPlaying, zoomPxPerSec, settings.followPlayhead]);

  // Restore saved Studio session draft across page refreshes
  useEffect(() => {
    if (hasRestoredDraftRef.current) return;
    hasRestoredDraftRef.current = true;
    if (initialTrackToLoad || initialBlueprint || tracksRef.current.length > 0) return;

    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(STUDIO_DRAFT_KEY);
    } catch {
      return;
    }
    if (!raw) return;

    let draft: StudioDraftSnapshot | null = null;
    try {
      draft = JSON.parse(raw) as StudioDraftSnapshot;
    } catch {
      return;
    }
    if (!draft) return;

    isRestoringDraftRef.current = true;
    if (draft.projectTitle) setProjectTitle(draft.projectTitle);
    if (typeof draft.words === "string") setWords(draft.words);
    if (typeof draft.bpm === "number" && draft.bpm >= 50 && draft.bpm <= 200) setBpm(draft.bpm);
    if (draft.musicalKey && MUSICAL_KEYS.includes(draft.musicalKey)) setMusicalKey(draft.musicalKey);
    if (draft.masterProfile && MASTER_PROFILES.some((m) => m.id === draft.masterProfile)) {
      setMasterProfile(draft.masterProfile);
    }
    if (draft.drumPresetId) setDrumPresetId(draft.drumPresetId);
    if (typeof draft.drumBars === "number") setDrumBars(draft.drumBars);
    if (draft.drumRows) setDrumRows(draft.drumRows);

    const savedTracks = Array.isArray(draft.tracks) ? draft.tracks : [];
    if (savedTracks.length === 0) {
      isRestoringDraftRef.current = false;
      return;
    }

    const restoreTracks = async () => {
      try {
        const decodeCtx =
          savedTracks.some((item) => item.source === "library")
            ? new OfflineAudioContext(2, 44100, 44100)
            : null;
        const rebuilt: StudioTrack[] = [];
        for (const item of savedTracks) {
          let buf: AudioBuffer | null = null;
          if (item.audioKey) {
            buf = await loadStudioAudio(item.audioKey).catch(() => null);
            if (buf) audioKeysRef.current.set(buf, item.audioKey);
          } else if (item.source === "drums") {
            buf = await renderDrumPatternToBuffer(
              draft.drumRows,
              draft.bpm || 84,
              draft.drumBars || 4
            );
          } else if (item.source === "loop" && item.loopKind) {
            buf = await renderStudioLoopToBuffer(
              item.loopKind,
              draft.musicalKey || "C",
              draft.bpm || 84,
              draft.drumBars || 4
            );
          } else if (item.source === "library" && item.sourceAudioUrl && decodeCtx) {
            const res = await fetch(item.sourceAudioUrl).catch(() => null);
            if (res?.ok) {
              buf = await decodeCtx.decodeAudioData(await res.arrayBuffer()).catch(() => null);
              if (buf) untouchedSongsRef.current.add(buf);
            }
          }
          if (!buf) {
            // For example no internet for a library song. Keep it in the save and try again next time.
            notLoadedRef.current.push(item);
            continue;
          }
          rebuilt.push({
            id: item.id,
            name: item.name,
            source: item.source,
            color: item.color,
            gain: item.gain,
            pan: item.pan,
            muted: item.muted,
            solo: item.solo,
            armed: false,
            offsetSec: item.offsetSec,
            trimStartSec: item.trimStartSec,
            trimEndSec: item.trimEndSec,
            durationSec: Math.min(item.durationSec || buf.duration, buf.duration),
            fadeInSec: item.fadeInSec || 0,
            fadeOutSec: item.fadeOutSec || 0,
            semitones: item.semitones || 0,
            peaks: extractPeaks(buf, 160),
            buffer: buf,
            fx: item.fx || { ...DEFAULT_FX },
            presetName: item.presetName,
            loopKind: item.loopKind,
            sourceAudioUrl: item.sourceAudioUrl,
            keysNotes: item.keysNotes,
            keysInstrument: item.keysInstrument,
          });
        }
        if (rebuilt.length > 0) {
          // Anything added while loading stays, after the saved tracks.
          setTracks((prev) => [...rebuilt, ...prev]);
          setSelectedId((prev) => prev ?? rebuilt[0].id);
        }
        if (notLoadedRef.current.length > 0) {
          onToast(`${notLoadedRef.current.length} saved Studio track(s) could not load now. They will be tried again next time.`, "err");
        }
      } catch {
        // Ignore silent restore errors
      } finally {
        isRestoringDraftRef.current = false;
      }
    };
    void restoreTracks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save Studio rig and rehydratable tracks so browser reloads don't lose arrangements
  useEffect(() => {
    if (isRestoringDraftRef.current) return;
    const timer = window.setTimeout(() => {
      try {
        // Library songs that were not changed load again from their link. Everything else is stored here.
        const audio = new Map<string, AudioBuffer>();
        const keyFor = (t: StudioTrack) => {
          if (!t.buffer || (t.sourceAudioUrl && untouchedSongsRef.current.has(t.buffer))) return undefined;
          let key = audioKeysRef.current.get(t.buffer);
          if (!key) {
            key = `a_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            audioKeysRef.current.set(t.buffer, key);
          }
          audio.set(key, t.buffer);
          return key;
        };
        const serializableTracks: SerializedStudioTrack[] = tracks
          .filter((t) => t.buffer)
          .map((t) => ({
            audioKey: keyFor(t),
            keysNotes: t.keysNotes,
            keysInstrument: t.keysInstrument,
            id: t.id,
            name: t.name,
            source: t.source,
            color: t.color,
            gain: t.gain,
            pan: t.pan,
            muted: t.muted,
            solo: t.solo,
            offsetSec: t.offsetSec,
            trimStartSec: t.trimStartSec,
            trimEndSec: t.trimEndSec,
            durationSec: t.durationSec,
            fadeInSec: t.fadeInSec,
            fadeOutSec: t.fadeOutSec,
            semitones: t.semitones,
            fx: t.fx,
            presetName: t.presetName,
            loopKind: t.loopKind,
            sourceAudioUrl: t.sourceAudioUrl,
          }));

        const snapshot: StudioDraftSnapshot = {
          projectTitle,
          words,
          bpm,
          musicalKey,
          masterProfile,
          drumPresetId,
          drumBars,
          drumRows,
          tracks: [...serializableTracks, ...notLoadedRef.current],
        };
        const turn = ++saveTurnRef.current;
        const keep = notLoadedRef.current.flatMap((t) => (t.audioKey ? [t.audioKey] : []));
        // One save at a time, and only the newest one. Audio first, so the list never points at missing audio.
        saveQueueRef.current = saveQueueRef.current.then(async () => {
          if (turn !== saveTurnRef.current) return;
          try {
            await syncStudioAudio(audio, keep);
            saveWarnedRef.current = false;
          } catch {
            if (audio.size > 0 && !saveWarnedRef.current) {
              saveWarnedRef.current = true;
              onToast("This device could not save your recordings (storage may be full). Export or Save your song before closing.", "err");
            }
          }
          try {
            window.localStorage.setItem(STUDIO_DRAFT_KEY, JSON.stringify(snapshot));
          } catch {
            // ignore storage quota failures
          }
        });
      } catch {
        // ignore storage quota failures
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [projectTitle, words, bpm, musicalKey, masterProfile, drumPresetId, drumBars, drumRows, tracks, onToast]);

  useEffect(() => {
    if (!initialBlueprint) return;
    setProjectTitle(initialBlueprint.title);
    setRoom("workbench");
    void runStudioInstruction(
      `Set up a fresh ${initialBlueprint.bpm} BPM ${initialBlueprint.genre} session inspired by ${initialBlueprint.title}: ${initialBlueprint.stylePrompt}`
    );
    onInitialBlueprintConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBlueprint]);

  useEffect(() => {
    if (!command || commandBusy) return;
    void runStudioInstruction(command);
    onCommandTaken?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command, commandBusy]);

  const handleAutoBalance = async () => {
    if (tracks.length === 0) {
      onToast("Add at least one track before balancing.", "err");
      return;
    }
    setBusyLabel("Balancing console channels...");
    setStatusNote(null);
    try {
      const res = await fetch("/api/studio/ai-mix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bpm,
          goal: "Rich, balanced modern gospel studio mix with clear vocals and controlled low end",
          tracks: tracks.map((t) => ({ id: t.id, name: t.name, source: t.source })),
        }),
      });
      const data = await readJsonResponse<{
        summary?: string;
        error?: string;
        settings?: Array<{ id: string } & Record<string, number>>;
      }>(res);
      if (!res.ok) throw new Error(data.error || "Mix balance failed.");
      const map = new Map<string, Record<string, number>>();
      if (Array.isArray(data.settings)) {
        data.settings.forEach((s) => map.set(s.id, s));
      }
      pushUndo();
      setTracks((prev) =>
        prev.map((t) => {
          const rec = map.get(t.id);
          if (!rec) return t;
          return {
            ...t,
            gain: Math.max(0.2, Math.min(1.4, Number(rec.gain) || t.gain)),
            pan: Math.max(-0.9, Math.min(0.9, Number(rec.pan) || 0)),
            presetName: "Balanced",
            fx: {
              ...t.fx,
              eqLow: Math.max(-10, Math.min(10, Number(rec.eqLow) || 0)),
              eqMid: Math.max(-10, Math.min(10, Number(rec.eqMid) || 0)),
              eqHigh: Math.max(-10, Math.min(10, Number(rec.eqHigh) || 0)),
              compThreshold: Math.max(-38, Math.min(-4, Number(rec.compThreshold) || -18)),
              reverbMix: Math.max(0, Math.min(0.7, Number(rec.reverbMix) || 0)),
              delayMix: Math.max(0, Math.min(0.45, Number(rec.delayMix) || 0)),
            },
          };
        })
      );
      setStatusNote(data.summary || "Balanced levels, panning, and EQ across all tracks.");
      onToast(data.summary || "Channels balanced cleanly.");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Could not balance mix.", "err");
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportMixdown = async () => {
    setBusyLabel("Exporting stereo WAV...");
    try {
      const wavBlob = await renderMixdownToWav(tracks, masterGain, masterProfile);
      const safeName = projectTitle.trim().replace(/[^a-z0-9-_]+/gi, "_").slice(0, 48) || "FrostGospel_Mix";
      saveBlob(wavBlob, `${safeName}_${bpm}BPM.wav`);
      onToast("Downloaded stereo 16-bit WAV mixdown.");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Export failed.", "err");
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSaveMixToLibrary = async () => {
    setBusyLabel("Saving mix to Library...");
    try {
      const wavBlob = await renderMixdownToWav(tracks, masterGain, masterProfile);
      const form = new FormData();
      const titleClean = projectTitle.trim() || `Studio Session · ${musicalKey} (${bpm} BPM)`;
      form.append("audio", wavBlob, `FrostGospel_Studio_${bpm}BPM.wav`);
      form.append("title", titleClean);
      form.append("bpm", String(bpm));
      form.append("masterProfile", masterProfile);
      form.append("trackCount", String(tracks.length));
      form.append("workspaceId", workspaceId);

      const res = await fetch("/api/studio/save-mix", {
        method: "POST",
        body: form,
      });
      const saved = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(saved.error || "Could not save studio mix.");
      onTrackSaved?.(saved);
      onToast(`Saved "${saved.title}" to your Song Library.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save mix.", "err");
    } finally {
      setBusyLabel(null);
    }
  };

  const updateTrack = (id: string, patch: Partial<StudioTrack>) => {
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const updateTrackFx = (id: string, patch: Partial<StudioTrackFx>, presetName?: string) => {
    setTracks((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, presetName: presetName ?? "Custom", fx: { ...t.fx, ...patch } }
          : t
      )
    );
  };

  const applyPreset = (trackId: string, preset: FxPreset) => {
    pushUndo();
    updateTrackFx(trackId, { ...preset.fx }, preset.name);
    onToast(`Applied "${preset.name}" FX preset.`);
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const list = tapTimesRef.current.filter((t) => now - t < 2500);
    list.push(now);
    tapTimesRef.current = list;
    if (list.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < list.length; i++) diffs.push(list[i] - list[i - 1]);
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const computed = Math.round(60000 / avg);
      if (computed >= 50 && computed <= 200) setBpm(computed);
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const deltaSec = (e.clientX - d.startX) / zoomPxPerSec;
      const next = snapSeconds(d.origOffset + deltaSec);
      setTracks((prev) => prev.map((t) => (t.id === d.trackId ? { ...t, offsetSec: next } : t)));
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [zoomPxPerSec, snapSeconds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isActive || settingsTab) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (recPhaseRef.current === "on") void finishTake();
        else if (isPlaying) stopPlayback();
        else void startPlaybackAt(playheadSec);
      } else if (e.key.toLowerCase() === "t" && !isRecording) {
        e.preventDefault();
        setSettingsTab("tuner");
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if (e.metaKey || e.ctrlKey || e.altKey) {
        return; // copy, save, refresh and the browser's other shortcuts
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        void handleToggleRecord();
      } else if (e.key.toLowerCase() === "x") {
        e.preventDefault();
        handleSplitSelected();
      } else if (e.key.toLowerCase() === "d" && selectedTrack) {
        e.preventDefault();
        handleDuplicateSelected();
      } else if (e.key === "0") {
        e.preventDefault();
        setPlayheadSec(0);
        if (isPlaying) void startPlaybackAt(0);
      } else if (e.key.toLowerCase() === "m" && selectedTrack) {
        updateTrack(selectedTrack.id, { muted: !selectedTrack.muted });
      } else if (e.key.toLowerCase() === "s" && selectedTrack) {
        updateTrack(selectedTrack.id, { solo: !selectedTrack.solo });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    isActive,
    handleUndo,
    handleRedo,
    handleToggleRecord,
    handleSplitSelected,
    handleDuplicateSelected,
    isPlaying,
    playheadSec,
    stopPlayback,
    startPlaybackAt,
    selectedTrack,
    settingsTab,
    isRecording,
    finishTake,
  ]);

  const timelineWidthPx = Math.max(760, Math.ceil(projectDurationSec * zoomPxPerSec));
  const barSec = (60 / bpm) * settings.beatsPerBar;
  const rulerBars = useMemo(() => {
    const count = Math.ceil(projectDurationSec / barSec);
    return Array.from({ length: count + 1 }, (_, i) => i);
  }, [projectDurationSec, barSec]);

  return (
    <div className="h-full flex flex-col bg-[#0A0D12] text-[#E6ECF5] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        onChange={(e) => void handleUploadFile(e.target.files?.[0] || null)}
        className="hidden"
      />

      {/* UNIFIED SIMPLIFIED STUDIO TOP BAR */}
      <header className="shrink-0 px-3 lg:px-4 py-2 bg-[#0D1117] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Transport + Timecode + Room Switcher (Workbench | Producer) */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setPlayheadSec(0);
                if (isPlaying) void startPlaybackAt(0);
              }}
              title="Rewind to start (0)"
              aria-label="Rewind to start"
              className="p-2 rounded-md text-slate-300 hover:text-white hover:bg-white/[0.06]"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => (isRecording ? void finishTake() : isPlaying ? stopPlayback() : void startPlaybackAt(playheadSec))}
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
              aria-label={isPlaying ? "Pause" : "Play"}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
                isPlaying
                  ? "bg-[#7DD3FC] text-[#0A0D12]"
                  : "bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC]"
              }`}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleToggleRecord()}
              title="Record live microphone (R)"
              aria-label={isRecording ? "Stop recording" : "Record microphone"}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors border ${
                isRecording
                  ? "bg-rose-500 border-rose-300 text-white"
                  : "bg-[#151A24] border-white/[0.1] text-rose-400 hover:bg-rose-500/20"
              }`}
            >
              {isRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>

          <div className="px-2.5 py-1 rounded-md bg-[#090C11] border border-white/[0.08] font-mono tabular-nums text-xs text-[#7DD3FC]">
            {formatTimecode(playheadSec)}
          </div>

          {/* Unified Room Toggle — clean, simplified, no "Manual" or "AI" labels */}
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#090C11] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setRoom("workbench")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                room === "workbench" ? "bg-[#192230] text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Workbench
            </button>
            <button
              type="button"
              onClick={() => setRoom("producer")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                room === "producer" ? "bg-[#192230] text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Producer
            </button>
          </div>

          <input
            type="text"
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            aria-label="Studio session name"
            placeholder="Session name"
            className="w-28 sm:w-40 px-2.5 py-1 rounded-md bg-[#090C11] border border-white/[0.08] text-xs font-medium text-slate-200 placeholder:text-slate-500 focus:border-[#7DD3FC]/50 focus:outline-none truncate"
          />
        </div>

        {/* Center: Compact Tempo, Key, Click & Snap */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#090C11] border border-white/[0.08]">
            <input
              type="number"
              min={50}
              max={200}
              value={bpm}
              onChange={(e) => setBpm(Math.max(50, Math.min(200, Number(e.target.value) || 84)))}
              aria-label="Tempo BPM"
              className="w-9 bg-transparent text-xs font-mono tabular-nums text-white focus:outline-none text-right"
            />
            <span className="text-[10px] font-mono text-slate-500">BPM</span>
            <button
              type="button"
              onClick={handleTapTempo}
              className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-300 bg-white/[0.06] hover:bg-white/[0.12]"
            >
              Tap
            </button>
          </div>

          <select
            value={musicalKey}
            onChange={(e) => setMusicalKey(e.target.value as MusicalKey)}
            aria-label="Project musical key"
            className="rounded-md bg-[#090C11] border border-white/[0.08] px-2 py-1.5 text-xs font-mono text-slate-200 focus:outline-none"
          >
            {MUSICAL_KEYS.map((k) => (
              <option key={k} value={k}>
                Key {k}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setMetronomeOn((v) => !v)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
              metronomeOn
                ? "bg-[#7DD3FC]/15 border-[#7DD3FC]/40 text-[#7DD3FC]"
                : "bg-[#090C11] border-white/[0.08] text-slate-400 hover:text-white"
            }`}
          >
            Click {metronomeOn ? "On" : "Off"}
          </button>

          {room === "workbench" && (
            <>
              <button
                type="button"
                onClick={() => setSnapMode((m) => (m === "beat" ? "bar" : m === "bar" ? "off" : "beat"))}
                title="Cycle Snap to Grid"
                className={`hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                  snapMode !== "off"
                    ? "bg-[#7DD3FC]/15 border-[#7DD3FC]/40 text-[#7DD3FC]"
                    : "bg-[#090C11] border-white/[0.08] text-slate-400 hover:text-white"
                }`}
              >
                <Magnet className="w-3 h-3" />
                {snapMode === "off" ? "Free" : snapMode === "beat" ? "Beat" : "Bar"}
              </button>
              <button
                type="button"
                onClick={() => setLoopEnabled((v) => !v)}
                title="Toggle loop"
                aria-label="Toggle loop"
                className={`hidden md:inline-flex p-1.5 rounded-md border transition-colors ${
                  loopEnabled
                    ? "border-[#7DD3FC]/40 text-[#7DD3FC] bg-[#7DD3FC]/15"
                    : "border-white/[0.08] bg-[#090C11] text-slate-400 hover:text-white"
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={history.undo === 0}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-35"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={history.redo === 0}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-35"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Right: Meter, Assistant, Add Track, Auto Balance, Save, Export */}
        <div className="flex flex-wrap items-center gap-1.5 relative">
          <div className="hidden 2xl:flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#090C11] border border-white/[0.08]">
            <Volume2 className="w-3.5 h-3.5 text-slate-400" />
            <div className="w-10 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className={`h-full transition-all duration-75 ${
                  meterLevel > 0.88 ? "bg-rose-400" : meterLevel > 0.65 ? "bg-amber-300" : "bg-[#7DD3FC]"
                }`}
                style={{ width: `${Math.round(meterLevel * 100)}%` }}
              />
            </div>
          </div>

          {room === "workbench" && (
            <button
              type="button"
              onClick={() => setAssistantOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                assistantOpen
                  ? "bg-[#162538] border-[#7DD3FC]/45 text-[#7DD3FC]"
                  : "bg-white/[0.06] border-white/[0.08] text-slate-200 hover:bg-white/[0.12]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#7DD3FC]" />
              Assistant
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-[#7DD3FC]" />
            Add track
          </button>

          {showAddMenu && (
            <div className="fixed inset-x-2 bottom-2 z-50 max-h-[80vh] overflow-y-auto sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-11 sm:z-40 sm:w-72 rounded-xl bg-[#111722] border border-white/[0.12] shadow-2xl p-2 space-y-1">
              <div className="flex items-center justify-between px-2 pt-1 pb-1.5">
                <span className="text-xs font-semibold text-white">Add a track</span>
                <button type="button" onClick={() => setShowAddMenu(false)} className="text-[11px] text-slate-400 hover:text-white">
                  Close
                </button>
              </div>
              <InstrumentPicker compact onPick={handlePickInstrument} />
              {libraryTracks.length > 0 && (
                <>
                  <div className="my-1 border-t border-white/[0.08]" />
                  <p className="px-3 py-1 text-[10px] font-medium text-slate-500">
                    Add from Library
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-0.5">
                    {libraryTracks.slice(0, 12).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void importLibraryTrack(t)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-md text-xs text-slate-300 hover:bg-white/[0.07] text-left"
                      >
                        <span className="truncate">{t.title}</span>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {t.format.toUpperCase()}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleAutoBalance()}
            disabled={Boolean(busyLabel) || tracks.length === 0}
            title="Automatically balance channel volume, EQ, panning, and space"
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-slate-200 disabled:opacity-40 text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5 text-[#7DD3FC]" />
            <span className="hidden sm:inline">Auto Balance</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveMixToLibrary()}
            disabled={Boolean(busyLabel) || tracks.length === 0}
            title="Save mix into your FrostGospel Library"
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.1] text-white disabled:opacity-40 text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5 text-[#7DD3FC]" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportMixdown()}
            disabled={Boolean(busyLabel) || tracks.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-40 text-[#0A0D12] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {busyLabel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Export WAV
          </button>

          {tracks.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleClearSession}
                  className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white text-[11px] font-medium"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-1.5 py-1 rounded text-[11px] text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                title="Clear timeline for a fresh session"
                aria-label="Clear timeline"
                className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-white/[0.06]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => setSettingsTab("tuner")}
            disabled={isRecording}
            title="Studio settings: tuner, metronome, microphone, timing"
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-slate-200 disabled:opacity-40 text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5 text-[#7DD3FC]" />
            Settings
          </button>

          <button
            type="button"
            onClick={() => setShowShortcuts((v) => !v)}
            title="Keyboard shortcuts"
            aria-label="Keyboard shortcuts"
            className={`p-1.5 rounded-md transition-colors ${
              showShortcuts
                ? "bg-[#192230] text-[#7DD3FC]"
                : "text-slate-400 hover:text-white hover:bg-white/[0.06]"
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {countIn > 0 && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center pointer-events-none" role="status" aria-label={`Count-in ${countIn}`}>
          <div className="h-32 w-32 rounded-full bg-[#0A0D12]/90 border-2 border-rose-400 flex items-center justify-center text-6xl font-display font-semibold text-white tabular-nums">
            {countIn}
          </div>
        </div>
      )}

      {settingsTab && (
        <StudioSettingsPanel
          tab={settingsTab}
          settings={settings}
          bpm={bpm}
          metronomeOn={metronomeOn}
          onTab={setSettingsTab}
          onChange={updateSettings}
          onMetronome={setMetronomeOn}
          getAudioCtx={ensureAudioCtx}
          onClose={() => setSettingsTab(null)}
        />
      )}

      {showShortcuts && (
        <div className="shrink-0 px-4 py-2.5 bg-[#101620] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
            <span><strong className="text-[#7DD3FC]">Space</strong> Play/Pause</span>
            <span><strong className="text-[#7DD3FC]">R</strong> Record Mic</span>
            <span><strong className="text-[#7DD3FC]">X</strong> Split Clip</span>
            <span><strong className="text-[#7DD3FC]">D</strong> Duplicate</span>
            <span><strong className="text-[#7DD3FC]">0</strong> Rewind</span>
            <span><strong className="text-[#7DD3FC]">M / S</strong> Mute / Solo</span>
            <span><strong className="text-[#7DD3FC]">T</strong> Tuner</span>
            <span><strong className="text-[#7DD3FC]">Ctrl+Z</strong> Undo</span>
            <span><strong className="text-[#7DD3FC]">Ctrl+Y</strong> Redo</span>
          </div>
          <button
            type="button"
            onClick={() => setShowShortcuts(false)}
            className="text-slate-400 hover:text-white"
          >
            Close
          </button>
        </div>
      )}

      {/* WORKBENCH SETUP ASSISTANT DRAWER (inside Workbench so setup takes 1 click or sentence) */}
      {room === "workbench" && assistantOpen && (
        <div className="shrink-0 px-4 py-3 bg-[#101620] border-b border-[#7DD3FC]/25 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#7DD3FC]" />
              Setup Assistant — describe tempo, instruments, drums, or mix tweaks
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SETUP_STARTERS.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  disabled={commandBusy}
                  onClick={() => void runStudioInstruction(q.prompt)}
                  className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-[#192536] border border-white/[0.08] text-[11px] text-slate-200 transition-colors whitespace-nowrap"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runStudioInstruction(commandInput);
            }}
            className="flex gap-2"
          >
            <input
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="e.g. Set up a fresh 84 BPM session in C with felt piano, gospel drums, organ pad, and bright vocal EQ..."
              className="flex-1 rounded-lg bg-[#090C11] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#7DD3FC]/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={commandBusy || !commandInput.trim()}
              className="px-4 py-2 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-40 text-[#0A0D12] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {commandBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Apply Setup
            </button>
          </form>
        </div>
      )}

      {(busyLabel || statusNote) && (
        <div className="shrink-0 px-4 py-1.5 bg-[#111926] border-b border-white/[0.06] text-xs text-slate-300 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 truncate">
            {busyLabel ? <Loader2 className="w-3 h-3 animate-spin text-[#7DD3FC]" /> : <Wand2 className="w-3 h-3 text-[#7DD3FC]" />}
            {busyLabel || statusNote}
          </span>
          {!busyLabel && statusNote && (
            <button
              type="button"
              onClick={() => setStatusNote(null)}
              className="text-[11px] text-slate-500 hover:text-white"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* ROOM 1: PRODUCER (Instruction-Driven Unified Session Room)           */}
      {/* ==================================================================== */}
      {room === "producer" ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Producer Instruction Feed & Prompt Desk */}
          <div className="lg:col-span-7 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-white/[0.08]">
            <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h1 className="text-base font-display font-semibold text-white">
                  Studio Producer
                </h1>
                <p className="text-xs text-slate-400">
                  Direct arrangements, instruments, drums, mastering, and mix changes in plain language.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoom("workbench")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                Open Workbench
                <ArrowRight className="w-3.5 h-3.5 text-[#7DD3FC]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {producerLog.map((entry) => (
                <div
                  key={entry.id}
                  className={`max-w-2xl rounded-xl p-3.5 text-xs leading-relaxed ${
                    entry.role === "user"
                      ? "ml-auto bg-[#162538] border border-[#7DD3FC]/30 text-white"
                      : "bg-[#10151F] border border-white/[0.08] text-slate-200"
                  }`}
                >
                  <p>{entry.text}</p>
                  {entry.tags && entry.tags.length > 0 && (
                    <p className="mt-2 pt-2 border-t border-white/[0.06] text-[11px] font-mono text-[#7DD3FC]">
                      Applied: {entry.tags.join(" · ")}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-white/[0.08] bg-[#0D1117] space-y-2.5 shrink-0">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SETUP_STARTERS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={commandBusy}
                    onClick={() => void runStudioInstruction(q.prompt)}
                    className="px-2.5 py-1 rounded-md bg-white/[0.05] hover:bg-[#192536] border border-white/[0.08] text-[11px] text-slate-300 transition-colors"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runStudioInstruction(commandInput);
                }}
                className="flex gap-2"
              >
                <input
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder="Tell the studio what to build or adjust..."
                  className="flex-1 rounded-lg bg-[#090C11] border border-white/[0.1] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#7DD3FC]/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={commandBusy || !commandInput.trim()}
                  className="px-4 py-2.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-40 text-[#0A0D12] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {commandBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5" />
                  )}
                  Instruct
                </button>
              </form>
            </div>
          </div>

          {/* Right: Live Session Summary & Channel Snapshot */}
          <div className="lg:col-span-5 flex flex-col min-h-0 bg-[#0D1117] overflow-y-auto p-5 space-y-5">
            <div className="space-y-2">
              <h2 className="text-sm font-display font-semibold text-white">
                Current Session Rig
              </h2>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-3 rounded-lg bg-[#090C11] border border-white/[0.08]">
                  <p className="text-[11px] text-slate-500">Tempo</p>
                  <p className="font-mono text-sm text-white mt-0.5">{bpm} BPM</p>
                </div>
                <div className="p-3 rounded-lg bg-[#090C11] border border-white/[0.08]">
                  <p className="text-[11px] text-slate-500">Key</p>
                  <p className="font-mono text-sm text-[#7DD3FC] mt-0.5">{musicalKey}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#090C11] border border-white/[0.08]">
                  <p className="text-[11px] text-slate-500">Mastering</p>
                  <p className="text-xs font-medium text-white mt-1 truncate">
                    {MASTER_PROFILES.find((m) => m.id === masterProfile)?.name}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">
                  Active Tracks ({tracks.length})
                </span>
                {tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRoom("workbench")}
                    className="text-[11px] text-[#7DD3FC] hover:text-[#BAE6FD]"
                  >
                    Edit waveforms in Workbench
                  </button>
                )}
              </div>

              {tracks.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-white/[0.1] text-center space-y-2">
                  <p className="text-xs text-slate-400">
                    No tracks loaded yet. Click a starter preset on the left or type what kind of song session you want to assemble.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {tracks.map((track) => (
                    <div
                      key={track.id}
                      className="p-3 rounded-lg bg-[#090C11] border border-white/[0.08] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-3 w-3 rounded-sm shrink-0"
                          style={{ backgroundColor: track.color }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">{track.name}</p>
                          <p className="text-[10px] font-mono text-slate-500">
                            {gainToDb(track.gain)} · {track.durationSec.toFixed(1)}s
                            {track.presetName ? ` · ${track.presetName}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateTrack(track.id, { muted: !track.muted })}
                          className={`h-6 w-6 rounded text-[10px] font-bold ${
                            track.muted ? "bg-amber-400 text-[#0A0D12]" : "bg-white/[0.06] text-slate-300"
                          }`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(track.id);
                            setDockTab("fx");
                            setRoom("workbench");
                          }}
                          className="px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-[#7DD3FC]"
                        >
                          FX
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ================================================================== */
        /* ROOM 2: WORKBENCH (Simplified Hands-On Multitrack DAW)             */
        /* ================================================================== */
        <>
          {/* Compact Contextual Clip Strip (only when tracks exist) */}
          {tracks.length > 0 && selectedTrack && (
            <div className={`shrink-0 px-3 lg:px-4 py-1.5 bg-[#0C1016] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs ${dockTab === "keys" ? "max-sm:hidden" : ""}`}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-400 mr-1 truncate max-w-[150px]">
                  <strong className="text-white">{selectedTrack.name}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleSplitSelected}
                  title="Split clip at playhead (X)"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 whitespace-nowrap"
                >
                  <Scissors className="w-3 h-3 text-[#7DD3FC]" />
                  Split
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  title="Duplicate clip (D)"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 whitespace-nowrap"
                >
                  <CopyPlus className="w-3 h-3 text-[#7DD3FC]" />
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => void handleNormalizeSelected()}
                  title="Normalize clip loudness"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 whitespace-nowrap"
                >
                  <Volume2 className="w-3 h-3 text-[#7DD3FC]" />
                  Normalize
                </button>
                <button
                  type="button"
                  onClick={() => void handleCleanVoiceSelected()}
                  disabled={Boolean(busyLabel)}
                  title="Clean voice: remove rumble, soften harsh 's' sounds, lower noise between phrases"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap disabled:opacity-50 ${
                    selectedTrack?.source === "mic" || selectedTrack?.source === "upload"
                      ? "bg-[#7DD3FC]/15 hover:bg-[#7DD3FC]/25 text-[#BAE6FD]"
                      : "bg-white/[0.06] hover:bg-white/[0.12] text-slate-200"
                  }`}
                >
                  <Sparkles className="w-3 h-3 text-[#7DD3FC]" />
                  Clean voice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHarmonyOpen(false);
                    setTuneOpen((v) => !v);
                  }}
                  disabled={Boolean(busyLabel) || !selectedTrack.buffer}
                  aria-expanded={tuneOpen}
                  title="Tune voice: pull off-key singing onto the right notes"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap disabled:opacity-50 ${
                    selectedTrack?.source === "mic" || selectedTrack?.source === "upload"
                      ? "bg-[#7DD3FC]/15 hover:bg-[#7DD3FC]/25 text-[#BAE6FD]"
                      : "bg-white/[0.06] hover:bg-white/[0.12] text-slate-200"
                  }`}
                >
                  <Mic className="w-3 h-3 text-[#7DD3FC]" />
                  Tune voice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTuneOpen(false);
                    setHarmonyOpen((v) => !v);
                  }}
                  disabled={Boolean(busyLabel) || !selectedTrack.buffer}
                  aria-expanded={harmonyOpen}
                  title="Harmony: turn one voice into a duet, trio or small choir"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap disabled:opacity-50 ${
                    selectedTrack?.source === "mic" || selectedTrack?.source === "upload"
                      ? "bg-[#7DD3FC]/15 hover:bg-[#7DD3FC]/25 text-[#BAE6FD]"
                      : "bg-white/[0.06] hover:bg-white/[0.12] text-slate-200"
                  }`}
                >
                  <Users className="w-3 h-3 text-[#7DD3FC]" />
                  Harmony
                </button>
                {selectedTrack?.keysNotes && selectedTrack.keysNotes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setKeysEdit({
                        trackId: selectedTrack.id,
                        name: selectedTrack.name,
                        notes: selectedTrack.keysNotes!,
                        instrument: (selectedTrack.keysInstrument || "piano") as SynthPresetId,
                        offsetSec: selectedTrack.offsetSec,
                      });
                      setDockTab("keys");
                    }}
                    title="Edit the notes of this keyboard part"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#7DD3FC]/15 hover:bg-[#7DD3FC]/25 text-[11px] text-[#BAE6FD] whitespace-nowrap"
                  >
                    <Piano className="w-3 h-3" />
                    Edit notes
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleReverseSelected()}
                  title="Reverse audio clip"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 whitespace-nowrap"
                >
                  <FlipHorizontal2 className="w-3 h-3 text-[#7DD3FC]" />
                  Reverse
                </button>
                <button
                  type="button"
                  onClick={() => handleNudgeSelected(-1)}
                  disabled={selectedTrack.offsetSec <= 0}
                  title="Nudge clip earlier by 1 grid step"
                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-[11px] text-slate-200 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3 h-3 text-[#7DD3FC]" />
                  Beat
                </button>
                <button
                  type="button"
                  onClick={() => handleNudgeSelected(1)}
                  title="Nudge clip later by 1 grid step"
                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 whitespace-nowrap"
                >
                  Beat
                  <ArrowRight className="w-3 h-3 text-[#7DD3FC]" />
                </button>
              </div>

              <div className="flex items-center gap-4 flex-wrap text-[11px] text-slate-400">
                <label className="flex items-center gap-1.5">
                  <span>Fade In</span>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.1}
                    value={selectedTrack.fadeInSec}
                    onChange={(e) => updateTrack(selectedTrack.id, { fadeInSec: parseFloat(e.target.value) })}
                    className="studio-slider w-14"
                  />
                  <span className="font-mono tabular-nums text-slate-300 w-7">
                    {selectedTrack.fadeInSec.toFixed(1)}s
                  </span>
                </label>
                <label className="flex items-center gap-1.5">
                  <span>Fade Out</span>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.1}
                    value={selectedTrack.fadeOutSec}
                    onChange={(e) => updateTrack(selectedTrack.id, { fadeOutSec: parseFloat(e.target.value) })}
                    className="studio-slider w-14"
                  />
                  <span className="font-mono tabular-nums text-slate-300 w-7">
                    {selectedTrack.fadeOutSec.toFixed(1)}s
                  </span>
                </label>
                <label className="flex items-center gap-1.5">
                  <span>Pitch</span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={selectedTrack.semitones}
                    onChange={(e) => updateTrack(selectedTrack.id, { semitones: parseInt(e.target.value, 10) })}
                    className="studio-slider w-14"
                  />
                  <span className="font-mono tabular-nums text-[#7DD3FC] w-8">
                    {selectedTrack.semitones > 0 ? `+${selectedTrack.semitones}` : selectedTrack.semitones}st
                  </span>
                </label>
              </div>
            </div>
          )}

          {tuneOpen && selectedTrack?.buffer && (
            <TunePanel
              key={selectedTrack.id}
              buffer={selectedTrack.buffer}
              defaultRoot={musicalKey}
              busy={Boolean(busyLabel)}
              onApply={(opts) => void handleTuneVoiceSelected(opts)}
              onClose={() => setTuneOpen(false)}
              onToast={onToast}
            />
          )}

          {harmonyOpen && selectedTrack?.buffer && (
            <HarmonyPanel
              key={selectedTrack.id}
              buffer={selectedTrack.buffer}
              defaultRoot={musicalKey}
              busy={Boolean(busyLabel)}
              onApply={(opts) => void handleAddHarmony(opts)}
              onClose={() => setHarmonyOpen(false)}
              onToast={onToast}
            />
          )}

          {/* TIMELINE ARRANGEMENT WINDOW */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {tracks.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-start sm:justify-center p-4 sm:p-6 text-center space-y-5 overflow-y-auto">
                <div className="max-w-lg space-y-2">
                  <h1 className="text-2xl font-display font-semibold text-white">
                    What do you want to add?
                  </h1>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Pick an instrument to start. You can sing, play the keyboard, make a beat, or bring in your own audio. Or let the Assistant set up a session for you.
                  </p>
                </div>
                <InstrumentPicker onPick={handlePickInstrument} />
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAssistantOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#162538] hover:bg-[#1E334D] border border-[#7DD3FC]/35 text-[#7DD3FC] text-xs font-medium"
                  >
                    <Sparkles className="w-4 h-4" />
                    Quick Setup Assistant
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoom("producer")}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-white text-xs font-medium"
                  >
                    <MessageSquare className="w-4 h-4 text-[#7DD3FC]" />
                    Open Producer
                  </button>
                </div>
                {libraryTracks.length > 0 && (
                  <div className="w-full max-w-md pt-3 border-t border-white/[0.08] space-y-2">
                    <p className="text-[11px] text-slate-500">Or open a generated track</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {libraryTracks.slice(0, 4).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => void importLibraryTrack(t)}
                          className="px-3 py-1.5 rounded-md bg-[#111722] hover:bg-[#192230] border border-white/[0.08] text-xs text-slate-200 truncate max-w-[200px]"
                        >
                          + {t.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div ref={timelineRef} className="flex-1 overflow-auto relative bg-[#090C11]">
                <div
                  style={{ width: timelineWidthPx + TIMELINE_HEADER_WIDTH }}
                  className="relative min-h-full flex flex-col"
                >
                  {/* STICKY TOP BAR: CORNER HEADER + BAR RULER */}
                  <div className="sticky top-0 z-30 flex bg-[#0D1117] border-b border-white/[0.08]">
                    <div
                      style={{ width: TIMELINE_HEADER_WIDTH }}
                      className="sticky left-0 z-40 shrink-0 h-8 bg-[#0D1117] border-r border-white/[0.08] px-3 flex items-center justify-between text-[10px] font-mono text-slate-500"
                    >
                      <span>TRACKS ({tracks.length})</span>
                      <span>M / S</span>
                    </div>

                    <div
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const rawSec = Math.max(0, (e.clientX - rect.left) / zoomPxPerSec);
                        const sec = snapMode === "off" ? rawSec : snapSeconds(rawSec);
                        setPlayheadSec(sec);
                        if (isPlaying) void startPlaybackAt(sec);
                      }}
                      className="flex-1 relative h-8 cursor-pointer select-none overflow-hidden"
                    >
                      {rulerBars.map((barIdx) => {
                        const sec = barIdx * barSec;
                        return (
                          <div
                            key={barIdx}
                            style={{ left: sec * zoomPxPerSec }}
                            className="absolute top-0 bottom-0 border-l border-white/[0.12] pl-1 pt-1 text-[10px] font-mono tabular-nums text-slate-400"
                          >
                            Bar {barIdx + 1}
                          </div>
                        );
                      })}
                      <div
                        style={{ left: playheadSec * zoomPxPerSec }}
                        className="absolute top-0 bottom-0 w-[2px] bg-[#7DD3FC] pointer-events-none"
                      >
                        <span className="block -ml-[4px] w-2.5 h-2.5 bg-[#7DD3FC] rotate-45" />
                      </div>
                    </div>
                  </div>

                  {/* UNIFIED TRACK ROWS (Track header + Waveform lane locked vertically together) */}
                  <div className="relative flex-1">
                    <div
                      style={{ left: TIMELINE_HEADER_WIDTH }}
                      className="absolute top-0 bottom-0 right-0 pointer-events-none z-10"
                    >
                      <div
                        style={{ left: playheadSec * zoomPxPerSec }}
                        className="absolute top-0 bottom-0 w-[2px] bg-[#7DD3FC]"
                      />
                    </div>

                    {tracks.map((track) => {
                      const isSel = selectedTrack?.id === track.id;
                      const clipW = Math.max(24, track.durationSec * zoomPxPerSec);
                      const clipX = track.offsetSec * zoomPxPerSec;
                      const fadeInW = Math.min(clipW * 0.45, track.fadeInSec * zoomPxPerSec);
                      const fadeOutW = Math.min(clipW * 0.45, track.fadeOutSec * zoomPxPerSec);

                      return (
                        <div key={track.id} className="flex h-[86px] border-b border-white/[0.06]">
                          {/* Sticky Left Track Header */}
                          <div
                            style={{ width: TIMELINE_HEADER_WIDTH }}
                            onClick={() => setSelectedId(track.id)}
                            className={`sticky left-0 z-20 shrink-0 h-full bg-[#0D1117] border-r border-white/[0.08] p-2.5 flex flex-col justify-between cursor-pointer transition-colors ${
                              isSel ? "bg-[#151D2A]" : "hover:bg-[#11161F]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  nextColor(track.id);
                                }}
                                aria-label={`Change the colour of ${track.name}`}
                                title="Change colour"
                                className="-m-1.5 p-1.5 shrink-0"
                              >
                                <span className="block h-3 w-3 rounded-sm" style={{ backgroundColor: track.color }} />
                              </button>
                              <input
                                value={track.name}
                                onChange={(e) => updateTrack(track.id, { name: e.target.value })}
                                aria-label="Track name"
                                className="bg-transparent text-xs font-medium text-white truncate min-w-0 flex-1 focus:outline-none focus:bg-[#090C11] rounded px-1"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  pushUndo();
                                  setTracks((prev) => prev.filter((t) => t.id !== track.id));
                                }}
                                aria-label={`Remove ${track.name}`}
                                className="p-1 text-slate-500 hover:text-rose-400 shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateTrack(track.id, { muted: !track.muted });
                                }}
                                className={`h-6 w-6 rounded text-[10px] font-bold transition-colors ${
                                  track.muted
                                    ? "bg-amber-400 text-[#0A0D12]"
                                    : "bg-white/[0.07] text-slate-300 hover:bg-white/[0.14]"
                                }`}
                                title="Mute (M)"
                              >
                                M
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateTrack(track.id, { solo: !track.solo });
                                }}
                                className={`h-6 w-6 rounded text-[10px] font-bold transition-colors ${
                                  track.solo
                                    ? "bg-[#7DD3FC] text-[#0A0D12]"
                                    : "bg-white/[0.07] text-slate-300 hover:bg-white/[0.14]"
                                }`}
                                title="Solo (S)"
                              >
                                S
                              </button>
                              <input
                                type="range"
                                min={0}
                                max={1.4}
                                step={0.02}
                                value={track.gain}
                                onChange={(e) => updateTrack(track.id, { gain: parseFloat(e.target.value) })}
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`${track.name} volume`}
                                className="studio-slider flex-1 min-w-0"
                              />
                            </div>

                            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                              <span>{gainToDb(track.gain)}</span>
                              <span className="flex">
                                <button type="button" onClick={(e) => { e.stopPropagation(); moveTrack(track.id, -1); }} disabled={tracks[0].id === track.id} aria-label={`Move ${track.name} up`} title="Move up" className="px-1.5 py-0.5 text-slate-400 hover:text-white disabled:opacity-25">
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button type="button" onClick={(e) => { e.stopPropagation(); moveTrack(track.id, 1); }} disabled={tracks[tracks.length - 1].id === track.id} aria-label={`Move ${track.name} down`} title="Move down" className="px-1.5 py-0.5 text-slate-400 hover:text-white disabled:opacity-25">
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(track.id);
                                  setDockTab("fx");
                                }}
                                className="text-[#7DD3FC] hover:text-[#BAE6FD]"
                              >
                                {track.presetName ? track.presetName : "+ FX"}
                              </button>
                            </div>
                          </div>

                          {/* Right Waveform Lane */}
                          <div
                            onClick={(e) => {
                              setSelectedId(track.id);
                              const rect = e.currentTarget.getBoundingClientRect();
                              const rawSec = Math.max(0, (e.clientX - rect.left) / zoomPxPerSec);
                              const sec = snapMode === "off" ? rawSec : snapSeconds(rawSec);
                              setPlayheadSec(sec);
                              if (isPlaying) void startPlaybackAt(sec);
                            }}
                            className={`flex-1 relative cursor-pointer ${
                              isSel ? "bg-[#7DD3FC]/[0.03]" : ""
                            }`}
                          >
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(track.id);
                              }}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setSelectedId(track.id);
                                pushUndo();
                                dragRef.current = {
                                  trackId: track.id,
                                  startX: e.clientX,
                                  origOffset: track.offsetSec,
                                };
                              }}
                              style={{
                                left: clipX,
                                width: clipW,
                                borderColor: isSel ? track.color : `${track.color}77`,
                                backgroundColor: `${track.color}18`,
                              }}
                              title="Drag horizontally to move timing"
                              className={`absolute top-2 bottom-2 rounded-md border overflow-hidden cursor-grab active:cursor-grabbing flex flex-col justify-between ${
                                track.muted ? "opacity-35" : "opacity-100"
                              }`}
                            >
                              {fadeInW > 3 && (
                                <svg
                                  style={{ width: fadeInW }}
                                  className="absolute left-0 top-0 bottom-0 h-full pointer-events-none z-10"
                                  viewBox="0 0 100 100"
                                  preserveAspectRatio="none"
                                >
                                  <polygon points="0,0 100,0 0,100" fill="rgba(10,13,18,0.55)" />
                                  <line x1="0" y1="100" x2="100" y2="0" stroke="#7DD3FC" strokeWidth="2" />
                                </svg>
                              )}
                              {fadeOutW > 3 && (
                                <svg
                                  style={{ width: fadeOutW }}
                                  className="absolute right-0 top-0 bottom-0 h-full pointer-events-none z-10"
                                  viewBox="0 0 100 100"
                                  preserveAspectRatio="none"
                                >
                                  <polygon points="0,0 100,0 100,100" fill="rgba(10,13,18,0.55)" />
                                  <line x1="0" y1="0" x2="100" y2="100" stroke="#7DD3FC" strokeWidth="2" />
                                </svg>
                              )}

                              <div className="px-2 py-0.5 text-[10px] font-medium text-white/90 truncate flex items-center justify-between gap-2 bg-black/25 z-10">
                                <span className="truncate">
                                  {track.name}
                                  {track.semitones !== 0 && ` (${track.semitones > 0 ? "+" : ""}${track.semitones}st)`}
                                </span>
                                <span className="font-mono text-[9px] text-white/60 shrink-0">
                                  {track.durationSec.toFixed(1)}s
                                </span>
                              </div>
                              <div className="flex-1 flex items-center px-1 gap-[1px]">
                                {track.peaks.map((p, idx) => (
                                  <span
                                    key={idx}
                                    className="flex-1 rounded-full min-w-[1px]"
                                    style={{
                                      height: `${Math.max(10, Math.round(p * 86))}%`,
                                      backgroundColor: track.color,
                                      opacity: 0.78,
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* STREAMLINED BOTTOM DECK (Mixer | FX | Drums | Loops) */}
          {/* Playing keys or chords needs more room, above all on a phone. */}
          <section className={`${dockTab === "keys" ? "h-[min(400px,52dvh)] sm:h-[min(320px,45dvh)]" : "h-[220px]"} shrink-0 bg-[#0D1117] border-t border-white/[0.08] flex flex-col`}>
            <div className="px-3 py-1.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { id: "mixer", label: "Mixer", icon: SlidersHorizontal },
                    { id: "fx", label: "FX", icon: Wand2 },
                    { id: "drums", label: "Drums", icon: Drum },
                    { id: "loops", label: "Loops", icon: Music },
                    { id: "sounds", label: "Sounds", icon: Sparkles },
                    { id: "keys", label: "Keys", icon: Piano },
                    { id: "words", label: "Lyrics", icon: NotebookPen },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDockTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        dockTab === t.id
                          ? "bg-[#192230] text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 text-[#7DD3FC]" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <div className={`flex flex-wrap items-center gap-2 sm:gap-3 text-[11px] font-mono text-slate-400 shrink-0 ${dockTab === "keys" ? "max-sm:hidden" : ""}`}>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoomPxPerSec((z) => Math.max(12, z - 6))}
                    className="px-1.5 py-0.5 rounded bg-white/[0.05] text-slate-300 hover:text-white"
                    title="Zoom out"
                  >
                    -
                  </button>
                  <span className="w-10 text-center text-slate-500">
                    {Math.round((zoomPxPerSec / 26) * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomPxPerSec((z) => Math.min(72, z + 6))}
                    className="px-1.5 py-0.5 rounded bg-white/[0.05] text-slate-300 hover:text-white"
                    title="Zoom in"
                  >
                    +
                  </button>
                </div>
                <select
                  value={masterProfile}
                  onChange={(e) => setMasterProfile(e.target.value as MasterProfileId)}
                  aria-label="Master mastering profile"
                  className="rounded bg-[#090C11] border border-white/[0.08] px-2 py-1 text-[11px] text-[#7DD3FC] focus:outline-none"
                >
                  {MASTER_PROFILES.map((mp) => (
                    <option key={mp.id} value={mp.id}>
                      Master: {mp.name}
                    </option>
                  ))}
                </select>
                <div className="hidden sm:flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={1.3}
                    step={0.02}
                    value={masterGain}
                    onChange={(e) => setMasterGain(parseFloat(e.target.value))}
                    aria-label="Master volume"
                    className="studio-slider w-20"
                  />
                  <span className="w-12 text-right tabular-nums text-slate-300">{gainToDb(masterGain)}</span>
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-auto p-3">
              {dockTab === "mixer" && (
                <div className="flex gap-2.5 h-full min-w-max">
                  {tracks.length === 0 ? (
                    <p className="text-xs text-slate-500 m-auto">
                      Add tracks or open the Setup Assistant to see live mixer faders.
                    </p>
                  ) : (
                    tracks.map((track) => (
                      <div
                        key={track.id}
                        onClick={() => setSelectedId(track.id)}
                        className={`w-[122px] rounded-lg border p-2.5 flex flex-col justify-between gap-1.5 cursor-pointer ${
                          selectedTrack?.id === track.id
                            ? "bg-[#151D2A] border-[#7DD3FC]/40"
                            : "bg-[#090C11] border-white/[0.08]"
                        }`}
                      >
                        <div className="space-y-1">
                          <span className="block h-1 w-full rounded-full" style={{ backgroundColor: track.color }} />
                          <p className="text-[11px] font-medium text-white truncate">{track.name}</p>
                        </div>

                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[10px] font-mono text-slate-500">
                            <span>Pan</span>
                            <span>{track.pan === 0 ? "C" : track.pan < 0 ? `L${Math.round(-track.pan * 100)}` : `R${Math.round(track.pan * 100)}`}</span>
                          </div>
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.05}
                            value={track.pan}
                            onChange={(e) => updateTrack(track.id, { pan: parseFloat(e.target.value) })}
                            className="studio-slider w-full"
                          />
                        </div>

                        <div className="space-y-0.5">
                          <div className="flex justify-between text-[10px] font-mono text-slate-400">
                            <span>Vol</span>
                            <span>{gainToDb(track.gain)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1.4}
                            step={0.02}
                            value={track.gain}
                            onChange={(e) => updateTrack(track.id, { gain: parseFloat(e.target.value) })}
                            className="studio-slider w-full"
                          />
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateTrack(track.id, { muted: !track.muted });
                            }}
                            className={`flex-1 py-1 rounded text-[10px] font-bold ${
                              track.muted ? "bg-amber-400 text-[#0A0D12]" : "bg-white/[0.06] text-slate-300"
                            }`}
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateTrack(track.id, { solo: !track.solo });
                            }}
                            className={`flex-1 py-1 rounded text-[10px] font-bold ${
                              track.solo ? "bg-[#7DD3FC] text-[#0A0D12]" : "bg-white/[0.06] text-slate-300"
                            }`}
                          >
                            S
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {dockTab === "fx" && (
                selectedTrack ? (
                  <div className="space-y-2.5 max-w-5xl">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-400 mr-1">
                        {selectedTrack.name}:
                      </span>
                      {FX_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => applyPreset(selectedTrack.id, p)}
                          title={p.description}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                            selectedTrack.presetName === p.name
                              ? "bg-[#7DD3FC]/15 border-[#7DD3FC]/40 text-[#7DD3FC]"
                              : "bg-[#090C11] border-white/[0.08] text-slate-300 hover:bg-white/[0.06]"
                          }`}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                      {[
                        { label: "Low EQ", key: "eqLow" as const, min: -12, max: 12, step: 0.5, unit: "dB" },
                        { label: "Mid EQ", key: "eqMid" as const, min: -12, max: 12, step: 0.5, unit: "dB" },
                        { label: "High EQ", key: "eqHigh" as const, min: -12, max: 12, step: 0.5, unit: "dB" },
                        { label: "Comp Thresh", key: "compThreshold" as const, min: -40, max: 0, step: 1, unit: "dB" },
                        { label: "Hall Reverb", key: "reverbMix" as const, min: 0, max: 0.75, step: 0.02, unit: "%" },
                        { label: "Echo Delay", key: "delayMix" as const, min: 0, max: 0.55, step: 0.02, unit: "%" },
                      ].map((ctrl) => {
                        const raw = selectedTrack.fx[ctrl.key];
                        const disp = ctrl.unit === "%" ? `${Math.round(raw * 100)}%` : `${raw > 0 ? "+" : ""}${raw} dB`;
                        return (
                          <div key={ctrl.key} className="p-2 rounded-lg bg-[#090C11] border border-white/[0.08] space-y-1.5">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">{ctrl.label}</span>
                              <span className="font-mono tabular-nums text-[#7DD3FC]">{disp}</span>
                            </div>
                            <input
                              type="range"
                              min={ctrl.min}
                              max={ctrl.max}
                              step={ctrl.step}
                              value={raw}
                              onChange={(e) =>
                                updateTrackFx(selectedTrack.id, { [ctrl.key]: parseFloat(e.target.value) })
                              }
                              className="studio-slider w-full"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Select or add a track to shape EQ, Compression, Reverb, and Delay.</p>
                )
              )}

              {dockTab === "drums" && (
                <div className="space-y-2 max-w-4xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {DRUM_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setDrumPresetId(p.id);
                            setBpm(p.bpm);
                            setDrumRows({
                              kick: [...p.rows.kick],
                              snare: [...p.rows.snare],
                              clap: [...p.rows.clap],
                              hat: [...p.rows.hat],
                            });
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                            drumPresetId === p.id
                              ? "bg-[#7DD3FC]/15 border-[#7DD3FC]/40 text-[#7DD3FC]"
                              : "bg-[#090C11] border-white/[0.08] text-slate-300 hover:bg-white/[0.06]"
                          }`}
                        >
                          {p.name}
                        </button>
                      ))}
                      <select
                        value={drumBars}
                        onChange={(e) => setDrumBars(Number(e.target.value))}
                        aria-label="Number of bars"
                        className="rounded-md bg-[#090C11] border border-white/[0.08] px-2 py-1 text-[11px] text-slate-200"
                      >
                        <option value={4}>4 bars</option>
                        <option value={8}>8 bars</option>
                        <option value={16}>16 bars</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleBounceDrums()}
                      disabled={Boolean(busyLabel)}
                      className="px-3 py-1.5 rounded-md bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold"
                    >
                      Bounce to Track
                    </button>
                  </div>

                  <div className="space-y-1">
                    {(["kick", "snare", "clap", "hat"] as DrumRowId[]).map((row) => (
                      <div key={row} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const ctx = await ensureAudioCtx();
                            previewDrumHit(ctx, row);
                          }}
                          title={`Audition ${row}`}
                          className="w-12 text-left text-[11px] font-mono uppercase text-slate-300 hover:text-[#7DD3FC] shrink-0 transition-colors"
                        >
                          {row}
                        </button>
                        <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1 flex-1 min-w-[420px]">
                          {drumRows[row].map((val, step) => (
                            <button
                              key={step}
                              type="button"
                              onClick={() =>
                                setDrumRows((prev) => ({
                                  ...prev,
                                  [row]: prev[row].map((v, i) => (i === step ? (v ? 0 : 1) : v)),
                                }))
                              }
                              aria-label={`${row} step ${step + 1}`}
                              className={`h-5 rounded-sm transition-colors ${
                                val
                                  ? "bg-[#7DD3FC]"
                                  : step % 4 === 0
                                  ? "bg-white/[0.1] hover:bg-white/[0.2]"
                                  : "bg-white/[0.05] hover:bg-white/[0.12]"
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {dockTab === "words" && (
                <div className="flex h-full min-h-[8rem] flex-col gap-2">
                  {libraryTracks.some((t) => t.lyrics) && (
                    <select
                      value=""
                      onChange={(e) => {
                        const song = libraryTracks.find((t) => t.id === e.target.value);
                        if (song?.lyrics) setWords((w) => (w.trim() ? `${w.trimEnd()}\n\n${song.lyrics}` : song.lyrics));
                      }}
                      aria-label="Bring in lyrics from a song"
                      className="w-full max-w-xs shrink-0 rounded-md border border-white/[0.08] bg-[#090C11] px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value="">Bring in lyrics from a song</option>
                      {libraryTracks.filter((t) => t.lyrics).slice(0, 40).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  )}
                  <textarea
                    value={words}
                    maxLength={20000}
                    onChange={(e) => setWords(e.target.value)}
                    aria-label="Lyrics and notes"
                    placeholder="Write or paste your lyrics and notes here. They stay open while you record."
                    className="min-h-0 w-full flex-1 resize-none rounded-lg border border-white/[0.08] bg-[#090C11] px-4 py-3 text-base leading-relaxed text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/50 focus:outline-none"
                  />
                </div>
              )}

              {dockTab === "keys" && (
                <KeysPanel
                  bpm={bpm}
                  songKey={musicalKey}
                  playheadSec={playheadSec}
                  disabled={Boolean(busyLabel)}
                  onPlayAlongStart={() => void startPlaybackAt(playheadSec)}
                  onPlayAlongStop={stopPlayback}
                  editTarget={keysEdit}
                  onCancelEdit={() => setKeysEdit(null)}
                  onSaveTake={handleSaveKeysTake}
                  onToast={onToast}
                  midiImportRequest={midiImportRequest}
                />
              )}

              {dockTab === "sounds" && (
                <SoundsBrowser
                  bpm={bpm}
                  musicalKey={musicalKey}
                  disabled={Boolean(busyLabel)}
                  onAdd={handleAddSound}
                  onToast={onToast}
                />
              )}

              {dockTab === "loops" && (
                <div className="space-y-2.5 max-w-5xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-300">
                      Tempo &amp; key-synced loops ·{" "}
                      <span className="font-mono text-[#7DD3FC]">
                        Key of {musicalKey} · {bpm} BPM · {drumBars} bars
                      </span>
                    </p>
                    <div className="flex items-center gap-1 flex-wrap">
                      {MUSICAL_KEYS.map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setMusicalKey(k)}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                            musicalKey === k
                              ? "bg-[#7DD3FC] text-[#0A0D12] font-semibold"
                              : "bg-white/[0.05] text-slate-400 hover:text-white"
                          }`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {STUDIO_LOOPS.map((loop) => (
                      <button
                        key={loop.id}
                        type="button"
                        disabled={Boolean(busyLabel)}
                        onClick={() => void handleAddStudioLoop(loop.id)}
                        className="p-2.5 rounded-lg bg-[#090C11] hover:bg-[#141B27] border border-white/[0.08] hover:border-[#7DD3FC]/40 text-left space-y-1 transition-colors disabled:opacity-50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-white">{loop.name}</span>
                          <Plus className="w-3.5 h-3.5 text-[#7DD3FC]" />
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">{loop.description}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
