import { Loader2, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { HelperMemory } from "../../server/helperMemory";

/** What the helper remembers about this person. They can delete one note, all of them, or switch memory off. */
export function HelperMemoryPanel({ onClose }: { onClose: () => void }) {
  const [memory, setMemory] = useState<HelperMemory | null>(null);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  const call = async (path = "", init?: RequestInit) => {
    setError("");
    const res = await fetch(`/api/assistant/memory${path}`, init).catch(() => null);
    if (res?.ok) setMemory((await res.json()) as HelperMemory);
    else setError("That did not work. Check your internet, then try again.");
  };
  useEffect(() => void call(), []);

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-[#0B0F16]" role="region" aria-label="What I remember about you">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-white/[0.07] px-4">
        <h3 className="flex-1 text-sm font-semibold">What I remember about you</h3>
        <button type="button" autoFocus onClick={onClose} aria-label="Close what I remember" className="grid h-10 w-10 place-items-center rounded-lg text-slate-300 hover:bg-white/[0.08] hover:text-white">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="mx-auto w-full max-w-[720px] flex-1 space-y-4 overflow-y-auto px-4 py-5 text-sm">
        <p className="text-slate-400">I keep short notes from our chats, so you do not have to repeat yourself. Only you can see them. To add one, tell me "remember that..." in the chat.</p>
        {error && <p role="alert" className="text-rose-200">{error}</p>}
        {!memory && !error && <Loader2 className="h-5 w-5 animate-spin text-[#7DD3FC]" />}
        {memory && (
          <>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.1] px-4 py-3">
              <span>{memory.on ? "Memory is on" : "Memory is off. I do not use or add notes."}</span>
              <input type="checkbox" checked={memory.on} onChange={(e) => void call("", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: e.target.checked }) })} className="h-5 w-5 accent-[#7DD3FC]" />
            </label>
            {!memory.notes.length && <p className="text-slate-300">Nothing yet.</p>}
            <ul className="divide-y divide-white/[0.07]">
              {[...memory.notes].reverse().map((n) => (
                <li key={n.id} className="flex items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1 break-words">{n.text}</span>
                  <button type="button" onClick={() => void call(`/${n.id}`, { method: "DELETE" })} aria-label={`Forget: ${n.text}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:text-rose-300">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
            {memory.notes.length > 1 &&
              (sure ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-rose-100">Forget everything? This cannot be undone.</span>
                  <button type="button" onClick={() => { setSure(false); void call("/all", { method: "DELETE" }); }} className="rounded-lg bg-rose-500 px-3 py-2 font-semibold text-white">Forget everything</button>
                  <button type="button" onClick={() => setSure(false)} className="rounded-lg px-3 py-2 hover:bg-white/10">Keep</button>
                </div>
              ) : (
                <button type="button" onClick={() => setSure(true)} className="rounded-lg px-3 py-2 text-slate-400 hover:text-rose-300">Forget everything</button>
              ))}
          </>
        )}
      </div>
    </div>
  );
}
