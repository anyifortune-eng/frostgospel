/** Shared facts about the paid-plan launch, used by the reminder and the Plans screen. */
export const LAUNCH_LABEL = "February 2, 2027";

/** What paid Pro will include (matches what Pro already unlocks in the app). */
export const PRO_BENEFITS: string[] = [
  "100 songs every week (free plan: a few each day)",
  "Long songs up to 10:00 (free plan: 4:00)",
  "Flagship Lyria 4 vocals and lossless WAV",
  "Extend, replace a section, and stem edits on your songs",
  "Custom AI cover art for every song",
  "Pay by card, bank transfer, USSD or OPay in naira",
];

export const COMING_WITH_PRO = [
  "New studio tools as they are added",
  "Early access to new AI music models",
  "Priority fixes and support for Pro members",
];

/** Calendar day in Lagos (UTC+1, no daylight saving), as YYYY-MM-DD. */
export function lagosDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The reminder appears once per Lagos day, for everyone, until payments open. */
export function shouldShowDailyReminder(lastShownDay: string | null, now: Date = new Date(), paymentsOpen = false): boolean {
  if (paymentsOpen) return false;
  return lastShownDay !== lagosDay(now);
}

export function daysLeftText(days: number | undefined): string {
  if (days === undefined) return "";
  if (days <= 0) return "Opens today";
  if (days === 1) return "1 day to go";
  return `${days} days to go`;
}
