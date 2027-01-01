import {
  Check,
  Compass,
  Download,
  FolderKanban,
  Heart,
  Library,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Music2,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AuthModal } from "./components/AuthModal";
import { keepAppFiles, usePwaInstall } from "./lib/pwa";
import { downloadTrackFile } from "./lib/download";
import { clearPendingPayment, readPendingPayment } from "./lib/pendingPayment";
import { FREE_MAX_DURATION_SEC, parseDurationTarget } from "./lib/duration";
import { ADD_TO_CLAUDE_URL } from "./lib/claudeLink";
import { isMissingPart, reopenWithNewVersion, takeUnfinished, type Unfinished } from "./lib/updated";
import { connectHf, disconnectHf, finishHf, hfAccount } from "./lib/hfSignIn";
import { addPart, emptyService, loadServices, saveServices } from "./lib/churchService";
import { dropSong, keepSong, keptUrl, loadKept } from "./lib/offlineSongs";
import { playFullOnError, playUrl, setSoundMode, soundMode, type SoundMode } from "./lib/liteAudio";
import type { HelperAction } from "../server/assistant";
import type { HelperOutcome } from "./components/HelperChat";
import type { SharedSong } from "../server/claudeConnector";
import { Mic2 } from "lucide-react";
import { EMPTY_PUBLIC_LINKS, fetchPublicLinks, type PublicLinks } from "./lib/publicLinks";
import { CreatePanel, type ComposerState } from "./components/CreatePanel";
import { GoogleLogo } from "./components/GoogleLogo";
import { LandingPage } from "./components/LandingPage";
import { LibraryView } from "./components/LibraryView";
import { LoadScreen } from "./components/LoadScreen";
import { TrackCard } from "./components/TrackCard";
import { WaveformPlayer } from "./components/WaveformPlayer";
import { LyricsNow } from "./components/LyricsNow";
import { EXPLORE_TEMPLATES } from "./data/presets";
import { readJsonResponse } from "./lib/safeJson";
import {
  auth,
  getAuthBearerHeader,
  isVerifiedAdminUser,
  resendVerificationEmail,
  signInWithGoogleFree,
  signOutAccount,
  syncUserProfile,
  testFirestoreConnection,
} from "./lib/firebase";
import type {
  AdminSettings,
  BillingStatus,
  PlanId,
  CustomSetting,
  EditType,
  ExploreTemplate,
  GenerationStep,
  ModelChoice,
  NavTab,
  OutputFormat,
  Track,
  Workspace,
} from "./types";

// Screens that are only needed after sign-in load as separate files, so the first page opens fast.
const AdminPanel = lazy(() => import("./components/AdminPanel").then((m) => ({ default: m.AdminPanel })));
const BillingModal = lazy(() => import("./components/BillingModal").then((m) => ({ default: m.BillingModal })));
const CommunityView = lazy(() => import("./components/CommunityView").then((m) => ({ default: m.CommunityView })));
const DonateModal = lazy(() => import("./components/DonateModal").then((m) => ({ default: m.DonateModal })));
const ExploreView = lazy(() => import("./components/ExploreView").then((m) => ({ default: m.ExploreView })));
const HelperChat = lazy(() => import("./components/HelperChat").then((m) => ({ default: m.HelperChat })));
const StudioView = lazy(() => import("./components/StudioView").then((m) => ({ default: m.StudioView })));
const TrackInspector = lazy(() => import("./components/TrackInspector").then((m) => ({ default: m.TrackInspector })));
const getOfflineScreens = () => void Promise.all([import("./components/TrackInspector"), import("./components/ServiceModal")]).then(keepAppFiles).catch(() => {});
const ServiceModal = lazy(() => import("./components/ServiceModal").then((m) => ({ default: m.ServiceModal })));
const ChordChart = lazy(() => import("./components/ChordChart").then((m) => ({ default: m.ChordChart })));
const ChoirTrainer = lazy(() => import("./components/ChoirTrainer").then((m) => ({ default: m.ChoirTrainer })));
const ConnectHfModal = lazy(() => import("./components/ConnectHfModal").then((m) => ({ default: m.ConnectHfModal })));
const TeachAiModal = lazy(() => import("./components/TeachAiModal").then((m) => ({ default: m.TeachAiModal })));
const WelcomeFlow = lazy(() => import("./components/WelcomeFlow").then((m) => ({ default: m.WelcomeFlow })));
const WorkspacesView = lazy(() => import("./components/WorkspacesView").then((m) => ({ default: m.WorkspacesView })));
const HelperIcon = Sparkles;

function ScreenLoading() {
  return (
    <div className="flex-1 flex items-center justify-center py-16 text-[#94A3B8]" role="status" aria-live="polite">
      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

const INITIAL_COMPOSER: ComposerState = {
  // Like Suno: new users start with one simple "describe your song" box.
  mode: "simple",
  description: "",
  title: "",
  stylePrompt:
    "Atmospheric modern gospel, soaring choir harmonies, Hammond B3 organ, warm felt piano, crisp live snare, 82 BPM",
  excludeStyles: "",
  lyrics: "",
  instrumental: false,
  vocalGender: "choir",
  voicePersona: "auto",
  weirdness: 40,
  styleInfluence: 75,
  structure: 60,
  referenceStrength: 60,
  durationTarget: "auto",
  outputFormat: "mp3",
  model: "ace-step",
  imageModel: "lyria-3.5",
  workspaceId: "default",
  generateCover: true,
};

const DEFAULT_BILLING: BillingStatus = {
  plan: "free",
  isAdmin: true,
  isUnlimited: true,
  creditsRemaining: 3,
  dailyFreeLimit: 3,
  nextDailyResetAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  renewsAt: null,
  totalGenerated: 0,
  demoMode: true,
  paystackEnabled: false,
  paymentProvider: "demo",
};

function formatShortReset(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return "soon";
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${mins}m`;
}

export default function App() {
  const [nav, setNav] = useState<NavTab>("create");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([
    { id: "default", name: "Main Studio", createdAt: new Date().toISOString() },
  ]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [billing, setBilling] = useState<BillingStatus>(DEFAULT_BILLING);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [customSettings, setCustomSettings] = useState<CustomSetting[]>([]);
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  /** The chord chart or the choir trainer of one song. */
  const [songTool, setSongTool] = useState<{ id: string; tool: "chords" | "choir" } | null>(null);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [loadingState, setLoadingState] = useState(true);
  // Someone mid-visit (or arriving from a Claude link) waits on the short boot screen so they land back in the app.
  // A first-time visitor sees the landing page immediately instead of a loading screen.
  const [entryPhase, setEntryPhase] = useState<"boot" | "landing" | "auth" | "intent" | "app">(() => {
    try {
      if (typeof window === "undefined") return "boot";
      if (/^\/(connect|service)$/.test(window.location.pathname)) window.sessionStorage.setItem("fg_entered", "1");
      const resumingVisit = window.sessionStorage.getItem("fg_entered") === "1";
      const fromClaudeLink = new URLSearchParams(window.location.search).has("song");
      return resumingVisit || fromClaudeLink ? "boot" : "landing";
    } catch {
      return "boot";
    }
  });
  const initialAuthEvaluatedRef = useRef(false);
  const pendingTemplateTargetRef = useRef<"create" | "studio" | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [feedSearch, setFeedSearch] = useState("");
  const [feedFilter, setFeedFilter] = useState<"all" | "vocal" | "instrumental" | "pinned" | "frost-synth" | "lyria">("all");
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const { canInstall, install: installApp } = usePwaInstall();

  const showToast = useCallback((text: string, type: "ok" | "err" = "ok") => {
    setToast({ type, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const [composer, setComposer] = useState<ComposerState>(INITIAL_COMPOSER);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationLabel, setGenerationLabel] = useState("Composing music...");
  const [generationSteps, setGenerationSteps] = useState<GenerationStep[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [lyriaOff, setLyriaOff] = useState(false);
  const [saveWarning, setSaveWarning] = useState("");
  const [showHelper, setShowHelper] = useState(false);
  /** Once opened, the helper stays loaded so an answer is never lost when the chat is closed. */
  const [helperLoaded, setHelperLoaded] = useState(false);
  const [helperAtSide, setHelperAtSide] = useState(false);
  const [studioCommand, setStudioCommand] = useState<string | null>(null);
  useEffect(() => {
    if (showHelper) setHelperLoaded(true);
  }, [showHelper]);
  const [hf, setHf] = useState(hfAccount);
  const [showConnect, setShowConnect] = useState(() => window.location.pathname === "/connect");
  const [showService, setShowService] = useState(() => window.location.pathname === "/service");
  const [offline, setOffline] = useState(false);
  const [keptIds, setKeptIds] = useState<Set<string>>(new Set());
  const [connectFailed, setConnectFailed] = useState(false);
  const [sound, setSound] = useState<SoundMode>(soundMode);
  const [publicLinks, setPublicLinks] = useState<PublicLinks>(EMPTY_PUBLIC_LINKS);
  const [showDonateModal, setShowDonateModal] = useState(false);
  const [showTeach, setShowTeach] = useState(false);

  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [studioTrackToLoad, setStudioTrackToLoad] = useState<Track | null>(null);
  const [studioBlueprintToLoad, setStudioBlueprintToLoad] = useState<ExploreTemplate | null>(null);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>("default");
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) || null,
    [tracks, activeTrackId]
  );

  const toolTrack = songTool ? tracks.find((t) => t.id === songTool.id) || null : null;
  const selectedTrack = useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) || null,
    [tracks, selectedTrackId]
  );

  const wsMap = useMemo(() => {
    const map = new Map<string, string>();
    workspaces.forEach((w) => map.set(w.id, w.name));
    return map;
  }, [workspaces]);

  const handleKeep = async (track: Track) => {
    if (!studioOwnerKey) return;
    try {
      if (keptIds.has(track.id)) {
        await dropSong(studioOwnerKey, track.id);
        // The player may hold the copy that is now gone.
        if (audioRef.current?.dataset.trackId === track.id && audioRef.current.src.startsWith("blob:")) {
          audioRef.current.pause();
          delete audioRef.current.dataset.trackId;
          setIsPlaying(false);
        }
        setKeptIds((prev) => new Set([...prev].filter((id) => id !== track.id)));
        showToast(`"${track.title}" was removed from this phone. It is still in your Library.`);
      } else {
        await keepSong(studioOwnerKey, track);
        setKeptIds((prev) => new Set(prev).add(track.id));
        getOfflineScreens();
        showToast(`"${track.title}" now plays without internet.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "That did not work. Please try again.", "err");
    }
  };

  const handleAddToService = (track: Track) => {
    const [first = emptyService(), ...rest] = loadServices();
    const next = addPart(first, { kind: "song", title: track.title, text: track.lyrics });
    if (!saveServices([next, ...rest])) return showToast("This phone has no room to save the service.", "err");
    setShowService(true);
  };

  const openConnect = () => {
    setHf(hfAccount());
    setConnectFailed(false);
    setShowConnect(true);
  };

  // Back from Hugging Face: put the typed words back and say what happened.
  useEffect(() => {
    void finishHf().then((back) => {
      if (!back) return;
      if (back.draft && typeof back.draft === "object") setComposer((prev) => ({ ...prev, ...(back.draft as Partial<ComposerState>) }));
      setHf(hfAccount());
      setConnectFailed(!back.ok);
      setShowConnect(true);
      setNav("create");
      if (back.ok) {
        setError(null);
        setErrorCode(null);
      }
    });
    // Runs once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void fetchPublicLinks().then(setPublicLinks);
  }, []);

  // A song sent from Claude (server/claudeConnector.ts): fill the boxes. The person presses the button themselves.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("song");
    if (!id) return;
    window.history.replaceState(null, "", "/");
    window.sessionStorage.setItem("fg_entered", "1");
    pendingTemplateTargetRef.current = "create";
    void fetch(`/api/shared-song/${encodeURIComponent(id)}`)
      .then(async (res) => {
        const song = await readJsonResponse<SharedSong & { error?: string }>(res);
        if (!res.ok) throw new Error(song.error);
        setComposer((prev) => ({
          ...prev,
          mode: "custom",
          model: "ace-step",
          outputFormat: "mp3",
          title: song.title,
          stylePrompt: song.style,
          lyrics: song.lyrics,
          excludeStyles: song.avoid,
          vocalGender: song.singer,
          instrumental: song.instrumental,
          durationTarget: "auto",
        }));
        setNav("create");
        showToast(`"${song.title}" arrived from Claude. Press Create Custom Song to have it sung.`);
      })
      .catch((err) => showToast((err instanceof Error && err.message) || "The song from Claude could not be opened. Please open the link again.", "err"));
    // Runs once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load this person's studio. Runs again when they sign in or out, because each
  // account (and each guest device) has its own tracks, credits and plan.
  const studioOwnerKey = authReady ? authUser?.uid || "guest" : null;
  useEffect(() => {
    if (!studioOwnerKey) return;
    let kept: Track[] = [];
    (async () => {
      try {
        kept = await loadKept(studioOwnerKey).catch(() => []);
        setKeptIds(new Set(kept.map((t) => t.id)));
        // These screens must already be on the phone when there is no internet.
        if (kept.length || loadServices().some((x) => x.parts.length)) window.setTimeout(getOfflineScreens, 4000);
        const res = await fetch("/api/state");
        if (!res.ok) return;
        setOffline(false);
        const data = await readJsonResponse<{
          workspaces: Workspace[];
          tracks: Track[];
          billing?: BillingStatus;
          settings?: AdminSettings;
          customSettings?: CustomSetting[];
          engines?: { lyriaOff?: boolean };
          keepsSongs?: boolean;
          ownerNote?: string;
        }>(res);
        setLyriaOff(data.engines?.lyriaOff === true);
        setSaveWarning(data.keepsSongs === false ? data.ownerNote || "yes" : "");
        if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          setWorkspaces(data.workspaces);
        }
        if (Array.isArray(data.tracks)) {
          setTracks(data.tracks);
        }
        if (data.billing) {
          setBilling(data.billing);
        }
        if (data.settings) {
          setSettings(data.settings);
        }
        if (Array.isArray(data.customSettings)) {
          setCustomSettings(data.customSettings);
        }
      } catch {
        // No internet: the songs kept on this phone can still be played.
        if (!navigator.onLine || kept.length) {
          setOffline(true);
          setTracks(kept);
        }
      } finally {
        setLoadingState(false);
      }
    })();
  }, [studioOwnerKey]);

  // Back from Flutterwave/Monnify checkout: check the payment with the server.
  const paymentCheckedRef = useRef(false);
  useEffect(() => {
    if (!authReady || !authUser || paymentCheckedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("pay");
    const pending = readPendingPayment();
    const provider =
      fromUrl === "flutterwave" || fromUrl === "monnify" || fromUrl === "opay" ? fromUrl : pending?.provider || null;
    const reference = params.get("ref") || pending?.reference || "";
    if (!provider || !reference) return;
    paymentCheckedRef.current = true;
    if (fromUrl) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    (async () => {
      try {
        const res = await fetch("/api/billing/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider, reference }),
        });
        const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
        if (res.ok) {
          clearPendingPayment();
          if (data.billing) setBilling(data.billing);
          showToast(data.message || "Payment confirmed.");
        } else if (fromUrl) {
          showToast(data.error || "We couldn't confirm the payment yet. Open Plans and tap \"I've paid\".", "err");
        }
      } catch {
        // offline: the Plans screen can check again
      }
    })();
  }, [authReady, authUser, showToast]);

  // Fast Firebase Auth check + initial landing/sign-in gate routing
  useEffect(() => {
    void testFirestoreConnection();
    const fallbackTimer = window.setTimeout(() => {
      if (!initialAuthEvaluatedRef.current) {
        initialAuthEvaluatedRef.current = true;
        setAuthReady(true);
        setEntryPhase((prev) => (prev === "boot" ? "landing" : prev));
      }
    }, 1500);

    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!initialAuthEvaluatedRef.current) {
        initialAuthEvaluatedRef.current = true;
        window.clearTimeout(fallbackTimer);
        const alreadyInSession =
          typeof window !== "undefined" &&
          window.sessionStorage.getItem("fg_entered") === "1";
        // Someone who came from a Claude link and is not signed in goes straight to the sign-in page.
        const decided = user && alreadyInSession ? "app" : !user && pendingTemplateTargetRef.current ? "auth" : "landing";
        // Keep the screen they already moved to (for example the sign-in page) if they were quicker than Firebase.
        setEntryPhase((prev) => (prev === "boot" || prev === "landing" ? decided : prev));
      }
      if (user) {
        void syncUserProfile(user).catch(() => {});
      }
    });
    return () => {
      window.clearTimeout(fallbackTimer);
      unsub();
    };
  }, []);

  const handleSignInGoogle = useCallback(async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setError(null);
    setErrorCode(null);
    try {
      const user = await signInWithGoogleFree();
      if (user) {
        setAuthUser(user);
        setShowAuthModal(false);
        const pendingTarget = pendingTemplateTargetRef.current;
        if (pendingTarget) {
          pendingTemplateTargetRef.current = null;
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("fg_entered", "1");
          }
          setNav(pendingTarget);
          setEntryPhase("app");
        } else {
          setEntryPhase((prev) => (prev === "auth" ? "intent" : prev));
        }
        showToast(
          isVerifiedAdminUser(user)
            ? `Welcome back, ${user.displayName?.split(" ")[0] || "Admin"}!`
            : `Signed in as ${user.displayName || user.email}`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not complete Google Sign-In.";
      showToast(msg, "err");
    } finally {
      setAuthBusy(false);
    }
  }, [authBusy, showToast]);

  const handleEmailAuthSuccess = useCallback(
    (user: User, message: string) => {
      setAuthUser(user);
      setShowAuthModal(false);
      const pendingTarget = pendingTemplateTargetRef.current;
      if (pendingTarget) {
        pendingTemplateTargetRef.current = null;
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem("fg_entered", "1");
        }
        setNav(pendingTarget);
        setEntryPhase("app");
      } else {
        setEntryPhase((prev) => (prev === "auth" ? "intent" : prev));
      }
      showToast(message);
    },
    [showToast]
  );

  const handleResendVerification = useCallback(async () => {
    if (resendingVerify) return;
    setResendingVerify(true);
    try {
      await resendVerificationEmail();
      showToast("Verification email sent. Check your inbox.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not send verification email.",
        "err"
      );
    } finally {
      setResendingVerify(false);
    }
  }, [resendingVerify, showToast]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutAccount();
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("fg_entered");
      }
      setAuthUser(null);
      setEntryPhase("landing");
      showToast("Signed out.");
    } catch {
      // Ignore transient sign-out errors
    }
  }, [showToast]);

  // Elapsed timer during real generation
  useEffect(() => {
    if (isGenerating) {
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } else if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, [isGenerating]);

  // Sync audio playback when active track changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeTrack) return;
    if (audio.dataset.trackId !== activeTrack.id) {
      audio.src = keptUrl(activeTrack.id) || playUrl(activeTrack.audioUrl);
      playFullOnError(audio, activeTrack.audioUrl);
      audio.dataset.trackId = activeTrack.id;
      audio.load();
    }
    if (isPlaying) {
      audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, [activeTrack, isPlaying]);

  const handlePlay = useCallback(
    (track: Track) => {
      if (activeTrackId === track.id) {
        setIsPlaying((p) => !p);
      } else {
        setActiveTrackId(track.id);
        setIsPlaying(true);
      }
    },
    [activeTrackId]
  );

  const handleNext = useCallback(() => {
    if (tracks.length === 0) return;
    if (shuffle && tracks.length > 1) {
      const candidates = tracks.filter((t) => t.id !== activeTrackId);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (pick) {
        setActiveTrackId(pick.id);
        setIsPlaying(true);
      }
      return;
    }
    const idx = tracks.findIndex((t) => t.id === activeTrackId);
    const next = tracks[(idx + 1) % tracks.length];
    if (next) {
      if (next.id === activeTrackId && audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => setIsPlaying(false));
      }
      setActiveTrackId(next.id);
      setIsPlaying(true);
    }
  }, [tracks, activeTrackId, shuffle]);

  const handleTrackEnded = useCallback(() => {
    if (tracks.length <= 1) {
      setIsPlaying(false);
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      return;
    }
    handleNext();
  }, [tracks.length, handleNext]);

  const handlePrev = useCallback(() => {
    if (tracks.length === 0) return;
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      return;
    }
    const idx = tracks.findIndex((t) => t.id === activeTrackId);
    const prev = tracks[(idx - 1 + tracks.length) % tracks.length];
    if (prev) {
      if (prev.id === activeTrackId && audio) {
        audio.currentTime = 0;
        audio.play().catch(() => setIsPlaying(false));
      }
      setActiveTrackId(prev.id);
      setIsPlaying(true);
    }
  }, [tracks, activeTrackId]);

  const handleOpenInStudio = useCallback((track: Track) => {
    setIsPlaying(false);
    if (audioRef.current) audioRef.current.pause();
    setSelectedTrackId(null);
    setStudioTrackToLoad(track);
    setNav("studio");
    setMobileMenuOpen(false);
  }, []);

  // Global keyboard shortcuts (Space play/pause, Left/Right seek)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (nav === "studio") return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space" && activeTrack) {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.code === "ArrowRight" && audioRef.current) {
        audioRef.current.currentTime = Math.min(
          audioRef.current.duration || 0,
          audioRef.current.currentTime + 5
        );
      } else if (e.code === "ArrowLeft" && audioRef.current) {
        audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTrack, nav]);

  // Generate song via real-time SSE stream (FrostSynth Free AI or Lyria 4)
  // Real singing for free: the song and its cover are made from this browser (src/lib/freeSinger.ts).
  const songNow = useRef<ComposerState | null>(null);
  const work = useRef<Unfinished>({ composer: null, nav: "create", helper: false });
  work.current = { composer, nav, helper: showHelper };
  const fetchingEarly = useRef(false);
  useEffect(() => {
    // A part of the page is gone because a new version was published. Open again and go on.
    const missing = (e: Event) => {
      // Never interrupt somebody for a part they have not asked for yet.
      if (fetchingEarly.current) return;
      if (reopenWithNewVersion({ ...work.current, ...(songNow.current ? { song: songNow.current } : {}) })) e.preventDefault();
    };
    window.addEventListener("vite:preloadError", missing);
    return () => window.removeEventListener("vite:preloadError", missing);
  }, []);
  // Fetch the singer early, so a page that stays open for hours can still sing.
  useEffect(() => {
    if (entryPhase !== "app" || nav !== "create") return;
    const timer = window.setTimeout(() => {
      if (songNow.current) return;
      fetchingEarly.current = true;
      void import("./lib/freeSinger")
        .then((m) => m.getReady())
        .catch(() => {})
        .finally(() => (fetchingEarly.current = false));
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [entryPhase, nav]);
  const unfinished = useRef<Unfinished | null | undefined>(undefined);
  useEffect(() => {
    if (unfinished.current === undefined) {
      unfinished.current = takeUnfinished();
      const back = unfinished.current;
      if (!back) return;
      if (back.composer && typeof back.composer === "object") setComposer((prev) => ({ ...prev, ...(back.composer as Partial<ComposerState>) }));
      setNav(back.nav as NavTab);
      setShowHelper(back.helper);
      showToast(back.song ? "FrostGospel was updated. Your song is starting again." : "FrostGospel was updated. Your work is still here.");
    }
    if (!authReady || !unfinished.current?.song) return;
    const song = unfinished.current.song as ComposerState;
    unfinished.current = null;
    void runFreeSinger(song);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady]);

  const [wordsOpen, setWordsOpen] = useState(false);
  const keepLineTimes = (id: string, lineTimes: number[]) => setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, lineTimes } : t)));

  const rateSong = (track: Track, rating: 1 | -1 | 0, ratingWhy: NonNullable<Track["ratingWhy"]>) => {
    const old = { rating: track.rating, ratingWhy: track.ratingWhy };
    const put = (v: Partial<Track>) => setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, ...v } : t)));
    put({ rating: rating || undefined, ratingWhy: rating ? ratingWhy : undefined });
    void fetch(`/api/tracks/${track.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rating, ratingWhy }) })
      .then((r) => {
        if (!r.ok) throw new Error();
      })
      .catch(() => {
        put(old);
        showToast("Your rating could not be saved. Please try again.", "err");
      });
  };

  /** Sings an MP3 again with the person's own voice. Gives back what to say when it did not work: the first singer's song is kept then. */
  const putVoiceIn = async (
    song: Blob,
    voice: File,
    step: (id: string, label: string, detail: string, status: GenerationStep["status"]) => void
  ): Promise<Blob | string> => {
    const label = "Putting your voice in the song";
    step("voice", label, "The same tune, sung with your voice", "active");
    try {
      const { singWithMyVoice } = await import("./lib/myVoice");
      const mine = await singWithMyVoice(song, voice, (text) => step("voice", label, text || "The same tune, sung with your voice", "active"));
      step("voice", label, "Ready", "done");
      return mine;
    } catch (err) {
      const { limitWait } = await import("./lib/freeSinger");
      const why = err instanceof Error ? err.message : "";
      console.warn("My voice:", why);
      const wait = limitWait(why);
      const next = "Open the song and press Sing this with my voice to try again.";
      const say = wait === null ? `Your voice could not be put in this time. ${next}` : `Your voice could not be put in: today's free time is finished${wait ? `, more in about ${wait}` : ""}. ${next}`;
      step("voice", label, say, "error");
      return say;
    }
  };

  const runFreeSinger = async (c: ComposerState, voice?: File) => {
    const simple = c.mode !== "custom";
    const step = (id: string, label: string, detail: string, status: GenerationStep["status"]) =>
      setGenerationSteps((prev) =>
        prev.some((s) => s.id === id) ? prev.map((s) => (s.id === id ? { ...s, label, detail, status } : s)) : [...prev, { id, label, detail, status }]
      );
    setError(null);
    setErrorCode(null);
    const idea = c.description.trim();
    if (simple ? !idea : !c.stylePrompt.trim() && !c.lyrics.trim()) {
      setError(simple ? "Please describe the song you want to create." : "Please enter a style or lyrics.");
      return;
    }
    // Said before the singing starts, so nobody waits for a song that cannot be kept.
    if (!authUser && tracks.length >= 3) {
      setShowAuthModal(true);
      return showToast("Please sign in to keep more songs. It is free.", "err");
    }
    if (authUser && !billing.isUnlimited && billing.libraryRoom && tracks.length >= billing.libraryRoom)
      return showToast(`Your Library is full (${billing.libraryRoom} songs). Download and delete some songs, then try again.`, "err");
    setGenerationSteps([]);
    setGenerationLabel("Making your song...");
    setIsGenerating(true);
    songNow.current = c;
    try {
      let { title, lyrics, stylePrompt } = c;
      if (simple || (!c.instrumental && !lyrics.trim())) {
        step("words", "Writing the words", "Lyrics and style for your idea", "active");
        const res = await fetch("/api/lyrics/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic: simple ? idea : title, style: simple ? idea.slice(0, 300) : stylePrompt }),
        });
        const made = await readJsonResponse<{ title?: string; lyrics?: string; stylePrompt?: string; error?: string }>(res);
        if (!res.ok || !made.lyrics) throw new Error(made.error || "The words could not be written. Please try again.");
        lyrics = made.lyrics;
        title = title.trim() || made.title || "";
        if (simple) stylePrompt = made.stylePrompt || idea;
        step("words", "Writing the words", "Ready", "done");
      }
      step("singing", "Singing and playing", "The free engine is making your song, often under a minute", "active");
      const { FreeLimitError, makeFreeSong } = await import("./lib/freeSinger");
      const target = parseDurationTarget(c.durationTarget);
      let song;
      try {
        song = await makeFreeSong(
          { style: stylePrompt, lyrics, seconds: Math.min(FREE_MAX_DURATION_SEC, target.totalSec), auto: target.isAuto, instrumental: c.instrumental },
          c.vocalGender,
          (text) => step("singing", "Singing and playing", text || "The free engine is making your song, often under a minute", "active")
        );
      } catch (err) {
        setErrorCode(err instanceof FreeLimitError ? "SINGER_LIMIT" : "SINGER_BUSY");
        throw err;
      }
      step("singing", "Singing and playing", song.note || "Ready", "done");
      const sungAgain = voice && !c.instrumental ? await putVoiceIn(song.mp3, voice, step) : null;
      const mine = sungAgain instanceof Blob ? sungAgain : null;
      const sorry = typeof sungAgain === "string" ? sungAgain : "";
      if (sorry) showToast(sorry, "err");
      step("saving", "Finishing", "Saving to your Library", "active");
      const form = new FormData();
      form.append("audio", mine || song.mp3, "song.mp3");
      for (const [k, v] of Object.entries({
        title,
        durationSec: String(song.durationSec),
        stylePrompt,
        prompt: simple ? idea : stylePrompt,
        // Keep the words as they are really sung, with every chorus in its place.
        lyrics: c.instrumental ? "" : song.sung,
        excludeStyles: c.excludeStyles,
        instrumental: String(c.instrumental),
        vocalGender: c.vocalGender,
        workspaceId: c.workspaceId,
        engine: mine ? `${song.engine}+my-voice` : song.engine,
      }))
        form.append(k, v);
      const res = await fetch("/api/tracks/save-generated", { method: "POST", body: form });
      const created = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(created.error || "The song could not be saved.");
      step("saving", "Finishing", "Ready to play", "done");
      setTracks((prev) => [created, ...prev]);
      setActiveTrackId(created.id);
      setSelectedTrackId(created.id);
      setIsPlaying(true);
      // The cover comes after the song: both use the same free time, and the song matters more.
      if (c.generateCover) void handleRegenerateCover(created, true).then(() => sorry && showToast(sorry, "err"));
    } catch (err) {
      setGenerationSteps((prev) => prev.map((s) => (s.status === "active" ? { ...s, status: "error" } : s)));
      setError(isMissingPart(err) ? "FrostGospel was just updated. Refresh this page, then press Create again." : err instanceof Error ? err.message : "The song could not be made.");
    } finally {
      songNow.current = null;
      setIsGenerating(false);
    }
  };

  const runStreamGeneration = async (overrideModel?: ModelChoice, c: ComposerState = composer) => {
    const modelToUse = overrideModel ?? c.model;
    if (modelToUse === "ace-step") {
      await runFreeSinger(c);
      return;
    }
    const formatToUse: OutputFormat =
      modelToUse === "frost-synth"
        ? "wav"
        : modelToUse === "lyria-3-clip-preview"
        ? "mp3"
        : c.outputFormat;

    setError(null);
    setErrorCode(null);
    setGenerationLabel(
      modelToUse === "frost-synth"
        ? "FrostSynth composing..."
        : modelToUse === "lyria-3-clip-preview"
        ? "Generating 30s clip..."
        : "Composing full song..."
    );
    setGenerationSteps(
      modelToUse === "frost-synth"
        ? [
            { id: "thinking", label: "Thinking", detail: "Preparing musical blueprint", status: "active" },
            { id: "composing", label: "Composing score", status: "pending" },
            { id: "synthesizing", label: "Rendering audio", status: "pending" },
            { id: "mastering", label: "Finalizing", status: "pending" },
          ]
        : [
            { id: "thinking", label: "Thinking", detail: "Preparing lyrics & metatags", status: "active" },
            { id: "composing", label: "Composing vocals & mix", status: "pending" },
            { id: "mastering", label: "Finalizing", status: "pending" },
          ]
    );
    setIsGenerating(true);

    try {
      const authHeaders = await getAuthBearerHeader();
      const res = await fetch("/api/tracks/generate-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          mode: c.mode === "custom" ? "custom" : "simple",
          description: c.description,
          title: c.title,
          stylePrompt: c.stylePrompt,
          excludeStyles: c.excludeStyles,
          lyrics: c.lyrics,
          instrumental: c.instrumental,
          vocalGender: c.vocalGender,
          voicePersona: c.voicePersona,
          weirdness: c.weirdness,
          styleInfluence: c.styleInfluence,
          structure: c.structure,
          durationTarget: c.durationTarget,
          outputFormat: formatToUse,
          model: modelToUse,
          workspaceId: c.workspaceId,
          generateCover: c.generateCover,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await readJsonResponse<{ error?: string }>(res).catch(() => ({} as { error?: string }));
        throw new Error(errData.error || "Failed to start generation stream.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";

        for (const frame of frames) {
          const eventMatch = frame.match(/^event:\s*(.+)$/m);
          const dataMatch = frame.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const eventType = eventMatch[1].trim();
          const payload = JSON.parse(dataMatch[1]);

          if (eventType === "step") {
            const step = payload as GenerationStep;
            setGenerationLabel(`${step.label}...`);
            setGenerationSteps((prev) => {
              const exists = prev.some((s) => s.id === step.id);
              if (!exists) return [...prev, step];
              return prev.map((s) => (s.id === step.id ? { ...s, ...step } : s));
            });
          } else if (eventType === "complete") {
            const created = payload.track as Track;
            setTracks((prev) => [created, ...prev]);
            if (payload.billing) setBilling(payload.billing as BillingStatus);
            setActiveTrackId(created.id);
            setSelectedTrackId(created.id);
            setIsPlaying(true);
          } else if (eventType === "error") {
            const code = typeof payload.code === "string" ? payload.code : "GENERATION_FAILED";
            setErrorCode(code);
            setError(payload.message || "Generation failed.");
            setGenerationSteps((prev) =>
              prev.map((s) => (s.status === "active" ? { ...s, status: "error" } : s))
            );
            if (code === "CREDITS_EXHAUSTED") {
              setShowBillingModal(true);
            } else if (code === "SIGN_IN_REQUIRED") {
              setShowAuthModal(true);
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateTrack = async () => {
    await runStreamGeneration();
  };

  const handleSwitchToFreeAndGenerate = () => {
    // Lyria is off: use the free singer. The free singer is finished for today: use instant music.
    const next: ModelChoice = errorCode === "QUOTA_EXHAUSTED" ? "ace-step" : "frost-synth";
    setComposer((prev) => ({ ...prev, model: next, outputFormat: next === "ace-step" ? "mp3" : "wav" }));
    runStreamGeneration(next).catch(() => {});
  };

  const refreshBilling = useCallback(async () => {
    try {
      const res = await fetch("/api/billing/status");
      if (!res.ok) return;
      const data = await readJsonResponse<BillingStatus>(res);
      setBilling(data);
    } catch {
      // ignore non-fatal billing sync failure
    }
  }, []);

  const handleTryPlan = async (plan: PlanId | null): Promise<string> => {
    const res = await fetch("/api/billing/activate", { method: "POST", headers: { ...(await getAuthBearerHeader()), "Content-Type": "application/json" }, body: JSON.stringify({ plan }) });
    const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
    if (!res.ok) throw new Error(data.error || "That did not work.");
    if (data.billing) setBilling(data.billing);
    return data.message || "Done.";
  };

  const handleRedeemCode = async (code: string): Promise<string> => {
    const res = await fetch("/api/billing/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const data = await readJsonResponse<{ error?: string; billing?: BillingStatus; message?: string }>(res);
    if (!res.ok) throw new Error(data.error || "Invalid promo code.");
    if (data.billing) setBilling(data.billing);
    return data.message || "Credits added.";
  };

  // Generate from Image
  const handleGenerateFromImage = async (file: File) => {
    setError(null);
    setGenerationLabel("Scoring image...");
    setIsGenerating(true);
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("prompt", composer.description);
      form.append("title", composer.title);
      form.append("instrumental", String(composer.instrumental));
      form.append("model", composer.imageModel);
      form.append("workspaceId", composer.workspaceId);

      const res = await fetch("/api/tracks/generate-image", {
        method: "POST",
        body: form,
      });
      const data = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Failed to score image.");
      const created = data as Track;
      setTracks((prev) => [created, ...prev]);
      setActiveTrackId(created.id);
      setSelectedTrackId(created.id);
      setIsPlaying(true);
      void refreshBilling();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image-to-music failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Generate from Instrumental Reference Upload
  const handleGenerateFromReference = async (file: File) => {
    setError(null);
    setGenerationLabel("Arranging reference...");
    setIsGenerating(true);
    try {
      const form = new FormData();
      form.append("audio", file);
      form.append("prompt", composer.description);
      form.append("title", composer.title);
      form.append("outputFormat", composer.outputFormat);
      form.append("workspaceId", composer.workspaceId);
      form.append("generateCover", String(composer.generateCover));
      form.append("referenceStrength", String(composer.referenceStrength));

      const res = await fetch("/api/tracks/generate-reference", {
        method: "POST",
        body: form,
      });
      const data = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Failed to arrange audio reference.");
      const created = data as Track;
      setTracks((prev) => [created, ...prev]);
      setActiveTrackId(created.id);
      setSelectedTrackId(created.id);
      setIsPlaying(true);
      void refreshBilling();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audio arrangement failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Generate song inspired by user's dropped voice ("for the AI ear") or layered recording
  const handleGenerateWithVoice = async (
    file: File,
    voiceUsage: "my-voice" | "ai-ear" | "blend-recording" = "ai-ear"
  ) => {
    setError(null);
    setErrorCode(null);
    const mine = voiceUsage === "my-voice" ? file : undefined;
    let sayer = composer.vocalGender;
    if (mine) {
      const { checkVoiceFile } = await import("./lib/myVoice");
      const heard = await checkVoiceFile(mine).catch(() => null);
      if (heard?.problem) return setError(heard.problem);
      if (heard) sayer = heard.singer;
      // With words or an idea there is nothing to guess: sing them at once with this voice.
      if (composer.mode === "custom" ? composer.lyrics.trim() || composer.stylePrompt.trim() : composer.description.trim()) {
        await runFreeSinger({ ...composer, vocalGender: sayer, instrumental: false, model: "ace-step" }, mine);
        return;
      }
    }
    setGenerationLabel(
      voiceUsage !== "blend-recording"
        ? "AI listening to your voice & studying style..."
        : "Layering your voice with studio band..."
    );
    setIsGenerating(true);
    try {
      const form = new FormData();
      form.append("audio", file);
      form.append("voiceUsage", mine ? "ai-ear" : voiceUsage);
      form.append("title", composer.title);
      form.append("description", composer.description);
      form.append("stylePrompt", composer.stylePrompt);
      form.append("excludeStyles", composer.excludeStyles);
      form.append("lyrics", composer.lyrics);
      form.append("vocalGender", composer.vocalGender);
      form.append("voicePersona", composer.voicePersona);
      form.append("weirdness", String(composer.weirdness));
      form.append("styleInfluence", String(composer.styleInfluence));
      form.append("structure", String(composer.structure));
      form.append("durationTarget", composer.durationTarget);
      form.append("model", mine ? "ace-step" : composer.model);
      form.append("workspaceId", composer.workspaceId);
      form.append("generateCover", String(composer.generateCover));

      const res = await fetch("/api/tracks/generate-with-voice", {
        method: "POST",
        body: form,
      });
      const data = await readJsonResponse<Track & { error?: string; code?: string; plan?: Partial<ComposerState> }>(res);
      if (!res.ok) {
        if (data.code) setErrorCode(data.code);
        else if (res.status === 429) setErrorCode("QUOTA_EXHAUSTED");
        throw new Error(data.error || "Failed to generate song from your voice.");
      }
      if (data.plan) {
        // The AI has heard the voice and written the song. The free singer now sings it.
        const next: ComposerState = { ...composer, ...data.plan, mode: "custom", instrumental: false, model: "ace-step", ...(mine ? { vocalGender: sayer } : {}) };
        setComposer(next);
        await runFreeSinger(next, mine);
        return;
      }
      const created = data as Track;
      setTracks((prev) => [created, ...prev]);
      setActiveTrackId(created.id);
      setSelectedTrackId(created.id);
      setIsPlaying(true);
      void refreshBilling();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice-inspired generation failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Multi-turn edit (Extend / Inpaint / Stem / Lyrics)
  const handleEditTrack = async (
    track: Track,
    payload: {
      editType: EditType;
      instruction: string;
      startTime?: string;
      endTime?: string;
      direction?: "extend" | "prepend";
      different?: number;
      outputFormat?: OutputFormat;
    }
  ) => {
    setIsEditing(true);
    try {
      const res = await fetch(`/api/tracks/${track.id}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Edit failed.");
      const created = data as Track;
      setTracks((prev) => [created, ...prev]);
      setActiveTrackId(created.id);
      setSelectedTrackId(created.id);
      setIsPlaying(true);
      void refreshBilling();
    } finally {
      setIsEditing(false);
    }
  };

  const handleRegenerateCover = async (track: Track, quiet = false) => {
    try {
      const { makeFreeCover } = await import("./lib/freeSinger");
      const cover = await makeFreeCover({ title: track.title, style: track.stylePrompt, lyrics: track.lyrics });
      const form = new FormData();
      form.append("cover", cover, "cover.jpg");
      const res = await fetch(`/api/tracks/${track.id}/cover-file`, { method: "POST", body: form });
      const updated = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(updated.error || "The new cover could not be saved.");
      setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      showToast(`New cover ready for "${track.title}".`);
    } catch (err) {
      // A new song already has a ready-made cover, so a failed first drawing is not worth an alarm.
      if (!quiet) showToast(err instanceof Error ? err.message : "Could not make a new cover.", "err");
    }
  };

  /**
   * Carries out what the AI helper chose, from the short list in server/assistant.ts. Small steps happen at once and
   * can be undone. Deleting a song or showing it to everybody waits for the person's own press.
   */
  const runHelperActions = (actions: HelperAction[]): HelperOutcome => {
    const done: string[] = [];
    const confirm: HelperOutcome["confirm"] = [];
    const undos: Array<() => void> = [];
    const before = composer;
    let next = composer;
    let moved = false;
    // All changes to one song go in one request. Two at the same time can overwrite each other.
    const changes = new Map<string, Partial<Track>>();
    const old = new Map<string, Partial<Track>>();
    const change = (song: Track, to: Partial<Track>, from?: Partial<Track>) => {
      changes.set(song.id, { ...changes.get(song.id), ...to });
      if (from) old.set(song.id, { ...old.get(song.id), ...from });
    };
    const go = (page: NavTab) => {
      setNav(page);
      moved = true;
    };
    for (const a of actions) {
      if (a.type === "open_page") {
        if (a.page === "teach") setShowTeach(true);
        else if (a.page === "connect") setShowConnect(true);
        else if (a.page === "service") setShowService(true);
        else if (a.page === "donate") setShowDonateModal(true);
        else if (a.page === "credits") setShowBillingModal(true);
        else go(a.page);
        moved = true;
        done.push(`Opened ${{ teach: "Teach our AI", donate: "Support", credits: "Plans and credits", connect: "Get more free songs", service: "Church service" }[a.page as string] || a.page.charAt(0).toUpperCase() + a.page.slice(1)}`);
      } else if (a.type === "fill_song") {
        const engine = a.engine ? ({ free_singer: "ace-step", instant: "frost-synth", lyria: "lyria-4" } as const)[a.engine] : next.model;
        next = {
          ...next,
          mode: "custom",
          title: a.title ?? next.title,
          stylePrompt: a.style ?? next.stylePrompt,
          lyrics: a.lyrics ?? next.lyrics,
          excludeStyles: a.exclude ?? next.excludeStyles,
          vocalGender: a.singer ?? next.vocalGender,
          instrumental: a.instrumental ?? next.instrumental,
          durationTarget: a.seconds ? `${a.seconds} seconds` : a.lyrics ? "auto" : next.durationTarget,
          model: engine,
          outputFormat: engine === "frost-synth" ? "wav" : engine === "ace-step" ? "mp3" : next.outputFormat,
        };
        setComposer(next);
        undos.push(() => setComposer(before));
        go("create");
        done.push("Filled in the Create page");
      } else if (a.type === "make_song") {
        go("create");
        if (isGenerating) done.push("Another song is still being made, so this one has not started");
        else {
          void runStreamGeneration(undefined, next);
          done.push("Started making the song");
        }
      } else if (a.type === "player") {
        if (a.do === "pause") setIsPlaying(false);
        else if (!tracks.length || (a.do === "resume" && !activeTrack)) {
          done.push("There is no song to play yet");
          continue;
        } else if (a.do === "resume") setIsPlaying(true);
        else if (a.do === "next") handleNext();
        else handlePrev();
        done.push({ pause: "Paused the music", resume: "Playing again", next: "Went to the next song", previous: "Went back" }[a.do]);
      } else if (a.type === "studio_do") {
        setStudioCommand(a.instruction);
        setIsPlaying(false);
        go("studio");
        done.push(`Told the Studio: ${a.instruction}`);
      } else if (a.type === "create_workspace") {
        void handleCreateWorkspace(a.name);
        done.push(`Made the workspace "${a.name}"`);
      } else {
        const song = tracks.find((t) => t.id === a.songId);
        if (!song) {
          done.push("That song is not in your Library any more");
          continue;
        }
        const name = `"${song.title}"`;
        if (a.type === "delete_song")
          confirm.push({ question: `Delete ${name}? It cannot be brought back.`, button: "Delete the song", danger: true, run: async () => ((await handleDeleteTrack(song)) ? `Deleted ${name}` : `${name} could not be deleted. Please try again`) });
        else if (a.type === "share_song") {
          if (song.isPublic) done.push(`${name} is already in the Community`);
          else confirm.push({ question: `Put ${name} in the Community? Everybody can then hear it.`, button: "Share the song", run: async () => ((await handleTogglePublic(song)) ? `${name} is now in the Community` : `${name} could not be shared. Please try again`) });
        } else if (a.type === "unshare_song") {
          if (song.isPublic) void handleTogglePublic(song);
          done.push(song.isPublic ? `Making ${name} private again` : `${name} is already private`);
        } else if (a.type === "rename_song") {
          change(song, { title: a.title }, { title: song.title });
          done.push(`Renamed ${name} to "${a.title}"`);
        } else if (a.type === "like_song" || a.type === "pin_song") {
          change(song, a.type === "like_song" ? { liked: a.on } : { pinned: a.on });
          done.push(`${a.type === "like_song" ? (a.on ? "Liked" : "Took the like off") : a.on ? "Pinned" : "Unpinned"} ${name}`);
        } else if (a.type === "move_song") {
          change(song, { workspaceId: a.workspaceId }, { workspaceId: song.workspaceId });
          done.push(`Moved ${name} to ${wsMap.get(a.workspaceId) || "the workspace"}`);
        } else if (a.type === "make_cover") {
          void handleRegenerateCover(song);
          done.push(`Drawing a new cover for ${name}`);
        } else if (a.type === "download_song") {
          void handleDownloadTrack(song);
          done.push(`Downloading ${name}`);
        } else if (a.type === "reuse_song") {
          next = { ...next, mode: "custom", title: song.title, stylePrompt: song.stylePrompt, excludeStyles: song.excludeStyles, lyrics: song.lyrics, instrumental: song.instrumental && !song.lyrics, vocalGender: song.vocalGender };
          setComposer(next);
          undos.push(() => setComposer(before));
          go("create");
          done.push(`Put the words and style of ${name} in the Create page`);
        } else if (a.type === "show_chords" || a.type === "choir_parts") {
          if (a.type === "choir_parts" && song.instrumental) done.push(`${name} has no singing, so it has no choir parts`);
          else {
            openSongTool(song, a.type === "show_chords" ? "chords" : "choir");
            done.push(a.type === "show_chords" ? `Opened the chords of ${name}` : `Opened the choir parts of ${name}`);
          }
        } else if (a.type === "open_in_studio") {
          handleOpenInStudio(song);
          moved = true;
          done.push(`Opened ${name} in the Studio`);
        } else {
          go("library");
          setSelectedTrackId(song.id);
          if (a.type === "play_song") {
            setActiveTrackId(song.id);
            setIsPlaying(true);
          }
          done.push(a.type === "play_song" ? `Playing ${name}` : `Opened ${name}`);
        }
      }
    }
    changes.forEach((to, id) => void patchTrack(id, to));
    if (old.size) undos.push(() => old.forEach((from, id) => void patchTrack(id, from)));
    return { done, confirm, moved, ...(undos.length ? { undo: () => undos.forEach((u) => u()) } : {}) };
  };

  const handleTogglePublic = async (track: Track): Promise<boolean> => {
    if (!authUser) {
      setShowAuthModal(true);
      return false;
    }
    const publish = !track.isPublic;
    try {
      const res = await fetch("/api/social/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trackId: track.id,
          publish,
          displayName: authUser.displayName || authUser.email?.split("@")[0] || "Creator",
        }),
      });
      const data = await readJsonResponse<{ error?: string }>(res).catch(() => ({ error: "" }));
      if (!res.ok) throw new Error(data.error || "Could not update sharing.");
      setTracks((prev) => prev.map((t) => (t.id === track.id ? { ...t, isPublic: publish } : t)));
      showToast(publish ? `"${track.title}" is now in the Community.` : `"${track.title}" is private again.`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update sharing.", "err");
      return false;
    }
  };

  const patchTrack = async (id: string, body: Partial<Track>) => {
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...body } : t)));
    try {
      const res = await fetch(`/api/tracks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Update failed");
      const updated = await readJsonResponse<Track>(res);
      setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch {
      // Reload clean state on mismatch
      fetch("/api/state")
        .then((r) => readJsonResponse<{ tracks?: Track[] }>(r))
        .then((d) => {
          if (Array.isArray(d.tracks)) setTracks(d.tracks);
        })
        .catch(() => {});
    }
  };

  const handleDeleteTrack = async (track: Track): Promise<boolean> => {
    setTracks((prev) => prev.filter((t) => t.id !== track.id));
    if (activeTrackId === track.id) {
      setActiveTrackId(null);
      setIsPlaying(false);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        delete audioRef.current.dataset.trackId;
      }
    }
    if (selectedTrackId === track.id) setSelectedTrackId(null);
    try {
      const res = await fetch(`/api/tracks/${track.id}`, { method: "DELETE" });
      if (!res.ok) {
        showToast("Track removed from view.", "err");
      } else {
        showToast(`Deleted "${track.title}".`);
      }
      return res.ok;
    } catch {
      return false;
    }
  };

  const handleDownloadTrack = useCallback(
    async (track: Track) => {
      showToast(`Downloading "${track.title}"...`);
      try {
        await downloadTrackFile(track);
        setTracks((prev) =>
          prev.map((t) =>
            t.id === track.id ? { ...t, downloads: (t.downloads || 0) + 1 } : t
          )
        );
        showToast(`Saved "${track.title}" to your device.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Download failed.", "err");
      }
    },
    [showToast]
  );

  const handleCreateWorkspace = async (name: string) => {
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await readJsonResponse<Workspace & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not create workspace.");
      setWorkspaces((prev) => [...prev, data]);
      setActiveWorkspaceId(data.id);
      showToast(`Created workspace "${data.name}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not create workspace.", "err");
    }
  };

  const handleRenameWorkspace = async (id: string, name: string) => {
    try {
      const res = await fetch(`/api/workspaces/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await readJsonResponse<Workspace & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not rename workspace.");
      setWorkspaces((prev) => prev.map((w) => (w.id === id ? data : w)));
      showToast(`Renamed workspace to "${data.name}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not rename workspace.", "err");
    }
  };

  const handleDeleteWorkspace = async (id: string) => {
    try {
      const res = await fetch(`/api/workspaces/${id}`, { method: "DELETE" });
      const data = await readJsonResponse<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not delete workspace.");
      setWorkspaces((prev) => prev.filter((w) => w.id !== id));
      setTracks((prev) =>
        prev.map((t) => (t.workspaceId === id ? { ...t, workspaceId: "default" } : t))
      );
      if (composer.workspaceId === id) {
        setComposer((prev) => ({ ...prev, workspaceId: "default" }));
      }
      if (activeWorkspaceId === id) {
        setActiveWorkspaceId("default");
      }
      showToast("Workspace deleted.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete workspace.", "err");
    }
  };

  const handleUseTemplate = (tpl: ExploreTemplate) => {
    setComposer((prev) => ({
      ...prev,
      mode: "custom",
      title: tpl.title,
      stylePrompt: tpl.stylePrompt,
      excludeStyles: tpl.excludeStyles,
      vocalGender: tpl.vocalGender,
      instrumental: tpl.instrumental,
      lyrics: tpl.lyrics,
    }));
    setNav("create");
    setMobileMenuOpen(false);
    showToast(`Loaded "${tpl.title}" into Custom Composer.`);
  };

  const handleStartInStudio = (tpl: ExploreTemplate) => {
    setIsPlaying(false);
    if (audioRef.current) audioRef.current.pause();
    setStudioBlueprintToLoad(tpl);
    setNav("studio");
    setMobileMenuOpen(false);
  };

  // Sample & Mashup: a clip to preload into Create > Reference.
  const [pendingReference, setPendingReference] = useState<File | null>(null);
  const handleUseAsReference = (file: File, label: string) => {
    setPendingReference(file);
    setComposer((prev) => ({
      ...prev,
      mode: "reference",
      title: prev.title || "",
      description: prev.description || "Build a full, polished song around this sample.",
    }));
    setSelectedTrackId(null);
    setNav("create");
    showToast(`${label} is ready. Add a short description, then tap Create.`);
  };

  const handleReusePrompt = (track: Track) => {
    setComposer((prev) => ({
      ...prev,
      mode: "custom",
      title: "",
      stylePrompt: track.stylePrompt,
      excludeStyles: track.excludeStyles,
      lyrics: track.lyrics,
      instrumental: track.instrumental,
      vocalGender: track.vocalGender,
    }));
    setNav("create");
  };

  /** The same words and style sung again. The tune and the voice come out different, so the person can keep the better one. */
  const handleAnotherTake = (track: Track) => {
    if (isGenerating) return showToast("One song is being made. Please wait for it first.", "err");
    const base = track.title.replace(/ \(Take \d+\)$/, "");
    const take = tracks.filter((t) => t.title === base || t.title.startsWith(`${base} (Take `)).length + 1;
    const c: ComposerState = {
      ...composer,
      mode: "custom",
      model: "ace-step",
      title: `${base.slice(0, 68)} (Take ${Math.max(2, take)})`,
      stylePrompt: track.stylePrompt,
      excludeStyles: track.excludeStyles,
      lyrics: track.lyrics,
      instrumental: track.instrumental,
      vocalGender: track.vocalGender,
      durationTarget: "auto",
      workspaceId: track.workspaceId,
      // A new cover would use up free time that the song needs.
      generateCover: false,
    };
    setNav("create");
    void runFreeSinger(c);
  };

  const openSongTool = (track: Track, tool: "chords" | "choir") => {
    setIsPlaying(false);
    setSongTool({ id: track.id, tool });
  };

  /** A finished song sung again with the voice saved on this device. It is a new song, so the first one stays. */
  const handleMyVoice = async (track: Track) => {
    if (isGenerating) return showToast("One song is being made. Please wait for it first.", "err");
    const { loadMyVoice } = await import("./lib/myVoice");
    const voice = await loadMyVoice().catch(() => null);
    if (!voice) {
      setNav("create");
      return showToast("Record your voice first: on Create, go to My voice and press Record.", "err");
    }
    const step = (id: string, label: string, detail: string, status: GenerationStep["status"]) =>
      setGenerationSteps((prev) => (prev.some((s) => s.id === id) ? prev.map((s) => (s.id === id ? { ...s, label, detail, status } : s)) : [...prev, { id, label, detail, status }]));
    setNav("create");
    setSelectedTrackId(null);
    setError(null);
    setErrorCode(null);
    setGenerationSteps([]);
    setGenerationLabel("Singing it with your voice...");
    setIsGenerating(true);
    try {
      const sound = await fetch(track.audioUrl);
      if (!sound.ok) throw new Error("The song could not be opened.");
      const mine = await putVoiceIn(await sound.blob(), voice, step);
      if (typeof mine === "string") throw new Error(mine);
      step("saving", "Finishing", "Saving to your Library", "active");
      const form = new FormData();
      form.append("audio", mine, "song.mp3");
      for (const [k, v] of Object.entries({
        title: `${track.title.slice(0, 66)} (My voice)`,
        durationSec: String(track.durationSec),
        stylePrompt: track.stylePrompt,
        prompt: track.prompt || track.stylePrompt,
        lyrics: track.lyrics || "",
        excludeStyles: track.excludeStyles || "",
        instrumental: "false",
        vocalGender: track.vocalGender,
        workspaceId: track.workspaceId,
        engine: "my-voice",
      }))
        form.append(k, v);
      const res = await fetch("/api/tracks/save-generated", { method: "POST", body: form });
      const created = await readJsonResponse<Track & { error?: string }>(res);
      if (!res.ok) throw new Error(created.error || "The song could not be saved.");
      step("saving", "Finishing", "Ready to play", "done");
      setTracks((prev) => [created, ...prev]);
      setActiveTrackId(created.id);
      setSelectedTrackId(created.id);
      setIsPlaying(true);
    } catch (err) {
      setGenerationSteps((prev) => prev.map((s) => (s.status === "active" ? { ...s, status: "error" } : s)));
      setError(err instanceof Error ? err.message : "The song could not be made.");
    } finally {
      setIsGenerating(false);
    }
  };

  const productionNavItems: { id: NavTab; label: string; hint: string; icon: typeof Music2 }[] = [
    { id: "create", label: "Create", hint: "Songs & lyrics", icon: Plus },
    { id: "studio", label: "Studio", hint: "Workbench & Producer", icon: Sliders },
  ];

  const catalogNavItems: { id: NavTab; label: string; icon: typeof Music2 }[] = [
    { id: "explore", label: "Explore", icon: Compass },
    { id: "community", label: "Community", icon: Users },
    { id: "library", label: "Library", icon: Library },
    { id: "workspaces", label: "Workspaces", icon: FolderKanban },
  ];

  const isVerifiedAdmin = isVerifiedAdminUser(authUser);
  const canExtendedDuration =
    (isVerifiedAdmin && billing.isUnlimited) || billing.plan !== "free";

  const sortedRecentTracks = useMemo(() => {
    const q = feedSearch.trim().toLowerCase();
    const list = tracks.filter((t) => {
      if (feedFilter === "vocal" && t.instrumental) return false;
      if (feedFilter === "instrumental" && !t.instrumental) return false;
      if (feedFilter === "pinned" && !t.pinned) return false;
      if (feedFilter === "frost-synth" && t.model !== "frost-synth") return false;
      if (feedFilter === "lyria" && !t.model.startsWith("lyria")) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.stylePrompt.toLowerCase().includes(q) ||
        t.lyrics.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [tracks, feedSearch, feedFilter]);

  const activeBannerFromCustom = useMemo(() => {
    const found = customSettings.find(
      (c) =>
        c.key.toLowerCase() === "studio_banner" &&
        String(c.value || "").trim().length > 0
    );
    return found ? String(found.value).trim() : "";
  }, [customSettings]);

  const toastOverlay = toast ? (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-24 right-5 z-[110] max-w-sm px-4 py-2.5 rounded-lg border shadow-xl text-xs font-medium flex items-center gap-2.5 ${
        toast.type === "err"
          ? "bg-[#231418] border-rose-500/35 text-rose-100"
          : "bg-[#111926] border-[#7DD3FC]/35 text-slate-100"
      }`}
    >
      <span className="leading-snug">{toast.text}</span>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Dismiss notification"
        className="text-slate-400 hover:text-white shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  ) : null;

  if (entryPhase === "boot") {
    return (
      <>
        <LoadScreen visible label="Starting FrostGospel..." />
        {toastOverlay}
      </>
    );
  }

  if (entryPhase === "landing") {
    return (
      <>
        <LandingPage
          authUser={authUser}
          onGoSignIn={() => {
            pendingTemplateTargetRef.current = null;
            setEntryPhase("auth");
          }}
          onContinueAsGuest={() => {
            pendingTemplateTargetRef.current = null;
            setEntryPhase("intent");
          }}
          onTeachAi={() => {
            setShowTeach(true);
            if (authUser) {
              window.sessionStorage.setItem("fg_entered", "1");
              setEntryPhase("app");
            } else {
              pendingTemplateTargetRef.current = null;
              setEntryPhase("auth");
            }
          }}
          onEnterStudioDirect={() => {
            if (typeof window !== "undefined") {
              window.sessionStorage.setItem("fg_entered", "1");
            }
            setEntryPhase("app");
          }}
          onOpenTemplateInComposer={(tpl) => {
            handleUseTemplate(tpl);
            if (authUser) {
              if (typeof window !== "undefined") {
                window.sessionStorage.setItem("fg_entered", "1");
              }
              setEntryPhase("app");
            } else {
              pendingTemplateTargetRef.current = "create";
              setEntryPhase("auth");
            }
          }}
          onOpenTemplateInStudio={(tpl) => {
            handleStartInStudio(tpl);
            if (authUser) {
              if (typeof window !== "undefined") {
                window.sessionStorage.setItem("fg_entered", "1");
              }
              setEntryPhase("app");
            } else {
              pendingTemplateTargetRef.current = "studio";
              setEntryPhase("auth");
            }
          }}
        />
        {toastOverlay}
      </>
    );
  }

  if (entryPhase === "auth" || entryPhase === "intent") {
    return (
      <>
        <Suspense fallback={<LoadScreen visible label="Opening sign in..." />}>
          <WelcomeFlow
            authUser={authUser}
            googleBusy={authBusy}
            step={entryPhase}
            onGoogleSignIn={handleSignInGoogle}
            onEmailAuthSuccess={handleEmailAuthSuccess}
            onBackToLanding={() => setEntryPhase("landing")}
            onLaunchDestination={(tab) => {
              if (typeof window !== "undefined") {
                window.sessionStorage.setItem("fg_entered", "1");
              }
              setNav(tab);
              setEntryPhase("app");
            }}
          />
        </Suspense>
        {toastOverlay}
      </>
    );
  }

  return (
    <div className={`h-screen w-screen overflow-hidden flex flex-col bg-[#0A0D12] text-[#E6ECF5] ${showHelper && helperAtSide ? "lg:pr-[400px]" : ""}`}>
      {/* Hidden shared HTML5 Audio Element */}
      <audio ref={audioRef} preload="metadata" className="hidden" />

      {/* Mobile Top Header */}
      <header className="lg:hidden h-14 shrink-0 border-b border-white/[0.08] bg-[#0D1117] px-4 flex items-center justify-between gap-3 z-30">
        <button
          type="button"
          onClick={() => setNav("create")}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          FrostGospel
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowHelper(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#7DD3FC] text-xs font-semibold text-[#0A0D12] whitespace-nowrap"
          >
            <HelperIcon className="w-3.5 h-3.5" />
            Ask AI
          </button>
          {authReady && !authUser && (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              disabled={authBusy}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-60 text-xs font-medium text-slate-100 whitespace-nowrap"
            >
              {authBusy ? (
                <Loader2 className="w-3.5 h-3.5 text-[#7DD3FC] animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-[#7DD3FC]" />
              )}
              <span>Sign in</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="p-2 rounded-md text-slate-300 hover:bg-white/[0.06]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Main Layout Shell */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Left Navigation Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? "flex fixed inset-0 top-14 z-40" : "hidden"
          } lg:flex lg:static lg:w-[232px] shrink-0 flex-col bg-[#0B0E14] border-r border-white/[0.08] p-4 gap-5 overflow-y-auto`}
        >
          <div className="hidden lg:flex items-center justify-between px-2 pt-1">
            <button
              type="button"
              onClick={() => setNav("create")}
              className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
            >
              FrostGospel
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowHelper(true);
              setMobileMenuOpen(false);
            }}
            className="hidden lg:flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-[#7DD3FC] hover:bg-[#BAE6FD] text-sm font-semibold text-[#0A0D12]"
          >
            <HelperIcon className="w-4 h-4" />
            Ask the AI helper
          </button>
          <nav className="flex flex-col gap-5" aria-label="Main navigation">
            <div className="space-y-1">
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Production
              </p>
              {productionNavItems.map((item) => {
                const Icon = item.icon;
                const active = nav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                      active
                        ? "bg-[#151D2A] text-white"
                        : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#7DD3FC]" : "text-slate-500"
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium leading-tight">{item.label}</span>
                      <span className="block text-[10px] text-slate-500 truncate mt-0.5">
                        {item.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Catalog
              </p>
              {catalogNavItems.map((item) => {
                const Icon = item.icon;
                const active = nav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? "bg-[#151D2A] text-white"
                        : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? "text-[#7DD3FC]" : "text-slate-500"
                      }`}
                    />
                    <span>{item.label}</span>
                    {item.id === "library" && tracks.length > 0 && (
                      <span className="ml-auto text-xs font-mono tabular-nums text-slate-500">
                        {tracks.length}
                      </span>
                    )}
                  </button>
                );
              })}

              {workspaces.length > 0 && (
                <div className="pl-7 pr-2 pt-1 flex flex-col gap-0.5 max-h-28 overflow-y-auto">
                  {workspaces.map((ws) => {
                    const count = tracks.filter((t) => t.workspaceId === ws.id).length;
                    const wsActive = nav === "workspaces" && activeWorkspaceId === ws.id;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => {
                          setActiveWorkspaceId(ws.id);
                          setComposer((prev) => ({ ...prev, workspaceId: ws.id }));
                          setNav("workspaces");
                          setMobileMenuOpen(false);
                        }}
                        className={`flex items-center justify-between px-2 py-1 rounded text-[11px] transition-colors ${
                          wsActive
                            ? "bg-white/[0.06] text-white"
                            : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.04]"
                        }`}
                      >
                        <span className="truncate">{ws.name}</span>
                        <span className="font-mono tabular-nums text-slate-600">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Account, Google Sign-In, Credits & Admin */}
          <div className="mt-auto pt-4 border-t border-white/[0.06] space-y-2.5">
            {canInstall && (
              <button
                type="button"
                onClick={async () => {
                  const result = await installApp();
                  if (result === "ios-hint") {
                    showToast("On iPhone: tap the Share button, then Add to Home Screen.");
                  } else if (result === "accepted") {
                    showToast("FrostGospel is installing on your device.");
                  }
                }}
                className="w-full mb-2 flex items-center gap-2.5 px-3 py-2 rounded-lg border border-[#7DD3FC]/30 bg-[#7DD3FC]/[0.07] text-xs font-medium text-[#BAE6FD] hover:bg-[#7DD3FC]/[0.14] transition-colors"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Install app
              </button>
            )}
            {authUser ? (
              <div className="rounded-lg bg-[#101620] border border-white/[0.08] p-2.5 space-y-2">
                <div className="flex items-center gap-2.5">
                  {authUser.photoURL ? (
                    <img
                      src={authUser.photoURL}
                      alt={authUser.displayName || "Account"}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover shrink-0 border border-white/[0.12]"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-[#7DD3FC]/15 text-[#7DD3FC] text-xs font-semibold flex items-center justify-center shrink-0">
                      {(authUser.displayName || authUser.email || "U").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-white truncate">
                      {authUser.displayName || authUser.email?.split("@")[0] || "Creator"}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {isVerifiedAdmin ? "Verified Admin" : authUser.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    title="Sign out"
                    aria-label="Sign out"
                    className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] shrink-0 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
                {!authUser.emailVerified && (
                  <div className="pt-1.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-amber-300/90 truncate">Email not verified</span>
                    <button
                      type="button"
                      onClick={() => void handleResendVerification()}
                      disabled={resendingVerify}
                      className="text-[#7DD3FC] hover:text-[#BAE6FD] font-medium whitespace-nowrap disabled:opacity-50"
                    >
                      {resendingVerify ? "Sending..." : "Resend link"}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void handleSignInGoogle()}
                  disabled={authBusy}
                  className="w-full h-9 flex items-center justify-center gap-2.5 px-3 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-xs font-medium text-[#1F2937] shadow-sm transition-colors whitespace-nowrap"
                >
                  {authBusy ? (
                    <Loader2 className="w-3.5 h-3.5 text-slate-600 animate-spin" />
                  ) : (
                    <GoogleLogo className="w-4 h-4 shrink-0" />
                  )}
                  <span>{authBusy ? "Connecting..." : "Continue with Google"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthModal(true);
                    setMobileMenuOpen(false);
                  }}
                  disabled={authBusy}
                  className="w-full h-8 flex items-center justify-center gap-2 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-60 border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" />
                  <span>Sign in with email</span>
                </button>
              </div>
            )}

            <div className="p-3 rounded-lg bg-[#101620] border border-white/[0.08] space-y-2">
              {isVerifiedAdmin && billing.isUnlimited ? (
                <>
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-white flex items-center gap-1.5 min-w-0 truncate">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" />
                      <span className="truncate">Admin</span>
                    </span>
                    <span className="font-mono text-[#7DD3FC] whitespace-nowrap shrink-0">
                      Unlimited
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    No credit or daily generation caps
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setNav("admin");
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full py-1.5 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
                      nav === "admin"
                        ? "bg-[#7DD3FC] text-[#0A0D12]"
                        : "bg-white/[0.06] hover:bg-[#7DD3FC] hover:text-[#0A0D12] text-slate-200"
                    }`}
                  >
                    Open Admin Panel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBillingModal(true);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full rounded-md bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12]"
                  >
                    Plans and prices
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-white">
                      {billing.plan === "max" ? "Max" : billing.plan === "pro" ? "Pro" : "Free"}
                    </span>
                    <span className="font-mono tabular-nums text-[#7DD3FC]">
                      {billing.creditsRemaining} left
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                    <div
                      className="h-full bg-[#7DD3FC] transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (billing.creditsRemaining /
                              Math.max(
                                1,
                                billing.dailyLimit ?? billing.dailyFreeLimit
                              )) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  {billing.plan === "free" && (
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      Resets in {formatShortReset(billing.nextDailyResetAt)}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowBillingModal(true);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full py-1.5 px-2.5 rounded-md bg-white/[0.06] hover:bg-[#7DD3FC] hover:text-[#0A0D12] text-[11px] font-medium text-slate-200 transition-colors"
                  >
                    {billing.plan === "free" ? "See Pro and Max" : "Your plan"}
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                void fetchPublicLinks().then(setPublicLinks);
                setShowDonateModal(true);
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors"
            >
              <Heart className="w-3.5 h-3.5 text-rose-400" />
              <span>Support / Donate</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowTeach(true);
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors"
            >
              <Mic2 className="w-3.5 h-3.5 text-[#FFD67A]" />
              <span>Teach our AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowService(true);
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors"
            >
              <Library className="w-3.5 h-3.5 text-[#FFD67A]" />
              <span>Church service</span>
            </button>
            <button
              type="button"
              onClick={() => {
                openConnect();
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#7BE3A4]" />
              <span>{hf.state === "on" ? "Hugging Face connected" : "Get more free songs"}</span>
            </button>
            <label className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-[11px] font-medium text-slate-400">
              <span>Song data</span>
              <select
                value={sound}
                onChange={(e) => {
                  const mode = e.target.value as SoundMode;
                  setSoundMode(mode);
                  setSound(mode);
                }}
                className="rounded border border-white/[0.12] bg-[#111620] px-1.5 py-1 text-[11px] text-slate-200"
              >
                <option value="auto">Auto (small on mobile data)</option>
                <option value="small">Always small</option>
                <option value="full">Always full quality</option>
              </select>
            </label>
            <a
              href={ADD_TO_CLAUDE_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Chat with Claude and have it send songs here"
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors"
            >
              <HelperIcon className="w-3.5 h-3.5 text-[#7DD3FC]" />
              <span>Add to Claude</span>
            </a>

            {isVerifiedAdmin && !billing.isUnlimited && (
              <button
                type="button"
                onClick={() => {
                  setNav("admin");
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
                  nav === "admin"
                    ? "bg-[#151D2A] text-[#7DD3FC]"
                    : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.04]"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Console</span>
              </button>
            )}
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {offline && (
            <div role="status" className="shrink-0 px-4 py-2 bg-[#1B2A4A] text-white text-xs font-medium leading-relaxed flex items-center justify-between gap-3">
              <span>{tracks.length ? "No internet. These are the songs kept on this phone." : "No internet. Songs you keep on this phone will show here."}</span>
              <button type="button" onClick={() => window.location.reload()} className="shrink-0 underline underline-offset-2">Try again</button>
            </div>
          )}
          {saveWarning && (
            <div role="alert" className="shrink-0 px-4 py-2 bg-amber-300 text-[#1B1302] text-xs font-medium leading-relaxed">
              New songs may disappear from your Library for now. Download any song you want to keep.
              {saveWarning !== "yes" && <span className="block font-normal">Only you, the owner, see this: {saveWarning}</span>}
            </div>
          )}
          {/* Desktop Context Top Bar (clean orientation across every room) */}
          <div className="hidden lg:flex h-12 shrink-0 px-6 bg-[#0C1016] border-b border-white/[0.07] items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0 text-xs">
              <span className="font-display font-semibold text-white whitespace-nowrap">
                {nav === "create"
                  ? "Create"
                  : nav === "studio"
                  ? "Studio"
                  : nav === "explore"
                  ? "Explore"
                  : nav === "community"
                  ? "Community"
                  : nav === "library"
                  ? "Library"
                  : nav === "workspaces"
                  ? "Workspaces"
                  : "Admin"}
              </span>
              <span className="text-slate-600" aria-hidden="true">/</span>
              <span className="text-slate-400 truncate">
                {nav === "create"
                  ? "Generate full songs from text, structured lyrics, images, or instrumental stems"
                  : nav === "studio"
                  ? "Arrange tracks, record vocals & program drums in Workbench or direct Producer"
                  : nav === "explore"
                  ? "Load curated song blueprints into Composer or start a live Studio session"
                  : nav === "community"
                  ? "Listen to songs shared by other creators, like, comment, follow and build playlists"
                  : nav === "library"
                  ? "Play, inspect lyrics, remix with AI, download, or send songs to Studio"
                  : nav === "workspaces"
                  ? "Organize releases, choir sessions, and stems into project folders"
                  : "Manage models, pricing, promo codes, custom settings, and tracks"}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {nav !== "create" && (
                <button
                  type="button"
                  onClick={() => setNav("create")}
                  className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  Create Song
                </button>
              )}
              {nav !== "studio" && (
                <button
                  type="button"
                  onClick={() => setNav("studio")}
                  className="px-2.5 py-1 rounded-md bg-white/[0.07] hover:bg-[#192536] text-xs font-medium text-[#7DD3FC] transition-colors whitespace-nowrap"
                >
                  Open Studio
                </button>
              )}
            </div>
          </div>

          {settings && !settings.allowGenerations && !isVerifiedAdmin && (
            <div className="shrink-0 px-4 py-2 bg-amber-500/15 border-b border-amber-400/30 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span className="truncate">
                {settings.maintenanceMessage?.trim() ||
                  "New music generation is temporarily paused for maintenance."}
              </span>
            </div>
          )}
          {!announcementDismissed && (settings?.announcement?.trim() || activeBannerFromCustom) && (
            <div className="shrink-0 px-4 py-2 bg-[#131C28] border-b border-[#7DD3FC]/25 text-xs text-slate-200 flex items-center justify-between gap-3">
              <span className="truncate">
                {settings?.announcement?.trim() || activeBannerFromCustom}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowBillingModal(true)}
                  className="text-[11px] font-medium text-[#7DD3FC] hover:text-[#BAE6FD] whitespace-nowrap"
                >
                  Plans
                </button>
                <button
                  type="button"
                  onClick={() => setAnnouncementDismissed(true)}
                  aria-label="Dismiss announcement"
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
          {nav === "create" && (
            <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-0 overflow-y-auto lg:overflow-hidden">
              {/* Left Composer Rail */}
              <div className="w-full lg:w-[400px] xl:w-[430px] shrink-0 lg:h-full lg:overflow-hidden">
                <CreatePanel
                  signedIn={Boolean(authUser)}
                  composer={composer}
                  setComposer={setComposer}
                  workspaces={workspaces}
                  isGenerating={isGenerating}
                  canExtendedDuration={canExtendedDuration}
                  generationLabel={generationLabel}
                  elapsedSec={elapsedSec}
                  error={error}
                  errorCode={errorCode}
                  lyriaOff={lyriaOff}
                  hfOn={hf.state === "on"}
                  onConnectHf={openConnect}
                  onDismissError={() => {
                    setError(null);
                    setErrorCode(null);
                  }}
                  onSwitchToFreeAndGenerate={handleSwitchToFreeAndGenerate}
                  onOpenBilling={() => setShowBillingModal(true)}
                  onGenerateTrack={handleGenerateTrack}
                  onGenerateFromImage={handleGenerateFromImage}
                  onGenerateFromReference={handleGenerateFromReference}
                  onGenerateWithVoice={handleGenerateWithVoice}
                  pendingReferenceFile={pendingReference}
                  onPendingReferenceConsumed={() => setPendingReference(null)}
                  onResetComposer={() => {
                    setComposer(INITIAL_COMPOSER);
                    showToast("Composer reset to defaults.");
                  }}
                />
              </div>

              {/* Center Generation Feed */}
              <div className="flex-1 min-w-0 lg:h-full lg:overflow-y-auto p-5 lg:p-6 space-y-4">
                <div className="space-y-3 border-b border-white/[0.06] pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-baseline gap-3">
                      <h1 className="text-lg font-display font-semibold text-white">
                        Session feed
                      </h1>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {sortedRecentTracks.length} {sortedRecentTracks.length === 1 ? "song" : "songs"}
                      </span>
                    </div>
                    {tracks.length > 0 && (
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        {sortedRecentTracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handlePlay(sortedRecentTracks[0])}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/[0.06] hover:bg-[#7DD3FC] hover:text-[#0A0D12] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Play all
                          </button>
                        )}
                        <div className="relative flex-1 sm:w-48">
                          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="search"
                            value={feedSearch}
                            onChange={(e) => setFeedSearch(e.target.value)}
                            placeholder="Search feed..."
                            aria-label="Search session feed"
                            className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#0E1219] border border-white/[0.08] text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#7DD3FC]/50"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {tracks.length > 0 && (
                    <div className="flex items-center gap-1 overflow-x-auto">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "vocal", label: "Vocal" },
                          { id: "instrumental", label: "Instrumental" },
                          { id: "pinned", label: "Pinned" },
                          { id: "frost-synth", label: "FrostSynth" },
                          { id: "lyria", label: "Lyria" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFeedFilter(tab.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            feedFilter === tab.id
                              ? "bg-[#192230] text-white"
                              : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Multi-Step Progress Card */}
                {isGenerating && (
                  <div className="p-4 rounded-xl border border-[#7DD3FC]/35 bg-[#111824] space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {composer.title.trim() || "Generating your track"}
                        </p>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {composer.model === "ace-step"
                            ? "Free singer · real voice"
                            : composer.model === "frost-synth"
                            ? "FrostSynth · Free AI Composer"
                            : composer.model === "lyria-3-clip-preview"
                            ? "Lyria 3 · 30s Clip"
                            : "Lyria 4 · Full-length Studio"}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#7DD3FC] shrink-0">
                        {elapsedSec}s
                      </span>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                      {generationSteps.map((step) => (
                        <div key={step.id} className="flex items-start gap-2.5 text-xs">
                          <div className="mt-0.5 shrink-0">
                            {step.status === "done" ? (
                              <span className="h-4 w-4 rounded-full bg-[#7DD3FC]/15 text-[#7DD3FC] flex items-center justify-center">
                                <Check className="w-2.5 h-2.5" />
                              </span>
                            ) : step.status === "active" ? (
                              <Loader2 className="w-4 h-4 text-[#7DD3FC] animate-spin" />
                            ) : step.status === "error" ? (
                              <span className="h-4 w-4 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center">
                                <X className="w-2.5 h-2.5" />
                              </span>
                            ) : (
                              <span className="h-4 w-4 rounded-full border border-white/[0.15] block" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p
                              className={`font-medium ${
                                step.status === "active"
                                  ? "text-white"
                                  : step.status === "done"
                                  ? "text-slate-300"
                                  : step.status === "error"
                                  ? "text-rose-300"
                                  : "text-slate-500"
                              }`}
                            >
                              {step.label}
                            </p>
                            {step.detail && (
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {step.detail}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {loadingState ? (
                  <div className="space-y-2.5">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-[78px] rounded-lg bg-[#10141C] border border-white/[0.05] studio-pulse"
                      />
                    ))}
                  </div>
                ) : tracks.length > 0 && sortedRecentTracks.length === 0 && !isGenerating ? (
                  <div className="p-8 rounded-xl border border-white/[0.06] bg-[#0E1219] text-center space-y-2">
                    <p className="text-sm font-medium text-slate-200">
                      {feedSearch.trim()
                        ? `No songs match "${feedSearch}"`
                        : "No songs in this filter yet"}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedSearch("");
                        setFeedFilter("all");
                      }}
                      className="text-xs font-medium text-[#7DD3FC] hover:text-[#BAE6FD]"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : sortedRecentTracks.length === 0 && !isGenerating ? (
                  <div className="space-y-6 pt-2">
                    <div className="rounded-xl border border-white/[0.08] bg-[#10141C] overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch">
                      <div className="sm:col-span-5 relative min-h-[180px]">
                        <img
                          src="/src/assets/images/cover_frost_gospel_1797812988640.jpg"
                          alt="FrostGospel cathedral light"
                          referrerPolicy="no-referrer"
                          className="w-full h-full sm:absolute sm:inset-0 object-cover"
                        />
                      </div>
                      <div className="sm:col-span-7 p-6 flex flex-col justify-center gap-3">
                        <h2 className="text-xl font-display font-semibold text-white [text-wrap:balance]">
                          {settings?.studioTagline?.trim() || "Ready when you are"}
                        </h2>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Describe a song in Simple mode, write structured lyrics with metatags in Custom mode, score an uploaded image, or upload an instrumental track to arrange a full band around it.
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleUseTemplate(EXPLORE_TEMPLATES[0])}
                            className="px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white transition-colors"
                          >
                            Load Frost Gospel preset
                          </button>
                          <button
                            type="button"
                            onClick={() => setNav("studio")}
                            className="px-3 py-1.5 rounded-md bg-[#7DD3FC]/15 hover:bg-[#7DD3FC]/25 text-xs font-medium text-[#BAE6FD] transition-colors"
                          >
                            Open Multitrack Studio
                          </button>
                          <button
                            type="button"
                            onClick={() => setNav("explore")}
                            className="px-3 py-1.5 rounded-md text-xs font-medium text-[#7DD3FC] hover:text-[#BAE6FD] transition-colors"
                          >
                            Browse blueprints
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                        Quick-start templates
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {EXPLORE_TEMPLATES.slice(0, 3).map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => handleUseTemplate(tpl)}
                            className="text-left p-3.5 rounded-lg bg-[#0E1219] hover:bg-[#141B26] border border-white/[0.07] hover:border-[#7DD3FC]/35 space-y-1 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white truncate">{tpl.title}</span>
                              <span className="text-[10px] font-mono text-[#7DD3FC] shrink-0">{tpl.bpm} BPM</span>
                            </div>
                            <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                              {tpl.stylePrompt}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-400">
                      <div className="p-3.5 rounded-lg bg-[#0E1219] border border-white/[0.06] space-y-1">
                        <p className="font-medium text-slate-200">1. Compose on the left</p>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Describe a vibe, paste lyrics with metatags, or upload a stem. Free Synth works with zero setup.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNav("studio")}
                        className="text-left p-3.5 rounded-lg bg-[#0E1219] hover:bg-[#131922] border border-white/[0.06] hover:border-[#7DD3FC]/30 space-y-1 transition-colors"
                      >
                        <p className="font-medium text-slate-200">2. Arrange in Studio</p>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Record vocals, program drums, or open Workbench &amp; Producer to mix stems.
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNav("library")}
                        className="text-left p-3.5 rounded-lg bg-[#0E1219] hover:bg-[#131922] border border-white/[0.06] hover:border-[#7DD3FC]/30 space-y-1 transition-colors"
                      >
                        <p className="font-medium text-slate-200">3. Organize &amp; export</p>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Sort songs into workspace folders and download clean WAV or MP3 files.
                        </p>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sortedRecentTracks.map((track) => (
                      <TrackCard
                        key={track.id}
                        track={track}
                        workspaceName={wsMap.get(track.workspaceId)}
                        isActive={activeTrackId === track.id}
                        isPlaying={activeTrackId === track.id && isPlaying}
                        onPlay={handlePlay}
                        onSelect={(t) => setSelectedTrackId(t.id)}
                        onToggleLike={(t) => patchTrack(t.id, { liked: !t.liked })}
                        onTogglePin={(t) => patchTrack(t.id, { pinned: !t.pinned })}
                        onDelete={handleDeleteTrack}
                        onDownload={handleDownloadTrack}
                        onReusePrompt={(t) => {
                          handleReusePrompt(t);
                          showToast(`Loaded "${t.title}" into composer.`);
                        }}
                        onOpenInStudio={handleOpenInStudio}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Persistent Multitrack Studio (kept mounted so unsaved tracks & recordings never vanish across tabs) */}
          <div className={nav === "studio" ? "flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col" : "hidden"}>
            <Suspense fallback={null}>
              <StudioView
                isActive={nav === "studio"}
                workspaceId={composer.workspaceId}
                libraryTracks={tracks}
                initialTrackToLoad={studioTrackToLoad}
                onInitialTrackConsumed={() => setStudioTrackToLoad(null)}
                command={studioCommand}
                onCommandTaken={() => setStudioCommand(null)}
                initialBlueprint={studioBlueprintToLoad}
                onInitialBlueprintConsumed={() => setStudioBlueprintToLoad(null)}
                onTrackSaved={(saved) => setTracks((prev) => [saved, ...prev])}
                onToast={showToast}
              />
            </Suspense>
          </div>

          {nav === "explore" && (
            <div className="flex-1 overflow-y-auto">
              <Suspense fallback={<ScreenLoading />}>
                <ExploreView
                  onUseTemplate={handleUseTemplate}
                  onStartInStudio={handleStartInStudio}
                />
              </Suspense>
            </div>
          )}

          {nav === "community" && (
            <div className="flex-1 overflow-y-auto">
              <Suspense fallback={<ScreenLoading />}>
                <CommunityView
                  signedIn={Boolean(authUser)}
                  defaultName={authUser?.displayName || authUser?.email?.split("@")[0] || "Creator"}
                  myTracks={tracks}
                  onStartChallenge={(c) => {
                    setComposer((prev) => ({
                      ...prev,
                      mode: "custom",
                      title: c.theme,
                      stylePrompt: c.stylePrompt,
                      description: `${c.theme}: ${c.brief}`,
                    }));
                    setNav("create");
                    showToast(`Loaded today's challenge: ${c.theme}.`);
                  }}
                  onShared={(id) => setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, isPublic: true } : t)))}
                  onRequireSignIn={() => setShowAuthModal(true)}
                  onToast={showToast}
                />
              </Suspense>
            </div>
          )}

          {nav === "library" && (
            <div className="flex-1 overflow-y-auto">
              <LibraryView
                tracks={tracks}
                workspaces={workspaces}
                activeTrackId={activeTrackId}
                isPlaying={isPlaying}
                onPlay={handlePlay}
                onSelect={(t) => setSelectedTrackId(t.id)}
                onToggleLike={(t) => patchTrack(t.id, { liked: !t.liked })}
                onTogglePin={(t) => patchTrack(t.id, { pinned: !t.pinned })}
                onDelete={handleDeleteTrack}
                onDownload={handleDownloadTrack}
                onReusePrompt={(t) => {
                  handleReusePrompt(t);
                  showToast(`Loaded "${t.title}" into composer.`);
                }}
                onOpenInStudio={handleOpenInStudio}
                onGoCreate={() => setNav("create")}
              />
            </div>
          )}

          {nav === "workspaces" && (
            <div className="flex-1 overflow-y-auto">
              <Suspense fallback={<ScreenLoading />}>
                <WorkspacesView
                  workspaces={workspaces}
                  tracks={tracks}
                  activeWorkspaceId={activeWorkspaceId}
                  activeTrackId={activeTrackId}
                  isPlaying={isPlaying}
                  onSelectWorkspace={(id) => setActiveWorkspaceId(id)}
                  onCreateWorkspace={handleCreateWorkspace}
                  onRenameWorkspace={handleRenameWorkspace}
                  onDeleteWorkspace={handleDeleteWorkspace}
                  onPlay={handlePlay}
                  onSelect={(t) => setSelectedTrackId(t.id)}
                  onToggleLike={(t) => patchTrack(t.id, { liked: !t.liked })}
                  onTogglePin={(t) => patchTrack(t.id, { pinned: !t.pinned })}
                  onDeleteTrack={handleDeleteTrack}
                  onDownload={handleDownloadTrack}
                  onReusePrompt={(t) => {
                    handleReusePrompt(t);
                    showToast(`Loaded "${t.title}" into composer.`);
                  }}
                  onOpenInStudio={handleOpenInStudio}
                />
              </Suspense>
            </div>
          )}

          {nav === "admin" && (
            <div className="flex-1 overflow-y-auto">
              <Suspense fallback={<ScreenLoading />}>
                <AdminPanel
                  authUser={authUser}
                  authBusy={authBusy}
                  onSignInGoogle={handleSignInGoogle}
                  onOpenEmailSignIn={() => setShowAuthModal(true)}
                  onSignOut={handleSignOut}
                  tracks={tracks}
                  billing={billing}
                  onBillingChange={setBilling}
                  onSettingsChange={(next) => {
                    setSettings(next);
                    setComposer((prev) => ({
                      ...prev,
                      model: next.defaultModel,
                      outputFormat: next.defaultFormat,
                    }));
                  }}
                  onCustomSettingsChange={setCustomSettings}
                  onTracksSync={setTracks}
                  onWorkspacesSync={setWorkspaces}
                  onDeleteTrack={handleDeleteTrack}
                  onDownloadTrack={handleDownloadTrack}
                />
              </Suspense>
            </div>
          )}

          {/* Right Track Details Inspector (overlay on small viewports, docked on xl) */}
          {selectedTrack && nav !== "studio" && (
            <div className="fixed inset-0 top-14 bottom-[76px] z-30 xl:static xl:z-auto flex justify-end bg-black/50 xl:bg-transparent">
              <div className="w-full max-w-[400px] h-full shadow-2xl xl:shadow-none">
                <Suspense fallback={<ScreenLoading />}>
                  <TrackInspector
                    track={selectedTrack}
                    isPlaying={activeTrackId === selectedTrack.id && isPlaying}
                    workspaces={workspaces}
                    isEditing={isEditing}
                    onClose={() => setSelectedTrackId(null)}
                    onPlay={handlePlay}
                    onToggleLike={(t) => patchTrack(t.id, { liked: !t.liked })}
                    onTogglePublic={handleTogglePublic}
                    onMoveWorkspace={(t, wsId) =>
                      patchTrack(t.id, { workspaceId: wsId })
                    }
                    onRename={(t, title) => patchTrack(t.id, { title })}
                    onReusePrompt={handleReusePrompt}
                    onAnotherTake={handleAnotherTake}
                    onMyVoice={(t) => void handleMyVoice(t)}
                    onTool={openSongTool}
                    kept={keptIds.has(selectedTrack.id)}
                    onKeep={handleKeep}
                    onAddToService={handleAddToService}
                    onOpenInStudio={handleOpenInStudio}
                    libraryTracks={tracks}
                    onUseAsReference={handleUseAsReference}
                    onDelete={handleDeleteTrack}
                    onDownload={handleDownloadTrack}
                    onEditTrack={handleEditTrack}
                    onRegenerateCover={handleRegenerateCover}
                    onTimes={keepLineTimes}
                    onRate={rateSong}
                    onMasteredSaved={(saved) => setTracks((prev) => [saved, ...prev])}
                    onToast={showToast}
                  />
                </Suspense>
              </div>
            </div>
          )}
          </div>
        </main>
      </div>

      {/* Persistent Bottom Audio Player (hidden in Multitrack Studio) */}
      {nav !== "studio" && (
        <WaveformPlayer
          track={activeTrack}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onNext={handleNext}
          onPrev={handlePrev}
          onEnded={handleTrackEnded}
          shuffle={shuffle}
          onToggleShuffle={() => setShuffle((s) => !s)}
          repeat={repeat}
          onToggleRepeat={() => setRepeat((r) => !r)}
          onToggleLike={(t) => patchTrack(t.id, { liked: !t.liked })}
          onOpenInspector={(t) =>
            setSelectedTrackId((prev) => (prev === t.id ? null : t.id))
          }
          onOpenInStudio={handleOpenInStudio}
          onDownload={handleDownloadTrack}
          onOpenWords={() => setWordsOpen(true)}
          audioRef={audioRef}
        />
      )}
      {wordsOpen && activeTrack && !activeTrack.instrumental && activeTrack.lyrics.trim() && (
        <LyricsNow key={activeTrack.id} track={activeTrack} audioRef={audioRef} isPlaying={isPlaying} onTogglePlay={() => setIsPlaying((p) => !p)} onTimes={keepLineTimes} onClose={() => setWordsOpen(false)} />
      )}

      {toolTrack && (
        <Suspense fallback={null}>
          {songTool!.tool === "chords" ? (
            <ChordChart key={toolTrack.id} track={toolTrack} onTimes={keepLineTimes} onToast={showToast} onClose={() => setSongTool(null)} />
          ) : (
            <ChoirTrainer
              key={toolTrack.id}
              track={toolTrack}
              onTimes={keepLineTimes}
              onToast={showToast}
              onConnect={() => {
                setSongTool(null);
                openConnect();
              }}
              onClose={() => setSongTool(null)}
            />
          )}
        </Suspense>
      )}

      {/* Phone tab bar (like Suno and BandLab): the main places one tap away. */}
      <nav
        aria-label="Main"
        className="lg:hidden shrink-0 grid grid-cols-5 bg-[#0B0E14] border-t border-white/[0.08] pb-[env(safe-area-inset-bottom)]"
      >
        {(
          [
            { id: "create", label: "Create", icon: Plus },
            { id: "studio", label: "Studio", icon: Sliders },
            { id: "explore", label: "Explore", icon: Compass },
            { id: "library", label: "Library", icon: Library },
            { id: "community", label: "Community", icon: Users },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setNav(item.id);
                setMobileMenuOpen(false);
              }}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
                active ? "text-[#7DD3FC]" : "text-slate-400"
              }`}
            >
              <Icon className="w-5 h-5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {helperLoaded && (
        <Suspense fallback={null}>
          <HelperChat
            key={authUser?.uid || "guest"}
            open={showHelper}
            signedIn={Boolean(authUser)}
            onSignIn={() => setShowAuthModal(true)}
            onClose={() => setShowHelper(false)}
            side={helperAtSide}
            onSide={setHelperAtSide}
            job={{ active: isGenerating, steps: generationSteps.map((g) => ({ ...g, detail: g.detail || "" })), elapsedSec, error }}
            getNow={() => ({
              page: nav,
              makingASong: isGenerating,
              title: composer.title,
              style: composer.stylePrompt,
              lyrics: composer.lyrics,
              singer: composer.vocalGender,
              instrumental: composer.instrumental,
              length: composer.durationTarget,
              engine: composer.model,
              openSong: selectedTrack && { id: selectedTrack.id, title: selectedTrack.title, style: selectedTrack.stylePrompt, lyrics: selectedTrack.lyrics.slice(0, 2500) },
              playing: isPlaying && activeTrack ? { id: activeTrack.id, title: activeTrack.title } : null,
              creditsLeft: billing.creditsRemaining,
            })}
            onActions={runHelperActions}
          />
        </Suspense>
      )}

      {/* Non-blocking Toast Feedback */}
      {toastOverlay}

      {/* Affordable Weekly Plan & Credits Modal */}
      {showBillingModal && (
        <Suspense fallback={null}>
          <BillingModal
            billing={billing}
            defaultEmail={authUser?.email || settings?.adminEmail || ""}
            allowPromoCodes={settings?.allowPromoCodes ?? true}
            onClose={() => setShowBillingModal(false)}
            onBillingChange={setBilling}
            onTryPlan={handleTryPlan}
            onRedeemCode={handleRedeemCode}
          />
        </Suspense>
      )}

      {showService && (
        <Suspense fallback={null}>
          <ServiceModal
            tracks={tracks}
            onToast={showToast}
            onClose={() => {
              setShowService(false);
              if (window.location.pathname === "/service") window.history.replaceState(null, "", "/");
            }}
          />
        </Suspense>
      )}
      {showConnect && (
        <Suspense fallback={null}>
          <ConnectHfModal
            state={hf.state}
            name={hf.name}
            failed={connectFailed}
            onConnect={async () => {
              // The studio opens straight away on return, not the front page.
              window.sessionStorage.setItem("fg_entered", "1");
              await connectHf(composer);
            }}
            onDisconnect={() => {
              disconnectHf();
              setHf(hfAccount());
            }}
            onClose={() => {
              setShowConnect(false);
              setConnectFailed(false);
              if (window.location.pathname === "/connect") window.history.replaceState(null, "", "/");
            }}
          />
        </Suspense>
      )}
      {showTeach && (
        <Suspense fallback={null}>
          <TeachAiModal name={authUser?.displayName || ""} signedIn={Boolean(authUser)} onSignIn={() => { setShowTeach(false); setShowAuthModal(true); }} onClose={() => setShowTeach(false)} />
        </Suspense>
      )}
      {showDonateModal && (
        <Suspense fallback={null}>
          <DonateModal links={publicLinks} onClose={() => setShowDonateModal(false)} />
        </Suspense>
      )}

      {/* Standard Google & Email Sign-In Modal */}
      <AuthModal
        open={showAuthModal}
        googleBusy={authBusy}
        onClose={() => setShowAuthModal(false)}
        onGoogleSignIn={handleSignInGoogle}
        onEmailAuthSuccess={handleEmailAuthSuccess}
      />
    </div>
  );
}
