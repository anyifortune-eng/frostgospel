import { playUrl } from "../lib/liteAudio";
import {
  AudioLines,
  Download,
  Heart,
  ListMusic,
  MicVocal,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Track } from "../types";
import { CoverImage } from "./CoverImage";

interface WaveformPlayerProps {
  track: Track | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onEnded?: () => void;
  shuffle: boolean;
  onToggleShuffle: () => void;
  repeat: boolean;
  onToggleRepeat: () => void;
  onToggleLike: (track: Track) => void;
  onOpenInspector: (track: Track) => void;
  onOpenInStudio?: (track: Track) => void;
  onDownload?: (track: Track) => void;
  /** Opens the words that light up as they are sung. */
  onOpenWords: () => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

const PEAK_COUNT = 88;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function WaveformPlayer({
  track,
  isPlaying,
  onTogglePlay,
  onNext,
  onPrev,
  onEnded,
  shuffle,
  onToggleShuffle,
  repeat,
  onToggleRepeat,
  onToggleLike,
  onOpenInspector,
  onOpenInStudio,
  onDownload,
  onOpenWords,
  audioRef,
}: WaveformPlayerProps) {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [peaks, setPeaks] = useState<number[]>(() =>
    Array.from({ length: PEAK_COUNT }, (_, i) => 0.2 + 0.35 * Math.abs(Math.sin(i * 0.28)))
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveCacheRef = useRef<Map<string, number[]>>(new Map());
  const playbackRate = SPEED_OPTIONS[speedIdx];

  // Sync volume, mute, and playback speed to audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted, audioRef]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate, audioRef, track]);

  // Attach timeupdate / loadedmetadata listeners
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTime = () => setCurrentTime(audio.currentTime || 0);
    const handleMeta = () => {
      if (Number.isFinite(audio.duration)) setDuration(audio.duration);
    };
    const handleEnded = () => {
      if (repeat) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else if (onEnded) {
        onEnded();
      } else {
        onNext();
      }
    };

    audio.addEventListener("timeupdate", handleTime);
    audio.addEventListener("loadedmetadata", handleMeta);
    audio.addEventListener("durationchange", handleMeta);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("timeupdate", handleTime);
      audio.removeEventListener("loadedmetadata", handleMeta);
      audio.removeEventListener("durationchange", handleMeta);
      audio.removeEventListener("ended", handleEnded);
    };
  }, [audioRef, repeat, onEnded, onNext]);

  // Decode actual audio waveform peaks when track changes
  useEffect(() => {
    if (!track) return;
    setCurrentTime(0);
    setDuration(track.durationSec || 0);

    const cached = waveCacheRef.current.get(track.id);
    if (cached) {
      setPeaks(cached);
      return;
    }

    // Only fetch & decode compact MP3s or moderate files automatically
    if (track.fileSizeBytes > 25 * 1024 * 1024) {
      const seed = track.id.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
      const pseudo = Array.from({ length: PEAK_COUNT }, (_, i) => {
        const wave = Math.sin(i * 0.23 + seed) * 0.35 + Math.cos(i * 0.09 + seed * 0.5) * 0.25;
        return Math.max(0.14, Math.min(0.95, 0.5 + wave));
      });
      waveCacheRef.current.set(track.id, pseudo);
      setPeaks(pseudo);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const isLocal = track.audioUrl.startsWith("/api/");
        const res = await fetch(
          playUrl(track.audioUrl), // the same file the player uses, so it is not downloaded twice
          isLocal ? { credentials: "same-origin" } : { mode: "cors" }
        );
        if (!res.ok) return;
        const arrayBuf = await res.arrayBuffer();
        const OfflineCtx =
          window.OfflineAudioContext ||
          (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
            .webkitOfflineAudioContext;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

        let decoded: AudioBuffer | null = null;
        if (OfflineCtx) {
          const offline = new OfflineCtx(1, 1, 44100);
          decoded = await offline.decodeAudioData(arrayBuf);
        } else if (AudioCtx) {
          const ctx = new AudioCtx();
          try {
            decoded = await ctx.decodeAudioData(arrayBuf);
          } finally {
            ctx.close().catch(() => {});
          }
        }
        if (!decoded || cancelled) {
          return;
        }
        const channel = decoded.getChannelData(0);
        const blockSize = Math.max(1, Math.floor(channel.length / PEAK_COUNT));
        const nextPeaks: number[] = [];
        let maxPeak = 0.01;
        for (let i = 0; i < PEAK_COUNT; i++) {
          let sum = 0;
          const start = i * blockSize;
          for (let j = 0; j < blockSize && start + j < channel.length; j++) {
            const val = Math.abs(channel[start + j]);
            if (val > sum) sum = val;
          }
          if (sum > maxPeak) maxPeak = sum;
          nextPeaks.push(sum);
        }
        const normalized = nextPeaks.map((p) => Math.max(0.12, p / maxPeak));
        waveCacheRef.current.set(track.id, normalized);
        setPeaks(normalized);
        if (Number.isFinite(decoded.duration)) setDuration(decoded.duration);
      } catch {
        // Keep subtle default waveform on decode failure
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [track]);

  // Draw waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
    const step = rect.width / peaks.length;
    const barWidth = Math.max(1.5, step * 0.58);
    const midY = rect.height / 2;

    peaks.forEach((peak, idx) => {
      const x = idx * step + (step - barWidth) / 2;
      const barHeight = Math.max(3, peak * (rect.height - 6));
      const ratio = idx / peaks.length;
      ctx.fillStyle = ratio <= progress ? "#7DD3FC" : "rgba(148, 163, 184, 0.28)";
      ctx.beginPath();
      ctx.roundRect(x, midY - barHeight / 2, barWidth, barHeight, 1.5);
      ctx.fill();
    });
  }, [peaks, currentTime, duration]);

  const handleSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const audio = audioRef.current;
    const canvas = canvasRef.current;
    if (!audio || !canvas || duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(ratio * duration);
  };

  if (!track) {
    return (
      <footer className="h-[72px] shrink-0 border-t border-white/[0.08] bg-[#0D1117]/95 backdrop-blur-md px-5 flex items-center justify-between text-xs text-slate-500">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-md bg-white/[0.04] border border-white/[0.06] shrink-0" />
          <span className="truncate">Select or create a song to start playback</span>
        </div>
        <div className="hidden sm:flex items-center gap-2 font-mono tabular-nums text-slate-600">
          <span>0:00</span>
          <span>/</span>
          <span>0:00</span>
        </div>
      </footer>
    );
  }

  return (
    <footer className="min-h-[76px] shrink-0 border-t border-white/[0.08] bg-[#0D1117]/95 backdrop-blur-md px-4 lg:px-6 py-2.5 flex flex-wrap md:flex-nowrap items-center gap-4 lg:gap-6 z-30">
      {/* Left: Active Track Info */}
      <div className="flex items-center gap-3 min-w-0 w-auto md:w-[260px] lg:w-[290px] shrink-0">
        <button
          onClick={() => onOpenInspector(track)}
          className="flex items-center gap-3 min-w-0 text-left group focus-visible:outline-2 rounded-md"
          title="Open track details and lyrics"
        >
          <CoverImage
            src={track.coverUrl}
            alt={track.title}
            className="h-11 w-11 rounded-md border border-white/[0.08] group-hover:border-[#7DD3FC]/50 transition-colors"
          />
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#E6ECF5] truncate group-hover:text-white transition-colors">
              {track.title}
            </p>
            <p className="text-xs text-slate-400 truncate">
              {track.instrumental ? "Instrumental" : "Vocal"} · {track.format.toUpperCase()}
            </p>
          </div>
        </button>
        <div className="ml-auto flex items-center gap-0.5 shrink-0">
          {!track.instrumental && track.lyrics.trim() && (
            <button type="button" onClick={onOpenWords} aria-label="Show the words as they are sung" title="Words" className="p-2 rounded-md text-slate-400 hover:text-[#7DD3FC] transition-colors">
              <MicVocal className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleLike(track)}
            aria-label={track.liked ? "Unlike track" : "Like track"}
            className={`p-2 rounded-md transition-colors ${
              track.liked
                ? "text-[#7DD3FC]"
                : "text-slate-500 hover:text-slate-200"
            }`}
          >
            <Heart className={`w-4 h-4 ${track.liked ? "fill-[#7DD3FC]" : ""}`} />
          </button>
          <button
 type="button"
            onClick={() => onDownload?.(track)}
            aria-label={`Download ${track.title}`}
            className="md:hidden p-2 rounded-md text-slate-400 hover:text-white transition-colors"
            title={`Download ${track.format.toUpperCase()}`}
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center: Transport + Interactive Waveform Scrubber */}
      <div className="flex-1 min-w-[200px] flex flex-col gap-1.5">
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={onToggleShuffle}
            aria-label="Toggle shuffle"
            className={`p-1.5 rounded-md transition-colors ${
              shuffle ? "text-[#7DD3FC]" : "text-slate-500 hover:text-slate-200"
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onPrev}
            aria-label="Previous track"
            className="p-1.5 text-slate-300 hover:text-white transition-colors"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="h-9 w-9 rounded-full bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] transition-colors flex items-center justify-center shrink-0"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            onClick={onNext}
            aria-label="Next track"
            className="p-1.5 text-slate-300 hover:text-white transition-colors"
          >
            <SkipForward className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleRepeat}
            aria-label="Toggle repeat"
            className={`p-1.5 rounded-md transition-colors ${
              repeat ? "text-[#7DD3FC]" : "text-slate-500 hover:text-slate-200"
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-mono tabular-nums text-slate-400 w-9 text-right shrink-0">
            {formatTime(currentTime)}
          </span>
          <canvas
            ref={canvasRef}
            onClick={handleSeek}
            className="flex-1 h-6 cursor-pointer"
            role="slider"
            aria-label="Audio seek waveform"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
          />
          <span className="text-[11px] font-mono tabular-nums text-slate-400 w-9 shrink-0">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Right: Speed + Studio + Volume + Inspector + Download */}
      <div className="hidden md:flex items-center justify-end gap-1 w-[275px] shrink-0">
        <button
          type="button"
          onClick={() => setSpeedIdx((i) => (i + 1) % SPEED_OPTIONS.length)}
          title="Cycle playback speed"
          aria-label={`Playback speed ${playbackRate}x`}
          className="px-2 py-1 rounded-md text-[11px] font-mono tabular-nums text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
        >
          {playbackRate === 1 ? "1.0×" : `${playbackRate}×`}
        </button>
        {onOpenInStudio && (
          <button
            type="button"
            onClick={() => onOpenInStudio(track)}
            aria-label="Open track in Multitrack Studio"
            className="p-2 text-slate-400 hover:text-[#7DD3FC] transition-colors rounded-md"
            title="Open in Multitrack Studio"
          >
            <AudioLines className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenInspector(track)}
          aria-label="Toggle lyrics and edit panel"
          className="p-2 text-slate-400 hover:text-white transition-colors rounded-md"
          title="Track Details & Lyrics"
        >
          <ListMusic className="w-4 h-4" />
        </button>
        <button
 type="button"
          onClick={() => onDownload?.(track)}
          aria-label="Download audio file"
          className="p-2 text-slate-400 hover:text-white transition-colors rounded-md"
          title={`Download ${track.format.toUpperCase()}`}
        >
          <Download className="w-4 h-4" />
        </button>
        <button
          onClick={() => setMuted((m) => !m)}
          aria-label={muted ? "Unmute" : "Mute"}
          className="p-2 text-slate-400 hover:text-white transition-colors rounded-md"
        >
          {muted || volume === 0 ? (
            <VolumeX className="w-4 h-4" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={muted ? 0 : volume}
          onChange={(e) => {
            setMuted(false);
            setVolume(parseFloat(e.target.value));
          }}
          aria-label="Volume"
          className="studio-slider w-20"
        />
      </div>
    </footer>
  );
}
