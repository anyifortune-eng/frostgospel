import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  Clock,
  Dices,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { blobToWavFile } from "../lib/audioEncode";
import { openMic } from "../lib/studioRecorder";
import {
  formatMinutesSeconds,
  FREE_MAX_DURATION_SEC,
  MIN_DURATION_SEC,
  parseDurationTarget,
  PRO_MAX_DURATION_SEC,
} from "../lib/duration";
import { readJsonResponse } from "../lib/safeJson";
import { PersonaBar } from "./PersonaBar";
import {
  DELIVERY_METATAGS,
  STRUCTURE_METATAGS,
  STYLE_PRESETS,
} from "../data/presets";
import type {
  CreationMode,
  ImageModelChoice,
  ModelChoice,
  OutputFormat,
  VocalGender,
  VoicePersona,
  Workspace,
} from "../types";

const AI_VOICE_OPTIONS: Array<{ id: VoicePersona; label: string; hint: string }> = [
  { id: "auto", label: "Auto Best", hint: "Matches vocal style" },
  { id: "Aoede", label: "Aoede", hint: "Rich warm alto lead" },
  { id: "Kore", label: "Kore", hint: "Soulful bright soprano" },
  { id: "Leda", label: "Leda", hint: "Silky expressive lead" },
  { id: "Zephyr", label: "Zephyr", hint: "Airy modern worship" },
  { id: "Fenrir", label: "Fenrir", hint: "Deep powerful baritone" },
  { id: "Orus", label: "Orus", hint: "Warm gospel tenor" },
  { id: "Charon", label: "Charon", hint: "Smooth velvet bass-lead" },
  { id: "Puck", label: "Puck", hint: "Bright upbeat praise" },
];

interface CulturalResearchPreview {
  region: string;
  artistsStudied: string[];
  vocalDelivery: string;
  recommendedVoice: VoicePersona;
  suggestedBpm: number;
  builtIn?: boolean;
}

export interface ComposerState {
  mode: CreationMode;
  description: string;
  title: string;
  stylePrompt: string;
  excludeStyles: string;
  lyrics: string;
  instrumental: boolean;
  vocalGender: VocalGender;
  voicePersona: VoicePersona;
  weirdness: number;
  styleInfluence: number;
  /** 0 = free-flowing, 100 = clear verse/chorus sections. */
  structure: number;
  /** Reference mode: how closely to follow the uploaded clip (0-100). */
  referenceStrength: number;
  durationTarget: string;
  outputFormat: OutputFormat;
  model: ModelChoice;
  imageModel: ImageModelChoice;
  workspaceId: string;
  generateCover: boolean;
}

interface CreatePanelProps {
  composer: ComposerState;
  setComposer: React.Dispatch<React.SetStateAction<ComposerState>>;
  workspaces: Workspace[];
  isGenerating: boolean;
  canExtendedDuration?: boolean;
  generationLabel: string;
  elapsedSec: number;
  error: string | null;
  errorCode: string | null;
  /** Google has not switched Lyria on for this site (no billing), so only the Free engine can make songs. */
  lyriaOff?: boolean;
  /** The person's own free Hugging Face account is connected (more Free singer songs a day). */
  hfOn?: boolean;
  onConnectHf?: () => void;
  onDisconnectHf?: () => void;
  signedIn: boolean;
  onDismissError: () => void;
  onSwitchToFreeAndGenerate: () => void;
  onOpenBilling: () => void;
  onGenerateTrack: () => Promise<void>;
  onGenerateFromImage: (file: File) => Promise<void>;
  onGenerateFromReference: (file: File) => Promise<void>;
  onGenerateWithVoice: (
    file: File,
    voiceUsage?: "my-voice" | "ai-ear" | "blend-recording"
  ) => Promise<void>;
  onResetComposer?: () => void;
  /** A clip from Sample & Mashup to put in the Reference file slot. */
  pendingReferenceFile?: File | null;
  onPendingReferenceConsumed?: () => void;
}

export function CreatePanel({
  composer,
  setComposer,
  workspaces,
  isGenerating,
  canExtendedDuration = false,
  generationLabel,
  elapsedSec,
  error,
  errorCode,
  lyriaOff = false,
  hfOn = false,
  onConnectHf,
  onDisconnectHf,
  signedIn,
  onDismissError,
  onSwitchToFreeAndGenerate,
  onOpenBilling,
  onGenerateTrack,
  onGenerateFromImage,
  onGenerateFromReference,
  onGenerateWithVoice,
  onResetComposer,
  pendingReferenceFile,
  onPendingReferenceConsumed,
}: CreatePanelProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [showDeliveryTags, setShowDeliveryTags] = useState(false);
  const [lyricTopic, setLyricTopic] = useState("");
  const [showLyricHelper, setShowLyricHelper] = useState(false);
  const [isWritingLyrics, setIsWritingLyrics] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isResearchingStyle, setIsResearchingStyle] = useState(false);
  const [styleResearch, setStyleResearch] = useState<CulturalResearchPreview | null>(null);
  const [userVoiceFile, setUserVoiceFile] = useState<File | null>(null);
  const [userVoicePreviewUrl, setUserVoicePreviewUrl] = useState<string | null>(null);
  const [voiceUsage, setVoiceUsage] = useState<"my-voice" | "ai-ear" | "blend-recording" | "off">("my-voice");
  const [voiceIsMine, setVoiceIsMine] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const voiceInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const [helperError, setHelperError] = useState<string | null>(null);
  const [helperNote, setHelperNote] = useState<string | null>(null);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  useEffect(() => {
    if (pendingReferenceFile) {
      setAudioFile(pendingReferenceFile);
      onPendingReferenceConsumed?.();
    }
  }, [pendingReferenceFile, onPendingReferenceConsumed]);

  const lyricsRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const insertMetatag = (tag: string) => {
    const el = lyricsRef.current;
    if (!el) {
      setComposer((prev) => ({
        ...prev,
        lyrics: prev.lyrics ? `${prev.lyrics}\n\n${tag}\n` : `${tag}\n`,
      }));
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const before = composer.lyrics.slice(0, start);
    const after = composer.lyrics.slice(end);
    const prefix = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
    const insertion = `${prefix}${tag}\n`;
    const next = before + insertion + after;
    setComposer((prev) => ({ ...prev, lyrics: next }));
    requestAnimationFrame(() => {
      el.focus();
      const pos = before.length + insertion.length;
      el.setSelectionRange(pos, pos);
    });
  };

  /** Honest note when the free built-in version was used instead of the AI. */
  const builtInNote = (what: string) =>
    signedIn
      ? `The AI is busy, so these are ready-made ${what}. Try again in a minute for new ones.`
      : `These are ready-made ${what}. Sign in for new ones written by the AI.`;

  const handleWriteLyrics = async () => {
    setHelperError(null);
    setIsWritingLyrics(true);
    try {
      const res = await fetch("/api/lyrics/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: lyricTopic.trim() || composer.title.trim() || composer.description.trim(),
          style: composer.stylePrompt.trim(),
        }),
      });
      const data = await readJsonResponse<{ error?: string; title?: string; lyrics?: string; stylePrompt?: string; builtIn?: boolean }>(res);
      if (!res.ok) throw new Error(data.error || "Could not generate lyrics.");
      setComposer((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : data.title || prev.title,
        lyrics: data.lyrics || prev.lyrics,
        stylePrompt: prev.stylePrompt.trim() ? prev.stylePrompt : data.stylePrompt || prev.stylePrompt,
        instrumental: false,
      }));
      setShowLyricHelper(false);
      setLyricTopic("");
      setHelperNote(data.builtIn ? builtInNote("lyrics") : null);
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : "Failed to write lyrics.");
    } finally {
      setIsWritingLyrics(false);
    }
  };

  const handleEnhancePrompt = async () => {
    setHelperError(null);
    setIsEnhancing(true);
    try {
      const idea =
        composer.mode === "simple" ? composer.description : composer.stylePrompt;
      const res = await fetch("/api/prompt/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idea,
          mode: composer.mode === "custom" ? "custom" : "simple",
        }),
      });
      const data = await readJsonResponse<{ error?: string; title?: string; description?: string; stylePrompt?: string; builtIn?: boolean }>(res);
      if (!res.ok) throw new Error(data.error || "Could not enhance prompt.");
      setComposer((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : data.title || prev.title,
        description:
          composer.mode === "simple" && data.description
            ? data.description
            : prev.description,
        stylePrompt:
          composer.mode === "custom" && data.stylePrompt
            ? data.stylePrompt
            : prev.stylePrompt,
      }));
      setHelperNote(data.builtIn ? builtInNote("ideas") : null);
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : "Failed to enhance prompt.");
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleImagePick = (file: File | null) => {
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const parsedDuration = parseDurationTarget(composer.durationTarget);
  const maxAllowedSec = canExtendedDuration ? PRO_MAX_DURATION_SEC : FREE_MAX_DURATION_SEC;
  const durationExceedsFreeTier =
    !canExtendedDuration &&
    composer.model !== "lyria-3-clip-preview" &&
    !parsedDuration.isAuto &&
    parsedDuration.totalSec > FREE_MAX_DURATION_SEC;

  const setCustomSeconds = (rawSec: number) => {
    const clamped = Math.max(MIN_DURATION_SEC, Math.min(PRO_MAX_DURATION_SEC, Math.round(rawSec)));
    setComposer((prev) => ({
      ...prev,
      durationTarget: formatMinutesSeconds(clamped),
    }));
  };

  const handleMinSecInput = (nextMinRaw: string, nextSecRaw: string) => {
    let mins = Math.max(0, Math.min(10, parseInt(nextMinRaw || "0", 10) || 0));
    let secs = Math.max(0, Math.min(59, parseInt(nextSecRaw || "0", 10) || 0));
    if (mins >= 10) {
      mins = 10;
      secs = 0;
    }
    const total = Math.max(MIN_DURATION_SEC, Math.min(PRO_MAX_DURATION_SEC, mins * 60 + secs));
    setComposer((prev) => ({
      ...prev,
      durationTarget: formatMinutesSeconds(total),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    if (composer.mode === "image") {
      if (!imageFile) {
        setHelperError("Upload an image first to compose a soundtrack.");
        return;
      }
      await onGenerateFromImage(imageFile);
      return;
    }
    if (composer.mode === "reference") {
      if (!audioFile) {
        setHelperError("Upload an instrumental MP3 or WAV file first.");
        return;
      }
      await onGenerateFromReference(audioFile);
      return;
    }
    if (durationExceedsFreeTier) {
      setHelperError(
        "Songs longer than 4:00 (up to 10:00) require a Pro Weekly Pass or Admin access."
      );
      return;
    }
    if (!composer.instrumental && userVoiceFile && voiceUsage !== "off") {
      if (!signedIn) {
        setHelperError("Please sign in to use your voice.");
        return;
      }
      if (voiceUsage === "my-voice" && !voiceIsMine) {
        setHelperError("Tick the box under your recording first: it must be your own voice, or the owner said yes.");
        return;
      }
      await onGenerateWithVoice(userVoiceFile, voiceUsage);
      return;
    }
    await onGenerateTrack();
  };

  useEffect(() => {
    return () => {
      if (userVoicePreviewUrl) URL.revokeObjectURL(userVoicePreviewUrl);
    };
  }, [userVoicePreviewUrl]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try { recorderRef.current.stop(); } catch {}
      }
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopMicTracks = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const setCleanVoiceFile = (wavFile: File) => {
    if (userVoicePreviewUrl) URL.revokeObjectURL(userVoicePreviewUrl);
    setUserVoiceFile(wavFile);
    setUserVoicePreviewUrl(URL.createObjectURL(wavFile));
    setComposer((prev) => ({ ...prev, instrumental: false }));
    setVoiceIsMine(false);
    setVoiceUsage("my-voice");
    setVoiceNote("Checking your recording...");
    void import("../lib/myVoice")
      .then((m) => m.checkVoiceFile(wavFile))
      .then((v) => setVoiceNote(v.problem || `Good: ${Math.round(v.seconds)} seconds, ${v.singer === "male" ? "a low" : "a high"} voice. The song will be made to fit it.`))
      .catch(() => setVoiceNote(""));
  };

  // The voice is remembered on this device, so it is ready for the next song.
  useEffect(() => {
    let gone = false;
    void import("../lib/myVoice")
      .then((m) => m.loadMyVoice())
      .then((saved) => {
        if (gone || !saved) return;
        setUserVoiceFile((now) => now ?? saved);
        setUserVoicePreviewUrl((now) => now ?? URL.createObjectURL(saved));
        setVoiceIsMine(true);
        setVoiceUsage("off");
        setVoiceNote("Your saved voice is ready. Press Sing as me to use it. X deletes it from this device.");
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);

  const agreeVoice = (yes: boolean) => {
    setVoiceIsMine(yes);
    if (userVoiceFile) void import("../lib/myVoice").then((m) => (yes ? m.keepMyVoice(userVoiceFile) : m.forgetMyVoice())).catch(() => {});
  };

  const clearUserVoice = () => {
    setVoiceIsMine(false);
    setVoiceNote("");
    void import("../lib/myVoice").then((m) => m.forgetMyVoice()).catch(() => {});
    if (userVoicePreviewUrl) URL.revokeObjectURL(userVoicePreviewUrl);
    setUserVoiceFile(null);
    setUserVoicePreviewUrl(null);
  };

  const handleResearchCountryStyle = async () => {
    setHelperError(null);
    const seedPrompt =
      composer.mode === "custom"
        ? `${composer.stylePrompt} ${composer.title} ${composer.lyrics.slice(0, 120)}`.trim()
        : `${composer.description} ${composer.title}`.trim();
    if (!seedPrompt) {
      setHelperError(
        "Type a country, style, or artist first (e.g. Nigerian worship like GUC, or American gospel like Maverick City)."
      );
      return;
    }
    setIsResearchingStyle(true);
    try {
      const res = await fetch("/api/research/style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: seedPrompt, vocalGender: composer.vocalGender }),
      });
      const data = await readJsonResponse<CulturalResearchPreview & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not research style.");
      setStyleResearch(data);
      if (composer.voicePersona === "auto" && data.recommendedVoice) {
        setComposer((prev) => ({ ...prev, voicePersona: data.recommendedVoice }));
      }
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : "Style research failed.");
    } finally {
      setIsResearchingStyle(false);
    }
  };

  const handleVoiceUpload = async (file: File | null) => {
    if (!file) return;
    setHelperError(null);
    try {
      const { file: wavFile } = await blobToWavFile(file, file.name, 44100);
      setCleanVoiceFile(wavFile);
    } catch (err) {
      setHelperError(err instanceof Error ? err.message : "Could not decode that audio file. Use MP3, WAV, M4A, or WebM.");
    }
  };

  const toggleVoiceRecording = async () => {
    setHelperError(null);
    if (isRecordingVoice) {
      if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      setIsRecordingVoice(false);
      stopMicTracks();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setHelperError("Microphone recording is not supported in this browser.");
      return;
    }
    try {
      // Without the phone-call processing, which thins a singing voice.
      const stream = await openMic({ micId: "", micCleanup: false });
      streamRef.current = stream;
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        stopMicTracks();
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 256) return;
        try {
          const { file } = await blobToWavFile(blob, "my-vocal-take.wav", 44100);
          setCleanVoiceFile(file);
        } catch (err) {
          setHelperError(err instanceof Error ? err.message : "Could not process recorded audio.");
        }
      };
      rec.start();
      setRecordSec(0);
      setIsRecordingVoice(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => {
          if (s + 1 >= 60) {
            if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
            setIsRecordingVoice(false);
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setHelperError("Microphone permission was denied. Allow mic access or upload an audio file.");
    }
  };

  const usingVoiceInput = !composer.instrumental && Boolean(userVoiceFile) && voiceUsage !== "off";
  const activeModeLabel =
    composer.mode === "simple"
      ? usingVoiceInput
        ? voiceUsage !== "blend-recording"
          ? voiceUsage === "my-voice"
            ? "Sing It with My Voice"
            : "Generate Song from My Voice"
          : "Blend Voice & Studio Band"
        : composer.instrumental
        ? "Create Instrumental"
        : "Create Song"
      : composer.mode === "custom"
      ? usingVoiceInput
        ? voiceUsage !== "blend-recording"
          ? voiceUsage === "my-voice"
            ? "Sing It with My Voice"
            : "Generate Song from My Voice"
          : "Blend Voice & Studio Band"
        : composer.instrumental
        ? "Create Instrumental"
        : "Create Custom Song"
      : composer.mode === "image"
      ? "Compose from Image"
      : "Arrange Reference";

  const modes: { id: CreationMode; label: string }[] = [
    { id: "simple", label: "Simple" },
    { id: "custom", label: "Custom" },
    { id: "image", label: "Image" },
    { id: "reference", label: "Reference" },
  ];

  const modeSummary =
    composer.mode === "simple"
      ? "Just describe your song. FrostGospel writes the words and the music."
      : composer.mode === "custom"
      ? "Write your own lyrics and choose the style, voice and length."
      : composer.mode === "image"
      ? "Turn a photo into an original piece of music."
      : "Upload some music (no singing) and build a full song around it.";

  const activeWorkspaceName =
    workspaces.find((w) => w.id === composer.workspaceId)?.name || "Main Studio";

  const selectEngine = (nextModel: ModelChoice) => {
    setComposer((prev) => ({
      ...prev,
      model: nextModel,
      outputFormat:
        nextModel === "frost-synth"
          ? "wav"
          : nextModel === "lyria-3-clip-preview" || nextModel === "ace-step"
          ? "mp3"
          : prev.outputFormat,
    }));
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col lg:h-full bg-[#0E1219] border-b lg:border-b-0 lg:border-r border-white/[0.08]"
    >
      {/* Mode Segmented Switch + Unified Engine Picker */}
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] shrink-0 space-y-2.5">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#090C11] border border-white/[0.06]">
          {modes.map((m) => {
            const active = composer.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setHelperError(null);
                  setComposer((prev) => ({ ...prev, mode: m.id }));
                }}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-[#192230] text-[#E6ECF5]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-400 leading-snug">{modeSummary}</p>

        {(composer.mode === "simple" || composer.mode === "custom") && (
          <div className="flex items-center gap-2">
            <div className="flex-1 grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#090C11] border border-white/[0.06]">
              <button
                type="button"
                onClick={() => selectEngine("ace-step")}
                title="Free, with a real-sounding singer"
                className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  composer.model === "ace-step" ? "bg-[#152436] text-[#7DD3FC]" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="block">Free singer</span>
                <span className="block text-[9px] font-normal opacity-70">real voice</span>
              </button>
              <button
                type="button"
                onClick={() => selectEngine("frost-synth")}
                title="Quick music with no singer"
                className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  composer.model === "frost-synth"
                    ? "bg-[#152436] text-[#7DD3FC]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="block">Instant</span>
                <span className="block text-[9px] font-normal opacity-70">no singing</span>
              </button>
              <button
                type="button"
                onClick={() => selectEngine("lyria-4")}
                title="Flagship vocals & studio arrangement"
                className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  composer.model === "lyria-4"
                    ? "bg-[#192230] text-[#E6ECF5]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="block">Lyria 4</span>
                <span className="block text-[9px] font-normal opacity-70">{lyriaOff ? "not on yet" : "best + vocals"}</span>
              </button>
              <button
                type="button"
                onClick={() => selectEngine("lyria-3-clip-preview")}
                title="Quick 30-second MP3 preview clip"
                className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  composer.model === "lyria-3-clip-preview"
                    ? "bg-[#192230] text-[#E6ECF5]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="block">Quick idea</span>
                <span className="block text-[9px] font-normal opacity-70">{lyriaOff ? "not on yet" : "30-second clip"}</span>
              </button>
            </div>
            {onResetComposer && (
              <button
                type="button"
                onClick={onResetComposer}
                title="Reset composer fields"
                aria-label="Reset composer"
                className="p-2 rounded-lg bg-[#090C11] border border-white/[0.06] text-slate-400 hover:text-white hover:border-white/[0.15] transition-colors shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* Error feedback with actionable recovery */}
        {helperNote && (
          <div role="status" className="rounded-lg bg-[#7DD3FC]/10 border border-[#7DD3FC]/25 px-3 py-2 text-xs text-[#BAE6FD] flex items-start justify-between gap-2">
            <p className="leading-relaxed">{helperNote}</p>
            <button type="button" onClick={() => setHelperNote(null)} className="shrink-0 text-slate-300 hover:text-white">
              Close
            </button>
          </div>
        )}
        {composer.model === "ace-step" && (composer.mode === "simple" || composer.mode === "custom") && !error && (
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Free singer uses no credits. Your words go to ACE-Step, a free music engine on Hugging Face.{" "}
            {hfOn ? (
              <>
                Your Hugging Face account is connected.{" "}
                <button type="button" onClick={onDisconnectHf} className="text-[#7DD3FC] underline underline-offset-2">
                  Disconnect
                </button>
              </>
            ) : (
              <>
                You get about two full songs a day.{" "}
                <button type="button" onClick={onConnectHf} className="text-[#7DD3FC] underline underline-offset-2">
                  Connect a free Hugging Face account
                </button>{" "}
                for more.
              </>
            )}
          </p>
        )}
        {lyriaOff &&
          !error &&
          (composer.model.startsWith("lyria") || composer.mode === "image" || composer.mode === "reference") && (
            <div role="status" className="rounded-lg bg-amber-400/10 border border-amber-400/25 px-3 py-2 text-xs text-amber-100 leading-relaxed">
              {composer.mode === "image" || composer.mode === "reference"
                ? "Songs from a picture or a reference file need Lyria, which is not switched on yet. Simple and Custom work now with Free singer."
                : "Lyria is not switched on yet. Choose Free singer above to make a song now."}
            </div>
          )}
        {(error || helperError) && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <p className="leading-relaxed">{error || helperError}</p>
              <button
                type="button"
                onClick={() => {
                  setHelperError(null);
                  onDismissError();
                }}
                aria-label="Dismiss error"
                className="text-rose-300 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {errorCode === "SINGER_LIMIT" && !hfOn && (
              <button
                type="button"
                onClick={onConnectHf}
                className="w-full py-1.5 px-3 rounded-md bg-white hover:bg-slate-200 text-[#0A0D12] font-semibold text-xs transition-colors"
              >
                Connect Hugging Face for more songs (free)
              </button>
            )}
            {(errorCode === "QUOTA_EXHAUSTED" || errorCode === "SINGER_LIMIT" || errorCode === "SINGER_BUSY") && (
              <button
                type="button"
                onClick={onSwitchToFreeAndGenerate}
                className="w-full py-1.5 px-3 rounded-md bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] font-semibold text-xs transition-colors"
              >
                {errorCode === "QUOTA_EXHAUSTED" ? "Sing it with Free singer now" : "Make instant music now (no singing)"}
              </button>
            )}
            {(errorCode === "CREDITS_EXHAUSTED" || errorCode === "DURATION_UPGRADE_REQUIRED") && (
              <button
                type="button"
                onClick={onOpenBilling}
                className="w-full py-1.5 px-3 rounded-md bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] font-semibold text-xs transition-colors"
              >
                {errorCode === "DURATION_UPGRADE_REQUIRED"
                  ? "Unlock 10:00 Songs · Pro Pass"
                  : "View ₦1,000/week Pro Pass"}
              </button>
            )}
          </div>
        )}

        {/* SIMPLE MODE */}
        {composer.mode === "simple" && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="song-description"
                  className="text-xs font-medium text-slate-300"
                >
                  Song description
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const pick = STYLE_PRESETS[Math.floor(Math.random() * STYLE_PRESETS.length)];
                      setComposer((prev) => ({ ...prev, description: pick }));
                    }}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <Dices className="w-3 h-3" />
                    Surprise
                  </button>
                  <button
                    type="button"
                    onClick={handleEnhancePrompt}
                    disabled={isEnhancing}
                    className="inline-flex items-center gap-1.5 text-xs text-[#7DD3FC] hover:text-[#BAE6FD] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isEnhancing ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    Enhance
                  </button>
                </div>
              </div>
              <textarea
                id="song-description"
                rows={4}
                value={composer.description}
                onChange={(e) =>
                  setComposer((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="A soaring modern gospel soul ballad about hope rising through winter frost, Hammond B3 organ, stacked choir harmonies, 82 BPM..."
                className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2.5 text-sm text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none resize-none leading-relaxed"
              />
            </div>

            <div className="space-y-2">
              <span className="text-xs text-slate-400">Quick style starters</span>
              <div className="flex flex-wrap gap-1.5">
                {STYLE_PRESETS.slice(0, 5).map((preset) => {
                  const short = preset.split(",")[0];
                  return (
                    <button
                      key={short}
                      type="button"
                      onClick={() =>
                        setComposer((prev) => ({ ...prev, description: preset }))
                      }
                      className="px-2.5 py-1 text-xs rounded-md bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border border-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                    >
                      {short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between py-2 border-y border-white/[0.06]">
              <div>
                <p className="text-xs font-medium text-slate-200">Instrumental</p>
                <p className="text-[11px] text-slate-500">Generate music without vocals</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={composer.instrumental}
                onClick={() =>
                  setComposer((prev) => ({ ...prev, instrumental: !prev.instrumental }))
                }
                className={`relative h-6 w-11 rounded-full transition-colors ${
                  composer.instrumental ? "bg-[#7DD3FC]" : "bg-white/[0.12]"
                }`}
              >
                <span
                  className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-[#0A0D12] transition-transform ${
                    composer.instrumental ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </>
        )}

        {/* CUSTOM MODE */}
        {composer.mode === "custom" && (
          <>
            {/* Instrumental toggle */}
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <div>
                <p className="text-xs font-medium text-slate-200">Instrumental</p>
                <p className="text-[11px] text-slate-500">
                  Skip vocal singing and use arrangement cues
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={composer.instrumental}
                onClick={() =>
                  setComposer((prev) => ({ ...prev, instrumental: !prev.instrumental }))
                }
                className={`relative h-6 w-11 rounded-full transition-colors ${
                  composer.instrumental ? "bg-[#7DD3FC]" : "bg-white/[0.12]"
                }`}
              >
                <span
                  className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-[#0A0D12] transition-transform ${
                    composer.instrumental ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Lyrics Field + Metatag Toolbar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="custom-lyrics"
                  className="text-xs font-medium text-slate-300"
                >
                  {composer.instrumental ? "Arrangement cues (optional)" : "Lyrics & metatags"}
                </label>
                {!composer.instrumental && (
                  <button
                    type="button"
                    onClick={() => setShowLyricHelper((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs text-[#7DD3FC] hover:text-[#BAE6FD] whitespace-nowrap shrink-0"
                  >
                    <Wand2 className="w-3 h-3" />
                    Write lyrics
                  </button>
                )}
              </div>

              {showLyricHelper && !composer.instrumental && (
                <div className="p-3 rounded-lg bg-[#141A24] border border-white/[0.08] space-y-2">
                  <input
                    type="text"
                    value={lyricTopic}
                    onChange={(e) => setLyricTopic(e.target.value)}
                    placeholder="Theme or story (e.g. gratitude after a long winter)"
                    className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-2.5 py-1.5 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLyricHelper(false)}
                      className="px-2.5 py-1 text-xs text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleWriteLyrics}
                      disabled={isWritingLyrics}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md bg-[#7DD3FC] text-[#0A0D12] hover:bg-[#BAE6FD] disabled:opacity-50"
                    >
                      {isWritingLyrics && <Loader2 className="w-3 h-3 animate-spin" />}
                      Generate Lyrics
                    </button>
                  </div>
                </div>
              )}

              <textarea
                ref={lyricsRef}
                id="custom-lyrics"
                rows={7}
                value={composer.lyrics}
                onChange={(e) =>
                  setComposer((prev) => ({ ...prev, lyrics: e.target.value }))
                }
                placeholder={
                  composer.instrumental
                    ? "[Intro | delicate piano ostinato]\n[Build | sweeping strings enter]\n[Climax | full orchestra]\n[Outro | solo cello fade]"
                    : "[Intro]\n\n[Verse 1]\nWrite your lyrics here...\n\n[Chorus | stacked harmonies]\nUse bracketed tags to direct structure and vocals."
                }
                className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2.5 text-xs font-mono text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none resize-y leading-relaxed"
              />

              {/* Metatag insert bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">Insert tag</span>
                  <button
                    type="button"
                    onClick={() => setShowDeliveryTags((v) => !v)}
                    className="text-[11px] text-slate-400 hover:text-[#7DD3FC]"
                  >
                    {showDeliveryTags ? "Structure tags" : "Vocal & delivery tags"}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(showDeliveryTags ? DELIVERY_METATAGS : STRUCTURE_METATAGS).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertMetatag(tag)}
                      className="px-2 py-0.5 text-[11px] font-mono rounded bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border border-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end text-[11px] font-mono tabular-nums text-slate-600">
                {composer.lyrics.length} / 6000
              </div>
            </div>

            {/* Style of Music */}
            <PersonaBar
              stylePrompt={composer.stylePrompt}
              excludeStyles={composer.excludeStyles}
              vocalGender={composer.vocalGender}
              onApply={(patch) => setComposer((prev) => ({ ...prev, ...patch }))}
            />
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="style-prompt"
                  className="text-xs font-medium text-slate-300"
                >
                  Style of music
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const pick = STYLE_PRESETS[Math.floor(Math.random() * STYLE_PRESETS.length)];
                      setComposer((prev) => ({ ...prev, stylePrompt: pick }));
                    }}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <Dices className="w-3 h-3" />
                    Surprise
                  </button>
                  <button
                    type="button"
                    onClick={handleEnhancePrompt}
                    disabled={isEnhancing}
                    className="inline-flex items-center gap-1.5 text-xs text-[#7DD3FC] hover:text-[#BAE6FD] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isEnhancing ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    Refine style
                  </button>
                </div>
              </div>
              <textarea
                id="style-prompt"
                rows={3}
                value={composer.stylePrompt}
                onChange={(e) =>
                  setComposer((prev) => ({ ...prev, stylePrompt: e.target.value }))
                }
                placeholder="Genre, instruments, vocal texture, tempo, era (e.g. modern gospel, Hammond B3 organ, stacked choir, warm drums, 82 BPM)"
                className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none resize-none leading-relaxed"
              />
              <div className="flex flex-wrap gap-1.5">
                {STYLE_PRESETS.slice(0, 4).map((preset) => {
                  const label = preset.split(",")[0];
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        setComposer((prev) => ({ ...prev, stylePrompt: preset }))
                      }
                      className="px-2 py-1 text-[11px] rounded bg-white/[0.04] hover:bg-white/[0.09] text-slate-400 hover:text-slate-200 border border-white/[0.06] whitespace-nowrap shrink-0"
                    >
                      {label}
                    </button>
                  );
                })}
                {["76 BPM", "96 BPM", "120 BPM", "Key of C", "Key of Eb", "Key of F", "Wide reverb", "Live choir"].map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() =>
                      setComposer((prev) => ({
                        ...prev,
                        stylePrompt: prev.stylePrompt.toLowerCase().includes(token.toLowerCase())
                          ? prev.stylePrompt
                          : prev.stylePrompt.trim()
                          ? `${prev.stylePrompt.trim()}, ${token}`
                          : token,
                      }))
                    }
                    className="px-2 py-1 text-[11px] font-mono rounded bg-white/[0.02] hover:bg-white/[0.08] text-slate-500 hover:text-[#7DD3FC] border border-white/[0.05] whitespace-nowrap shrink-0"
                  >
                    + {token}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* IMAGE-TO-MUSIC MODE */}
        {composer.mode === "image" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300">
                Source image
              </label>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleImagePick(e.target.files?.[0] || null)}
                className="hidden"
              />
              {imagePreview ? (
                <div className="relative rounded-lg overflow-hidden border border-white/[0.1] bg-[#090C11]">
                  <img
                    src={imagePreview}
                    alt="Uploaded music inspiration"
                    className="w-full h-44 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (imagePreview) URL.revokeObjectURL(imagePreview);
                      setImageFile(null);
                      setImagePreview(null);
                    }}
                    className="absolute top-2 right-2 p-1.5 rounded-md bg-black/70 text-white hover:bg-black"
                    aria-label="Remove image"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="w-full h-36 rounded-lg border border-dashed border-white/[0.16] hover:border-[#7DD3FC]/50 bg-[#090C11] flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <ImagePlus className="w-6 h-6 text-[#7DD3FC]/80" />
                  <span className="text-xs font-medium">Upload JPG, PNG, or WebP</span>
                  <span className="text-[11px] text-slate-500">
                    Turns visual mood into an original soundtrack
                  </span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="image-prompt" className="text-xs font-medium text-slate-300">
                Direction (optional)
              </label>
              <textarea
                id="image-prompt"
                rows={3}
                value={composer.description}
                onChange={(e) =>
                  setComposer((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Describe mood, instrumentation, or genre inspired by this scene..."
                className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  setComposer((prev) => ({ ...prev, imageModel: "lyria-3.5" }))
                }
                className={`py-2 px-3 rounded-md border text-xs font-medium transition-colors ${
                  composer.imageModel === "lyria-3.5"
                    ? "bg-[#192230] border-[#7DD3FC]/40 text-white"
                    : "bg-[#090C11] border-white/[0.08] text-slate-400 hover:text-slate-200"
                }`}
              >
                Full Song · Lyria 3.5
              </button>
              <button
                type="button"
                onClick={() =>
                  setComposer((prev) => ({
                    ...prev,
                    imageModel: "lyria-3-clip-preview",
                  }))
                }
                className={`py-2 px-3 rounded-md border text-xs font-medium transition-colors ${
                  composer.imageModel === "lyria-3-clip-preview"
                    ? "bg-[#192230] border-[#7DD3FC]/40 text-white"
                    : "bg-[#090C11] border-white/[0.08] text-slate-400 hover:text-slate-200"
                }`}
              >
                30s Loop · Clip
              </button>
            </div>
          </div>
        )}

        {/* INSTRUMENTAL AUDIO REFERENCE MODE */}
        {composer.mode === "reference" && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-[#121925] border border-white/[0.08] text-[11px] text-slate-300 leading-relaxed">
              Upload a <strong className="text-white">purely instrumental</strong> MP3 or WAV clip (3 seconds to 5 minutes) to arrange a full song or new instrumentation around it. Clips containing vocals are not supported as reference uploads.
            </div>

            <div className="grid grid-cols-1 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Reference strength</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {composer.referenceStrength}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={composer.referenceStrength}
                        aria-label="Reference strength"
                        onChange={(e) =>
                          setComposer((prev) => ({
                            ...prev,
                            referenceStrength: Number(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>Loose inspiration</span>
                        <span>Follow closely</span>
                      </div>
                    </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300">
                Instrumental reference file
              </label>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,.mp3,.wav"
                onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              {audioFile ? (
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#090C11] border border-[#7DD3FC]/35">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AudioLines className="w-4 h-4 text-[#7DD3FC] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#E6ECF5] truncate">
                        {audioFile.name}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {(audioFile.size / (1024 * 1024)).toFixed(2)} MB
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAudioFile(null)}
                    aria-label="Remove audio reference"
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="w-full h-32 rounded-lg border border-dashed border-white/[0.16] hover:border-[#7DD3FC]/50 bg-[#090C11] flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <Upload className="w-5 h-5 text-[#7DD3FC]/80" />
                  <span className="text-xs font-medium">Upload MP3 or WAV</span>
                  <span className="text-[11px] text-slate-500">
                    Instrumental stems, piano loops, or guitar riffs
                  </span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="ref-prompt" className="text-xs font-medium text-slate-300">
                Arrangement instructions
              </label>
              <textarea
                id="ref-prompt"
                rows={4}
                value={composer.description}
                onChange={(e) =>
                  setComposer((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Keep this piano progression on its timeline and arrange a full modern gospel band with warm drums, Hammond organ, and choir harmonies around it."
                className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none resize-none leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* AI SINGING VOICE, ARTIST STUDY & AI-EAR VOICE REFERENCE */}
        {(composer.mode === "simple" || composer.mode === "custom") && !composer.instrumental && (
          <div className="border-t border-white/[0.06] pt-3.5 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="ai-lead-voice" className="text-xs font-medium text-slate-300">
                  AI Singing Voice &amp; Artist Study
                </label>
                <button
                  type="button"
                  onClick={() => void handleResearchCountryStyle()}
                  disabled={isResearchingStyle}
                  className="inline-flex items-center gap-1 text-[11px] text-[#7DD3FC] hover:text-[#BAE6FD] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isResearchingStyle ? <Loader2 className="w-3 h-3 animate-spin" /> : <Globe className="w-3 h-3" />}
                  Study Country / Artists
                </button>
              </div>
              <select
                id="ai-lead-voice"
                value={composer.voicePersona}
                onChange={(e) =>
                  setComposer((prev) => ({
                    ...prev,
                    voicePersona: e.target.value as VoicePersona,
                  }))
                }
                className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-xs text-[#E6ECF5] focus:border-[#7DD3FC]/60 focus:outline-none"
              >
                {AI_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.hint}
                  </option>
                ))}
              </select>

              {styleResearch && (
                <div className="p-2.5 rounded-md bg-[#111824] border border-[#7DD3FC]/25 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#BAE6FD]">
                      {styleResearch.region} · {styleResearch.suggestedBpm} BPM
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Voice: {styleResearch.recommendedVoice}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Studying: {styleResearch.artistsStudied.join(", ")}
                  </p>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {styleResearch.vocalDelivery}
                  </p>
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-[#090C11] border border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-200">My voice</p>
                  <p className="text-[11px] text-slate-500">
                    Record or upload about 20 seconds of you singing alone, with no music. Your song is then sung with your voice.
                  </p>
                </div>
                {userVoiceFile && (
                  <button
                    type="button"
                    onClick={clearUserVoice}
                    aria-label="Remove my voice"
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <input
                ref={voiceInputRef}
                type="file"
                accept="audio/*"
                onChange={(e) => void handleVoiceUpload(e.target.files?.[0] || null)}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void toggleVoiceRecording()}
                  className={`py-1.5 px-2.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                    isRecordingVoice
                      ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                      : "bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-slate-200"
                  }`}
                >
                  {isRecordingVoice ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      Stop ({formatMinutesSeconds(recordSec)})
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-[#7DD3FC]" />
                      Record Voice
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => voiceInputRef.current?.click()}
                  className="py-1.5 px-2.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-200 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[#7DD3FC]" />
                  Upload Voice
                </button>
              </div>

              {userVoiceFile && userVoicePreviewUrl && (
                <div className="space-y-2 pt-1">
                  <audio controls src={userVoicePreviewUrl} className="w-full h-8" />
                  {voiceNote && <p className="text-[11px] text-slate-400 leading-snug" aria-live="polite">{voiceNote}</p>}
                  {voiceUsage === "my-voice" && (
                    <label className="flex items-start gap-2 text-[11px] text-slate-300 leading-snug">
                      <input type="checkbox" checked={voiceIsMine} onChange={(e) => agreeVoice(e.target.checked)} className="mt-0.5 accent-[#7DD3FC]" />
                      This is my own voice, or its owner said yes. Keep it on this device for my next songs.
                    </label>
                  )}
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#111620] border border-white/[0.06]">
                    {(
                      [
                        { id: "my-voice", label: "Sing as me" },
                        { id: "ai-ear", label: "Take my idea" },
                        { id: "blend-recording", label: "Use raw clip" },
                        { id: "off", label: "Not this time" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVoiceUsage(opt.id)}
                        className={`py-1 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                          voiceUsage === opt.id
                            ? "bg-[#192230] text-[#7DD3FC]"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SONG LENGTH (MINUTES & SECONDS) — visible in Simple & Custom modes */}
        {(composer.mode === "simple" || composer.mode === "custom") && (
          <div className="border-t border-white/[0.06] pt-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Clock className="w-3.5 h-3.5 text-[#7DD3FC]" />
                Song length
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {composer.model === "lyria-3-clip-preview"
                  ? "0:30 fixed"
                  : parsedDuration.isAuto
                  ? `Auto · max ${canExtendedDuration ? "10:00" : "4:00"}`
                  : `${parsedDuration.formatted} · max ${canExtendedDuration ? "10:00" : "4:00"}`}
              </span>
            </div>

            {composer.model === "lyria-3-clip-preview" ? (
              <p className="text-[11px] text-slate-500">
                "Quick idea" always makes a 30-second clip. Choose Free or Lyria 4 to pick a longer length.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setComposer((prev) => ({ ...prev, durationTarget: "auto" }))
                    }
                    className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                      parsedDuration.isAuto
                        ? "bg-[#192230] border-[#7DD3FC]/40 text-white"
                        : "bg-[#090C11] border-white/[0.06] text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Auto
                  </button>
                  {[60, 120, 180, 240, 360, 480, 600].map((sec) => {
                    const label = formatMinutesSeconds(sec);
                    const locked = sec > FREE_MAX_DURATION_SEC && !canExtendedDuration;
                    const active = !parsedDuration.isAuto && parsedDuration.totalSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setCustomSeconds(sec)}
                        title={
                          locked
                            ? `${label} requires Pro Weekly Pass or Admin access`
                            : `Set song length to ${label}`
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors ${
                          active
                            ? "bg-[#192230] border-[#7DD3FC]/45 text-[#7DD3FC]"
                            : locked
                            ? "bg-[#090C11] border-white/[0.05] text-slate-500 hover:border-amber-400/35 hover:text-amber-200"
                            : "bg-[#090C11] border-white/[0.06] text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {locked && <Lock className="w-2.5 h-2.5 text-amber-400/80" />}
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Type exact Minutes and Seconds */}
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 flex-1 rounded-md bg-[#090C11] border border-white/[0.08] px-2.5 py-1.5">
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={parsedDuration.isAuto ? "" : parsedDuration.minutes}
                      placeholder="1"
                      aria-label="Song length minutes"
                      onChange={(e) =>
                        handleMinSecInput(
                          e.target.value,
                          String(parsedDuration.isAuto ? 30 : parsedDuration.seconds)
                        )
                      }
                      className="w-10 bg-transparent text-xs font-mono tabular-nums text-white text-center focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500">min</span>
                    <span className="text-slate-600 font-mono">:</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={parsedDuration.isAuto ? "" : parsedDuration.seconds}
                      placeholder="30"
                      aria-label="Song length seconds"
                      onChange={(e) =>
                        handleMinSecInput(
                          String(parsedDuration.isAuto ? 1 : parsedDuration.minutes),
                          e.target.value
                        )
                      }
                      className="w-10 bg-transparent text-xs font-mono tabular-nums text-white text-center focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500">sec</span>
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0 font-mono tabular-nums">
                    Max {formatMinutesSeconds(maxAllowedSec)}
                  </span>
                </div>

                {durationExceedsFreeTier && (
                  <div className="p-2.5 rounded-md bg-amber-500/10 border border-amber-400/25 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
                    <span>
                      Free songs max out at 4:00. Up to 10:00 is Pro Weekly &amp; Admin only.
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCustomSeconds(FREE_MAX_DURATION_SEC)}
                        className="text-slate-300 hover:text-white underline"
                      >
                        Use 4:00
                      </button>
                      <button
                        type="button"
                        onClick={onOpenBilling}
                        className="px-2 py-1 rounded bg-[#7DD3FC] text-[#0A0D12] font-semibold"
                      >
                        Upgrade
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* COLLAPSIBLE MORE OPTIONS */}
        <div className="border-t border-white/[0.06] pt-3">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 py-1 text-xs font-medium text-slate-300 hover:text-white"
          >
            <span>More options</span>
            <span className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
              <span>
                {composer.outputFormat.toUpperCase()} · {activeWorkspaceName}
              </span>
              {moreOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </span>
          </button>

          {moreOpen && (
            <div className="pt-3 space-y-4">
              {/* Track Title */}
              <div className="space-y-1.5">
                <label htmlFor="track-title" className="text-[11px] text-slate-400">
                  Title (optional)
                </label>
                <input
                  id="track-title"
                  type="text"
                  value={composer.title}
                  onChange={(e) =>
                    setComposer((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="Enter a song title"
                  className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                />
              </div>

              {/* Exclude styles & Vocal gender for custom mode */}
              {composer.mode === "custom" && (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="exclude-styles" className="text-[11px] text-slate-400">
                      Exclude styles
                    </label>
                    <input
                      id="exclude-styles"
                      type="text"
                      value={composer.excludeStyles}
                      onChange={(e) =>
                        setComposer((prev) => ({
                          ...prev,
                          excludeStyles: e.target.value,
                        }))
                      }
                      placeholder="e.g. autotune, heavy drums, distorted guitar"
                      className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                    />
                  </div>

                  {!composer.instrumental && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-slate-400">Vocal gender</span>
                      <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#090C11] border border-white/[0.06]">
                        {(["auto", "female", "male", "choir"] as VocalGender[]).map(
                          (g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() =>
                                setComposer((prev) => ({ ...prev, vocalGender: g }))
                              }
                              className={`py-1 text-[11px] font-medium capitalize rounded transition-colors ${
                                composer.vocalGender === g
                                  ? "bg-[#192230] text-white"
                                  : "text-slate-400 hover:text-slate-200"
                              }`}
                            >
                              {g}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Sliders */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Weirdness</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {composer.weirdness}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={composer.weirdness}
                        onChange={(e) =>
                          setComposer((prev) => ({
                            ...prev,
                            weirdness: Number(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Style influence</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {composer.styleInfluence}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={composer.styleInfluence}
                        onChange={(e) =>
                          setComposer((prev) => ({
                            ...prev,
                            styleInfluence: Number(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Structure</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {composer.structure}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={composer.structure}
                        aria-label="Structure"
                        onChange={(e) =>
                          setComposer((prev) => ({
                            ...prev,
                            structure: Number(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>Free-flowing</span>
                        <span>Clear verse & chorus</span>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Output Format & Workspace */}
              <div className="grid grid-cols-2 gap-3">
                {composer.mode !== "image" && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-slate-400">Format</span>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#090C11] border border-white/[0.06]">
                      {(["mp3", "wav"] as OutputFormat[]).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          disabled={
                            fmt === "mp3" &&
                            (composer.mode === "simple" || composer.mode === "custom") &&
                            composer.model === "frost-synth"
                              ? true
                              : fmt === "wav" &&
                                (composer.mode === "simple" || composer.mode === "custom") &&
                                (composer.model === "lyria-3-clip-preview" || composer.model === "ace-step")
                          }
                          onClick={() =>
                            setComposer((prev) => ({ ...prev, outputFormat: fmt }))
                          }
                          className={`py-1 text-[11px] font-mono uppercase rounded transition-colors disabled:opacity-35 ${
                            composer.outputFormat === fmt
                              ? "bg-[#192230] text-white"
                              : "text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className={`space-y-1.5 ${composer.mode === "image" ? "col-span-2" : ""}`}>
                  <label htmlFor="workspace-select" className="text-[11px] text-slate-400">
                    Workspace
                  </label>
                  <select
                    id="workspace-select"
                    value={composer.workspaceId}
                    onChange={(e) =>
                      setComposer((prev) => ({ ...prev, workspaceId: e.target.value }))
                    }
                    className="w-full rounded-md bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-xs text-[#E6ECF5] focus:border-[#7DD3FC]/60 focus:outline-none"
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {composer.mode !== "image" && (
                <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
                  <span className="text-xs text-slate-300">Generate custom album cover</span>
                  <input
                    type="checkbox"
                    checked={composer.generateCover}
                    onChange={(e) =>
                      setComposer((prev) => ({
                        ...prev,
                        generateCover: e.target.checked,
                      }))
                    }
                    className="accent-[#7DD3FC] h-4 w-4 rounded"
                  />
                </label>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Bottom Generate Button */}
      <div className="p-4 border-t border-white/[0.08] bg-[#0E1219] shrink-0 sticky bottom-0 z-20 lg:static">
        <button
          type="submit"
          disabled={isGenerating}
          className="w-full h-11 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:bg-[#1E293B] disabled:text-slate-300 text-[#0A0D12] font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="truncate">{generationLabel}</span>
              <span className="font-mono tabular-nums text-xs opacity-80">
                {elapsedSec}s
              </span>
            </>
          ) : (
            <span>{activeModeLabel}</span>
          )}
        </button>
      </div>
    </form>
  );
}
