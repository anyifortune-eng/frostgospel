import { Loader2, Mic2, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { getAuthBearerHeader } from "../lib/firebase";
import { readJsonResponse } from "../lib/safeJson";
import { SingNow } from "./SingNow";
import { TeachRewardsReview } from "./TeachRewardsReview";

const MAX_MB = 28;
const STATUS: Record<string, string> = { waiting: "Waiting for us to listen", approved: "Approved for teaching", declined: "Not used" };
const PERMISSIONS_FILE: Array<[string, string]> = [
  ["own", "This is our own song, or a traditional hymn that nobody owns any more. It is not a copy of another artist's recording."],
  ["everyone", "Everyone who sang, played or wrote it agrees, and a parent or guardian agrees for anyone under 18."],
  ["train", "FrostGospel may keep this recording and use it to teach its music AI, which people will use to make new songs, including on paid plans."],
];
const PERMISSIONS_SUNG: Array<[string, string]> = [
  ["own", "I sang this myself. It is my own song, an old hymn that nobody owns any more, or words I made up as I sang. It is not a copy of another artist's recording."],
  ["everyone", "Everyone who sang with me agrees, and a parent or guardian agrees for anyone under 18."],
  PERMISSIONS_FILE[2],
];
const box = "mt-1.5 w-full rounded-lg border border-[#33467F] bg-[#0F1D45] px-3 py-2.5 text-[15px] text-white placeholder:text-[#8FA0C8] focus:border-[#FFD67A] focus:outline-none";
type Claim = { id: string; status: string; amount: number; goalDays: number; hasPhone: boolean };
type Progress = { rewardsOn: boolean; goalDays: number; amount: number; minSeconds: number; streak: number; todayDone: boolean; claims: Claim[] };
type Mine = { id: string; title: string; status: string; source?: string; counted?: boolean };

/** The daily singing streak, and any reward that is waiting. */
function ProgressCard({ progress, onChanged }: { progress: Progress; onChanged: () => void }) {
  const { goalDays, streak, todayDone, rewardsOn, amount } = progress;
  return (
    <div className="mt-5 rounded-xl border border-[#33467F] bg-[#0F1D45] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-white">Sing today</p>
        <p className="text-sm text-[#B9C7E4]">Day {Math.min(streak, goalDays)} of {goalDays}</p>
      </div>
      <div className="mt-3 flex gap-2" role="img" aria-label={`${Math.min(streak, goalDays)} of ${goalDays} days in a row`}>
        {Array.from({ length: goalDays }, (_, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded-full ${i < streak ? "bg-[#FFD67A]" : "bg-white/10"}`} />
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-[#C9D5EC]">
        {todayDone ? "Today is counted. Come back tomorrow to keep your days going." : `Sing for at least ${progress.minSeconds} seconds in the app today, using Sing now, and it counts.`}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-[#B9C7E4]">
        {rewardsOn
          ? `Sing ${goalDays} days in a row and you can earn ₦${amount} airtime. We listen to your recordings first, and only then pay. Rewards are for people aged 18 or over.`
          : "We are not giving rewards yet, but your singing days are being counted."}
      </p>
      {progress.claims.map((c) => <ClaimRow key={c.id} claim={c} onChanged={onChanged} />)}
    </div>
  );
}

function ClaimRow({ claim, onChanged }: { claim: Claim; onChanged: () => void }) {
  const [phone, setPhone] = useState("");
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sendNumber = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/teach/claim/${claim.id}/phone`, { method: "POST", headers: { "Content-Type": "application/json", ...(await getAuthBearerHeader()) }, body: JSON.stringify({ phone, adult }) });
      const body = await readJsonResponse<{ error?: string }>(res);
      if (!res.ok) throw new Error(body.error || "Your number could not be saved. Please try again.");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your number could not be saved. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 rounded-lg bg-[#FFD67A]/10 p-3 text-sm text-[#FFE9B8]">
      <p className="font-semibold">Reward: ₦{claim.amount} airtime</p>
      {claim.status === "earned" && <p className="mt-1">You sang {claim.goalDays} days in a row. We are listening to your recordings now. We will ask for your phone number after we approve it.</p>}
      {claim.status === "approved" && !claim.hasPhone && (
        <form onSubmit={sendNumber} className="mt-2 space-y-2">
          <p>Approved. Thank you for singing. Please type the phone number for your airtime.</p>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="08031234567" aria-label="Phone number for airtime" className={box} />
          <label className="flex items-start gap-2.5"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#FFD67A]" />I am 18 years old or older.</label>
          <button type="submit" disabled={busy || !phone || !adult} className="fg-btn justify-center disabled:opacity-60">{busy ? "Saving" : "Send my number"}</button>
          {error && <p role="alert" className="text-rose-200">{error}</p>}
        </form>
      )}
      {claim.status === "approved" && claim.hasPhone && <p className="mt-1">Approved. We have your number and will send the airtime soon.</p>}
      {claim.status === "paid" && <p className="mt-1">The airtime has been sent. Thank you for singing.</p>}
      {claim.status === "declined" && <p className="mt-1">We could not approve this reward. You can keep singing and try again.</p>}
    </div>
  );
}

export function TeachAiModal({ signedIn, name = "", onSignIn, onClose }: { signedIn: boolean; name?: string; onSignIn: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [mode, setMode] = useState<"sing" | "file">("sing");
  const [recorded, setRecorded] = useState<File | null>(null);

  const loadMine = async () => {
    const res = await fetch("/api/teach/mine", { headers: await getAuthBearerHeader() });
    if (res.ok) {
      const body = await readJsonResponse<{ songs: Mine[]; progress?: Progress }>(res);
      setMine(body.songs || []);
      if (body.progress) setProgress(body.progress);
    }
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
    const file = mode === "sing" ? recorded : (data.get("audio") as File | null);
    if (!file?.size) return setNote({ ok: false, text: mode === "sing" ? "Please sing first, then press Give this song." : "Please choose your song file." });
    if (file.size > MAX_MB * 1024 * 1024) return setNote({ ok: false, text: `That file is over ${MAX_MB} MB. Save it as MP3 or M4A and try again.` });
    data.set("audio", file);
    data.set("source", mode === "sing" ? "recorded" : "upload");
    // One tick covers the three statements shown beside it. The server still records each of them.
    if (data.get("agree") === "true") for (const [key] of PERMISSIONS_FILE) data.set(key, "true");
    data.delete("agree");
    if (!String(data.get("title") || "").trim()) {
      const day = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      data.set("title", mode === "sing" ? `Singing on ${day}` : file.name.replace(/\.[^.]+$/, "").slice(0, 100));
    }
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/teach", { method: "POST", headers: await getAuthBearerHeader(), body: data });
      const body = await readJsonResponse<{ error?: string; title?: string; note?: string; counted?: boolean; progress?: Progress }>(res);
      if (!res.ok) throw new Error(body.error || "Your song could not be sent. Please try again.");
      const counted = body.counted && body.progress ? ` Today is counted: day ${Math.min(body.progress.streak, body.progress.goalDays)} of ${body.progress.goalDays}.` : "";
      setNote({ ok: true, text: `Thank you. We have "${body.title}" and will listen to it before it is used.${counted}${body.note ? ` ${body.note}` : ""}` });
      if (body.progress) setProgress(body.progress);
      setRecorded(null);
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
    if (res.ok) {
      setMine((m) => m.filter((s) => s.id !== id));
      void loadMine().catch(() => {});
    } else setNote({ ok: false, text: "That song could not be removed. Please try again." });
  };

  const tab = (name: "sing" | "file", label: string) => (
    <button type="button" role="tab" aria-selected={mode === name} onClick={() => { setMode(name); setNote(null); }} className={`flex-1 rounded-lg px-3 py-2.5 text-[15px] font-semibold ${mode === name ? "bg-[#FFD67A] text-[#0B1636]" : "text-[#C9D5EC] hover:bg-white/10"}`}>
      {label}
    </button>
  );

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
          Sing for us, or give a song your church or group sang, and help FrostGospel learn how our gospel really sounds. You still own your song, and we listen to every one before it is used.
        </p>

        {!signedIn ? (
          <div className="mt-6">
            <p className="text-[15px]">Sign in first, so you can take your song back if you change your mind.</p>
            <button type="button" onClick={onSignIn} className="fg-btn mt-4">Sign in</button>
          </div>
        ) : (
          <>
            {progress && <ProgressCard progress={progress} onChanged={() => void loadMine().catch(() => {})} />}
            <div role="tablist" className="mt-5 flex gap-2 rounded-xl bg-[#0F1D45] p-1.5">
              {tab("sing", "Sing now")}
              {tab("file", "Give a song file")}
            </div>
            <form key={formKey} onSubmit={send} className="mt-4 space-y-4 text-sm">
              {mode === "sing" ? (
                <SingNow minSeconds={progress?.minSeconds ?? 30} onRecorded={(file) => setRecorded(file)} />
              ) : (
                <label className="block">Song file (MP3, M4A or WAV, up to {MAX_MB} MB)
                  <input name="audio" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg" className={`${box} file:mr-3 file:rounded-md file:border-0 file:bg-[#FFD67A] file:px-3 file:py-1.5 file:font-semibold file:text-[#0B1636]`} />
                </label>
              )}
              <label className="block">{mode === "sing" ? "Your name, or your group's name" : "Who sang it"}<input name="singers" required maxLength={160} defaultValue={mode === "sing" ? name : ""} key={mode} placeholder="Grace Youth Choir" className={box} /></label>
              <label className="flex items-start gap-3 rounded-lg border border-[#33467F] p-4 leading-relaxed">
                <input type="checkbox" name="agree" value="true" required key={mode} className="mt-1 h-5 w-5 shrink-0 accent-[#FFD67A]" />
                <span>
                  <span className="font-semibold text-white">I agree to all three:</span>
                  <span className="mt-2 block space-y-2">
                    {(mode === "sing" ? PERMISSIONS_SUNG : PERMISSIONS_FILE).map(([key, words]) => <span key={key} className="block">{words}</span>)}
                  </span>
                </span>
              </label>
              <details className="rounded-lg border border-[#33467F] px-4 py-3">
                <summary className="cursor-pointer text-[#C9D5EC]">Add a title, language or words (you can skip this)</summary>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="block">Song title<input name="title" maxLength={100} className={box} /></label>
                  <label className="block">Language
                    <select name="language" defaultValue="" className={box}>
                      <option value="">Not sure</option>
                      {["English", "Pidgin", "Yoruba", "Igbo", "Hausa", "Other"].map((l) => <option key={l}>{l}</option>)}
                    </select>
                  </label>
                  <label className="block">Style<input name="style" maxLength={160} placeholder="Joyful highlife praise" className={box} /></label>
                  {mode === "file" && <label className="block">Who wrote it<input name="writer" maxLength={160} placeholder="Traditional, for an old hymn" className={box} /></label>}
                </div>
                <label className="mt-4 block">The words
                  <textarea name="lyrics" maxLength={6000} rows={4} className={box} />
                </label>
              </details>
              <p className="leading-relaxed text-[#B9C7E4]">You can take a song back at any time below. We delete it and leave it out of later teaching, but an AI that has already learned from it cannot forget it. The song itself is not paid for. {progress?.rewardsOn ? `Singing ${progress.goalDays} days in a row can earn a small airtime reward, only after we listen and approve.` : ""}</p>
              <button type="submit" disabled={busy || (mode === "sing" && !recorded)} className="fg-btn w-full justify-center disabled:opacity-60">
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{busy ? "Sending your song" : "Give this song"}
              </button>
            </form>
          </>
        )}

        {note && <p role="status" className={`mt-4 rounded-lg px-4 py-3 text-sm ${note.ok ? "bg-emerald-500/15 text-emerald-100" : "bg-rose-500/15 text-rose-100"}`}>{note.text}</p>}

        {mine.length > 0 && (
          <div className="mt-6">
            <h3 className="font-semibold text-white">Songs you gave</h3>
            <ul className="mt-2 divide-y divide-[#33467F]">
              {mine.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate text-white">{s.title}</span><span className="text-[#B9C7E4]">{STATUS[s.status] || s.status}{s.counted ? " · counted for a singing day" : ""}</span></span>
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
      <TeachRewardsReview />
      <h3 className="pt-2 text-base font-semibold text-white">Songs given</h3>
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
