import { Loader2, Plus, UserRound, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { personaToComposerPatch, type Persona } from "../lib/persona";
import { readJsonResponse } from "../lib/safeJson";
import type { VocalGender } from "../types";

interface PersonaBarProps {
  stylePrompt: string;
  excludeStyles: string;
  vocalGender: VocalGender;
  onApply: (patch: ReturnType<typeof personaToComposerPatch>) => void;
}

/** Saved voice-and-style identities: tap one to fill the composer, or save the current setup. */
export function PersonaBar({ stylePrompt, excludeStyles, vocalGender, onApply }: PersonaBarProps) {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [voice, setVoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/personas");
      const data = await readJsonResponse<{ personas?: Persona[] }>(res);
      setPersonas(data.personas || []);
    } catch {
      /* personas are optional; the composer works without them */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/personas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description: voice, stylePrompt, excludeStyles, vocalGender }),
      });
      const data = await readJsonResponse<{ persona?: Persona; error?: string }>(res).catch(() => ({} as { persona?: Persona; error?: string }));
      if (!res.ok || !data.persona) throw new Error(data.error || "Could not save the persona.");
      setPersonas((prev) => [...prev, data.persona!]);
      setActiveId(data.persona.id);
      setSaving(false);
      setName("");
      setVoice("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save the persona.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: Persona) => {
    setPersonas((prev) => prev.filter((x) => x.id !== p.id));
    if (activeId === p.id) setActiveId(null);
    await fetch(`/api/personas/${p.id}`, { method: "DELETE" }).catch(() => undefined);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-400 inline-flex items-center gap-1.5">
          <UserRound className="w-3 h-3" /> Personas
        </span>
        <button
          type="button"
          onClick={() => {
            setSaving((v) => !v);
            setMessage(null);
          }}
          className="inline-flex items-center gap-1 text-xs text-[#7DD3FC] hover:text-[#BAE6FD] whitespace-nowrap"
        >
          <Plus className="w-3 h-3" /> Save current as persona
        </button>
      </div>

      {personas.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {personas.map((p) => (
            <span
              key={p.id}
              className={`inline-flex items-center rounded-full border text-[11px] ${
                activeId === p.id
                  ? "border-[#7DD3FC]/50 bg-[#7DD3FC]/10 text-[#BAE6FD]"
                  : "border-white/[0.08] bg-white/[0.04] text-slate-300"
              }`}
            >
              <button
                type="button"
                title={[p.stylePrompt, p.description].filter(Boolean).join(", ")}
                onClick={() => {
                  setActiveId(p.id);
                  onApply(personaToComposerPatch(p));
                }}
                className="pl-2.5 pr-1.5 py-1 hover:text-white"
              >
                {p.name}
              </button>
              <button
                type="button"
                aria-label={`Delete persona ${p.name}`}
                onClick={() => void remove(p)}
                className="pr-2 py-1 text-slate-500 hover:text-red-300"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {saving && (
        <div className="rounded-lg border border-white/[0.08] bg-[#090C11] p-2.5 space-y-2">
          <input
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder="Persona name (e.g. Sunday Choir)"
            aria-label="Persona name"
            className="w-full rounded-md bg-[#0C1016] border border-white/[0.08] px-2.5 py-1.5 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
          />
          <input
            value={voice}
            maxLength={300}
            onChange={(e) => setVoice(e.target.value)}
            placeholder="Voice character (e.g. warm alto lead, breathy, gospel runs)"
            aria-label="Voice character"
            className="w-full rounded-md bg-[#0C1016] border border-white/[0.08] px-2.5 py-1.5 text-xs text-[#E6ECF5] placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
          />
          <p className="text-[10px] text-slate-500">Saves the style, vocal type and exclusions you have set above.</p>
          {message && <p className="text-[11px] text-red-300">{message}</p>}
          <button
            type="button"
            disabled={busy || !name.trim()}
            onClick={() => void save()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-medium disabled:opacity-50"
          >
            {busy && <Loader2 className="w-3 h-3 animate-spin" />} Save persona
          </button>
        </div>
      )}
    </div>
  );
}
