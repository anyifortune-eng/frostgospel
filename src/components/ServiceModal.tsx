import { ArrowDown, ArrowUp, BookOpen, Loader2, Music2, Plus, Projector, Send, Trash2, Type, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { addPart, emptyService, fetchReading, loadServices, movePart, orderText, partSlides, saveServices, type BibleName, type ChurchService, type PartKind } from "../lib/churchService";
import type { Track } from "../types";
import { LyricsProjector } from "./LyricsProjector";

const field = "w-full rounded-lg border border-[#33467F] bg-[#0F1D45] px-3 py-2.5 text-[15px] text-white placeholder:text-[#8FA0C8] focus:border-[#FFD67A] focus:outline-none";
const ICON = { song: Music2, reading: BookOpen, words: Type };

/** frostgospel.com/service: the order of a church service, and the projector for all of it. */
export function ServiceModal({ tracks, onToast, onClose }: { tracks: Track[]; onToast: (text: string, type?: "ok" | "err") => void; onClose: () => void }) {
  const [list, setList] = useState<ChurchService[]>(() => {
    const saved = loadServices();
    return saved.length ? saved : [emptyService()];
  });
  const [openId, setOpenId] = useState(list[0].id);
  const [adding, setAdding] = useState<PartKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showing, setShowing] = useState<number | null>(null);
  const [sure, setSure] = useState(false);
  const service = list.find((s) => s.id === openId) || list[0];
  const songs = useMemo(() => tracks.filter((t) => t.lyrics && !t.instrumental), [tracks]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape" && showing === null) onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose, showing]);

  const store = (next: ChurchService[]) => {
    setList(next);
    if (!saveServices(next)) onToast("This phone has no room to save the service.", "err");
  };
  const change = (next: ChurchService) => store(list.map((s) => (s.id === next.id ? next : s)));

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (name: string) => String(data.get(name) || "").trim();
    setError("");
    try {
      if (adding === "song") {
        const song = songs.find((t) => t.id === text("song"));
        if (song) change(addPart(service, { kind: "song", title: song.title, text: song.lyrics }));
      } else if (adding === "reading") {
        if (!text("ref")) return setError("Write a Bible passage, such as Psalm 23:1-6.");
        setBusy(true);
        change(addPart(service, { kind: "reading", ...(await fetchReading(text("ref"), text("bible") as BibleName)) }));
      } else {
        if (!text("title")) return setError("Write a title, such as Offering or Welcome.");
        change(addPart(service, { kind: "words", title: text("title").slice(0, 120), text: text("text").slice(0, 6000) }));
      }
      setAdding(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    const text = orderText(service);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        onToast("The order is copied. Paste it in WhatsApp.");
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError")) onToast("The order could not be sent.", "err");
    }
  };

  // Every part knows where its first slide is, so the projector can start from any part.
  const { slides, starts } = useMemo(() => {
    const slides: ReturnType<typeof partSlides> = [];
    const starts = service.parts.map((p) => {
      const at = slides.length;
      slides.push(...partSlides(p));
      return at;
    });
    return { slides, starts };
  }, [service]);

  const small = "rounded-full p-2 text-[#B9C7E4] hover:bg-white/10 hover:text-white disabled:opacity-25";
  const pick = (kind: PartKind, label: string) => {
    const Icon = ICON[kind];
    return (
      <button
        type="button"
        aria-pressed={adding === kind}
        onClick={() => {
          setAdding(adding === kind ? null : kind);
          setError("");
        }}
        className={`flex flex-1 flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-sm font-semibold ${adding === kind ? "border-[#FFD67A] bg-[#FFD67A] text-[#0B1636]" : "border-[#33467F] text-[#E6ECFA] hover:bg-white/5"}`}
      >
        <Icon className="h-5 w-5" /> {label}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="service-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#33467F] bg-[#0B1636] p-5 text-[#E6ECFA] sm:p-7" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="service-title" className="text-2xl font-bold leading-tight text-white">Church service</h2>
          <button type="button" aria-label="Close" onClick={onClose} className={small}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-2 text-[15px] leading-relaxed text-[#C9D5EC]">Put your songs, readings and notices in order, then show them all on the projector. It works without internet once it is made.</p>

        <div className="mt-5 flex gap-2">
          <input aria-label="Name of this service" value={service.name} maxLength={80} onChange={(e) => change({ ...service, name: e.target.value })} className={field} />
          <button
            type="button"
            onClick={() => {
              const fresh = emptyService("New service");
              store([fresh, ...list]);
              setOpenId(fresh.id);
              setAdding(null);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#33467F] px-3 text-sm font-semibold hover:bg-white/5"
          >
            <Plus className="h-4 w-4" /> New
          </button>
        </div>
        {list.length > 1 && (
          <select aria-label="Open another service" value={service.id} onChange={(e) => setOpenId(e.target.value)} className={`${field} mt-2`}>
            {list.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.parts.length} {s.parts.length === 1 ? "part" : "parts"})</option>
            ))}
          </select>
        )}

        <ol className="mt-5 space-y-2">
          {service.parts.map((p, i) => {
            const Icon = ICON[p.kind] || Type;
            return (
              <li key={p.id} className="flex items-center gap-2 rounded-xl border border-[#33467F] bg-[#0F1D45] py-1.5 pl-3 pr-1.5">
                <Icon className="h-4 w-4 shrink-0 text-[#FFD67A]" />
                <button type="button" title="Show on the projector from here" onClick={() => setShowing(starts[i])} className="min-w-0 flex-1 truncate py-1.5 text-left text-[15px] text-white hover:underline">
                  {i + 1}. {p.title}
                </button>
                <button type="button" aria-label={`Move ${p.title} up`} disabled={i === 0} onClick={() => change(movePart(service, p.id, -1))} className={small}><ArrowUp className="h-4 w-4" /></button>
                <button type="button" aria-label={`Move ${p.title} down`} disabled={i === service.parts.length - 1} onClick={() => change(movePart(service, p.id, 1))} className={small}><ArrowDown className="h-4 w-4" /></button>
                <button type="button" aria-label={`Remove ${p.title}`} onClick={() => change({ ...service, parts: service.parts.filter((x) => x.id !== p.id) })} className={small}><Trash2 className="h-4 w-4" /></button>
              </li>
            );
          })}
        </ol>
        {!service.parts.length && <p className="rounded-xl border border-dashed border-[#33467F] px-4 py-6 text-center text-sm text-[#B9C7E4]">Nothing here yet. Add the first part below.</p>}

        <div className="mt-4 flex gap-2" role="group" aria-label="Add a part">
          {pick("song", "Add a song")}
          {pick("reading", "Bible reading")}
          {pick("words", "My own words")}
        </div>
        {adding && (
          <form key={adding} onSubmit={(e) => void add(e)} className="mt-3 space-y-2.5">
            {adding === "song" &&
              (songs.length ? (
                <select name="song" aria-label="Song from your Library" className={field}>
                  {songs.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              ) : (
                <p className="text-sm text-[#C9D5EC]">You have no song with words in your Library yet. Make one on Create, or type a hymn under My own words.</p>
              ))}
            {adding === "reading" && (
              <div className="flex gap-2">
                <input name="ref" aria-label="Bible passage" placeholder="Psalm 23:1-6" autoFocus className={field} />
                <select name="bible" aria-label="Bible version" className={`${field} w-auto shrink-0`}>
                  <option value="kjv">King James</option>
                  <option value="web">World English</option>
                </select>
              </div>
            )}
            {adding === "words" && (
              <>
                <input name="title" aria-label="Title" placeholder="Title, such as Offering" autoFocus className={field} />
                <textarea name="text" aria-label="Words to show" rows={4} placeholder="Words to show (you can leave this empty)" className={field} />
              </>
            )}
            {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
            {(adding !== "song" || songs.length > 0) && (
              <button type="submit" disabled={busy} className="fg-btn w-full !flex items-center justify-center gap-2">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add it"}</button>
            )}
          </form>
        )}

        {service.parts.length > 0 && (
          <div className="mt-6 space-y-2 border-t border-[#33467F] pt-5">
            {!adding && (
              <button type="button" onClick={() => setShowing(0)} className="fg-btn w-full !flex items-center justify-center gap-2">
                <Projector className="h-4 w-4" /> Start on the projector
              </button>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => void send()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-[#33467F] px-4 py-2.5 text-sm font-semibold hover:bg-white/5">
                <Send className="h-4 w-4" /> Send the order
              </button>
              <button
                type="button"
                onBlur={() => setSure(false)}
                onClick={() => {
                  if (!sure) return setSure(true);
                  const rest = list.filter((s) => s.id !== service.id);
                  const next = rest.length ? rest : [emptyService()];
                  store(next);
                  setOpenId(next[0].id);
                  setSure(false);
                }}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-rose-200 hover:bg-rose-500/10"
              >
                <Trash2 className="h-4 w-4" /> {sure ? "Press again to delete" : "Delete service"}
              </button>
            </div>
          </div>
        )}
      </div>
      {showing !== null && slides.length > 0 && (
        <div onClick={(e) => e.stopPropagation()}>
          <LyricsProjector title={service.name} slides={slides} start={showing} onClose={() => setShowing(null)} />
        </div>
      )}
    </div>
  );
}
