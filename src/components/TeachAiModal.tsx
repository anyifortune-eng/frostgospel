import { Loader2, Mic2, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { getAuthBearerHeader } from "../lib/firebase";
import { readJsonResponse } from "../lib/safeJson";

const MAX_MB = 28;
const STATUS: Record<string, string> = { waiting: "Waiting for us to listen", approved: "Approved for teaching", declined: "Not used" };
const PERMISSIONS: Array<[string, string]> = [
  ["own", "This is our own song, or a traditional hymn that nobody owns any more. It is not a copy of another artist's recording."],
  ["everyone", "Everyone who sang, played or wrote it agrees, and a parent or guardian agrees for anyone under 18."],
  ["train", "FrostGospel may keep this recording and use it to teach its music AI, which people will use to make new songs, including on paid plans."],
];
const box = "mt-1.5 w-full rounded-lg border border-[#33467F] bg-[#0F1D45] px-3 py-2.5 text-[15px] text-white placeholder:text-[#8FA0C8] focus:border-[#FFD67A] focus:outline-none";
type Mine = { id: string; title: string; status: string };

export function TeachAiModal({ signedIn, onSignIn, onClose }: { signedIn: boolean; onSignIn: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const [formKey, setFormKey] = useState(0);

  const loadMine = async () => {
    const res = await fetch("/api/teach/mine", { headers: await getAuthBearerHeader() });
    if (res.ok) setMine((await readJsonResponse<{ songs: Mine[] }>(res)).songs || []);
  };
  useEffect(() => {
    if (signedIn) void loadMine().catch(() => {});
  }, [signedIn]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get("audio") as File | null;
    if (!file?.size) return setNote({ ok: false, text: "Please choose your song file." });
    if (file.size > MAX_MB * 1024 * 1024) return setNote({ ok: false, text: `That file is over ${MAX_MB} MB. Save it as MP3 or M4A and try again.` });
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/teach", { method: "POST", headers: await getAuthBearerHeader(), body: data });
      const body = await readJsonResponse<{ error?: string; title?: string }>(res);
      if (!res.ok) throw new Error(body.error || "Your song could not be sent. Please try again.");
      setNote({ ok: true, text: `Thank you. We have "${body.title}" and will listen to it before it is used.` });
      setFormKey((k) => k + 1);
      await loadMine().catch(() => {});
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : "Your song could not be sent. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  const takeBack = async (id: string) => {
    const res = await fetch(`/api/teach/${id}`, { method: "DELETE", headers: await getAuthBearerHeader() });
    if (res.ok) setMine((m) => m.filter((s) => s.id !== id));
    else setNote({ ok: false, text: "That song could not be removed. Please try again." });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="teach-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#33467F] bg-[#0B1636] p-5 text-[#E6ECFA] sm:p-7" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="teach-title" className="text-2xl font-bold leading-tight text-white">Teach our AI</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-2 text-[#B9C7E4] hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-2 text-[15px] leading-relaxed text-[#C9D5EC]">
          Give a song your church or group sang, and help FrostGospel learn how our gospel really sounds. You still own your song, and we listen to every one before it is used.
        </p>

        {!signedIn ? (
          <div className="mt-6">
            <p className="text-[15px]">Sign in first, so you can take your song back if you change your mind.</p>
            <button type="button" onClick={onSignIn} className="fg-btn mt-4">Sign in</button>
          </div>
        ) : (
          <form key={formKey} onSubmit={send} className="mt-5 space-y-4 text-sm">
            <label className="block">Song file (MP3, M4A or WAV, up to {MAX_MB} MB)
              <input name="audio" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg" className={`${box} file:mr-3 file:rounded-md file:border-0 file:bg-[#FFD67A] file:px-3 file:py-1.5 file:font-semibold file:text-[#0B1636]`} />
            </label>
            <label className="block">Song title<input name="title" required maxLength={100} className={box} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">Who sang it<input name="singers" required maxLength={160} placeholder="Grace Youth Choir" className={box} /></label>
              <label className="block">Who wrote it<input name="writer" required maxLength={160} placeholder="Traditional, for an old hymn" className={box} /></label>
              <label className="block">Language
                <select name="language" defaultValue="English" className={box}>
                  {["English", "Pidgin", "Yoruba", "Igbo", "Hausa", "Other"].map((l) => <option key={l}>{l}</option>)}
                </select>
              </label>
              <label className="block">Style (you can skip this)<input name="style" maxLength={160} placeholder="Joyful highlife praise" className={box} /></label>
            </div>
            <label className="block">The words, exactly as they are sung
              <textarea name="lyrics" required minLength={20} maxLength={6000} rows={6} placeholder={"[Verse]\n...\n[Chorus]\n..."} className={box} />
            </label>
            <fieldset className="space-y-3 rounded-lg border border-[#33467F] p-4">
              <legend className="px-1 font-semibold text-white">Your permission</legend>
              {PERMISSIONS.map(([name, words]) => (
                <label key={name} className="flex items-start gap-3 leading-relaxed">
                  <input type="checkbox" name={name} value="true" required className="mt-1 h-4 w-4 shrink-0 accent-[#FFD67A]" />
                  <span>{words}</span>
                </label>
              ))}
            </fieldset>
            <p className="leading-relaxed text-[#B9C7E4]">You can take a song back at any time below. We delete it and leave it out of later teaching, but an AI that has already learned from it cannot forget it. There is no payment for giving a song.</p>
            <button type="submit" disabled={busy} className="fg-btn w-full justify-center disabled:opacity-60">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{busy ? "Sending your song" : "Give this song"}
            </button>
          </form>
        )}

        {note && <p role="status" className={`mt-4 rounded-lg px-4 py-3 text-sm ${note.ok ? "bg-emerald-500/15 text-emerald-100" : "bg-rose-500/15 text-rose-100"}`}>{note.text}</p>}

        {mine.length > 0 && (
          <div className="mt-6">
            <h3 className="font-semibold text-white">Songs you gave</h3>
            <ul className="mt-2 divide-y divide-[#33467F]">
              {mine.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate text-white">{s.title}</span><span className="text-[#B9C7E4]">{STATUS[s.status] || s.status}</span></span>
                  <button type="button" onClick={() => void takeBack(s.id)} className="flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-rose-200 hover:bg-white/10"><Trash2 className="h-4 w-4" />Take back</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

type AdminSong = Mine & { singers: string; writer: string; language: string; style: string; lyrics: string; email: string; audioUrl: string; createdAt: string; permission: { at: string; text: string[] } };

/** The owner listens and decides. Nothing is used for teaching until it is approved here. */
export function TeachAiReview() {
  const [songs, setSongs] = useState<AdminSong[] | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/admin/teach", { headers: await getAuthBearerHeader() });
      const body = await readJsonResponse<{ songs?: AdminSong[]; error?: string }>(res);
      if (!res.ok) throw new Error(body.error || "The songs could not be opened.");
      setSongs(body.songs || []);
    })().catch((e: Error) => setError(e.message));
  }, []);

  const decide = async (id: string, status: string) => {
    setError("");
    const res = await fetch(`/api/admin/teach/${id}`, { method: "POST", headers: { "Content-Type": "application/json", ...(await getAuthBearerHeader()) }, body: JSON.stringify({ status, checked: Boolean(checked[id]) }) });
    const body = await readJsonResponse<{ error?: string }>(res);
    if (!res.ok) return setError(body.error || "That did not work. Please try again.");
    setSongs((all) => (all || []).map((s) => (s.id === id ? { ...s, status } : s)));
  };
  const approved = (songs || []).filter((s) => s.status === "approved");
  const download = () => {
    const rows = approved.map((s) => ({ url: s.audioUrl, title: s.title, lyrics: s.lyrics, language: s.language, style: s.style, singers: s.singers, writer: s.writer, permissionAt: s.permission.at }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 1)], { type: "application/json" }));
    a.download = "frostgospel-training-songs.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="space-y-4 text-sm text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2"><Mic2 className="h-4 w-4 text-[#7DD3FC]" />{songs ? `Songs given: ${songs.length}. Approved: ${approved.length}.` : "Opening the songs"}</p>
        {approved.length > 0 && <button type="button" onClick={download} className="rounded-lg border border-white/15 px-3 py-2 hover:bg-white/5">Download the approved list for training</button>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-500/15 px-4 py-3 text-rose-100">{error}</p>}
      {songs?.length === 0 && <p className="rounded-xl border border-white/10 p-6 text-slate-400">No songs yet. Share frostgospel.com with choirs and ask them to press Teach our AI.</p>}
      {songs?.map((s) => (
        <article key={s.id} className="space-y-3 rounded-xl border border-white/10 bg-[#0F131B] p-4">
          <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold text-white">{s.title}</h3><span className="text-slate-400">{STATUS[s.status]}</span></div>
          <p className="text-slate-400">Sung by {s.singers}. Written by {s.writer}. {s.language}{s.style ? `, ${s.style}` : ""}. Given by {s.email} on {new Date(s.permission.at).toLocaleDateString()}.</p>
          <audio controls preload="none" src={s.audioUrl} className="w-full" />
          <details><summary className="cursor-pointer text-[#7DD3FC]">Read the words</summary><pre className="mt-2 whitespace-pre-wrap font-sans text-slate-300">{s.lyrics}</pre></details>
          <label className="flex items-start gap-2.5"><input type="checkbox" checked={Boolean(checked[s.id])} onChange={(e) => setChecked((c) => ({ ...c, [s.id]: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#7DD3FC]" />I listened, and it is the giver's own song or an old hymn, not another artist's recording.</label>
          <div className="flex gap-2">
            <button type="button" disabled={!checked[s.id] || s.status === "approved"} onClick={() => void decide(s.id, "approved")} className="rounded-lg bg-[#7DD3FC] px-4 py-2 font-semibold text-[#0B0E14] disabled:opacity-40">Approve</button>
            <button type="button" disabled={s.status === "declined"} onClick={() => void decide(s.id, "declined")} className="rounded-lg border border-white/15 px-4 py-2 hover:bg-white/5 disabled:opacity-40">Decline</button>
          </div>
        </article>
      ))}
    </section>
  );
}
