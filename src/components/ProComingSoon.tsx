import { Check, Sparkles, X } from "lucide-react";
import { COMING_WITH_PRO, daysLeftText, LAUNCH_LABEL, PRO_BENEFITS } from "../lib/launch";
import type { BillingStatus } from "../types";

/** Shown instead of the payment screen until paid plans open. */
export function ProComingSoon({ billing, onClose }: { billing: BillingStatus; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="FrostGospel Pro plans open February 2"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0F131B] border border-white/[0.1] overflow-hidden shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-semibold text-white">FrostGospel is free for now</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Paid Pro plans open on <b className="text-[#BAE6FD]">{LAUNCH_LABEL}</b>
              {billing.daysUntilPayments !== undefined && ` · ${daysLeftText(billing.daysUntilPayments)}`}.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-5">
          <div className="rounded-lg bg-[#101620] border border-white/[0.08] p-3 text-xs text-slate-300">
            Right now you have <b className="text-white">{billing.isUnlimited ? "unlimited" : billing.creditsRemaining}</b>{" "}
            {billing.isUnlimited ? "" : `of ${billing.dailyFreeLimit} `}song generations today. They refresh every day. Nothing to pay.
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white flex items-center gap-1.5 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-[#7DD3FC]" /> What Pro will include
            </h3>
            <ul className="space-y-2 text-xs text-slate-200">
              {PRO_BENEFITS.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#7DD3FC] mt-0.5 shrink-0" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white mb-2">Also coming</h3>
            <ul className="space-y-1.5 text-xs text-slate-400">
              {COMING_WITH_PRO.map((b) => (
                <li key={b}>• {b}</li>
              ))}
            </ul>
          </div>
          <p className="text-[11px] text-slate-500">
            Price at launch: ₦{billing.priceNgnWeekly.toLocaleString()} per week. Keep creating, sharing and mastering for free until then.
          </p>
          <button type="button" onClick={onClose} className="w-full py-2 rounded-md bg-[#E6ECF5] text-[#0A0D12] hover:bg-[#7DD3FC] text-xs font-semibold">
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
