import { useEffect, useState } from "react";
import { getAuthBearerHeader } from "../lib/firebase";
import { readJsonResponse } from "../lib/safeJson";

type Config = { rewardsOn: boolean; goalDays: number; amount: number };
type DeskClaim = {
  id: string;
  email: string;
  status: "earned" | "approved" | "paid" | "declined";
  amount: number;
  goalDays: number;
  days: string[];
  phone: string;
  createdAt: string;
  sameNumberOnOtherAccounts: number;
  songs: Array<{ id: string; title: string; audioUrl: string; seconds: number; day: string }>;
};
const LABEL: Record<DeskClaim["status"], string> = { earned: "Waiting for you to listen", approved: "Approved, airtime to send", paid: "Airtime sent", declined: "Declined" };

async function api<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(path, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(await getAuthBearerHeader()) }, body: body ? JSON.stringify(body) : undefined });
  const data = await readJsonResponse<T & { error?: string }>(res);
  if (!res.ok) throw new Error(data.error || "That did not work. Please try again.");
  return data;
}

/** The owner's reward desk: rewards stay off until switched on here, and nothing is paid until the owner has listened and approved. */
export function TeachRewardsReview() {
  const [config, setConfig] = useState<Config | null>(null);
  const [claims, setClaims] = useState<DeskClaim[]>([]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const load = () =>
    api<{ config: Config; claims: DeskClaim[] }>("/api/admin/teach/rewards")
      .then((d) => {
        setConfig(d.config);
        setClaims(d.claims);
      })
      .catch((e: Error) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  const saveConfig = async () => {
    if (!config) return;
    setError("");
    setSaved(false);
    try {
      setConfig(await api<Config>("/api/admin/teach/rewards/config", config));
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    }
  };
  const decide = async (id: string, status: string) => {
    setError("");
    try {
      await api(`/api/admin/teach/rewards/${id}`, { status, checked: Boolean(checked[id]) });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    }
  };

  const field = "mt-1 w-24 rounded-lg border border-white/15 bg-[#0F131B] px-3 py-2 text-white";
  return (
    <div className="space-y-4 rounded-xl border border-white/10 bg-[#0F131B] p-4">
      <h3 className="text-base font-semibold text-white">Singing rewards</h3>
      <p className="text-slate-400">People who sing in the app days in a row earn a claim. You listen to their recordings, approve, and only then do they send their phone number. You buy the airtime yourself and press "Mark airtime sent".</p>
      {config && (
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2"><input type="checkbox" checked={config.rewardsOn} onChange={(e) => setConfig({ ...config, rewardsOn: e.target.checked })} className="h-4 w-4 accent-[#7DD3FC]" />Rewards are on</label>
          <label>Days in a row<input type="number" min={2} max={14} value={config.goalDays} onChange={(e) => setConfig({ ...config, goalDays: Number(e.target.value) })} className={field} /></label>
          <label>Airtime (naira)<input type="number" min={10} max={5000} value={config.amount} onChange={(e) => setConfig({ ...config, amount: Number(e.target.value) })} className={field} /></label>
          <button type="button" onClick={() => void saveConfig()} className="rounded-lg bg-[#7DD3FC] px-4 py-2 font-semibold text-[#0B0E14]">Save</button>
          {saved && <span role="status" className="text-emerald-300">Saved</span>}
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-rose-500/15 px-4 py-3 text-rose-100">{error}</p>}
      {claims.length === 0 && <p className="text-slate-400">No reward claims yet.</p>}
      {claims.map((c) => (
        <article key={c.id} className="space-y-3 rounded-xl border border-white/10 p-4">
          <div className="flex flex-wrap justify-between gap-2"><p className="font-semibold text-white">{c.email}: ₦{c.amount} for {c.goalDays} days</p><span className="text-slate-400">{LABEL[c.status]}</span></div>
          <p className="text-slate-400">Days: {c.days.join(", ")}</p>
          {c.songs.map((s) => (
            <div key={s.id}><p className="text-slate-300">{s.day}: {s.title}{s.seconds ? ` (${s.seconds} seconds)` : ""}</p><audio controls preload="none" src={s.audioUrl} className="mt-1 w-full" /></div>
          ))}
          {c.songs.length < c.goalDays && <p className="text-amber-200">Some recordings were taken back by the singer, so you cannot hear every day.</p>}
          {c.phone && <p className="text-white">Phone: {c.phone}</p>}
          {c.sameNumberOnOtherAccounts > 0 && <p role="alert" className="rounded-lg bg-amber-500/15 px-3 py-2 text-amber-100">The same number was sent by {c.sameNumberOnOtherAccounts} other account{c.sameNumberOnOtherAccounts > 1 ? "s" : ""}. Be careful: one person may be using many accounts.</p>}
          {c.status === "earned" && (
            <>
              <label className="flex items-start gap-2.5"><input type="checkbox" checked={Boolean(checked[c.id])} onChange={(e) => setChecked((x) => ({ ...x, [c.id]: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#7DD3FC]" />I listened to every recording. It is real singing by one person, not a copy of someone else's song.</label>
              <div className="flex gap-2">
                <button type="button" disabled={!checked[c.id]} onClick={() => void decide(c.id, "approved")} className="rounded-lg bg-[#7DD3FC] px-4 py-2 font-semibold text-[#0B0E14] disabled:opacity-40">Approve</button>
                <button type="button" onClick={() => void decide(c.id, "declined")} className="rounded-lg border border-white/15 px-4 py-2 hover:bg-white/5">Decline</button>
              </div>
            </>
          )}
          {c.status === "approved" && (
            <div className="flex gap-2">
              <button type="button" disabled={!c.phone} onClick={() => void decide(c.id, "paid")} className="rounded-lg bg-[#7DD3FC] px-4 py-2 font-semibold text-[#0B0E14] disabled:opacity-40">Mark airtime sent</button>
              <button type="button" onClick={() => void decide(c.id, "declined")} className="rounded-lg border border-white/15 px-4 py-2 hover:bg-white/5">Decline</button>
              {!c.phone && <span className="self-center text-slate-400">Waiting for the person's phone number.</span>}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
