/**
 * Flutterwave and Monnify checkout for the Pro Weekly Pass.
 *
 * Both work the same way:
 *  1. the server asks the provider for a checkout link,
 *  2. the customer pays on the provider's own page (card, transfer, USSD...),
 *  3. the provider sends them back to FrostGospel, and the server asks the
 *     provider directly whether the payment really succeeded before adding credits.
 *
 * Each payment reference contains the payer's account id, so a payment can only
 * ever unlock Pro for the account that started it. Secret keys stay on the server.
 */
import crypto from "crypto";

export type Provider = "flutterwave" | "monnify" | "opay";

export function isFlutterwaveConfigured(): boolean {
  return Boolean(process.env.FLUTTERWAVE_SECRET_KEY?.trim());
}

export function isOpayConfigured(): boolean {
  return Boolean(
    process.env.OPAY_MERCHANT_ID?.trim() && process.env.OPAY_PUBLIC_KEY?.trim() && process.env.OPAY_SECRET_KEY?.trim()
  );
}

export function isMonnifyConfigured(): boolean {
  return Boolean(
    process.env.MONNIFY_API_KEY?.trim() &&
      process.env.MONNIFY_SECRET_KEY?.trim() &&
      process.env.MONNIFY_CONTRACT_CODE?.trim()
  );
}

// ---------------------------------------------------------------------------
// References: FG_<userKey>_<random>. userKey is "u_<firebase uid>".
// ---------------------------------------------------------------------------
export function makeReference(userKey: string): string {
  return `FG_${userKey}_${crypto.randomBytes(6).toString("hex")}`;
}

export function userKeyFromReference(ref: string): string {
  const m = /^FG_(u_[A-Za-z0-9_-]{6,128})_[a-f0-9]{12}$/.exec(ref);
  return m ? m[1] : "";
}

export interface VerifiedPayment {
  ok: boolean;
  reference: string;
  amountNgn: number;
  message: string;
}

// ---------------------------------------------------------------------------
// Flutterwave (Standard checkout, API v3)
// ---------------------------------------------------------------------------
const FLW_BASE = "https://api.flutterwave.com/v3";

export async function flutterwaveCheckout(p: {
  reference: string;
  amountNgn: number;
  email: string;
  name: string;
  redirectUrl: string;
}): Promise<string> {
  const res = await fetch(`${FLW_BASE}/payments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY?.trim()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      tx_ref: p.reference,
      amount: String(p.amountNgn),
      currency: "NGN",
      redirect_url: p.redirectUrl,
      payment_options: "card,banktransfer,ussd,account",
      customer: { email: p.email, name: p.name || p.email.split("@")[0] },
      customizations: { title: "FrostGospel Pro Weekly Pass" },
      meta: { app: "FrostGospel", plan: "pro_weekly" },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { link?: string };
  };
  if (!res.ok || body.status !== "success" || !body.data?.link) {
    throw new Error(body.message || "Could not start Flutterwave checkout.");
  }
  return body.data.link;
}

export async function flutterwaveVerify(reference: string, expectedNgn: number): Promise<VerifiedPayment> {
  const res = await fetch(
    `${FLW_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
    {
      headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY?.trim()}` },
      signal: AbortSignal.timeout(30_000),
    }
  );
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { status?: string; tx_ref?: string; amount?: number; charged_amount?: number; currency?: string };
  };
  const tx = body.data;
  if (!res.ok || body.status !== "success" || !tx) {
    return { ok: false, reference, amountNgn: 0, message: body.message || "Payment not found yet." };
  }
  if (tx.tx_ref !== reference) {
    return { ok: false, reference, amountNgn: 0, message: "Payment reference did not match." };
  }
  if (tx.status !== "successful") {
    return { ok: false, reference, amountNgn: 0, message: `Payment is not completed yet (${tx.status || "pending"}).` };
  }
  const amount = Number(tx.amount) || 0;
  if (tx.currency !== "NGN" || amount < expectedNgn) {
    return { ok: false, reference, amountNgn: amount, message: "The amount paid does not match the Pro Weekly Pass." };
  }
  return { ok: true, reference, amountNgn: amount, message: "Payment verified." };
}

/** Flutterwave sends the secret hash you chose in the dashboard in the verif-hash header. */
export function flutterwaveWebhookIsGenuine(header: unknown): boolean {
  const expected = process.env.FLUTTERWAVE_WEBHOOK_HASH?.trim();
  if (!expected || typeof header !== "string") return false;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Monnify (by Moniepoint)
// ---------------------------------------------------------------------------
function monnifyBase(): string {
  const custom = process.env.MONNIFY_BASE_URL?.trim();
  if (custom) return custom.replace(/\/+$/, "");
  return (process.env.MONNIFY_API_KEY || "").trim().startsWith("MK_TEST")
    ? "https://sandbox.monnify.com"
    : "https://api.monnify.com";
}

let monnifyToken: { value: string; expiresAt: number } | null = null;

async function monnifyAccessToken(): Promise<string> {
  if (monnifyToken && monnifyToken.expiresAt > Date.now()) return monnifyToken.value;
  const basic = Buffer.from(
    `${process.env.MONNIFY_API_KEY?.trim()}:${process.env.MONNIFY_SECRET_KEY?.trim()}`
  ).toString("base64");
  const res = await fetch(`${monnifyBase()}/api/v1/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    requestSuccessful?: boolean;
    responseMessage?: string;
    responseBody?: { accessToken?: string; expiresIn?: number };
  };
  const token = body.responseBody?.accessToken;
  if (!res.ok || !body.requestSuccessful || !token) {
    throw new Error(body.responseMessage || "Could not log in to Monnify. Check the API key and secret key.");
  }
  const ttl = Math.max(60, Number(body.responseBody?.expiresIn) || 3000) * 1000;
  monnifyToken = { value: token, expiresAt: Date.now() + ttl - 60_000 };
  return token;
}

export async function monnifyCheckout(p: {
  reference: string;
  amountNgn: number;
  email: string;
  name: string;
  redirectUrl: string;
}): Promise<string> {
  const token = await monnifyAccessToken();
  const res = await fetch(`${monnifyBase()}/api/v1/merchant/transactions/init-transaction`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: p.amountNgn,
      customerName: p.name || p.email.split("@")[0],
      customerEmail: p.email,
      paymentReference: p.reference,
      paymentDescription: "FrostGospel Pro Weekly Pass",
      currencyCode: "NGN",
      contractCode: process.env.MONNIFY_CONTRACT_CODE?.trim(),
      redirectUrl: p.redirectUrl,
      paymentMethods: ["CARD", "ACCOUNT_TRANSFER", "USSD"],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    requestSuccessful?: boolean;
    responseMessage?: string;
    responseBody?: { checkoutUrl?: string };
  };
  if (!res.ok || !body.requestSuccessful || !body.responseBody?.checkoutUrl) {
    throw new Error(body.responseMessage || "Could not start Monnify checkout.");
  }
  return body.responseBody.checkoutUrl;
}

export async function monnifyVerify(reference: string, expectedNgn: number): Promise<VerifiedPayment> {
  const token = await monnifyAccessToken();
  const res = await fetch(
    `${monnifyBase()}/api/v2/merchant/transactions/query?paymentReference=${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) }
  );
  const body = (await res.json().catch(() => ({}))) as {
    requestSuccessful?: boolean;
    responseMessage?: string;
    responseBody?: {
      paymentReference?: string;
      paymentStatus?: string;
      amountPaid?: number | string;
      currency?: string;
      currencyCode?: string;
    };
  };
  const tx = body.responseBody;
  if (!res.ok || !body.requestSuccessful || !tx) {
    return { ok: false, reference, amountNgn: 0, message: body.responseMessage || "Payment not found yet." };
  }
  if (tx.paymentReference && tx.paymentReference !== reference) {
    return { ok: false, reference, amountNgn: 0, message: "Payment reference did not match." };
  }
  if (tx.paymentStatus !== "PAID" && tx.paymentStatus !== "OVERPAID") {
    return {
      ok: false,
      reference,
      amountNgn: 0,
      message: `Payment is not completed yet (${(tx.paymentStatus || "pending").toLowerCase()}).`,
    };
  }
  const amount = Number(tx.amountPaid) || 0;
  const currency = tx.currencyCode || tx.currency || "NGN";
  if (currency !== "NGN" || amount < expectedNgn) {
    return { ok: false, reference, amountNgn: amount, message: "The amount paid does not match the Pro Weekly Pass." };
  }
  return { ok: true, reference, amountNgn: amount, message: "Payment verified." };
}

/** Monnify signs webhooks: HMAC-SHA512 of the raw body with your secret key. */
export function monnifyWebhookIsGenuine(rawBody: Buffer | undefined, header: unknown): boolean {
  const secret = process.env.MONNIFY_SECRET_KEY?.trim();
  if (!secret || !rawBody || typeof header !== "string") return false;
  const expected = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// OPay Checkout (hosted cashier: OPay wallet, bank transfer, USSD, card)
// ---------------------------------------------------------------------------
function opayBase(): string {
  const custom = process.env.OPAY_BASE_URL?.trim();
  if (custom) return custom.replace(/\/+$/, "");
  return process.env.OPAY_SANDBOX === "true" ? "https://testapi.opaycheckout.com" : "https://liveapi.opaycheckout.com";
}

export async function opayCheckout(p: {
  reference: string;
  amountNgn: number;
  email: string;
  name: string;
  redirectUrl: string;
  callbackUrl: string;
}): Promise<string> {
  const res = await fetch(`${opayBase()}/api/v1/international/cashier/create`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPAY_PUBLIC_KEY?.trim()}`,
      MerchantId: process.env.OPAY_MERCHANT_ID?.trim() || "",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      country: "NG",
      reference: p.reference,
      amount: { total: Math.round(p.amountNgn * 100), currency: "NGN" },
      returnUrl: p.redirectUrl,
      cancelUrl: p.redirectUrl,
      callbackUrl: p.callbackUrl,
      expireAt: 30,
      userInfo: { userEmail: p.email, userName: p.name || p.email.split("@")[0] },
      product: { name: "FrostGospel Pro Weekly Pass", description: "7 days of Pro song credits" },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
    data?: { cashierUrl?: string };
  };
  if (!res.ok || body.code !== "00000" || !body.data?.cashierUrl) {
    throw new Error(body.message || "Could not start OPay checkout.");
  }
  return body.data.cashierUrl;
}

export async function opayVerify(reference: string, expectedNgn: number): Promise<VerifiedPayment> {
  const payload = JSON.stringify({ country: "NG", reference });
  const signature = crypto
    .createHmac("sha512", process.env.OPAY_SECRET_KEY?.trim() || "")
    .update(payload)
    .digest("hex");
  const res = await fetch(`${opayBase()}/api/v1/international/cashier/status`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${signature}`,
      MerchantId: process.env.OPAY_MERCHANT_ID?.trim() || "",
      "Content-Type": "application/json",
    },
    body: payload,
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
    data?: { reference?: string; status?: string; amount?: { total?: number; currency?: string } };
  };
  const tx = body.data;
  if (!res.ok || body.code !== "00000" || !tx) {
    return { ok: false, reference, amountNgn: 0, message: body.message || "Payment not found yet." };
  }
  if (tx.reference && tx.reference !== reference) {
    return { ok: false, reference, amountNgn: 0, message: "Payment reference did not match." };
  }
  if (tx.status !== "SUCCESS") {
    return { ok: false, reference, amountNgn: 0, message: `Payment is not completed yet (${(tx.status || "pending").toLowerCase()}).` };
  }
  const amountNgn = (Number(tx.amount?.total) || 0) / 100;
  if ((tx.amount?.currency || "NGN") !== "NGN" || amountNgn < expectedNgn) {
    return { ok: false, reference, amountNgn, message: "The amount paid does not match the Pro Weekly Pass." };
  }
  return { ok: true, reference, amountNgn, message: "Payment verified." };
}

export function isSafeCheckoutUrl(provider: Provider, url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    const host = u.hostname;
    if (provider === "flutterwave") return host === "flutterwave.com" || host.endsWith(".flutterwave.com");
    if (provider === "opay") return host.endsWith(".opaycheckout.com") || host.endsWith(".opayweb.com") || host === "opaycheckout.com";
    return host === "monnify.com" || host.endsWith(".monnify.com");
  } catch {
    return false;
  }
}
