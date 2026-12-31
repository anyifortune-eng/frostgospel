import { ArrowUp, Brain, Check, ChevronLeft, Copy, History, Loader2, Maximize2, Mic, PanelRight, Pencil, Sparkles, Square, SquarePen, Trash2, Volume2, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { HelperAction } from "../../server/assistant";
import { askHelper, type HelperStep } from "../lib/helperStream";
import { HelperMemoryPanel } from "./HelperMemoryPanel";

export interface HelperConfirm {
  question: string;
  button: string;
  danger?: boolean;
  run: () => Promise<string>;
}
export interface HelperOutcome {
  /** What the app did, in plain words. */
  done: string[];
  /** Big steps that wait for the person's press. */
  confirm: HelperConfirm[];
  undo?: () => void;
  /** The screen behind the chat now shows something new. */
  moved: boolean;
}
export interface SongJob {
  active: boolean;
  steps: Array<{ id: string; label: string; detail: string; status: "active" | "done" | "error" | "pending" }>;
  elapsedSec: number;
  error: string | null;
}
interface HelperChatProps {
  open: boolean;
  signedIn: boolean;
  onSignIn: () => void;
  onClose: () => void;
  /** Side view leaves the app visible next to the chat (computers only). */
  side: boolean;
  onSide: (side: boolean) => void;
  getNow: () => Record<string, unknown>;
  onActions: (actions: HelperAction[]) => HelperOutcome;
  job: SongJob;
}
interface Message {
  from: "person" | "helper";
  text: string;
  done?: string[];
  /** What it did to find the answer, and the pages it read. */
  steps?: HelperStep[];
  sources?: Array<{ title: string; url: string }>;
  confirm?: HelperConfirm[];
  undo?: () => void;
  moved?: boolean;
  failed?: boolean;
  /** This answer started a song, so its progress is shown here. */
  song?: boolean;
}
interface ChatName {
  id: string;
  title: string;
  at: string;
}

const IDEAS = [
  { title: "Write and make a song", say: "Write a highlife praise song about answered prayer and make it" },
  { title: "Change my song", say: "Make my newest song slower, with a woman singing" },
  { title: "Set up the Studio", say: "Open the Studio and set up a 96 BPM worship beat in G with organ" },
  { title: "Learn something", say: "Teach me how to write a chorus people will remember" },
];
const LAST = "fg_helper_chat";
const remember = (id: string | null) => {
  try {
    if (id) sessionStorage.setItem(LAST, id);
    else sessionStorage.removeItem(LAST);
  } catch {
    // Private windows may refuse. The chat still works.
  }
};
const wide = () => window.matchMedia("(min-width: 1024px)").matches;

const bold = (text: string): ReactNode => text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-white">{part}</strong> : <Fragment key={i}>{part}</Fragment>));

/** Paragraphs, bold words and lists. Everything else stays plain text. */
function Words({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const close = () => {
    if (list.length) out.push(<ul key={out.length} className="list-disc pl-5 space-y-1">{list.map((l, i) => <li key={i}>{bold(l)}</li>)}</ul>);
    list = [];
  };
  for (const line of text.split("\n")) {
    const item = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (item) list.push(item[1]);
    else {
      close();
      if (line.trim()) out.push(<p key={out.length}>{bold(line.replace(/^#+\s*/, ""))}</p>);
    }
  }
  close();
  return <div className="space-y-2">{out}</div>;
}

type Speech = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
const SpeechApi = typeof window === "undefined" ? undefined : ((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => Speech) | undefined;

const dayOf = (at: string) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "This week" : "Older";
};

const iconButton = "h-10 w-10 shrink-0 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7DD3FC]";
const smallButton = "inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs text-slate-400 hover:text-white hover:bg-white/[0.07]";

/** Chat with the AI helper. It answers, and it does things in the app. */
export function HelperChat({ open, signedIn, onSignIn, onClose, side, onSide, getNow, onActions, job }: HelperChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatName[]>([]);
  const [showChats, setShowChats] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [showMemory, setShowMemory] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [live, setLive] = useState<{ steps: HelperStep[]; reply: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(-1);
  const [listening, setListening] = useState(false);
  const speech = useRef<Speech | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // The answer comes seconds later, so always use the newest version of the app's functions.
  const app = useRef({ getNow, onActions });
  app.current = { getNow, onActions };
  const busy = live !== null;

  const loadChats = useCallback(async () => {
    const res = await fetch("/api/assistant/chats").catch(() => null);
    if (res?.ok) setChats(((await res.json()) as { chats: ChatName[] }).chats);
  }, []);
  const openChat = useCallback(async (id: string) => {
    const res = await fetch(`/api/assistant/chats/${id}`).catch(() => null);
    if (!res?.ok) {
      remember(null);
      if (res?.status !== 404) setNotice("That chat could not be opened. Please try again.");
      return;
    }
    setMessages(((await res.json()) as { messages: Message[] }).messages);
    setChatId(id);
    setSuggestions([]);
    setShowChats(false);
    setNotice("");
    remember(id);
  }, []);
  const newChat = () => {
    setMessages([]);
    setChatId(null);
    setSuggestions([]);
    setShowChats(false);
    setNotice("");
    remember(null);
    box.current?.focus();
  };

  useEffect(() => {
    if (!signedIn) return;
    void loadChats();
    let last: string | null = null;
    try {
      last = sessionStorage.getItem(LAST);
    } catch {
      // No storage: start with a new chat.
    }
    if (last) void openChat(last);
  }, [signedIn, loadChats, openChat]);
  useEffect(() => {
    // On a phone the keyboard would cover the screen at once, so only computers get the cursor.
    if (open && window.matchMedia("(pointer: fine)").matches) box.current?.focus();
    if (!open) window.speechSynthesis?.cancel();
  }, [open]);
  useEffect(() => {
    const el = scroller.current;
    if (el && open) el.scrollTop = el.scrollHeight;
  }, [messages, live, open, job.steps, job.active, suggestions]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft, open]);

  const saveDone = (id: string | null, done: string[]) => {
    if (id && done.length) void fetch(`/api/assistant/chats/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done }) }).catch(() => {});
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    speech.current?.stop();
    const kept = messages.filter((m, i) => !m.failed && !(m.from === "person" && messages[i + 1]?.failed));
    setMessages([...kept, { from: "person", text }]);
    setDraft("");
    setSuggestions([]);
    setNotice("");
    setLive({ steps: [], reply: "" });
    let steps: HelperStep[] = [];
    try {
      const answer = await askHelper(
        { text, chatId, now: app.current.getNow() },
        {
          step: (s) => {
            steps = s.id && steps.some((o) => o.id === s.id) ? steps.map((o) => (o.id === s.id ? s : o)) : [...steps, s];
            setLive((l) => l && { ...l, steps });
          },
          reply: (reply) => setLive((l) => l && { ...l, reply }),
        }
      );
      setChatId(answer.chat.id);
      remember(answer.chat.id);
      setChats((all) => [{ ...answer.chat, at: new Date().toISOString() }, ...all.filter((c) => c.id !== answer.chat.id)]);
      const outcome = answer.actions.length ? app.current.onActions(answer.actions) : null;
      setMessages((m) => [...m, { from: "helper", text: answer.reply, ...outcome, steps, sources: answer.sources, song: outcome?.done.includes("Started making the song") }]);
      setSuggestions(answer.suggestions);
      saveDone(answer.chat.id, outcome?.done || []);
      if (outcome?.moved && wide()) onSide(true);
    } catch (err) {
      const why = err instanceof Error && !/fetch|network/i.test(err.message) ? err.message : "There is no connection right now. Check your internet, then try again.";
      setMessages((m) => [...m, { from: "helper", failed: true, text: why }]);
    } finally {
      setLive(null);
    }
  };

  const answerConfirm = async (at: number, c: HelperConfirm, yes: boolean) => {
    const drop = (m: Message, more: string[]) => ({ ...m, confirm: m.confirm?.filter((x) => x !== c), done: [...(m.done || []), ...more] });
    setMessages((all) => all.map((m, i) => (i === at ? drop(m, yes ? [] : ["You said no, so nothing was changed"]) : m)));
    if (!yes) return saveDone(chatId, ["The person said no, nothing was changed"]);
    const result = await c.run();
    setMessages((all) => all.map((m, i) => (i === at ? { ...m, done: [...(m.done || []), result] } : m)));
    saveDone(chatId, [result]);
  };

  const talk = () => {
    if (listening) return speech.current?.stop();
    if (!SpeechApi) return;
    const s = new SpeechApi();
    const before = draft ? `${draft.trim()} ` : "";
    s.lang = "en-NG";
    s.interimResults = true;
    s.onresult = (e) => setDraft(before + Array.from(e.results, (r) => r[0].transcript).join(""));
    s.onend = () => setListening(false);
    s.onerror = () => {
      setListening(false);
      setNotice("I could not hear you. Allow the microphone for this site, then try again.");
    };
    speech.current = s;
    setListening(true);
    s.start();
  };
  const readAloud = (text: string) => {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/\*\*/g, "")));
  };
  const copy = async (text: string, i: number) => {
    await navigator.clipboard?.writeText(text.replace(/\*\*/g, "")).catch(() => {});
    setCopied(i);
    window.setTimeout(() => setCopied(-1), 1500);
  };
  const rename = async () => {
    if (!editing) return;
    const { id, title } = editing;
    setEditing(null);
    if (!title.trim()) return;
    setChats((all) => all.map((c) => (c.id === id ? { ...c, title: title.trim() } : c)));
    await fetch(`/api/assistant/chats/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) }).catch(() => {});
  };
  const remove = async (id: string) => {
    setRemoving(null);
    const res = await fetch(`/api/assistant/chats/${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return setNotice("That chat could not be deleted. Please try again.");
    setChats((all) => all.filter((c) => c.id !== id));
    if (id === chatId) newChat();
  };

  const names = (
    <div className="flex-1 overflow-y-auto px-2 pb-4">
      {!chats.length && <p className="px-2 py-3 text-xs text-slate-400">Your chats will be kept here.</p>}
      {chats.map((c, i) => (
        <Fragment key={c.id}>
          {dayOf(c.at) !== (i ? dayOf(chats[i - 1].at) : "") && <p className="px-2 pt-4 pb-1 text-xs text-slate-500">{dayOf(c.at)}</p>}
          {editing?.id === c.id ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void rename();
              }}
            >
              <input autoFocus value={editing.title} maxLength={60} aria-label="Chat name" onChange={(e) => setEditing({ id: c.id, title: e.target.value })} onBlur={() => void rename()} className="w-full rounded-lg bg-[#090C11] border border-[#7DD3FC] px-2 py-2 text-sm text-white focus:outline-none" />
            </form>
          ) : removing === c.id ? (
            <div className="rounded-lg bg-rose-500/10 border border-rose-400/30 px-2 py-2 text-xs text-rose-100 flex items-center justify-between gap-2">
              Delete this chat?
              <span className="flex gap-1">
                <button type="button" onClick={() => void remove(c.id)} className="px-2 py-1.5 rounded-md bg-rose-500 text-white font-semibold">Delete</button>
                <button type="button" onClick={() => setRemoving(null)} className="px-2 py-1.5 rounded-md hover:bg-white/10">Keep</button>
              </span>
            </div>
          ) : (
            <div className={`group flex items-center rounded-lg ${c.id === chatId ? "bg-white/[0.09]" : "hover:bg-white/[0.05]"}`}>
              <button type="button" disabled={busy} onClick={() => void openChat(c.id)} className="flex-1 min-w-0 truncate text-left px-2 py-2.5 text-sm text-slate-200">
                {c.title}
              </button>
              <span className={`flex pr-1 ${c.id === chatId ? "" : "lg:opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
                <button type="button" aria-label={`Rename ${c.title}`} onClick={() => setEditing({ id: c.id, title: c.title })} className="p-2 text-slate-400 hover:text-white"><Pencil className="w-3.5 h-3.5" /></button>
                <button type="button" aria-label={`Delete ${c.title}`} onClick={() => setRemoving(c.id)} className="p-2 text-slate-400 hover:text-rose-300"><Trash2 className="w-3.5 h-3.5" /></button>
              </span>
            </div>
          )}
        </Fragment>
      ))}
    </div>
  );

  const songCard = (
    <div className="rounded-xl bg-white/[0.05] px-3 py-2.5 space-y-1.5 text-[13px]" role="status">
      {job.steps.map((s) => (
        <p key={s.id} className={`flex gap-2 ${s.status === "error" ? "text-rose-200" : s.status === "pending" ? "text-slate-500" : "text-slate-200"}`}>
          {s.status === "active" ? <Loader2 className="w-3.5 h-3.5 mt-0.5 shrink-0 animate-spin text-[#7DD3FC]" /> : s.status === "done" ? <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#7DD3FC]" /> : <X className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-60" />}
          <span>
            {s.label}
            {s.detail && s.detail !== "Ready" && <span className="text-slate-400">. {s.detail}</span>}
          </span>
        </p>
      ))}
      {job.active ? <p className="text-xs text-slate-400 tabular-nums">{job.elapsedSec} seconds so far. You can keep chatting.</p> : job.error ? <p className="text-rose-200">{job.error}</p> : <p className="text-[#7DD3FC]">Your song is ready and playing.</p>}
    </div>
  );
  const lastSong = messages.reduce((at, m, i) => (m.song ? i : at), -1);

  return (
    <section
      role="dialog"
      aria-label="AI helper"
      hidden={!open}
      onKeyDown={(e) => e.key === "Escape" && !editing && onClose()}
      className={`fixed z-40 inset-0 bg-[#0B0F16] text-slate-100 ${open ? "flex" : "hidden"} ${side ? "lg:left-auto lg:w-[400px] lg:border-l lg:border-white/[0.1]" : ""}`}
    >
      {signedIn && (
        <aside className={`${showChats ? "flex" : "hidden"} ${side ? "" : "lg:flex"} absolute inset-0 z-10 ${side ? "" : "lg:static lg:w-[260px] lg:border-r lg:border-white/[0.07]"} flex-col bg-[#0D1219]`} aria-label="Your chats">
          <div className="flex items-center justify-between gap-2 px-3 h-14 shrink-0">
            <button type="button" onClick={() => setShowChats(false)} className={`${side ? "" : "lg:hidden"} inline-flex items-center gap-1 py-2 text-sm text-slate-300`}>
              <ChevronLeft className="w-4 h-4" /> Back
            </button>
            <span className={`text-sm font-semibold ${side ? "hidden" : "hidden lg:inline"}`}>Your chats</span>
            <button type="button" onClick={newChat} disabled={busy} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-sm">
              <SquarePen className="w-4 h-4" /> New chat
            </button>
          </div>
          {names}
          <button type="button" onClick={() => setShowMemory(true)} className="m-2 inline-flex items-center gap-2 rounded-lg px-3 py-3 text-sm text-slate-200 hover:bg-white/[0.07]">
            <Brain className="w-4 h-4" /> What I remember about you
          </button>
        </aside>
      )}

      {showMemory && <HelperMemoryPanel onClose={() => setShowMemory(false)} />}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="flex items-center gap-1 px-2 h-14 shrink-0 border-b border-white/[0.07]">
          {signedIn && (
            <button type="button" onClick={() => setShowChats(true)} aria-label="Your chats" className={`${iconButton} ${side ? "" : "lg:hidden"}`}>
              <History className="w-5 h-5" />
            </button>
          )}
          <h2 className="flex-1 min-w-0 truncate px-2 text-sm font-semibold">{chats.find((c) => c.id === chatId)?.title || "AI helper"}</h2>
          {signedIn && messages.length > 0 && (
            <button type="button" onClick={newChat} disabled={busy} aria-label="New chat" className={iconButton}>
              <SquarePen className="w-[18px] h-[18px]" />
            </button>
          )}
          <button type="button" onClick={() => onSide(!side)} aria-label={side ? "Make the chat bigger" : "Put the chat at the side"} className={`${iconButton} hidden lg:flex`}>
            {side ? <Maximize2 className="w-[18px] h-[18px]" /> : <PanelRight className="w-[18px] h-[18px]" />}
          </button>
          <button type="button" onClick={onClose} aria-label="Close helper" className={iconButton}>
            <X className="w-5 h-5" />
          </button>
        </header>

        <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto max-w-[720px] px-4 py-5 space-y-6 text-[15px] leading-relaxed" aria-live="polite">
            {!messages.length && !busy && (
              <div className="pt-[8vh] space-y-6">
                <div className="space-y-2">
                  <h3 className="text-2xl font-semibold text-white text-balance">What shall we make today?</h3>
                  <p className="text-slate-400">Ask me anything, or tell me what to do and I will do it in the app. English, Pidgin, Yoruba, Igbo and Hausa are fine.</p>
                </div>
                {signedIn && (
                  <div className={`grid gap-2 ${side ? "" : "sm:grid-cols-2"}`}>
                    {IDEAS.map((idea) => (
                      <button key={idea.title} type="button" onClick={() => void send(idea.say)} className="text-left px-4 py-3 rounded-xl border border-white/[0.1] hover:border-[#7DD3FC]/50 hover:bg-white/[0.04]">
                        <span className="block text-sm font-medium text-white">{idea.title}</span>
                        <span className="block text-[13px] text-slate-400">{idea.say}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {messages.map((m, i) =>
              m.from === "person" ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-[#17324A] whitespace-pre-wrap break-words">{m.text}</p>
                </div>
              ) : (
                <div key={i} className="space-y-2.5 break-words">
                  {!!m.steps?.length && (
                    <details className="text-[13px] text-slate-400">
                      <summary className="cursor-pointer py-1 hover:text-white">What I did ({m.steps.length} steps)</summary>
                      <ul className="space-y-1 pt-1">
                        {m.steps.map((s, n) => (
                          <li key={n} className="flex gap-2"><Check className="w-3.5 h-3.5 mt-1 shrink-0 text-[#7DD3FC]" /><span className="min-w-0">{s.text}{s.detail && <span className="block italic text-slate-300">{s.detail}</span>}</span></li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {m.failed ? <p className="text-rose-200">{m.text}</p> : <Words text={m.text} />}
                  {!!m.sources?.length && (
                    <p className="text-[13px] text-slate-400">
                      Read from:{" "}
                      {m.sources.map((s, n) => (
                        <Fragment key={s.url}>
                          {n > 0 && ", "}
                          <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-[#7DD3FC] underline underline-offset-2 hover:text-white">{s.title}</a>
                        </Fragment>
                      ))}
                    </p>
                  )}
                  {!!m.done?.length && (
                    <ul className="space-y-1 text-[13px] text-slate-300">
                      {m.done.map((d, n) => (
                        <li key={n} className="flex gap-2"><Check className="w-3.5 h-3.5 mt-1 shrink-0 text-[#7DD3FC]" />{d}</li>
                      ))}
                    </ul>
                  )}
                  {m.song && i === lastSong && (job.active || job.steps.length > 0) && songCard}
                  {m.confirm?.map((c) => (
                    <div key={c.question} role="group" aria-label={c.question} className="rounded-xl border border-amber-300/40 bg-amber-300/[0.07] px-4 py-3 space-y-3">
                      <p className="text-sm text-amber-50">{c.question}</p>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void answerConfirm(i, c, true)} className={`px-4 py-2.5 rounded-lg text-sm font-semibold ${c.danger ? "bg-rose-500 hover:bg-rose-400 text-white" : "bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12]"}`}>{c.button}</button>
                        <button type="button" onClick={() => void answerConfirm(i, c, false)} className="px-4 py-2.5 rounded-lg text-sm text-slate-200 hover:bg-white/[0.08]">No, leave it</button>
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center gap-1 -ml-2">
                    {m.failed ? (
                      <button type="button" onClick={() => void send(messages[i - 1]?.text || "")} className="ml-2 px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-sm">Try again</button>
                    ) : (
                      <>
                        {m.moved && !side && <button type="button" onClick={onClose} className="ml-2 mr-1 px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-sm lg:hidden">Show me</button>}
                        {m.undo && (
                          <button
                            type="button"
                            onClick={() => {
                              m.undo?.();
                              setMessages((all) => all.map((x, n) => (n === i ? { ...x, undo: undefined, done: [...(x.done || []), "Undone: everything is as it was before"] } : x)));
                              saveDone(chatId, ["The person pressed Undo"]);
                            }}
                            className={smallButton}
                          >
                            Undo
                          </button>
                        )}
                        <button type="button" onClick={() => void copy(m.text, i)} className={smallButton}><Copy className="w-3.5 h-3.5" />{copied === i ? "Copied" : "Copy"}</button>
                        {"speechSynthesis" in window && <button type="button" onClick={() => readAloud(m.text)} className={smallButton}><Volume2 className="w-3.5 h-3.5" />Listen</button>}
                      </>
                    )}
                  </div>
                </div>
              )
            )}

            {lastSong < 0 && messages.length > 0 && job.active && songCard}
            {live && (
              <div className="space-y-3">
                <ul className="space-y-1 text-[13px] text-slate-400">
                  {live.steps.map((s, i) => (
                    <li key={s.id || i} className="flex gap-2">
                      {i === live.steps.length - 1 ? <Loader2 className="w-3.5 h-3.5 mt-1 shrink-0 animate-spin text-[#7DD3FC]" /> : <Check className="w-3.5 h-3.5 mt-1 shrink-0 text-[#7DD3FC]" />}
                      <span className="min-w-0">
                        {s.text}
                        {s.detail && <span className="block italic text-slate-300">{s.detail}</span>}
                      </span>
                    </li>
                  ))}
                  {!live.steps.length && <li className="flex gap-2"><Loader2 className="w-3.5 h-3.5 mt-1 animate-spin text-[#7DD3FC]" />Sending</li>}
                </ul>
                {live.reply && <Words text={live.reply} />}
              </div>
            )}
            {!busy && suggestions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => void send(s)} className="px-3.5 py-2 rounded-full border border-white/[0.14] hover:border-[#7DD3FC]/60 text-sm text-slate-200">{s}</button>
                ))}
              </div>
            )}
          </div>
        </div>

        <footer className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-[720px] space-y-2">
            {notice && <p role="status" className="text-xs text-amber-200">{notice}</p>}
            {signedIn ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(draft);
                }}
                className="flex items-end gap-1 rounded-2xl bg-[#141B26] border border-white/[0.12] focus-within:border-[#7DD3FC]/70 p-1.5"
              >
                <textarea
                  ref={box}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                      e.preventDefault();
                      void send(draft);
                    }
                  }}
                  rows={1}
                  maxLength={5000}
                  aria-label="Message to the helper"
                  placeholder={listening ? "Listening. Speak now" : "Message the helper"}
                  className="flex-1 min-w-0 resize-none bg-transparent px-2.5 py-2 text-base lg:text-[15px] text-white placeholder:text-slate-500 focus:outline-none"
                />
                {SpeechApi && (
                  <button type="button" onClick={talk} aria-label={listening ? "Stop listening" : "Speak your message"} className={`${iconButton} ${listening ? "bg-rose-500/25 text-rose-200" : ""}`}>
                    {listening ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-[18px] h-[18px]" />}
                  </button>
                )}
                <button type="submit" disabled={busy || !draft.trim()} aria-label="Send" className="h-10 w-10 shrink-0 rounded-xl bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:bg-white/[0.08] disabled:text-slate-500 text-[#0A0D12] flex items-center justify-center">
                  <ArrowUp className="w-5 h-5" />
                </button>
              </form>
            ) : (
              <button type="button" onClick={onSignIn} className="w-full py-3 rounded-xl bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-sm font-semibold">Sign in to use the helper</button>
            )}
            <p className="text-center text-[11px] text-slate-500">This is an AI and can make mistakes. Never type passwords or card numbers.</p>
          </div>
        </footer>
      </div>
    </section>
  );
}

export const HelperIcon = Sparkles;
