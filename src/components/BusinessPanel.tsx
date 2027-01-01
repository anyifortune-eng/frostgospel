import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getAuthBearerHeader } from "../lib/firebase";
import { readJsonResponse } from "../lib/safeJson";

interface Business {
  ngnPerUsd: number;
  plans: Array<{ id: string; name: string; priceNgn: number; arrivesNgn: number; worstCostNgn: number; leftNgn: number; safe: boolean }>;
  people: Array<{ email: string; plan: string; until: string | null; songs: number; seen: string }>;
  total: number;
  problems: Array<{ at: string; text: string }>;
}
const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** For the owner: does each price cover its cost, who uses the app, and what went wrong lately. */
export function BusinessPanel() {
  const [data, setData] = useState<Business | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const res = await fetch("/api/admin/business", { headers: await getAuthBearerHeader() });
        const got = await readJsonResponse<Business & { error?: string }>(res);
        if (!res.ok) throw new Error(got.error || "This page could not be opened.");
        if (!gone) setData(got);
      } catch (err) {
        if (!gone) setProblem(err instanceof Error ? err.message : "This page could not be opened.");
      }
    })();
    return () => {
      gone = true;
    };
  }, []);
  if (problem) return <p role="alert" className="p-4 text-sm text-slate-200">{problem}</p>;
  if (!data) return <p role="status" className="flex items-center gap-2 p-4 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin" /> Opening</p>;
  return (
    <div className="space-y-8 py-2">
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-white">Does each price cover its cost?</h3>
        <p className="max-w-prose text-sm leading-relaxed text-slate-300">
          This is the worst case: the customer uses every song, and a dollar costs {naira(data.ngnPerUsd)}. A plan that could lose money is taken off sale by itself.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.plans.map((p) => (
            <div key={p.id} className="rounded-lg border border-white/[0.1] bg-[#101620] p-4 text-sm">
              <p className="font-semibold text-white">{p.name}: {naira(p.priceNgn)}</p>
              <dl className="mt-2 grid grid-cols-2 gap-y-1 text-slate-300">
                <dt>You receive</dt><dd className="text-right">{naira(p.arrivesNgn)}</dd>
                <dt>Highest cost</dt><dd className="text-right">{naira(p.worstCostNgn)}</dd>
                <dt className="font-medium text-white">Left for you</dt><dd className={`text-right font-medium ${p.safe ? "text-[#7BE3A4]" : "text-[#FF9AA5]"}`}>{naira(p.leftNgn)}</dd>
              </dl>
              {!p.safe && <p className="mt-2 text-xs text-[#FF9AA5]">Not for sale: it could lose money.</p>}
            </div>
          ))}
        </div>
        <p className="max-w-prose text-xs leading-relaxed text-slate-400">Not included: the monthly cost of paid hosting, refunds and tax.</p>
      </section>
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-white">People ({data.total})</h3>
        <ul className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.1]">
          {data.people.map((p, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
              <span className="min-w-0 break-all text-white">{p.email || "No email"}</span>
              <span className="text-slate-300">
                {p.plan === "free" ? "Free" : `${p.plan === "max" ? "Max" : "Pro"} until ${day(p.until)}`}, {p.songs} songs, last change {day(p.seen)}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-white">Problems since the server last started</h3>
        {data.problems.length ? (
          <ul className="space-y-1.5 text-xs text-slate-300">
            {data.problems.map((p, i) => (
              <li key={i}><span className="text-slate-400">{new Date(p.at).toLocaleString("en-GB")}</span> {p.text}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-300">None.</p>
        )}
      </section>
    </div>
  );
}
