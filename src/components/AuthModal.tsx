import { ArrowLeft, Check, Eye, EyeOff, Loader2, Lock, Mail, User as UserIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  firebaseProjectId,
  sendResetPassword,
  signInWithEmail,
  signUpWithEmail,
} from "../lib/firebase";
import { GoogleLogo } from "./GoogleLogo";

interface AuthModalProps {
  open: boolean;
  initialMode?: "signin" | "signup";
  googleBusy: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
  onEmailAuthSuccess: (user: User, message: string) => void;
}

export function AuthModal({
  open,
  initialMode = "signin",
  googleBusy,
  onClose,
  onGoogleSignIn,
  onEmailAuthSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setNotice(null);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isBusy = busy || googleBusy;

  const handleGoogleClick = async () => {
    setError(null);
    setNotice(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete Google Sign-In.");
    }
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
        setNotice(`Password reset link sent to ${cleanEmail}. Check your inbox.`);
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
          `Account created! Check ${cleanEmail} to verify your email address.`
        );
        onClose();
      } else {
        const user = await signInWithEmail(cleanEmail, password);
        onEmailAuthSuccess(
          user,
          `Signed in as ${user.displayName || user.email || cleanEmail}.`
        );
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to FrostGospel"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <div className="w-full max-w-[410px] rounded-xl bg-[#0F131B] border border-white/[0.1] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-white/[0.07] flex items-start justify-between gap-4">
          <div>
            <p className="font-display text-sm font-bold tracking-tight text-[#7DD3FC]">
              FrostGospel
            </p>
            <h2 className="text-lg font-display font-semibold text-white mt-0.5">
              {mode === "reset"
                ? "Reset password"
                : mode === "signup"
                ? "Create your account"
                : "Sign in to continue"}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {mode === "reset"
                ? "Enter your email and we will send you a password reset link."
                : "Access your music workspace, studio projects, and account settings."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close sign in"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {mode !== "reset" && (
            <>
              {/* Standard Google Sign-In Button with Official Multi-Color Logo */}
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

              {/* Standard Divider */}
              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-white/[0.08]" />
                <span className="px-3 text-[11px] text-slate-500">or continue with email</span>
                <div className="flex-1 border-t border-white/[0.08]" />
              </div>

              {/* Sign in / Create account Segmented Switch */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#090C11] border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setNotice(null);
                  }}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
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
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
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
                  href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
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
                <label htmlFor="auth-name" className="text-xs font-medium text-slate-300">
                  Full name
                </label>
                <div className="relative">
                  <UserIcon className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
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
              <label htmlFor="auth-email" className="text-xs font-medium text-slate-300">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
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
                  <label htmlFor="auth-password" className="text-xs font-medium text-slate-300">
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
                    id="auth-password"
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
              className="w-full h-10 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-50 text-[#0A0D12] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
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
        </div>
      </div>
    </div>
  );
}
