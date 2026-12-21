import { Download, Gauge, Loader2, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { saveBlob } from "../lib/download";
import { readJsonResponse } from "../lib/safeJson";
import {
  MASTER_INTENSITY_DEFAULT,
  MASTER_INTENSITY_MAX,
  MASTER_INTENSITY_MIN,
  MASTER_PROFILES,
  masterAudioBlob,
  type MasterProfileId,
} from "../lib/studioAudio";
import type { Track } from "../types";

interface MasterPanelProps {
  track: Track;
  onSaved?: (track: Track) => void;
  onToast?: (text: string, type?: "ok" | "err") => void;
}

const CHOICES = MASTER_PROFILES.filter((p) => p.id !== "off");

/** One-tap mastering for a finished song. Runs in the browser, so it is free. */
export function MasterPanel({ track, onSaved, onToast }: MasterPanelProps) {
  const [profile, setProfile] = useState<MasterProfileId>("warm-gospel");
  const [intensity, setIntensity] = useState(MASTER_INTENSITY_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; peakBeforeDb: number; gainDb: number } | null>(null);

  // A new song or a new style means the old result no longer matches.
  useEffect(() => {
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setError(null);
  }, [track.id, profile, intensity]);

  useEffect(() => () => setResult((prev) => (prev ? (URL.revokeObjectURL(prev.url), null) : null)), []);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(track.audioUrl);
      if (!res.ok) throw new Error("Could not load this song's audio.");
      const mastered = await masterAudioBlob(await res.arrayBuffer(), profile, intensity);
      setResult({
        blob: mastered.blob,
        url: URL.createObjectURL(mastered.blob),
        peakBeforeDb: mastered.peakBeforeDb,
        gainDb: mastered.gainDb,
      });
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Mastering failed. Try again, or open the song in Studio."
      );
    } finally {
      setBusy(false);
    }
  };

  const safeName = track.title.replace(/[^a-z0-9-_ ]+/gi, "").trim().slice(0, 48) || "FrostGospel";

  const save = async () => {
    if (!result) return;
    setSaving(true);
    try {
      const form = new FormData();
      form.append("audio", result.blob, `${safeName}_mastered.wav`);
      form.append("title", `${track.title.slice(0, 66)} (Mastered)`);
      form.append("masterProfile", `${profile}@${intensity}`);
      form.append("trackCount", "1");
      form.append("workspaceId", track.workspaceId);
      const res = await fetch("/api/studio/save-mix", { method: "POST", body: form });
      const saved = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(saved.error || "Could not save the mastered copy.");
      onSaved?.(saved);
      onToast?.(`Saved "${saved.title}" to your Library.`);
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : "Could not save the mastered copy.", "err");
    } finally {
      setSaving(false);
    }
  };

  const current = CHOICES.find((p) => p.id === profile)!;

  return (
    <section className="rounded-lg border border-white/[0.08] bg-[#0C1016] p-3 space-y-2.5" aria-label="Master this song">
      <div className="flex items-center gap-2">
        <Gauge className="w-3.5 h-3.5 text-[#7DD3FC]" />
        <h3 className="text-xs font-semibold text-white">Master this song</h3>
        <span className="ml-auto text-[10px] text-slate-500">Free, runs on your device</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {CHOICES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setProfile(p.id)}
            className={`py-1.5 px-2 rounded-md border text-[11px] font-medium transition-colors ${
              profile === p.id
                ? "bg-[#192230] border-[#7DD3FC]/40 text-white"
                : "bg-[#090C11] border-white/[0.08] text-slate-400 hover:text-slate-200"
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">{current.description}</p>

      <label className="block space-y-1">
        <span className="flex items-center justify-between text-[11px] text-slate-300">
          <span>Strength</span>
          <span className="font-mono tabular-nums text-white">
            {intensity} / {MASTER_INTENSITY_MAX}
            {intensity === MASTER_INTENSITY_DEFAULT ? " (normal)" : intensity < MASTER_INTENSITY_DEFAULT ? " (lighter)" : " (stronger)"}
          </span>
        </span>
        <input
          type="range"
          min={MASTER_INTENSITY_MIN}
          max={MASTER_INTENSITY_MAX}
          step={1}
          value={intensity}
          onChange={(e) => setIntensity(Number(e.target.value))}
          aria-label="Mastering strength"
          className="w-full accent-[#7DD3FC]"
        />
      </label>

      {error && <p className="text-[11px] text-rose-300">{error}</p>}

      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-semibold disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gauge className="w-3.5 h-3.5" />}
        {busy ? "Mastering..." : result ? "Master again" : "Master it"}
      </button>

      {result && (
        <div className="space-y-2">
          <audio src={result.url} controls className="w-full h-8" />
          <p className="text-[11px] text-slate-400">
            Loudest point was {result.peakBeforeDb.toFixed(1)} dB. Raised by {result.gainDb.toFixed(1)} dB to a safe -1.0 dB peak.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => saveBlob(result.blob, `${safeName}_mastered.wav`)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-white/[0.1] text-xs text-slate-200 hover:text-white"
            >
              <Download className="w-3.5 h-3.5" /> Download WAV
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-[#7DD3FC]/30 text-xs text-[#BAE6FD] hover:bg-[#7DD3FC]/10 disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save to Library
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
