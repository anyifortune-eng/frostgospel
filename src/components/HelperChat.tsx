import { Loader2, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { HelperAction } from "../../server/assistant";
import { readJsonResponse } from "../lib/safeJson";

interface HelperChatProps {
  signedIn: boolean;
  onSignIn: () => void;
  onClose: () => void;
  /** What is on the screen now, so the helper can change it. */
  getNow: () => Record<string, unknown>;
  /** Does the actions and says, in plain words, what was done. */
  onActions: (actions: HelperAction[]) => string[];
}

interface Message {
  from: "person" | "helper";
  text: string;
  done?: string[];
  failed?: boolean;
}

const IDEAS = ["Write a highlife praise song about answered prayer and make it", "Make my song slower, with a woman singing", "How do I build a choir from my voice?"];

/** Type what you want; the helper does it on the screen. */
export function HelperChat({ signedIn, onSignIn, onClose, getNow, onActions }: HelperChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  // Braces matter: new browsers return a promise from scrollIntoView, and React would try to call it.
  useEffect(() => {
    box.current?.focus();
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    const next: Message[] = [...messages.filter((m) => !m.failed), { from: "person", text }];
    setMessages(next);
    setDraft("");
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.map(({ from, text }) => ({ from, text })), now: getNow() }),
      });
      const data = await readJsonResponse<{ reply?: string; actions?: HelperAction[]; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "The helper could not answer. Please try again.");
      const done = data.actions?.length ? onActions(data.actions) : [];
      setMessages((m) => [...m, { from: "helper", text: data.reply || "Okay.", done }]);
    } catch (err) {
      setMessages((m) => [...m, { from: "helper", failed: true, text: err instanceof Error ? err.message : "The helper could not answer. Please try again." }]);
      setDraft(text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      role="dialog"
      aria-label="AI helper"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed z-50 inset-x-0 bottom-0 h-[70dvh] sm:inset-x-auto sm:right-5 sm:bottom-24 sm:w-[390px] sm:h-[560px] sm:max-h-[calc(100dvh-8rem)] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#101722] border border-white/[0.14] shadow-2xl"
    >
      <div className="flex items-center justify-between gap-3 pl-4 pr-2 py-2 border-b border-white/[0.08]">
        <h2 className="text-sm font-semibold text-white">Ask the AI helper</h2>
        <button type="button" onClick={onClose} aria-label="Close helper" className="p-2 rounded-md text-slate-300 hover:bg-white/[0.08]">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-[13px] leading-relaxed" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-slate-300">Type what you want and I will do it here in the app. English and Pidgin are fine.</p>
            {signedIn &&
              IDEAS.map((idea) => (
                <button key={idea} type="button" onClick={() => void send(idea)} className="block w-full text-left px-3 py-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-100">
                  {idea}
                </button>
              ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.from === "person" ? "flex justify-end" : ""}>
            <div className={m.from === "person" ? "max-w-[85%] px-3 py-2 rounded-xl bg-[#7DD3FC] text-[#0A0D12] whitespace-pre-wrap" : `whitespace-pre-wrap ${m.failed ? "text-rose-200" : "text-slate-100"}`}>
              {m.text}
              {m.done?.map((d) => (
                <p key={d} className="mt-1.5 text-xs text-[#7DD3FC]">
                  {d}
                </p>
              ))}
            </div>
          </div>
        ))}
        {busy && (
          <p className="flex items-center gap-2 text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Working on it
          </p>
        )}
        <div ref={end} />
      </div>

      {signedIn ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
          className="p-3 border-t border-white/[0.08] flex items-end gap-2"
        >
          <textarea
            ref={box}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(draft);
              }
            }}
            rows={2}
            maxLength={5000}
            aria-label="Message to the helper"
            placeholder="For example: write a thanksgiving song in Pidgin"
            className="flex-1 resize-none rounded-lg bg-[#090C11] border border-white/[0.12] px-3 py-2 text-[13px] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7DD3FC]"
          />
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Send" className="h-10 w-10 shrink-0 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-40 text-[#0A0D12] flex items-center justify-center">
            <Send className="w-4 h-4" />
          </button>
        </form>
      ) : (
        <div className="p-3 border-t border-white/[0.08]">
          <button type="button" onClick={onSignIn} className="w-full py-2.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-sm font-semibold">
            Sign in to use the helper
          </button>
        </div>
      )}
      <p className="px-4 pb-2 text-[10px] text-slate-500">This is an AI and can make mistakes. Do not type passwords or card numbers.</p>
    </section>
  );
}

export const HelperIcon = Sparkles;
