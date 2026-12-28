import {
  Check,
  Download,
  Loader2,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { readJsonResponse } from "../lib/safeJson";
import {
  ADMIN_EMAIL,
  getAuthBearerHeader,
  isVerifiedAdminUser,
} from "../lib/firebase";
import { GoogleLogo } from "./GoogleLogo";
import { TeachAiReview } from "./TeachAiModal";
import type {
  AdminAiMessage,
  AdminSettings,
  AdminStats,
  BillingStatus,
  CustomSetting,
  ModelChoice,
  OutputFormat,
  PromoCodeEntry,
  Track,
  Workspace,
} from "../types";

interface AdminPanelProps {
  authUser: User | null;
  authBusy?: boolean;
  onSignInGoogle: () => Promise<void>;
  onOpenEmailSignIn?: () => void;
  onSignOut: () => Promise<void>;
  tracks: Track[];
  billing: BillingStatus;
  onBillingChange: (billing: BillingStatus) => void;
  onSettingsChange: (settings: AdminSettings) => void;
  onCustomSettingsChange: (customSettings: CustomSetting[]) => void;
  onTracksSync: (tracks: Track[]) => void;
  onWorkspacesSync: (workspaces: Workspace[]) => void;
  onDeleteTrack: (track: Track) => Promise<unknown>;
  onDownloadTrack: (track: Track) => void;
}

type AdminTab = "ai" | "settings" | "promos" | "tracks" | "teach";

const QUICK_AI_COMMANDS = [
  "Approve my recordings in Teach our AI. I sang them myself and they are my own songs.",
  "Give me a quick overview of FrostGospel right now.",
  "Add a new custom setting called Welcome Bonus Enabled set to true.",
  "Create a promo code LAUNCH50 worth 50 credits.",
  "Set an announcement welcoming creators to FrostGospel with 3 free daily songs.",
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatResetCountdown(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return "Refreshing soon";
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m`;
}

function engineLabel(model: string): string {
  if (model === "lyria-4") return "Lyria 4 · Flagship";
  if (model === "frost-synth") return "FrostSynth · Free AI";
  if (model === "lyria-3.5") return "Lyria 3.5 · Image";
  if (model === "lyria-3-clip-preview") return "Lyria 3 · 30s Clip";
  return model;
}

export function AdminPanel({
  authUser,
  authBusy = false,
  onSignInGoogle,
  onOpenEmailSignIn,
  onSignOut,
  tracks,
  billing,
  onBillingChange,
  onSettingsChange,
  onCustomSettingsChange,
  onTracksSync,
  onWorkspacesSync,
  onDeleteTrack,
  onDownloadTrack,
}: AdminPanelProps) {
  const isAuthorizedAdmin = isVerifiedAdminUser(authUser);

  const [tab, setTab] = useState<AdminTab>("ai");
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [draft, setDraft] = useState<AdminSettings | null>(null);
  const [customSettings, setCustomSettings] = useState<CustomSetting[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [promoCodes, setPromoCodes] = useState<PromoCodeEntry[]>([]);

  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Admin AI state
  const [messages, setMessages] = useState<AdminAiMessage[]>([]);
  const [aiInput, setAiInput] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Quick credit / promo / custom setting inputs
  const [grantAmount, setGrantAmount] = useState(10);
  const [grantEmail, setGrantEmail] = useState("");
  const [newPromoMaxUses, setNewPromoMaxUses] = useState(0);
  const [newPromoCode, setNewPromoCode] = useState("");
  const [newPromoCredits, setNewPromoCredits] = useState(20);
  const [newPromoPro, setNewPromoPro] = useState(false);
  const [newPromoNote, setNewPromoNote] = useState("");

  const [csKey, setCsKey] = useState("");
  const [csLabel, setCsLabel] = useState("");
  const [csType, setCsType] = useState<"text" | "number" | "boolean">("boolean");
  const [csValue, setCsValue] = useState("true");
  const [csCategory, setCsCategory] = useState("Growth");

  const [linksDraft, setLinksDraft] = useState({
    whatsappNumber: "",
    donationUrl: "",
    donationBankName: "",
    donationAccountName: "",
    donationAccountNumber: "",
    facebookUrl: "",
    youtubeUrl: "",
  });
  const [savingLinks, setSavingLinks] = useState(false);
  const [founderAdmin, setFounderAdmin] = useState<{
    followers: number;
    subscribers: number;
    name: string;
    bio: string;
    emails: string[];
  } | null>(null);
  const [claimingFounder, setClaimingFounder] = useState(false);

  const adminFirstName =
    authUser?.displayName?.split(" ")[0] || "Fortune";

  const loadOverview = useCallback(async () => {
    if (!isAuthorizedAdmin) return;
    setLoading(true);
    try {
      const headers = await getAuthBearerHeader();
      const res = await fetch("/api/admin/overview", { headers });
      const data = await readJsonResponse<{
        error?: string;
        settings?: AdminSettings;
        customSettings?: CustomSetting[];
        stats?: AdminStats;
        promoCodes?: PromoCodeEntry[];
        billing?: BillingStatus;
      }>(res);
      if (!res.ok) throw new Error(data.error || "Could not load admin overview.");
      setSettings(data.settings as AdminSettings);
      setDraft(data.settings as AdminSettings);
      const cs = Array.isArray(data.customSettings) ? (data.customSettings as CustomSetting[]) : [];
      setCustomSettings(cs);
      onCustomSettingsChange(cs);
      setStats(data.stats as AdminStats);
      setPromoCodes(Array.isArray(data.promoCodes) ? data.promoCodes : []);
      if (data.billing) onBillingChange(data.billing as BillingStatus);
      const linksRes = await fetch("/api/admin/public-links", { headers });
      if (linksRes.ok) {
        const linksData = await readJsonResponse<{ links?: Partial<typeof linksDraft> }>(linksRes);
        if (linksData.links) {
          setLinksDraft({
            whatsappNumber: linksData.links.whatsappNumber || "",
            donationUrl: linksData.links.donationUrl || "",
            donationBankName: linksData.links.donationBankName || "",
            donationAccountName: linksData.links.donationAccountName || "",
            donationAccountNumber: linksData.links.donationAccountNumber || "",
            facebookUrl: linksData.links.facebookUrl || "",
            youtubeUrl: linksData.links.youtubeUrl || "",
          });
        }
      }
      const subRes = await fetch("/api/social/admin/subscribers", { headers });
      if (subRes.ok) {
        const subData = await readJsonResponse<{
          founder?: { name?: string; bio?: string; followers?: number };
          count?: number;
          items?: Array<{ email?: string }>;
        }>(subRes);
        const emails = Array.isArray(subData.items)
          ? subData.items.map((x) => (x.email || "").trim()).filter(Boolean)
          : [];
        setFounderAdmin({
          followers: subData.founder?.followers || 0,
          subscribers: subData.count || 0,
          name: subData.founder?.name || "Fortune Anyi",
          bio: subData.founder?.bio || "",
          emails,
        });
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to load admin settings.",
      });
    } finally {
      setLoading(false);
    }
  }, [isAuthorizedAdmin, onBillingChange, onCustomSettingsChange]);

  useEffect(() => {
    if (isAuthorizedAdmin) {
      void loadOverview();
    }
  }, [isAuthorizedAdmin, loadOverview]);

  useEffect(() => {
    if (isAuthorizedAdmin && messages.length === 0) {
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          text: `Welcome back, ${adminFirstName}. I'm your FrostGospel Admin AI with full studio control. Ask me to change pricing, update daily limits, add brand-new custom settings, create promo codes, toggle maintenance, manage tracks, or create workspaces.`,
          createdAt: new Date().toISOString(),
        },
      ]);
    }
  }, [isAuthorizedAdmin, adminFirstName, messages.length]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, aiBusy]);

  const sendAiCommand = async (rawText?: string) => {
    const text = (rawText ?? aiInput).trim();
    if (!text || aiBusy) return;
    setAiInput("");
    setFeedback(null);
    const userMsg: AdminAiMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setAiBusy(true);

    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/admin/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ message: text, history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })) }),
      });
      const data = await readJsonResponse<{
        error?: string;
        settings?: AdminSettings;
        customSettings?: CustomSetting[];
        billing?: BillingStatus;
        promoCodes?: PromoCodeEntry[];
        tracks?: Track[];
        workspaces?: Workspace[];
        stats?: AdminStats;
        reply?: string;
        actionsExecuted?: Array<{ tool: string; summary: string; status: "ok" | "error" }>;
      }>(res);
      if (!res.ok) throw new Error(data.error || "Admin AI request failed.");

      if (data.settings) {
        setSettings(data.settings as AdminSettings);
        setDraft(data.settings as AdminSettings);
        onSettingsChange(data.settings as AdminSettings);
      }
      if (Array.isArray(data.customSettings)) {
        setCustomSettings(data.customSettings as CustomSetting[]);
        onCustomSettingsChange(data.customSettings as CustomSetting[]);
      }
      if (data.billing) onBillingChange(data.billing as BillingStatus);
      if (Array.isArray(data.promoCodes)) setPromoCodes(data.promoCodes as PromoCodeEntry[]);
      if (Array.isArray(data.tracks)) onTracksSync(data.tracks as Track[]);
      if (Array.isArray(data.workspaces)) onWorkspacesSync(data.workspaces as Workspace[]);
      if (data.stats) setStats(data.stats as AdminStats);

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: data.reply || "Completed.",
          actions: Array.isArray(data.actionsExecuted) ? data.actionsExecuted : [],
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          text: err instanceof Error ? err.message : "Could not run command.",
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(draft),
      });
      const data = await readJsonResponse<{ error?: string; settings?: AdminSettings; billing?: BillingStatus; message?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Failed to save settings.");
      setSettings(data.settings as AdminSettings);
      setDraft(data.settings as AdminSettings);
      onSettingsChange(data.settings as AdminSettings);
      if (data.billing) onBillingChange(data.billing as BillingStatus);
      setFeedback({ type: "ok", text: data.message || "Studio settings saved." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save settings.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpsertCustomSetting = async (payload: {
    key: string;
    label: string;
    type: "text" | "number" | "boolean";
    value: string | number | boolean;
    category: string;
    description?: string;
  }) => {
    setActionBusy("custom");
    setFeedback(null);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/admin/custom-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      });
      const data = await readJsonResponse<{ error?: string; customSettings?: CustomSetting[] }>(res);
      if (!res.ok) throw new Error(data.error || "Could not save custom setting.");
      setCustomSettings(data.customSettings as CustomSetting[]);
      onCustomSettingsChange(data.customSettings as CustomSetting[]);
      setCsKey("");
      setCsLabel("");
      setCsValue(csType === "boolean" ? "true" : "");
      setFeedback({ type: "ok", text: `Saved custom setting "${payload.label}".` });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save custom setting.",
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleDeleteCustomSetting = async (key: string) => {
    setActionBusy(`del_cs_${key}`);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch(`/api/admin/custom-settings/${encodeURIComponent(key)}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      const data = await readJsonResponse<{ customSettings?: CustomSetting[] }>(res);
      if (res.ok && Array.isArray(data.customSettings)) {
        setCustomSettings(data.customSettings as CustomSetting[]);
        onCustomSettingsChange(data.customSettings as CustomSetting[]);
      }
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleAdminMode = async () => {
    setActionBusy("mode");
    setFeedback(null);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/admin/toggle-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ isAdmin: !billing.isAdmin }),
      });
      const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not switch account mode.");
      if (data.billing) onBillingChange(data.billing);
      setFeedback({ type: "ok", text: data.message || "Updated mode." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Mode switch failed.",
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleResetDaily = async () => {
    setActionBusy("reset");
    setFeedback(null);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/admin/reset-daily", { method: "POST", headers: authHeaders });
      const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not refresh credits.");
      if (data.billing) onBillingChange(data.billing);
      setFeedback({ type: "ok", text: data.message || "Refreshed credits." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Refresh failed.",
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleGrantCredits = async () => {
    setActionBusy("grant");
    setFeedback(null);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/admin/grant-credits", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ amount: grantAmount, email: grantEmail.trim() }),
      });
      const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not grant credits.");
      if (data.billing) onBillingChange(data.billing);
      setFeedback({ type: "ok", text: data.message || "Granted credits." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Grant failed.",
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPromoCode.trim()) return;
    setActionBusy("promo");
    setFeedback(null);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/admin/promos", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          code: newPromoCode.trim(),
          credits: newPromoCredits,
          grantWeeklyPro: newPromoPro,
          note: newPromoNote.trim(),
          maxUses: newPromoMaxUses,
        }),
      });
      const data = await readJsonResponse<{ error?: string; promoCodes?: PromoCodeEntry[]; entry?: PromoCodeEntry }>(res);
      if (!res.ok) throw new Error(data.error || "Could not create promo code.");
      setPromoCodes(data.promoCodes || []);
      setNewPromoCode("");
      setNewPromoCredits(20);
      setNewPromoPro(false);
      setNewPromoNote("");
      setFeedback({ type: "ok", text: `Promo code ${data.entry?.code || ""} created.` });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Promo creation failed.",
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleDeletePromo = async (code: string) => {
    setActionBusy(`del_${code}`);
    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch(`/api/admin/promos/${encodeURIComponent(code)}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      const data = await readJsonResponse<{ promoCodes?: PromoCodeEntry[] }>(res);
      if (res.ok && Array.isArray(data.promoCodes)) {
        setPromoCodes(data.promoCodes);
      }
    } finally {
      setActionBusy(null);
    }
  };

  // Sign-in gate when not verified as admin owner
  if (!isAuthorizedAdmin) {
    return (
      <div className="p-6 lg:p-10 max-w-xl mx-auto">
        <div className="p-7 rounded-2xl bg-[#0F131B] border border-white/[0.08] space-y-5 text-center">
          <div className="mx-auto h-12 w-12 rounded-xl bg-[#7DD3FC]/12 border border-[#7DD3FC]/30 flex items-center justify-center text-[#7DD3FC]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-display font-semibold text-white">
              Admin sign-in required
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              Sign in with Google or email using <span className="font-mono text-slate-200">{ADMIN_EMAIL}</span> to unlock your full-control Admin AI, studio settings, custom settings, and promo manager.
            </p>
          </div>
          {authUser ? (
            <div className="space-y-3 pt-1">
              <p className="text-xs text-amber-300">
                Currently signed in as <span className="font-mono">{authUser.email}</span> (
                {!authUser.emailVerified ? "email not verified yet" : "standard account"}).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  disabled={authBusy}
                  className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-[#1F2937] text-xs font-medium shadow-sm whitespace-nowrap"
                >
                  {authBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                  ) : (
                    <GoogleLogo className="w-4 h-4 shrink-0" />
                  )}
                  <span>{authBusy ? "Connecting..." : "Continue with Google"}</span>
                </button>
                {onOpenEmailSignIn && (
                  <button
                    type="button"
                    onClick={onOpenEmailSignIn}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-medium text-slate-200 whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#7DD3FC]" />
                    Sign in with email
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="max-w-xs mx-auto space-y-2.5 pt-1">
              <button
                type="button"
                onClick={onSignInGoogle}
                disabled={authBusy}
                className="w-full h-11 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-[#1F2937] text-sm font-medium inline-flex items-center justify-center gap-3 shadow-sm transition-colors whitespace-nowrap"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                ) : (
                  <GoogleLogo className="w-4 h-4 shrink-0" />
                )}
                <span>{authBusy ? "Connecting to Google..." : "Continue with Google"}</span>
              </button>
              {onOpenEmailSignIn && (
                <>
                  <div className="relative flex items-center py-0.5">
                    <div className="flex-1 border-t border-white/[0.08]" />
                    <span className="px-3 text-[11px] text-slate-500">or</span>
                    <div className="flex-1 border-t border-white/[0.08]" />
                  </div>
                  <button
                    type="button"
                    onClick={onOpenEmailSignIn}
                    className="w-full h-10 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-medium text-slate-100 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Mail className="w-4 h-4 text-[#7DD3FC] shrink-0" />
                    <span>Sign in with email</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const totalDownloadsLive = tracks.reduce((sum, t) => sum + (t.downloads || 0), 0);
  const settingsChanged = Boolean(settings && draft && JSON.stringify(settings) !== JSON.stringify(draft));
  const tabs: { id: AdminTab; label: string }[] = [
    { id: "ai", label: "Admin AI" },
    { id: "settings", label: "Settings & Custom" },
    { id: "promos", label: "Promo Codes" },
    { id: "tracks", label: `Tracks (${tracks.length})` },
    { id: "teach", label: "Teach our AI" },
  ];

  return (
    <div className="p-5 lg:p-6 max-w-6xl mx-auto space-y-5 pb-20">
      {/* Header + Admin Identity */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 text-white">
            <ShieldCheck className="w-5 h-5 text-[#7DD3FC]" />
            <h1 className="text-xl font-display font-semibold tracking-tight">
              Studio Admin
            </h1>
          </div>
          <p className="text-xs text-slate-400 font-mono">
            {authUser?.displayName || "Fortune"} · {authUser?.email}
            <span className="mx-2 text-slate-600">·</span>
            <span className={billing.isAdmin ? "text-[#7DD3FC]" : "text-amber-300"}>
              {billing.isAdmin ? "Unlimited admin active" : "Regular user preview"}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleToggleAdminMode}
            disabled={actionBusy === "mode"}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              billing.isAdmin
                ? "bg-[#7DD3FC] text-[#0A0D12] hover:bg-[#BAE6FD]"
                : "bg-amber-400/15 border border-amber-400/40 text-amber-200 hover:bg-amber-400/25"
            }`}
          >
            {actionBusy === "mode" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UserCheck className="w-3.5 h-3.5" />
            )}
            {billing.isAdmin ? "User Preview" : "Restore Admin"}
          </button>
        </div>
      </div>

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-[#0F131B] border border-white/[0.08]">
          <p className="text-[11px] text-slate-400">Total songs</p>
          <p className="text-xl font-display font-semibold text-white tabular-nums mt-0.5">
            {tracks.length}
          </p>
        </div>
        <div className="p-3.5 rounded-xl bg-[#0F131B] border border-white/[0.08]">
          <p className="text-[11px] text-slate-400">Device downloads</p>
          <p className="text-xl font-display font-semibold text-white tabular-nums mt-0.5">
            {totalDownloadsLive}
          </p>
        </div>
        <div className="p-3.5 rounded-xl bg-[#0F131B] border border-white/[0.08]">
          <p className="text-[11px] text-slate-400">Audio storage</p>
          <p className="text-xl font-display font-semibold text-white tabular-nums mt-0.5">
            {formatBytes(stats?.totalStorageBytes || 0)}
          </p>
        </div>
        <div className="p-3.5 rounded-xl bg-[#0F131B] border border-white/[0.08]">
          <p className="text-[11px] text-slate-400">Daily free reset</p>
          <p className="text-xl font-display font-semibold text-[#7DD3FC] tabular-nums mt-0.5">
            {draft?.dailyFreeCredits ?? 3}/day
          </p>
          <p className="text-[10px] font-mono text-slate-500">
            in {formatResetCountdown(billing.nextDailyResetAt)}
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-white/[0.08] overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              tab === t.id
                ? "border-[#7DD3FC] text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            {t.id === "ai" && <Sparkles className="w-3.5 h-3.5 text-[#7DD3FC]" />}
            {t.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs border flex items-center gap-2 ${
            feedback.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
              : "bg-rose-500/10 border-rose-500/30 text-rose-200"
          }`}
        >
          {feedback.type === "ok" && <Check className="w-3.5 h-3.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* ADMIN AI TAB */}
      {tab === "ai" && (
        <section className="rounded-xl bg-[#0F131B] border border-white/[0.08] flex flex-col min-h-[460px] max-h-[68vh] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
            <div>
              <h2 className="text-sm font-display font-semibold text-white">
                FrostGospel Admin AI
              </h2>
              <p className="text-[11px] text-slate-400">
                Full studio access · Recognized as {adminFirstName} ({authUser?.email})
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetDaily}
              disabled={actionBusy === "reset"}
              className="px-2.5 py-1.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-slate-300 whitespace-nowrap shrink-0"
            >
              Reset daily credits
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "bg-[#1A2636] text-white border border-[#7DD3FC]/25"
                      : "bg-[#090C11] text-slate-200 border border-white/[0.07]"
                  }`}
                >
                  {msg.text}
                </div>
                {msg.actions && msg.actions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 max-w-[85%]">
                    {msg.actions.map((act, idx) => (
                      <span
                        key={`${msg.id}_${idx}`}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border ${
                          act.status === "ok"
                            ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-200"
                            : "bg-rose-500/10 border-rose-500/25 text-rose-200"
                        }`}
                      >
                        {act.status === "ok" && <Check className="w-3 h-3" />}
                        {act.summary}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {aiBusy && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-3.5 h-3.5 text-[#7DD3FC] animate-spin" />
                <span>Executing admin command...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="px-4 py-2 border-t border-white/[0.06] flex items-center gap-1.5 overflow-x-auto shrink-0">
            {QUICK_AI_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={aiBusy}
                onClick={() => void sendAiCommand(cmd)}
                className="px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-slate-300 border border-white/[0.06] whitespace-nowrap shrink-0 transition-colors"
              >
                {cmd}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendAiCommand();
            }}
            className="p-3 border-t border-white/[0.08] flex items-center gap-2 bg-[#0C1017] shrink-0"
          >
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="Tell Admin AI to change settings, add a new setting, create a promo, or manage tracks..."
              className="flex-1 rounded-lg bg-[#090C11] border border-white/[0.08] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={aiBusy || !aiInput.trim()}
              className="px-4 py-2.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] disabled:opacity-40 text-[#0A0D12] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              Run
            </button>
          </form>
        </section>
      )}

      {/* SETTINGS & CUSTOM TAB */}
      {tab === "settings" && draft && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 p-5 rounded-xl bg-[#0F131B] border border-white/[0.08] space-y-5"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <h2 className="text-sm font-display font-semibold text-white">
                Core studio settings
              </h2>
              {settingsChanged && (
                <span className="text-[11px] text-amber-300">Unsaved changes</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="admin-email" className="text-xs text-slate-400">
                  Admin email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  value={draft.adminEmail}
                  onChange={(e) => setDraft({ ...draft, adminEmail: e.target.value })}
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white focus:border-[#7DD3FC]/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="daily-credits" className="text-xs text-slate-400">
                  Daily free generations
                </label>
                <input
                  id="daily-credits"
                  type="number"
                  min={0}
                  max={500}
                  value={draft.dailyFreeCredits}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      dailyFreeCredits: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs font-mono tabular-nums text-white focus:border-[#7DD3FC]/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pro-price" className="text-xs text-slate-400">
                  Pro Weekly price (₦)
                </label>
                <input
                  id="pro-price"
                  type="number"
                  min={100}
                  max={100000}
                  step={50}
                  value={draft.weeklyProPriceNgn}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      weeklyProPriceNgn: Math.max(100, Number(e.target.value) || 1000),
                    })
                  }
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs font-mono tabular-nums text-white focus:border-[#7DD3FC]/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pro-limit" className="text-xs text-slate-400">
                  Pro Weekly song limit
                </label>
                <input
                  id="pro-limit"
                  type="number"
                  min={10}
                  max={5000}
                  value={draft.weeklyProLimit}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      weeklyProLimit: Math.max(10, Number(e.target.value) || 100),
                    })
                  }
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs font-mono tabular-nums text-white focus:border-[#7DD3FC]/60 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="default-model" className="text-xs text-slate-400">
                  Default model
                </label>
                <select
                  id="default-model"
                  value={draft.defaultModel}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultModel: e.target.value as ModelChoice })
                  }
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white focus:border-[#7DD3FC]/60 focus:outline-none"
                >
                  <option value="lyria-4">Lyria 4 · Flagship</option>
                  <option value="frost-synth">FrostSynth · Fast free AI</option>
                  <option value="lyria-3-clip-preview">Lyria 3 · 30s clip</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="default-format" className="text-xs text-slate-400">
                  Default format
                </label>
                <select
                  id="default-format"
                  value={draft.defaultFormat}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultFormat: e.target.value as OutputFormat })
                  }
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white focus:border-[#7DD3FC]/60 focus:outline-none"
                >
                  <option value="wav">Lossless WAV</option>
                  <option value="mp3">Compact MP3</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="announcement" className="text-xs text-slate-400">
                  Announcement banner
                </label>
                <input
                  id="announcement"
                  type="text"
                  maxLength={220}
                  value={draft.announcement}
                  onChange={(e) => setDraft({ ...draft, announcement: e.target.value })}
                  placeholder="Optional top banner shown to all creators"
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#7DD3FC]/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
              {[
                { key: "allowGenerations" as const, label: "Allow new song generations" },
                { key: "allowDownloads" as const, label: "Allow device downloads" },
                { key: "allowPromoCodes" as const, label: "Allow promo code redemptions" },
              ].map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-4 py-3">
                  <span className="text-xs font-medium text-slate-200">{item.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft[item.key]}
                    onClick={() => setDraft({ ...draft, [item.key]: !draft[item.key] })}
                    className={`relative h-6 w-11 rounded-full shrink-0 transition-colors ${
                      draft[item.key] ? "bg-[#7DD3FC]" : "bg-white/[0.12]"
                    }`}
                  >
                    <span
                      className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-[#0A0D12] transition-transform ${
                        draft[item.key] ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-[#0A0D12] text-xs font-semibold disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save settings
              </button>
            </div>
          </form>

          {/* Dynamic Custom Settings (added by Admin AI or manually) */}
          <div className="lg:col-span-5 space-y-5">
            <section className="p-5 rounded-xl bg-[#0F131B] border border-white/[0.08] space-y-3">
              <div className="border-b border-white/[0.06] pb-2">
                <h2 className="text-sm font-display font-semibold text-white">
                  Donate, WhatsApp &amp; social links
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Saved in your database (never committed to GitHub).
                </p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingLinks(true);
                  setFeedback(null);
                  try {
                    const headers = await getAuthBearerHeader();
                    const res = await fetch("/api/admin/public-links", {
                      method: "POST",
                      headers: { "Content-Type": "application/json", ...headers },
                      body: JSON.stringify(linksDraft),
                    });
                    const out = await readJsonResponse<{ error?: string; links?: typeof linksDraft }>(res);
                    if (!res.ok) throw new Error(out.error || "Could not save public links.");
                    if (out.links) setLinksDraft(out.links);
                    setFeedback({ type: "ok", text: "Donate, WhatsApp & social links saved live." });
                  } catch (err) {
                    setFeedback({
                      type: "err",
                      text: err instanceof Error ? err.message : "Could not save public links.",
                    });
                  } finally {
                    setSavingLinks(false);
                  }
                }}
                className="space-y-2.5"
              >
                <input
                  type="text"
                  value={linksDraft.whatsappNumber}
                  onChange={(e) => setLinksDraft({ ...linksDraft, whatsappNumber: e.target.value })}
                  placeholder="WhatsApp number (e.g. 0801 234 5678)"
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <input
                  type="url"
                  value={linksDraft.donationUrl}
                  onChange={(e) => setLinksDraft({ ...linksDraft, donationUrl: e.target.value })}
                  placeholder="Online donation URL (https://...)"
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={linksDraft.donationBankName}
                  onChange={(e) => setLinksDraft({ ...linksDraft, donationBankName: e.target.value })}
                  placeholder="Bank name (optional, for direct transfer)"
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={linksDraft.donationAccountName}
                    onChange={(e) => setLinksDraft({ ...linksDraft, donationAccountName: e.target.value })}
                    placeholder="Account name"
                    className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={linksDraft.donationAccountNumber}
                    onChange={(e) => setLinksDraft({ ...linksDraft, donationAccountNumber: e.target.value })}
                    placeholder="Account number"
                    className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs font-mono text-white placeholder:text-slate-500"
                  />
                </div>
                <input
                  type="url"
                  value={linksDraft.facebookUrl}
                  onChange={(e) => setLinksDraft({ ...linksDraft, facebookUrl: e.target.value })}
                  placeholder="Facebook URL (https://facebook.com/...)"
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <input
                  type="url"
                  value={linksDraft.youtubeUrl}
                  onChange={(e) => setLinksDraft({ ...linksDraft, youtubeUrl: e.target.value })}
                  placeholder="YouTube URL (https://youtube.com/...)"
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={savingLinks}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#FFD67A] hover:bg-white text-[#0A0D12] text-xs font-semibold disabled:opacity-50"
                >
                  {savingLinks && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save public links
                </button>
              </form>
            </section>

            <section className="p-5 rounded-xl bg-[#0F131B] border border-white/[0.08] space-y-3">
              <div>
                <h2 className="text-sm font-display font-semibold text-white">
                  Official creator &amp; subscribers
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Your verified profile appears at the top of Community for people to follow and subscribe.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-[#090C11] border border-white/[0.07] p-3">
                  <p className="text-[11px] text-slate-400">Followers</p>
                  <p className="text-lg font-semibold text-white mt-0.5">{founderAdmin?.followers ?? 0}</p>
                </div>
                <div className="rounded-lg bg-[#090C11] border border-white/[0.07] p-3">
                  <p className="text-[11px] text-slate-400">Subscribers</p>
                  <p className="text-lg font-semibold text-white mt-0.5">{founderAdmin?.subscribers ?? 0}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={claimingFounder}
                onClick={async () => {
                  setClaimingFounder(true);
                  setFeedback(null);
                  try {
                    const headers = await getAuthBearerHeader();
                    const res = await fetch("/api/social/founder/claim", {
                      method: "POST",
                      headers: { "Content-Type": "application/json", ...headers },
                      body: JSON.stringify({}),
                    });
                    const data = await readJsonResponse<{ error?: string; name?: string }>(res);
                    if (!res.ok) throw new Error(data.error || "Could not update official profile.");
                    setFeedback({ type: "ok", text: `Official creator profile active for ${data.name || "you"}.` });
                  } catch (err) {
                    setFeedback({ type: "err", text: err instanceof Error ? err.message : "Could not update profile." });
                  } finally {
                    setClaimingFounder(false);
                  }
                }}
                className="w-full py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-white disabled:opacity-50"
              >
                {claimingFounder ? "Updating..." : "Link my account as official creator"}
              </button>
              {founderAdmin && founderAdmin.emails.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(founderAdmin.emails.join(", "));
                      setFeedback({ type: "ok", text: `Copied ${founderAdmin.emails.length} subscriber email(s).` });
                    } catch {
                      setFeedback({ type: "err", text: "Could not copy emails." });
                    }
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-[#FFD67A]/30 text-xs font-medium text-[#FFD67A] hover:bg-[#FFD67A]/10"
                >
                  Copy subscriber emails ({founderAdmin.emails.length})
                </button>
              )}
            </section>

            <section className="p-5 rounded-xl bg-[#0F131B] border border-white/[0.08] space-y-4">
              <h2 className="text-sm font-display font-semibold text-white">
                Credits quick actions
              </h2>
              <button
                type="button"
                onClick={handleResetDaily}
                disabled={actionBusy === "reset"}
                className="w-full py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-white flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#7DD3FC]" />
                Refresh daily credits ({draft.dailyFreeCredits})
              </button>
              <input
                type="email"
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="User's email (leave empty for yourself)"
                className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={grantAmount}
                  onChange={(e) => setGrantAmount(Math.max(1, Number(e.target.value) || 10))}
                  className="w-24 rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={handleGrantCredits}
                  disabled={actionBusy === "grant"}
                  className="flex-1 py-2 px-3 rounded-lg bg-[#152436] hover:bg-[#1C324B] border border-[#7DD3FC]/30 text-xs font-medium text-[#7DD3FC]"
                >
                  Grant +{grantAmount} credits
                </button>
              </div>
            </section>

            <section className="p-5 rounded-xl bg-[#0F131B] border border-white/[0.08] space-y-4">
              <h2 className="text-sm font-display font-semibold text-white">
                Custom settings
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUpsertCustomSetting({
                    key: csKey || csLabel,
                    label: csLabel || csKey,
                    type: csType,
                    value:
                      csType === "boolean"
                        ? csValue === "true"
                        : csType === "number"
                        ? Number(csValue) || 0
                        : csValue,
                    category: csCategory || "General",
                  });
                }}
                className="space-y-2"
              >
                <input
                  type="text"
                  value={csLabel}
                  onChange={(e) => setCsLabel(e.target.value)}
                  placeholder="Setting name (e.g. Welcome Bonus)"
                  className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-600"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={csType}
                    onChange={(e) => {
                      const next = e.target.value as "text" | "number" | "boolean";
                      setCsType(next);
                      setCsValue(next === "boolean" ? "true" : next === "number" ? "0" : "");
                    }}
                    className="rounded-lg bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="boolean">Toggle</option>
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                  </select>
                  <input
                    type="text"
                    value={csCategory}
                    onChange={(e) => setCsCategory(e.target.value)}
                    placeholder="Category"
                    className="rounded-lg bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-xs text-white"
                  />
                </div>
                <div className="flex gap-2">
                  {csType === "boolean" ? (
                    <select
                      value={csValue}
                      onChange={(e) => setCsValue(e.target.value)}
                      className="flex-1 rounded-lg bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="true">Enabled (true)</option>
                      <option value="false">Disabled (false)</option>
                    </select>
                  ) : (
                    <input
                      type={csType === "number" ? "number" : "text"}
                      value={csValue}
                      onChange={(e) => setCsValue(e.target.value)}
                      placeholder="Value"
                      className="flex-1 rounded-lg bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-xs text-white"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={actionBusy === "custom" || !csLabel.trim()}
                    className="px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>

              <div className="divide-y divide-white/[0.06] border-t border-white/[0.06] max-h-52 overflow-y-auto">
                {customSettings.length === 0 ? (
                  <p className="py-4 text-[11px] text-slate-500 text-center">
                    No custom settings yet — add one here or ask Admin AI.
                  </p>
                ) : (
                  customSettings.map((cs) => (
                    <div key={cs.key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="text-slate-200 font-medium truncate">{cs.label}</p>
                        <p className="text-[11px] text-slate-500 font-mono truncate">
                          {cs.category} · {String(cs.value)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {cs.type === "boolean" && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpsertCustomSetting({
                                ...cs,
                                value: !cs.value,
                              })
                            }
                            className={`px-2 py-1 rounded text-[11px] font-medium ${
                              cs.value
                                ? "bg-[#7DD3FC]/15 text-[#7DD3FC]"
                                : "bg-white/[0.06] text-slate-400"
                            }`}
                          >
                            {cs.value ? "On" : "Off"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustomSetting(cs.key)}
                          aria-label={`Delete ${cs.label}`}
                          className="p-1 text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* PROMO CODES TAB */}
      {tab === "promos" && (
        <section className="p-5 rounded-xl bg-[#0F131B] border border-white/[0.08] space-y-5 max-w-2xl">
          <div className="flex items-center gap-2 border-b border-white/[0.06] pb-3">
            <Ticket className="w-4 h-4 text-[#7DD3FC]" />
            <h2 className="text-sm font-display font-semibold text-white">Promo codes</h2>
          </div>

          <form onSubmit={handleCreatePromo} className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={newPromoCode}
                onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                placeholder="CODE"
                className="col-span-2 rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs font-mono uppercase text-white placeholder:text-slate-600"
              />
              <input
                type="number"
                min={1}
                max={1000}
                value={newPromoCredits}
                onChange={(e) => setNewPromoCredits(Math.max(1, Number(e.target.value) || 10))}
                className="rounded-lg bg-[#090C11] border border-white/[0.08] px-2.5 py-2 text-xs font-mono text-white"
              />
            </div>
            <input
              type="text"
              value={newPromoNote}
              onChange={(e) => setNewPromoNote(e.target.value)}
              placeholder="Optional redemption message"
              className="w-full rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-600"
            />
            <label className="flex items-center justify-between gap-2 text-xs text-slate-300">
              <span>How many people can use it (0 = no limit)</span>
              <input
                type="number"
                min={0}
                max={100000}
                value={newPromoMaxUses}
                onChange={(e) => setNewPromoMaxUses(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 rounded-lg bg-[#090C11] border border-white/[0.08] px-3 py-2 text-xs font-mono text-white"
              />
            </label>
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPromoPro}
                  onChange={(e) => setNewPromoPro(e.target.checked)}
                  className="accent-[#7DD3FC] h-3.5 w-3.5 rounded"
                />
                Includes Pro Weekly
              </label>
              <button
                type="submit"
                disabled={actionBusy === "promo" || !newPromoCode.trim()}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#7DD3FC] text-[#0A0D12] text-xs font-semibold disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add code
              </button>
            </div>
          </form>

          <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
            {promoCodes.map((p) => {
              const redeemed = stats?.redeemedCodes?.includes(p.code);
              return (
                <div key={p.code} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-white">
                      {p.code}
                      <span className="ml-2 font-sans font-normal text-slate-400">
                        +{p.credits} credits{p.grantWeeklyPro ? " · Pro" : ""}
                        {redeemed ? " · Redeemed" : ""}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeletePromo(p.code)}
                    aria-label={`Delete promo ${p.code}`}
                    className="p-1.5 rounded text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TRACKS TAB */}
      {tab === "teach" && <TeachAiReview />}

      {tab === "tracks" && (
        <section className="rounded-xl bg-[#0F131B] border border-white/[0.08] overflow-hidden">
          {tracks.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No tracks generated yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] text-slate-500 font-medium">
                    <th className="px-5 py-3">Title</th>
                    <th className="px-4 py-3">Engine</th>
                    <th className="px-4 py-3">Format</th>
                    <th className="px-4 py-3 text-right">Size</th>
                    <th className="px-4 py-3 text-right">Downloads</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {tracks.map((track) => (
                    <tr key={track.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3 font-medium text-slate-200 max-w-[220px] truncate">
                        {track.title}
                      </td>
                      <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                        {engineLabel(track.model)}
                      </td>
                      <td className="px-4 py-3 font-mono uppercase text-slate-400">
                        {track.format}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-400 text-right">
                        {formatBytes(track.fileSizeBytes)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#7DD3FC] text-right">
                        {track.downloads || 0}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
 type="button"
                            onClick={() => onDownloadTrack(track)}
                            aria-label={`Download ${track.title}`}
                            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/[0.06]"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteTrack(track)}
                            aria-label={`Delete ${track.title}`}
                            className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
