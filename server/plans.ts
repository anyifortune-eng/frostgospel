/**
 * Free, Pro and Max. Prices and periods were approved by the owner on 1 January 2027.
 *
 * The rule that keeps the business safe: every payment gives a FIXED number of songs, so its highest possible cost is
 * known on the day it is paid. Bonus days add time, never songs. `planSafety` compares that cost with the money that
 * really arrives, and a plan that could lose money is not sold.
 */
import { currentContext, getCachedUser, loadUser, saveUser } from "./store.ts";
import crypto from "node:crypto";

export type Tier = "free" | "pro" | "max";
export const PLAN_IDS = ["pro_week", "pro_month", "pro_year", "max_week", "max_month", "max_year"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export interface Plan {
  id: PlanId;
  tier: Exclude<Tier, "free">;
  name: string;
  priceNgn: number;
  days: number;
  /** Access in calendar months. 0 for a weekly plan. */
  months: number;
  /** Songs for each week or month of access. */
  songs: number;
  /** Extra days on a person's first monthly purchase ever. */
  firstBonusDays: number;
}
const plan = (id: PlanId, name: string, priceNgn: number, months: number, songs: number, firstBonusDays = 0): Plan => ({ id, tier: id.slice(0, 3) as "pro" | "max", name, priceNgn, days: months ? 0 : 7, months, songs, firstBonusDays });
export const PLANS: Record<PlanId, Plan> = {
  pro_week: plan("pro_week", "Pro, 1 week", 1500, 0, 6),
  pro_month: plan("pro_month", "Pro, 1 month", 4500, 1, 20, 7),
  pro_year: plan("pro_year", "Pro, 13 months", 49_500, 13, 20),
  max_week: plan("max_week", "Max, 1 week", 2200, 0, 8),
  max_month: plan("max_month", "Max, 1 month", 6500, 1, 30, 14),
  max_year: plan("max_year", "Max, 13 months", 71_500, 13, 30),
};
/** Songs a person can keep in the Library. */
export const LIBRARY_ROOM: Record<Tier, number> = { free: 20, pro: 200, max: 500 };
/** Instant music (no singing) is made on our own server and costs nothing extra. */
export const INSTANT_A_DAY: Record<Exclude<Tier, "free">, number> = { pro: 20, max: 40 };
export const isPlan = (v: unknown): v is PlanId => PLAN_IDS.includes(v as PlanId);
export const songsInOrder = (p: Plan): number => p.songs * Math.max(1, p.months);

// ---- does the price cover the cost? -------------------------------------------------
/** Dearer than the rate of 1 January 2027 (1,382 official, 1,505 on the street), so a falling naira does not hurt at once. */
export const SAFE_NGN_PER_USD = 1650;
/** One 3 minute song: 56 seconds of graphics time at 1 dollar for 10 minutes, and a tenth more for songs that fail. */
export const SONG_USD = 0.103;
/** Keeping one gigabyte for a month. A 3 minute song is about 0.006 GB. */
const STORE_USD = 0.0185;
const SONG_GB = 0.006;

export const paystackFee = (ngn: number): number => Math.min(2000, ngn * 0.015 + (ngn >= 2500 ? 100 : 0));
export interface Safety {
  id: PlanId;
  name: string;
  priceNgn: number;
  arrivesNgn: number;
  worstCostNgn: number;
  leftNgn: number;
  safe: boolean;
}
export function planSafety(p: Plan, ngnPerUsd = SAFE_NGN_PER_USD): Safety {
  const arrives = p.priceNgn - paystackFee(p.priceNgn);
  const cost = songsInOrder(p) * SONG_USD * ngnPerUsd + LIBRARY_ROOM[p.tier] * SONG_GB * STORE_USD * (p.months || 0.25) * ngnPerUsd;
  return { id: p.id, name: p.name, priceNgn: p.priceNgn, arrivesNgn: Math.round(arrives), worstCostNgn: Math.round(cost), leftNgn: Math.round(arrives - cost), safe: arrives > cost };
}
/** The rate the owner set in Render (NGN_PER_USD) counts when it is dearer than our safe one. */
export const ngnPerUsd = (): number => Math.max(SAFE_NGN_PER_USD, Number(process.env.NGN_PER_USD) || 0);

// ---- what a person has ---------------------------------------------------------------
export interface PlanState {
  plan: Tier;
  /** End of paid access. Null on Free. */
  renewsAt: string | null;
  songsLeft: number;
  songsEach: number;
  /** Later months of a paid order. Each fills the songs up again on its day; unused songs do not add up. */
  refills: Array<{ at: string; songs: number; tier: Exclude<Tier, "free"> }>;
  firstMonthlyUsed: boolean;
}
export const freePlan = (): PlanState => ({ plan: "free", renewsAt: null, songsLeft: 0, songsEach: 0, refills: [], firstMonthlyUsed: false });

/** Same day next month, or the last day of a shorter month. */
export function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}

/** Reads saved data safely and applies refills and the end of the plan. */
export function planNow(raw: (Omit<Partial<PlanState>, "plan"> & { plan?: unknown }) | undefined, now = new Date()): PlanState {
  const s: PlanState = {
    // "pro_weekly" is how the first version saved Pro.
    plan: raw?.plan === "max" ? "max" : raw?.plan === "pro" || raw?.plan === "pro_weekly" ? "pro" : "free",
    renewsAt: typeof raw?.renewsAt === "string" ? raw.renewsAt : null,
    songsLeft: Math.max(0, Math.round(Number(raw?.songsLeft) || 0)),
    songsEach: Math.max(0, Math.round(Number(raw?.songsEach) || 0)),
    refills: Array.isArray(raw?.refills) ? raw.refills : [],
    firstMonthlyUsed: Boolean(raw?.firstMonthlyUsed),
  };
  if (s.plan === "free") return { ...freePlan(), firstMonthlyUsed: s.firstMonthlyUsed };
  while (s.refills.length && new Date(s.refills[0].at) <= now) {
    const r = s.refills.shift()!;
    s.songsLeft = s.songsEach = r.songs;
    s.plan = r.tier;
  }
  if (!s.renewsAt || new Date(s.renewsAt) <= now) return { ...freePlan(), firstMonthlyUsed: s.firstMonthlyUsed };
  return s;
}

/** Why this plan cannot be bought now, or null. */
export function whyNot(s: PlanState, p: Plan): string | null {
  if (!planSafety(p, ngnPerUsd()).safe) return "This plan is not for sale at the moment. Please choose another one.";
  if (s.plan !== "free" && s.plan !== p.tier) {
    const until = new Date(s.renewsAt!).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
    return `Your ${s.plan === "max" ? "Max" : "Pro"} plan runs until ${until}. You can change to ${p.tier === "max" ? "Max" : "Pro"} when it ends.`;
  }
  return null;
}

/** Adds a paid order. Paying early adds time after the time that is left, so no paid day is lost. */
export function applyPlan(s: PlanState, p: Plan, bonusDays: number, now = new Date()): PlanState {
  const active = s.plan === p.tier && s.renewsAt && new Date(s.renewsAt) > now;
  const start = active ? new Date(s.renewsAt!) : now;
  const end = p.months ? addMonths(start, p.months) : new Date(start.getTime() + 7 * 86_400_000);
  const bonus = p.firstBonusDays && !s.firstMonthlyUsed ? Math.min(bonusDays, p.firstBonusDays) : 0;
  end.setTime(end.getTime() + bonus * 86_400_000);
  const refills = Array.from({ length: Math.max(1, p.months) }, (_, i) => ({ at: addMonths(start, i).toISOString(), songs: p.songs, tier: p.tier }));
  return planNow(
    { ...s, plan: p.tier, renewsAt: end.toISOString(), refills: [...(active ? s.refills : []), ...refills], firstMonthlyUsed: s.firstMonthlyUsed || p.firstBonusDays > 0 },
    now
  );
}

// ---- orders: what was bought, at which price, written down before any money moves ----------
export interface Order {
  reference: string;
  userKey: string;
  plan: PlanId;
  amountNgn: number;
  bonusDays: number;
  provider: string;
  createdAt: string;
  paidAt: string | null;
}
const keyOf = (reference: string) => `s_order_${reference}`;
export async function newOrder(p: Plan, s: PlanState, provider: string, reference?: string): Promise<Order> {
  const userKey = currentContext().userKey;
  const order: Order = {
    reference: reference || `fg_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`,
    userKey,
    plan: p.id,
    amountNgn: p.priceNgn,
    bonusDays: s.firstMonthlyUsed ? 0 : p.firstBonusDays,
    provider,
    createdAt: new Date().toISOString(),
    paidAt: null,
  };
  saveUser(keyOf(order.reference), order as unknown as Record<string, unknown>);
  return order;
}
export async function findOrder(reference: string): Promise<Order | null> {
  if (!/^[A-Za-z0-9_-]{6,170}$/.test(reference) || keyOf(reference).length > 140) return null;
  return ((await loadUser(keyOf(reference))) as unknown as Order | null) ?? null;
}
/** True only the first time. Nothing waits between the check and the mark, so two messages at once cannot both pass. */
export function takeOrder(reference: string): boolean {
  const order = getCachedUser(keyOf(reference)) as unknown as Order | null;
  if (!order || order.paidAt) return false;
  saveUser(keyOf(reference), { ...order, paidAt: new Date().toISOString() });
  return true;
}
