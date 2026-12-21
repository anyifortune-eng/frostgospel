import { Check, CreditCard, ExternalLink, Loader2, ShieldCheck, Ticket, X } from "lucide-react";
import { useState } from "react";
import { readJsonResponse } from "../lib/safeJson";
import { clearPendingPayment, rememberPendingPayment } from "../lib/pendingPayment";
import type { BillingStatus } from "../types";

interface BillingModalProps {
  billing: BillingStatus;
  defaultEmail?: string;
  allowPromoCodes?: boolean;
  onClose: () => void;
  onBillingChange: (billing: BillingStatus) => void;
  onActivatePro: () => Promise<string>;
  onCancelPro: () => Promise<string>;
  onRedeemCode: (code: string) => Promise<string>;
}

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        currency: string;
        ref: string;
        channels?: string[];
        callback: (response: { reference: string }) => void;
        onClose: () => void;
      }) => { openIframe: () => void };
    };
  }
}

function loadPaystackScript(): Promise<boolean> {
  if (window.PaystackPop) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://js.paystack.co/v1/inline.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.PaystackPop)), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v1/inline.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.PaystackPop));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function isSafePaystackUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return u.protocol === "https:" && (u.hostname === "checkout.paystack.com" || u.hostname.endsWith(".paystack.com"));
  } catch {
    return false;
  }
}

function formatResetCountdown(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return "Refreshing soon";
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m`;
}

export function BillingModal({
  billing,
  defaultEmail = "",
  allowPromoCodes = true,
  onClose,
  onBillingChange,
  onActivatePro,
  onCancelPro,
  onRedeemCode,
}: BillingModalProps) {
  const [promoCode, setPromoCode] = useState("");
  const [payerEmail, setPayerEmail] = useState(defaultEmail);
  const [pendingTx, setPendingTx] = useState<{ reference: string; authorizationUrl: string } | null>(null);
  const [pendingOther, setPendingOther] = useState<{
    provider: "flutterwave" | "monnify" | "opay";
    reference: string;
    checkoutUrl: string;
  } | null>(null);
  const providers = billing.providers ?? (billing.paystackEnabled ? ["paystack" as const] : []);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const isPro = billing.plan === "pro_weekly";
  const maxForBar = isPro ? billing.weeklyLimit : billing.dailyFreeLimit;
  const pct = billing.isUnlimited
    ? 100
    : Math.min(100, Math.round((billing.creditsRemaining / Math.max(1, maxForBar)) * 100));

  const verifyPaystackReference = async (reference: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/billing/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference }),
      });
      const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Payment verification failed.");
      if (data.billing) onBillingChange(data.billing);
      setPendingTx(null);
      setFeedback({ type: "ok", text: data.message || "Payment verified. Pro Weekly Pass active." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not verify payment.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePaystackCheckout = async () => {
    const cleanEmail = payerEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFeedback({ type: "err", text: "Enter a valid email address for your Paystack receipt." });
      return;
    }

    setBusy(true);
    setFeedback(null);
    setPendingTx(null);
    try {
      const res = await fetch("/api/billing/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await readJsonResponse<{
        error?: string;
        authorizationUrl?: string;
        reference?: string;
        publicKey?: string;
        amountKobo?: number;
      }>(res);
      if (!res.ok) throw new Error(data.error || "Could not start Paystack checkout.");

      const safeUrl = isSafePaystackUrl(data.authorizationUrl || "") ? String(data.authorizationUrl) : "";
      const txRef = String(data.reference || "");

      // Open Paystack inline checkout inside the studio if public key is available
      if (data.publicKey && txRef) {
        const loaded = await loadPaystackScript();
        if (loaded && window.PaystackPop) {
          setBusy(false);
          const handler = window.PaystackPop.setup({
            key: String(data.publicKey),
            email: cleanEmail,
            amount: Number(data.amountKobo),
            currency: "NGN",
            ref: txRef,
            channels: ["card", "bank", "ussd", "bank_transfer"],
            callback: (response) => {
              void verifyPaystackReference(response.reference || txRef);
            },
            onClose: () => {
              if (safeUrl) {
                setPendingTx({ reference: txRef, authorizationUrl: safeUrl });
              }
            },
          });
          handler.openIframe();
          return;
        }
      }

      if (safeUrl && txRef) {
        setPendingTx({ reference: txRef, authorizationUrl: safeUrl });
        setFeedback({
          type: "ok",
          text: "Checkout link ready. Complete payment on Paystack, then click Verify payment.",
        });
      } else {
        throw new Error("Paystack did not return a valid checkout URL.");
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not start checkout.",
      });
    } finally {
      setBusy(false);
    }
  };

  const confirmOtherPayment = async (provider: "flutterwave" | "monnify" | "opay", reference: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/billing/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, reference }),
      });
      const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Payment not confirmed yet.");
      if (data.billing) onBillingChange(data.billing);
      setPendingOther(null);
      clearPendingPayment();
      setFeedback({ type: "ok", text: data.message || "Payment confirmed. Pro Weekly Pass active." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not check the payment.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOtherCheckout = async (provider: "flutterwave" | "monnify" | "opay") => {
    const cleanEmail = payerEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFeedback({ type: "err", text: "Enter a valid email address for your payment receipt." });
      return;
    }
    // Open the tab straight away (phones block tabs opened after a delay).
    const tab = window.open("", "_blank");
    setBusy(true);
    setFeedback(null);
    setPendingOther(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, email: cleanEmail }),
      });
      const data = await readJsonResponse<{ error?: string; checkoutUrl?: string; reference?: string }>(res);
      if (!res.ok || !data.checkoutUrl || !data.reference) {
        throw new Error(data.error || "Could not start checkout.");
      }
      rememberPendingPayment(provider, data.reference);
      setPendingOther({ provider, reference: data.reference, checkoutUrl: data.checkoutUrl });
      if (tab && !tab.closed) {
        tab.location.href = data.checkoutUrl;
        setFeedback({
          type: "ok",
          text: "Checkout opened in a new tab. After paying, come back here and tap \"I've paid\".",
        });
      } else {
        setFeedback({ type: "ok", text: "Checkout is ready. Tap \"Open checkout\" to pay." });
      }
    } catch (err) {
      if (tab && !tab.closed) tab.close();
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "Could not start checkout." });
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await onActivatePro();
      setFeedback({ type: "ok", text: msg });
    } catch (err) {
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "Could not activate." });
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await onCancelPro();
      setFeedback({ type: "ok", text: msg });
    } catch (err) {
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "Could not cancel." });
    } finally {
      setBusy(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await onRedeemCode(promoCode.trim());
      setFeedback({ type: "ok", text: msg });
      setPromoCode("");
    } catch (err) {
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "Invalid code." });
    } finally {
      setBusy(false);
    }
  };

  const formattedPrice = `₦${billing.priceNgnWeekly.toLocaleString()}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="FrostGospel plans and credits"
    >
      <div className="w-full max-w-2xl rounded-xl bg-[#0F131B] border border-white/[0.1] overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-semibold text-white">
              Plans & song credits
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {billing.dailyFreeLimit} free song generations refreshed every day. Upgrade anytime for{" "}
              {formattedPrice} per week.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close billing modal"
            className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {/* Active Credits Meter */}
          <div className="p-4 rounded-lg bg-[#0A0D12] border border-white/[0.08] space-y-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <div className="text-xs text-slate-400 flex items-center gap-1.5">
                {billing.isUnlimited && (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" />
                )}
                <span>
                  Current plan:{" "}
                  <span className="font-medium text-white">
                    {billing.isUnlimited
                      ? "Admin · Unlimited"
                      : isPro
                      ? "Pro Weekly Pass"
                      : "Free Daily"}
                  </span>
                </span>
              </div>
              <div className="text-sm font-mono tabular-nums text-[#7DD3FC]">
                {billing.isUnlimited
                  ? "Unlimited"
                  : `${billing.creditsRemaining} credits left`}
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-[#7DD3FC] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
              <span>{billing.totalGenerated} songs created</span>
              {billing.isUnlimited ? (
                <span>No daily limits applied</span>
              ) : isPro && billing.renewsAt ? (
                <span>
                  Pass ends{" "}
                  {new Date(billing.renewsAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              ) : (
                <span>Refreshes in {formatResetCountdown(billing.nextDailyResetAt)}</span>
              )}
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-lg text-xs border ${
                feedback.type === "ok"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-200"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Tier Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Free Plan */}
            <div className="p-5 rounded-lg bg-[#12161F] border border-white/[0.08] flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-slate-400">Refreshes every midnight UTC</p>
                  <h3 className="text-base font-display font-semibold text-white mt-0.5">
                    Free Daily
                  </h3>
                  <div className="mt-2 flex items-baseline gap-1 font-mono tabular-nums">
                    <span className="text-2xl font-semibold text-white">₦0</span>
                    <span className="text-xs text-slate-500">/ forever</span>
                  </div>
                </div>
                <ul className="space-y-2 text-xs text-slate-300">
                  {[
                    `${billing.dailyFreeLimit} song generations refreshed daily`,
                    "Up to 4:00 song length (minutes & seconds)",
                    "Access to FrostSynth & Lyria models",
                    "Unlimited AI lyrics & metatag writing",
                    "Full Explore blueprints & workspaces",
                    "Direct device MP3 & WAV downloads",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {isPro ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={busy}
                  className="w-full py-2 px-3 rounded-md border border-white/[0.1] text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.05] transition-colors disabled:opacity-50"
                >
                  Switch back to Free Daily
                </button>
              ) : (
                <div className="w-full py-2 px-3 rounded-md bg-white/[0.04] text-center text-xs font-medium text-slate-400">
                  {billing.isUnlimited ? "Default tier for users" : "Active plan"}
                </div>
              )}
            </div>

            {/* Pro Weekly Plan */}
            <div className="p-5 rounded-lg bg-[#131C28] border border-[#7DD3FC]/40 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-[#7DD3FC]">Flagship studio access</p>
                  <h3 className="text-base font-display font-semibold text-white mt-0.5">
                    Pro Weekly Pass
                  </h3>
                  <div className="mt-2 flex items-baseline gap-1 font-mono tabular-nums">
                    <span className="text-2xl font-semibold text-white">{formattedPrice}</span>
                    <span className="text-xs text-slate-400">/ week</span>
                  </div>
                </div>
                <ul className="space-y-2 text-xs text-slate-200">
                  {[
                    `${billing.weeklyLimit} songs refreshed every week`,
                    "Long-form songs up to 10:00 max (min:sec)",
                    "Flagship Lyria 4 vocals & lossless WAV",
                    "Fast Free AI Synth included anytime",
                    "Extend, Replace Section & Stem edits",
                    "Direct device downloads & custom covers",
                    "Pay via Card · Transfer · USSD · OPay",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#7DD3FC] mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {providers.length > 0 ? (
                <div className="space-y-2.5">
                  <input
                    type="email"
                    value={payerEmail}
                    onChange={(e) => setPayerEmail(e.target.value)}
                    placeholder="Email for receipt"
                    className="w-full rounded-md bg-[#0A0D12] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                  />
                  {billing.paystackEnabled && (
                  <button
                    type="button"
                    onClick={handlePaystackCheckout}
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-md bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    Pay {formattedPrice} with Paystack
                  </button>
                  )}
                  {providers.includes("opay") && (
                    <button
                      type="button"
                      onClick={() => handleOtherCheckout("opay")}
                      disabled={busy}
                      className="w-full py-2.5 px-4 rounded-md bg-[#1DCF9F] hover:bg-[#4BE0B6] text-[#0A0D12] text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
                      Pay {formattedPrice} with OPay (wallet, bank transfer, USSD)
                    </button>
                  )}
                  {providers.includes("flutterwave") && (
                    <button
                      type="button"
                      onClick={() => handleOtherCheckout("flutterwave")}
                      disabled={busy}
                      className="w-full py-2.5 px-4 rounded-md bg-[#F5A623] hover:bg-[#FFC15E] text-[#0A0D12] text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
                      Pay {formattedPrice} with Flutterwave
                    </button>
                  )}
                  {providers.includes("monnify") && (
                    <button
                      type="button"
                      onClick={() => handleOtherCheckout("monnify")}
                      disabled={busy}
                      className="w-full py-2.5 px-4 rounded-md bg-[#2E6BFF] hover:bg-[#5A8BFF] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
                      Pay {formattedPrice} with Monnify
                    </button>
                  )}
                  {pendingOther && (
                    <div className="pt-1 flex flex-col gap-2">
                      <a
                        href={pendingOther.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 px-3 rounded-md border border-[#7DD3FC]/40 text-xs font-medium text-[#7DD3FC] hover:bg-[#7DD3FC]/10 flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open checkout
                      </a>
                      <button
                        type="button"
                        onClick={() => confirmOtherPayment(pendingOther.provider, pendingOther.reference)}
                        disabled={busy}
                        className="w-full py-1.5 px-3 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors"
                      >
                        I&apos;ve paid — check payment
                      </button>
                    </div>
                  )}
                  {pendingTx && (
                    <div className="pt-1 flex flex-col gap-2">
                      <a
                        href={pendingTx.authorizationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 px-3 rounded-md border border-[#7DD3FC]/40 text-xs font-medium text-[#7DD3FC] hover:bg-[#7DD3FC]/10 flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Paystack Checkout
                      </a>
                      <button
                        type="button"
                        onClick={() => verifyPaystackReference(pendingTx.reference)}
                        disabled={busy}
                        className="w-full py-1.5 px-3 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors"
                      >
                        I&apos;ve paid — verify payment
                      </button>
                    </div>
                  )}
                </div>
              ) : billing.isUnlimited ? (
                <button
                  type="button"
                  onClick={handleActivate}
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-md bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Turn on Pro for my account (owner test)
                </button>
              ) : (
                <div className="w-full py-2.5 px-4 rounded-md bg-white/[0.04] text-center text-xs font-medium text-slate-400">
                  Payments are coming soon. Have a promo code? Enter it below.
                </div>
              )}
            </div>
          </div>

          {/* Transparent Payment Notice */}
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {providers.length > 0
              ? "You pay on the provider's own secure page (card, bank transfer or USSD). FrostGospel checks the payment with the provider before unlocking Pro, and never sees your card details. The pass lasts 7 days and is never charged again automatically."
              : billing.isUnlimited
              ? "No payment option is switched on yet. Add the keys for Paystack, Flutterwave or Monnify in your hosting settings to start accepting payments."
              : "Online payments are not switched on yet."}
          </p>

          {/* Promo / Voucher Redemption */}
          {allowPromoCodes && (
            <form
              onSubmit={handleRedeem}
              className="pt-4 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center gap-2"
            >
              <div className="relative flex-1">
                <Ticket className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Have a promo code? Enter it here"
                  className="w-full rounded-md bg-[#0A0D12] border border-white/[0.08] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/50 focus:outline-none uppercase"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !promoCode.trim()}
                className="px-4 py-2 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Apply code
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
