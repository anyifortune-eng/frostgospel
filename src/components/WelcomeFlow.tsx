import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Music2,
  Sliders,
  User as UserIcon,
} from "lucide-react";
import { useState } from "react";
import type { User } from "firebase/auth";
import {
  sendResetPassword,
  signInWithEmail,
  signUpWithEmail,
} from "../lib/firebase";
import type { NavTab } from "../types";
import { GoogleLogo } from "./GoogleLogo";

const WELCOME_BACKDROP_SRC =
  "/src/assets/images/studio_welcome_backdrop_1797820432199.jpg";

interface WelcomeFlowProps {
  authUser: User | null;
  googleBusy: boolean;
  step: "auth" | "intent";
  onGoogleSignIn: () => Promise<void>;
  onEmailAuthSuccess: (user: User, message: string) => void;
  onContinueAsGuest: () => void;
  onLaunchDestination: (tab: NavTab) => void;
  onBackToLanding?: () => void;
}

const DESTINATIONS: {
  tab: NavTab;
  title: string;
  subtitle: string;
  icon: typeof Music2;
}[] = [
  {
    tab: "create",
    title: "Create a Song",
    subtitle: "Compose vocals, lyrics & cover art",
    icon: Music2,
  },
  {
    tab: "studio",
    title: "Open Studio",
    subtitle: "Arrange multitrack stems & mix",
    icon: Sliders,
  },
  {
    tab: "explore",
    title: "Explore Templates",
    subtitle: "Start from a ready-made arrangement",
    icon: Compass,
  },
];

function WaveformMark() {
  return (
    <div className="flex items-end gap-1 h-5" aria-hidden="true">
      {[0.45, 0.9, 0.6, 1, 0.55].map((scale, idx) => (
        <span
          key={idx}
          className="w-1 rounded-full bg-[#7DD3FC]"
          style={{ height: `${Math.round(scale * 20)}px` }}
        />
      ))}
    </div>
  );
}

export function WelcomeFlow({
  authUser,
  googleBusy,
  step,
  onGoogleSignIn,
  onEmailAuthSuccess,
  onContinueAsGuest,
  onLaunchDestination,
  onBackToLanding,
}: WelcomeFlowProps) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const isBusy = busy || googleBusy;

  const handleGoogleClick = async () => {
    setError(null);
    setNotice(null);
    await onGoogleSignIn();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    if (mode === "reset") {
      setBusy(true);
      try {
        await sendResetPassword(cleanEmail);
        setNotice(`Reset link sent to ${cleanEmail}. Check your inbox.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not send reset email.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "signup") {
        const user = await signUpWithEmail(cleanEmail, password, name.trim());
        onEmailAuthSuccess(
          user,
          `Account created! Check ${cleanEmail} to verify your email.`
        );
      } else {
        const user = await signInWithEmail(cleanEmail, password);
        onEmailAuthSuccess(
          user,
          `Signed in as ${user.displayName || user.email || cleanEmail}.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  if (step === "intent") {
    const firstName =
      authUser?.displayName?.split(" ")[0] ||
      authUser?.email?.split("@")[0] ||
      "Creator";

    return (
      <div className="min-h-screen w-screen bg-[#0A0D12] text-[#E6ECF5] flex items-center justify-center px-5 py-8">
        <div className="w-full max-w-2xl space-y-7">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <WaveformMark />
              <span className="font-display text-lg font-bold tracking-tight text-white">
                FrostGospel
              </span>
            </div>
            <span className="text-xs text-slate-400 truncate">
              {authUser ? authUser.email : "Guest session"}
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              Welcome, {firstName}.
            </h1>
            <p className="text-sm text-slate-400">
              Choose where you want to start.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {DESTINATIONS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onLaunchDestination(item.tab)}
                  className="group text-left p-5 rounded-xl bg-[#0F131B] hover:bg-[#141B26] border border-white/[0.08] hover:border-[#7DD3FC]/45 transition-colors flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="h-9 w-9 rounded-lg bg-[#7DD3FC]/12 text-[#7DD3FC] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-white group-hover:text-[#BAE6FD] transition-colors">
                        {item.title}
                      </h2>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7DD3FC] whitespace-nowrap">
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={() => onLaunchDestination("create")}
              className="px-4 py-2 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <span>Enter workspace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-screen bg-[#0A0D12] text-[#E6ECF5] flex items-center justify-center p-4 sm:p-6 lg:p-10 overflow-y-auto">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        {/* Left: Clean Atmospheric Studio Artwork */}
        <div className="hidden lg:flex lg:col-span-6 relative rounded-2xl overflow-hidden border border-white/[0.08] bg-gradient-to-br from-[#0F1724] via-[#0B0F17] to-[#080B10] min-h-[580px]">
          {!imgFailed ? (
            <img
              src={WELCOME_BACKDROP_SRC}
              alt="FrostGospel recording studio with grand piano and vintage microphone"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          ) : (
            <div
              className="absolute inset-0 flex items-center justify-center opacity-25"
              aria-hidden="true"
            >
              <Music2 className="w-24 h-24 text-[#7DD3FC]" />
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#080B10] via-[#080B10]/35 to-black/15" />

          <div className="relative z-10 mt-auto p-8 space-y-3">
            <div className="flex items-center gap-2.5">
              <WaveformMark />
              <span className="font-display text-lg font-bold tracking-tight text-white">
                FrostGospel
              </span>
            </div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-white leading-snug max-w-sm [text-wrap:balance]">
              Where your sound takes shape.
            </h2>
          </div>
        </div>

        {/* Right: Focused Sign-In Card */}
        <div className="lg:col-span-6 flex flex-col justify-center">
          <div className="w-full max-w-[420px] mx-auto space-y-5">
            {onBackToLanding && (
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={onBackToLanding}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to overview</span>
                </button>
              </div>
            )}

            {/* Compact Mobile Brand Header */}
            <div className="flex lg:hidden items-center justify-center gap-2.5">
              <WaveformMark />
              <span className="font-display text-xl font-bold tracking-tight text-white">
                FrostGospel
              </span>
            </div>

            <div className="rounded-2xl bg-[#0F131B] border border-white/[0.09] shadow-2xl p-6 sm:p-7 space-y-5">
              <div className="space-y-1">
                <h1 className="font-display text-xl font-semibold tracking-tight text-white">
                  {mode === "reset"
                    ? "Reset password"
                    : mode === "signup"
                    ? "Create your account"
                    : "Sign in"}
                </h1>
                <p className="text-xs text-slate-400">
                  {mode === "reset"
                    ? "Enter your email to receive a reset link."
                    : mode === "signup"
                    ? "Start your FrostGospel studio account."
                    : "Continue to your FrostGospel studio."}
                </p>
              </div>

              {mode !== "reset" && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleGoogleClick()}
                    disabled={isBusy}
                    className="w-full h-11 rounded-lg bg-white hover:bg-slate-100 active:bg-slate-200 disabled:opacity-60 text-[#1F2937] text-sm font-medium flex items-center justify-center gap-3 shadow-sm transition-colors whitespace-nowrap"
                  >
                    {googleBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                    ) : (
                      <GoogleLogo className="w-4 h-4 shrink-0" />
                    )}
                    <span>{googleBusy ? "Connecting to Google..." : "Continue with Google"}</span>
                  </button>

                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-white/[0.08]" />
                    <span className="px-3 text-[11px] text-slate-500">or</span>
                    <div className="flex-1 border-t border-white/[0.08]" />
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#090C11] border border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => {
                        setMode("signin");
                        setError(null);
                        setNotice(null);
                      }}
                      className={`py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        mode === "signin"
                          ? "bg-[#192230] text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode("signup");
                        setError(null);
                        setNotice(null);
                      }}
                      className={`py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        mode === "signup"
                          ? "bg-[#192230] text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Create account
                    </button>
                  </div>
                </>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 leading-relaxed space-y-1.5">
                  <p>{error}</p>
                  {error.includes("Firebase Console") && (
                    <a
                      href="https://console.firebase.google.com/project/yodeling-momentum-06t0w/authentication/providers"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-[11px] font-medium text-[#7DD3FC] hover:text-[#BAE6FD] underline underline-offset-2"
                    >
                      Open Firebase Authentication Providers →
                    </a>
                  )}
                </div>
              )}

              {notice && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2 leading-relaxed">
                  <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <label htmlFor="welcome-name" className="text-xs font-medium text-slate-300">
                      Full name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="welcome-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoComplete="name"
                        placeholder="Your name"
                        maxLength={80}
                        className="w-full h-10 rounded-lg bg-[#090C11] border border-white/[0.1] pl-9 pr-3 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="welcome-email" className="text-xs font-medium text-slate-300">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="welcome-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      placeholder="you@example.com"
                      className="w-full h-10 rounded-lg bg-[#090C11] border border-white/[0.1] pl-9 pr-3 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                    />
                  </div>
                </div>

                {mode !== "reset" && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="welcome-password" className="text-xs font-medium text-slate-300">
                        Password
                      </label>
                      {mode === "signin" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode("reset");
                            setError(null);
                            setNotice(null);
                          }}
                          className="text-[11px] text-[#7DD3FC] hover:text-[#BAE6FD] transition-colors"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="welcome-password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete={mode === "signup" ? "new-password" : "current-password"}
                        placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
                        className="w-full h-10 rounded-lg bg-[#090C11] border border-white/[0.1] pl-9 pr-10 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="p-1.5 rounded text-slate-400 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full h-10 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-50 text-[#0A0D12] text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {mode === "reset"
                    ? "Send reset link"
                    : mode === "signup"
                    ? "Create account"
                    : "Sign in with email"}
                </button>

                {mode === "reset" && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setError(null);
                      setNotice(null);
                    }}
                    className="w-full py-1.5 text-xs text-slate-400 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to sign in
                  </button>
                )}
              </form>

              <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">Preview without an account</span>
                <button
                  type="button"
                  onClick={onContinueAsGuest}
                  disabled={isBusy}
                  className="text-xs font-medium text-slate-200 hover:text-[#7DD3FC] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <span>Continue as guest</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
