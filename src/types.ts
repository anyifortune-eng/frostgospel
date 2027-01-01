export type CreationMode = "simple" | "custom" | "image" | "reference";

export type NavTab = "create" | "studio" | "explore" | "community" | "library" | "workspaces" | "admin";

export type VocalGender = "auto" | "female" | "male" | "choir";

export type VoicePersona =
  | "auto"
  | "Aoede"
  | "Kore"
  | "Leda"
  | "Zephyr"
  | "Fenrir"
  | "Puck"
  | "Charon"
  | "Orus";

export type OutputFormat = "mp3" | "wav";

export type ModelChoice = "lyria-4" | "lyria-3-clip-preview" | "frost-synth" | "ace-step";

export type ImageModelChoice = "lyria-3.5" | "lyria-3-clip-preview";

export type EditType = "extend" | "inpaint" | "stem" | "lyrics" | "cover" | "remaster" | "change";

export type PlanTier = "free" | "pro" | "max";
export type PlanId = "pro_week" | "pro_month" | "pro_year" | "max_week" | "max_month" | "max_year";
export interface PlanOffer {
  id: PlanId;
  tier: "pro" | "max";
  name: string;
  priceNgn: number;
  months: number;
  songs: number;
  firstBonusDays: number;
}

export interface AdminSettings {
  adminEmail: string;
  dailyFreeCredits: number;
  weeklyProPriceNgn: number;
  weeklyProLimit: number;
  defaultModel: ModelChoice;
  defaultFormat: OutputFormat;
  allowDownloads: boolean;
  allowGenerations: boolean;
  allowPromoCodes: boolean;
  announcement: string;
  studioTagline?: string;
  maintenanceMessage?: string;
}

export interface CustomSetting {
  key: string;
  label: string;
  value: string | number | boolean;
  type: "text" | "number" | "boolean";
  category: string;
  description: string;
  updatedAt: string;
}

export interface AdminAiAction {
  tool: string;
  summary: string;
  status: "ok" | "error";
}

export interface AdminAiMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  actions?: AdminAiAction[];
  createdAt: string;
}

export interface PromoCodeEntry {
  code: string;
  credits: number;
  grantWeeklyPro: boolean;
  note: string;
}

export interface BillingStatus {
  plan: PlanTier;
  isAdmin: boolean;
  isUnlimited: boolean;
  creditsRemaining: number;
  dailyFreeLimit: number;
  nextDailyResetAt: string;
  /** Instant songs a day on the present plan. */
  dailyLimit?: number;
  songsLeft?: number;
  songsEach?: number;
  libraryRoom?: number;
  /** True until the first monthly purchase: then the extra days are shown. */
  firstBonus?: boolean;
  plans?: PlanOffer[];
  renewsAt: string | null;
  totalGenerated: number;
  demoMode: boolean;
  paystackEnabled: boolean;
  paymentProvider: "paystack" | "flutterwave" | "monnify" | "opay" | "demo";
  /** Payment options that are switched on (keys added on the server). */
  providers?: Array<"paystack" | "flutterwave" | "monnify" | "opay">;
  /** False until the launch date: nobody can pay yet. */
  paymentsOpen?: boolean;
  paymentsOpensAt?: string;
  daysUntilPayments?: number;
}

export interface AdminStats {
  totalTracks: number;
  totalDownloads: number;
  totalLikes: number;
  totalStorageBytes: number;
  byEngine: Record<string, number>;
  todayGenerations: number;
  redeemedCodes: string[];
}

export interface GenerationStep {
  id: string;
  label: string;
  detail?: string;
  status: "pending" | "active" | "done" | "error";
}

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
}

export interface Track {
  id: string;
  title: string;
  prompt: string;
  stylePrompt: string;
  excludeStyles: string;
  lyrics: string;
  instrumental: boolean;
  vocalGender: VocalGender;
  model: string;
  mimeType: string;
  format: OutputFormat;
  audioUrl: string;
  coverUrl: string;
  durationSec: number | null;
  fileSizeBytes: number;
  downloads: number;
  interactionId: string | null;
  canEdit: boolean;
  parentTrackId: string | null;
  editSummary: string | null;
  workspaceId: string;
  liked: boolean;
  pinned: boolean;
  isPublic?: boolean;
  /** When each sung line starts, in seconds. */
  lineTimes?: number[];
  rating?: 1 | -1;
  ratingWhy?: Array<"voice" | "words" | "beat" | "instruments" | "length" | "sound">;
  engine?: string;
  createdAt: string;
}

export interface ExploreTemplate {
  id: string;
  title: string;
  genre: string;
  mood: string;
  bpm: number;
  coverUrl: string;
  stylePrompt: string;
  excludeStyles: string;
  vocalGender: VocalGender;
  instrumental: boolean;
  lyrics: string;
  description: string;
}
