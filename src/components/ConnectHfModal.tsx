import { Check, Loader2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/** frostgospel.com/connect: how to get more free songs a day with a free Hugging Face account. */
export function ConnectHfModal({ state, name, failed, onConnect, onDisconnect, onClose }: {
  state: "on" | "ended" | "off";
  name: string;
  failed: boolean;
  onConnect: () => Promise<void>;
  onDisconnect: () => void;
  onClose: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const step = (n: number, title: string, body: ReactNode) => (
    <li className="flex gap-3">
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FFD67A] text-sm font-bold text-[#0B1636]">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-semibold text-white">{title}</p>
        <div className="mt-1 text-sm leading-relaxed text-[#C9D5EC]">{body}</div>
      </div>
    </li>
  );
  const connect = (
    <button
      type="button"
      disabled={leaving}
      onClick={() => {
        setLeaving(true);
        void onConnect().catch(() => setLeaving(false));
      }}
      className="fg-btn mt-3 w-full !flex items-center justify-center gap-2"
    >
      {leaving ? <Loader2 className="h-4 w-4 animate-spin" /> : state === "ended" ? "Connect again" : "Connect Hugging Face"}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="connect-title" className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#33467F] bg-[#0B1636] p-5 text-[#E6ECFA] sm:p-7" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="connect-title" className="text-2xl font-bold leading-tight text-white">{state === "on" ? "You are connected" : "Get more free songs"}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-2 text-[#B9C7E4] hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {state === "on" ? (
          <>
            <p className="mt-3 flex items-start gap-2 text-[15px] leading-relaxed">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#7BE3A4]" />
              <span>{name ? `Signed in to Hugging Face as ${name}. ` : ""}Your songs now use your own free time, 5 minutes of singing power a day instead of 2.</span>
            </p>
            <button type="button" onClick={onClose} className="fg-btn mt-5 w-full !flex items-center justify-center gap-2">Make a song</button>
            <button type="button" onClick={onDisconnect} className="mt-3 w-full py-2 text-sm text-[#B9C7E4] underline underline-offset-2 hover:text-white">Disconnect</button>
          </>
        ) : (
          <>
            <p className="mt-2 text-[15px] leading-relaxed text-[#C9D5EC]">
              The singing runs on Hugging Face, a free service for AI. With your own free account you get about 4 or 5 full songs a day instead of 2. No card is needed.
            </p>
            {failed && <p role="alert" className="mt-4 rounded-lg bg-rose-500/15 px-3 py-2.5 text-sm text-rose-100">It was not connected. Press Connect Hugging Face again, then press Authorize on their page.</p>}
            {state === "ended" ? (
              <div className="mt-5">
                <p className="text-sm leading-relaxed">Your connection has ended, because Hugging Face keeps it for a short time only. One press brings it back.</p>
                {connect}
              </div>
            ) : (
              <ol className="mt-6 space-y-6">
                {step(1, "Make a free account", <>
                  Already have one? Go to step 3.
                  <a href="https://huggingface.co/join" target="_blank" rel="noopener noreferrer" className="mt-3 block rounded-full border border-[#FFD67A] px-4 py-2.5 text-center font-semibold text-[#FFD67A] hover:bg-[#FFD67A]/10">Open Hugging Face sign up</a>
                </>)}
                {step(2, "Confirm your email", "Hugging Face sends you an email. Open it and press the link inside. Look in Spam if you do not see it.")}
                {step(3, "Connect it to FrostGospel", <>
                  Press the button, then press Authorize on their page. You come straight back here.
                  {connect}
                </>)}
              </ol>
            )}
            <p className="mt-6 text-xs leading-relaxed text-[#A9B8DA]">FrostGospel can only see your public name there. It never sees your password and cannot change your account.</p>
          </>
        )}
      </div>
    </div>
  );
}
