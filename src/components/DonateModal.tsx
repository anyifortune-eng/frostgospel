import { Check, Copy, ExternalLink, Heart, MessageCircle, X } from "lucide-react";
import { useState } from "react";
import { withWhatsAppMessage, type PublicLinks } from "../lib/publicLinks";

const PRESET_AMOUNTS = [1000, 2500, 5000, 10000];

interface DonateModalProps {
  links: PublicLinks;
  onClose: () => void;
}

export function DonateModal({ links, onClose }: DonateModalProps) {
  const [amount, setAmount] = useState<number>(2500);
  const [customAmount, setCustomAmount] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const parsedCustom = Number(customAmount.replace(/\D+/g, ""));
  const chosenAmount = customAmount.trim() && Number.isFinite(parsedCustom) && parsedCustom > 0 ? parsedCustom : amount;
  const amountText = chosenAmount > 0 ? `₦${chosenAmount.toLocaleString()}` : "a gift";

  const hasTransfer = Boolean(links.bankTransfer);
  const hasOnline = Boolean(links.donationUrl);

  const waMessage =
    hasTransfer || hasOnline
      ? `Hi Fortune, I'm supporting FrostGospel with ${amountText}.`
      : `Hi Fortune, I'd like to support FrostGospel with ${amountText}. Please send me the best way to donate.`;
  const waHref = withWhatsAppMessage(links.whatsappUrl, waMessage);

  const handleCopyAccount = async () => {
    if (!links.bankTransfer?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(links.bankTransfer.accountNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="donate-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#33467F] bg-[#0B1636] p-6 text-[#E6ECFA] shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FFD67A]/15 text-[#FFD67A]">
              <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
            </span>
            <div>
              <h2 id="donate-modal-title" className="text-xl font-bold text-white leading-tight">
                Support FrostGospel
              </h2>
              <p className="text-xs text-[#B9C7E4]">Voluntary gift · Keeps the studio growing</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#B9C7E4] hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-[#C9D5EC]">
          FrostGospel is free for everyone until 2 February 2027. Voluntary donations help keep hosting and music tools running for gospel creators everywhere.
        </p>

        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#B9C7E4]">Choose an amount</p>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {PRESET_AMOUNTS.map((val) => {
              const active = !customAmount.trim() && amount === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setAmount(val);
                    setCustomAmount("");
                  }}
                  className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[#FFD67A] bg-[#FFD67A] text-[#0C1530]"
                      : "border-white/15 bg-white/5 text-white hover:bg-white/10"
                  }`}
                >
                  ₦{val.toLocaleString()}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            inputMode="numeric"
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="Or enter a custom amount in ₦"
            className="mt-2.5 w-full rounded-lg border border-white/15 bg-[#071026] px-3 py-2 text-sm text-white placeholder:text-[#7E92B8] focus:border-[#FFD67A] focus:outline-none"
          />
        </div>

        {links.bankTransfer && (
          <div className="mt-5 rounded-xl border border-white/12 bg-[#071026] p-4 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#FFD67A]">Direct Bank Transfer</p>
            <div className="text-sm text-[#C9D5EC] space-y-1">
              <p>
                <span className="text-[#8EA2C7]">Bank:</span> <strong className="text-white">{links.bankTransfer.bankName}</strong>
              </p>
              <p>
                <span className="text-[#8EA2C7]">Account name:</span>{" "}
                <strong className="text-white">{links.bankTransfer.accountName}</strong>
              </p>
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="font-mono text-lg font-bold tracking-wider text-white">
                  {links.bankTransfer.accountNumber}
                </span>
                <button
                  type="button"
                  onClick={handleCopyAccount}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFD67A]/40 bg-[#FFD67A]/10 px-2.5 py-1.5 text-xs font-semibold text-[#FFD67A] hover:bg-[#FFD67A]/20"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2.5">
          {links.donationUrl && (
            <a
              href={links.donationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FFD67A] px-5 py-3 text-sm font-bold text-[#0C1530] hover:bg-white transition-colors"
            >
              <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
              Donate {amountText} online
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}

          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition-colors ${
                links.donationUrl
                  ? "border border-[#25D366]/60 bg-[#25D366]/15 text-[#7CF2A5] hover:bg-[#25D366]/25"
                  : "bg-[#25D366] text-[#052010] hover:bg-[#49E382]"
              }`}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {hasTransfer || hasOnline ? "Confirm / Chat on WhatsApp" : `Donate ${amountText} via WhatsApp`}
            </a>
          )}

          {!waHref && !links.donationUrl && !links.bankTransfer && (
            <a
              href={`mailto:anyifortune33@gmail.com?subject=${encodeURIComponent(`Support FrostGospel (${amountText})`)}`}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FFD67A] px-5 py-3 text-sm font-bold text-[#0C1530] hover:bg-white transition-colors"
            >
              Email Fortune to donate
            </a>
          )}
        </div>

        {(waHref || links.donationUrl || links.bankTransfer) && (
          <p className="mt-4 text-center text-[11px] text-[#8EA2C7]">
            Voluntary gift — does not charge automatically or unlock paid plans before launch.
          </p>
        )}
      </div>
    </div>
  );
}
