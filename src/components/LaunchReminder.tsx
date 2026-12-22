import { Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { daysLeftText, LAUNCH_LABEL, lagosDay, PRO_BENEFITS, shouldShowDailyReminder } from "../lib/launch";

const KEY = "fg_launch_reminder_day";

/** A once-a-day card: paid plans arrive on the launch date, and what they include. */
export function LaunchReminder({
  paymentsOpen,
  daysLeft,
  onSeeDetails,
  ready,
}: {
  paymentsOpen: boolean;
  daysLeft?: number;
  onSeeDetails: () => void;
  /** Only show once the person has made something, so it never blocks a first visit. */
  ready?: boolean;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let last: string | null = null;
    try {
      last = localStorage.getItem(KEY);
    } catch {
      /* private mode: show it, it just won't be remembered */
    }
    if (ready !== false && shouldShowDailyReminder(last, new Date(), paymentsOpen)) {
      const t = window.setTimeout(() => setVisible(true), 2500);
      return () => window.clearTimeout(t);
    }
  }, [paymentsOpen, ready]);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(KEY, lagosDay());
    } catch {
      /* ignore */
    }
  };

  if (!visible) return null;
  return (
    <aside
      role="status"
      className="fixed z-40 bottom-36 right-4 left-4 sm:bottom-4 sm:left-auto sm:w-80 rounded-xl bg-[#0F131B] border border-[#7DD3FC]/30 shadow-2xl p-4"
    >
      <button type="button" onClick={dismiss} aria-label="Dismiss reminder" className="absolute top-2 right-2 p-1.5 text-slate-500 hover:text-white">
        <X className="w-3.5 h-3.5" />
      </button>
      <p className="text-xs font-semibold text-white flex items-center gap-1.5 pr-6">
        <Sparkles className="w-3.5 h-3.5 text-[#7DD3FC]" /> Pro plans open {LAUNCH_LABEL}
      </p>
      <p className="text-[11px] text-[#BAE6FD] mt-0.5">{daysLeftText(daysLeft)}. Free until then.</p>
      <ul className="mt-2 space-y-1 text-[11px] text-slate-300">
        {PRO_BENEFITS.slice(0, 3).map((b) => (
          <li key={b}>• {b}</li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          dismiss();
          onSeeDetails();
        }}
        className="mt-3 text-[11px] font-medium text-[#7DD3FC] hover:text-[#BAE6FD]"
      >
        See everything coming
      </button>
    </aside>
  );
}
