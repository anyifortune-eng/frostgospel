import { Check, CreditCard, ExternalLink, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { readJsonResponse } from "../lib/safeJson";
import { clearPendingPayment, rememberPendingPayment } from "../lib/pendingPayment";
import type { BillingStatus, PlanId, PlanOffer } from "../types";

interface BillingModalProps {
  billing: BillingStatus;
  defaultEmail?: string;
  allowPromoCodes?: boolean;
  onClose: () => void;
  onBillingChange: (billing: BillingStatus) => void;
  /** Owner only: look at the app as this plan. Null is Free. */
  onTryPlan: (plan: PlanId | null) => Promise<string>;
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

const PERIODS = [
  { key: "week", name: "1 week" },
  { key: "month", name: "1 month" },
  { key: "year", name: "13 months" },
] as const;
const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Free, Pro and Max on one page. Before paid plans open it shows the prices and takes no money. */
export function BillingModal({ billing, defaultEmail = "", allowPromoCodes = true, onClose, onBillingChange, onTryPlan, onRedeemCode }: BillingModalProps) {
  const plans = billing.plans || [];
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("month");
  const [tier, setTier] = useState<"pro" | "max">("pro");
  const [promoCode, setPromoCode] = useState("");
  const [payerEmail, setPayerEmail] = useState(defaultEmail);
  const [pendingTx, setPendingTx] = useState<{ reference: string; authorizationUrl: string } | null>(null);
  const [pendingOther, setPendingOther] = useState<{ provider: "flutterwave" | "monnify" | "opay"; reference: string; checkoutUrl: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => box.current?.focus(), []);

  const providers = billing.providers ?? [];
  const open = billing.paymentsOpen !== false;
  const offer = (t: "pro" | "max") => plans.find((p) => p.id === `${t}_${period}`);
  const chosen = (offer(tier) || { id: "pro_month", name: "", priceNgn: 0 }) as PlanOffer;
  const choose = (fn: () => void) => {
    setPendingTx(null);
    setPendingOther(null);
    setFeedback(null);
    fn();
  };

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
      setFeedback({ type: "ok", text: data.message || "Payment confirmed." });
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
        body: JSON.stringify({ email: cleanEmail, plan: chosen.id }),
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
      setFeedback({ type: "ok", text: data.message || "Payment confirmed." });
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
    setBusy(true);
    setFeedback(null);
    setPendingOther(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, email: cleanEmail, plan: chosen.id }),
      });
      const data = await readJsonResponse<{ error?: string; checkoutUrl?: string; reference?: string }>(res);
      if (!res.ok || !data.checkoutUrl || !data.reference) {
        throw new Error(data.error || "Could not start checkout.");
      }
      rememberPendingPayment(provider, data.reference);
      setPendingOther({ provider, reference: data.reference, checkoutUrl: data.checkoutUrl });
      setFeedback({
        type: "ok",
        text: "Checkout link is ready below. Open it to pay, then tap \"I've paid\".",
      });
    } catch (err) {
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "Could not start checkout." });
    } finally {
      setBusy(false);
    }
  };

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setFeedback(null);
    try {
      setFeedback({ type: "ok", text: await work() });
    } catch (err) {
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "That did not work. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  const card = (t: "pro" | "max") => {
    const p = offer(t);
    if (!p) return null;
    const bonus = billing.firstBonus && p.firstBonusDays;
    return (
      <button
        key={t}
        type="button"
        aria-pressed={tier === t}
        onClick={() => choose(() => setTier(t))}
        className={`rounded-xl border p-4 text-left ${tier === t ? "border-[#7DD3FC] bg-[#131C28]" : "border-white/[0.12] bg-[#12161F] hover:border-white/30"}`}
      >
        <span className="block font-display text-base font-semibold text-white">{t === "pro" ? "Pro" : "Max"}</span>
        <span className="mt-1 block text-2xl font-semibold text-white">{naira(p.priceNgn)}</span>
        <span className="block text-xs text-slate-300">for {PERIODS.find((x) => x.key === period)!.name}</span>
        {bonus ? <span className="mt-2 block text-xs font-medium text-[#FBBF24]">First monthly purchase: {bonus} extra days</span> : null}
        <span className="mt-3 block space-y-1 text-xs leading-relaxed text-slate-200">
          <span className="block">{p.songs} sung songs a {period === "week" ? "week" : "month"}</span>
          <span className="block">Keep {t === "pro" ? 200 : 500} songs in your Library</span>
          <span className="block">{t === "pro" ? 20 : 40} instant songs a day, up to 10 minutes each</span>
        </span>
      </button>
    );
  };

  const payButton = "flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Plans" className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-white/[0.1] bg-[#0F131B] outline-none sm:rounded-2xl">
        <header className="flex items-center gap-3 border-b border-white/[0.08] px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold text-white">Plans</h2>
            <p className="text-xs text-slate-300">
              {billing.isUnlimited
                ? "Owner account: everything is unlimited."
                : billing.plan === "free"
                  ? `You are on Free. ${billing.creditsRemaining} instant songs left today.`
                  : `${billing.plan === "max" ? "Max" : "Pro"} until ${billing.renewsAt ? day(billing.renewsAt) : ""}. ${billing.songsLeft ?? 0} of ${billing.songsEach ?? 0} sung songs left.`}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close plans" className="grid h-11 w-11 place-items-center rounded-full text-slate-300 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-5 overflow-y-auto px-5 py-5">
          {!open && (
            <p className="rounded-lg bg-[#0B2A3A] p-3 text-sm leading-relaxed text-[#D6F0FE]">
              FrostGospel is free for now and nobody can pay yet. Pro and Max open after we have tested their singing. These are the prices we plan.
            </p>
          )}
          <section>
            <h3 className="text-sm font-semibold text-white">Free</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              About 2 sung songs a day, or 4 to 5 with a free Hugging Face account. The full Studio, chords, church service, downloads, and room for {billing.plan === "free" ? (billing.libraryRoom ?? 20) : 20} songs.
            </p>
          </section>
          <div role="group" aria-label="How long" className="grid grid-cols-3 gap-1 rounded-lg bg-white/[0.06] p-1">
            {PERIODS.map((p) => (
              <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => choose(() => setPeriod(p.key))} className={`h-10 rounded-md text-xs font-medium ${period === p.key ? "bg-white text-[#0A0D12]" : "text-slate-200"}`}>
                {p.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">{[card("pro"), card("max")]}</div>
          <p className="text-xs leading-relaxed text-slate-400">
            You pay once and are never charged again by itself. A song with your own voice counts as 2 songs. Songs you do not use do not move to the next month. Extra days add time, not songs.
          </p>

          {open && providers.length > 0 && (
            <div className="space-y-2.5">
              <label className="block text-xs text-slate-300">
                Email for your receipt
                <input type="email" autoComplete="email" value={payerEmail} onChange={(e) => setPayerEmail(e.target.value)} className="mt-1 h-11 w-full rounded-lg border border-white/[0.14] bg-[#0A0D12] px-3 text-sm text-white" />
              </label>
              {billing.paystackEnabled && (
                <button type="button" onClick={() => void handlePaystackCheckout()} disabled={busy} className={`${payButton} bg-[#7DD3FC] text-[#0A0D12]`}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />} Pay {naira(chosen.priceNgn)} with Paystack
                </button>
              )}
              {(["opay", "flutterwave", "monnify"] as const).filter((p) => providers.includes(p)).map((p) => (
                <button key={p} type="button" onClick={() => void handleOtherCheckout(p)} disabled={busy} className={`${payButton} bg-white/10 text-white hover:bg-white/20`}>
                  Pay {naira(chosen.priceNgn)} with {{ opay: "OPay", flutterwave: "Flutterwave", monnify: "Monnify" }[p]}
                </button>
              ))}
              {(pendingTx || pendingOther) && (
                <div className="space-y-2">
                  <a href={pendingTx?.authorizationUrl || pendingOther!.checkoutUrl} target="_blank" rel="noopener noreferrer" className={`${payButton} border border-[#7DD3FC]/50 text-[#7DD3FC]`}>
                    <ExternalLink className="h-4 w-4" /> Open the payment page
                  </a>
                  <button type="button" disabled={busy} onClick={() => void (pendingTx ? verifyPaystackReference(pendingTx.reference) : confirmOtherPayment(pendingOther!.provider, pendingOther!.reference))} className={`${payButton} bg-white/10 text-white`}>
                    I have paid
                  </button>
                </div>
              )}
            </div>
          )}
          {billing.isUnlimited && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void run(() => onTryPlan(chosen.id))} className="h-11 rounded-lg bg-white/10 px-4 text-xs text-white">
                Owner test: give me {chosen.name}
              </button>
              <button type="button" disabled={busy} onClick={() => void run(() => onTryPlan(null))} className="h-11 rounded-lg bg-white/10 px-4 text-xs text-white">
                Owner test: back to Free
              </button>
            </div>
          )}
          {allowPromoCodes && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (promoCode.trim()) void run(() => onRedeemCode(promoCode.trim()));
              }}
              className="flex gap-2"
            >
              <input aria-label="Promo code" value={promoCode} onChange={(e) => setPromoCode(e.target.value)} placeholder="Promo code" className="h-11 min-w-0 flex-1 rounded-lg border border-white/[0.14] bg-[#0A0D12] px-3 text-sm uppercase text-white placeholder:normal-case placeholder:text-slate-400" />
              <button type="submit" disabled={busy || !promoCode.trim()} className="h-11 rounded-lg bg-white/10 px-4 text-sm text-white disabled:opacity-40">
                Use code
              </button>
            </form>
          )}
          {feedback && (
            <p role={feedback.type === "err" ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg p-3 text-sm ${feedback.type === "ok" ? "bg-[#0E2A1C] text-[#B9F2CF]" : "bg-[#33151A] text-[#FFC9CF]"}`}>
              {feedback.type === "ok" && <Check className="mt-0.5 h-4 w-4 shrink-0" />}
              {feedback.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
