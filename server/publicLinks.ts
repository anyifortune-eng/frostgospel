// Public creator contact, WhatsApp, social, and voluntary donation link settings.
// Real phone numbers, bank details, and links are never hardcoded in source files:
// they come from environment variables or the owner-only Admin Panel record (`s_links`).
import { getCachedUser, loadUser, saveUser } from "./store.ts";

const RECORD_KEY = "s_links";

export interface StoredPublicLinks {
  whatsappNumber?: string;
  donationUrl?: string;
  donationBankName?: string;
  donationAccountName?: string;
  donationAccountNumber?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  updatedAt?: string;
}

export interface PublicLinksPayload {
  whatsappUrl: string | null;
  donationUrl: string | null;
  bankTransfer: {
    bankName: string;
    accountName: string;
    accountNumber: string;
  } | null;
  facebookUrl: string | null;
  youtubeUrl: string | null;
}

export function safeHttpsUrl(raw: string | undefined | null): string | null {
  const value = (raw || "").trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function normalizeWhatsAppDigits(raw: string | undefined | null): string | null {
  const digits = (raw || "").replace(/\D+/g, "");
  if (digits.length < 10) return null;
  // Convert 11-digit Nigerian local mobile numbers (e.g. 0805...) to international format (234805...).
  const normalized = digits.length === 11 && digits.startsWith("0") ? `234${digits.slice(1)}` : digits;
  if (normalized.length < 11 || normalized.length > 15) return null;
  return normalized;
}

export function buildWhatsAppUrl(raw: string | undefined | null, text = "Hi Fortune, I'm reaching out about FrostGospel."): string | null {
  const digits = normalizeWhatsAppDigits(raw);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.trim().slice(0, maxLen) : "";
}

function cleanAccountNumber(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/[^\d\s-]/g, "").trim();
  const digits = cleaned.replace(/\D+/g, "");
  return digits.length >= 8 && digits.length <= 20 ? digits : "";
}

export function cleanStoredPublicLinks(input: Record<string, unknown> | null | undefined): StoredPublicLinks {
  const raw = input || {};
  const waRaw = cleanText(raw.whatsappNumber, 32);
  const waDigits = waRaw ? normalizeWhatsAppDigits(waRaw) || "" : "";
  return {
    whatsappNumber: waDigits,
    donationUrl: safeHttpsUrl(cleanText(raw.donationUrl, 500)) || "",
    donationBankName: cleanText(raw.donationBankName, 120),
    donationAccountName: cleanText(raw.donationAccountName, 120),
    donationAccountNumber: cleanAccountNumber(raw.donationAccountNumber),
    facebookUrl: safeHttpsUrl(cleanText(raw.facebookUrl, 500)) || "",
    youtubeUrl: safeHttpsUrl(cleanText(raw.youtubeUrl, 500)) || "",
    updatedAt: new Date().toISOString(),
  };
}

export async function loadPublicLinks(): Promise<void> {
  await loadUser(RECORD_KEY);
}

export function readStoredPublicLinks(): StoredPublicLinks {
  const saved = (getCachedUser(RECORD_KEY) || {}) as StoredPublicLinks;
  return {
    whatsappNumber: saved.whatsappNumber || "",
    donationUrl: saved.donationUrl || "",
    donationBankName: saved.donationBankName || "",
    donationAccountName: saved.donationAccountName || "",
    donationAccountNumber: saved.donationAccountNumber || "",
    facebookUrl: saved.facebookUrl || "",
    youtubeUrl: saved.youtubeUrl || "",
    updatedAt: saved.updatedAt,
  };
}

export function saveStoredPublicLinks(input: Record<string, unknown>): StoredPublicLinks {
  const cleaned = cleanStoredPublicLinks(input);
  saveUser(RECORD_KEY, cleaned as unknown as Record<string, unknown>);
  return cleaned;
}

export function resolvePublicLinks(
  stored: StoredPublicLinks = readStoredPublicLinks(),
  env: NodeJS.ProcessEnv = process.env
): PublicLinksPayload {
  const pick = (s: string | undefined, e: string | undefined) => (s && s.trim() ? s.trim() : (e || "").trim());

  const whatsappUrl = buildWhatsAppUrl(pick(stored.whatsappNumber, env.WHATSAPP_NUMBER));
  const donationUrl = safeHttpsUrl(pick(stored.donationUrl, env.DONATION_URL));
  const facebookUrl = safeHttpsUrl(pick(stored.facebookUrl, env.FACEBOOK_URL));
  const youtubeUrl = safeHttpsUrl(pick(stored.youtubeUrl, env.YOUTUBE_URL));

  const bankName = pick(stored.donationBankName, env.DONATION_BANK_NAME);
  const accountName = pick(stored.donationAccountName, env.DONATION_ACCOUNT_NAME);
  const accountNumber = cleanAccountNumber(pick(stored.donationAccountNumber, env.DONATION_ACCOUNT_NUMBER));

  return {
    whatsappUrl,
    donationUrl,
    bankTransfer:
      bankName && accountName && accountNumber
        ? { bankName, accountName, accountNumber }
        : null,
    facebookUrl,
    youtubeUrl,
  };
}
