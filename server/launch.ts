/**
 * Paid plans are switched off until the launch date. Everyone uses FrostGospel
 * free until then, and payments open by themselves on the day.
 *
 * They also stay closed until the singing that plans pay for has been tested: PAID_SINGER_READY=true in the server
 * settings. Without it the date alone never opens payments (the owner's decision, 1 January 2027).
 *
 * Launch: not before February 2, 2027, 00:00 Lagos time (WAT, UTC+1).
 * To move the date, set PAYMENTS_START_DATE (for example 2027-03-01T00:00:00+01:00)
 * in the server settings. Nothing else needs to change.
 */
import type { NextFunction, Request, Response } from "express";
import { currentContext } from "./store.ts";

export const DEFAULT_PAYMENTS_START = "2027-02-02T00:00:00+01:00";

export function paymentsOpensAt(): Date {
  const raw = process.env.PAYMENTS_START_DATE?.trim();
  const parsed = raw ? new Date(raw) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date(DEFAULT_PAYMENTS_START);
}

export function paymentsOpen(now: Date = new Date()): boolean {
  return process.env.PAID_SINGER_READY === "true" && now.getTime() >= paymentsOpensAt().getTime();
}

export function launchInfo(now: Date = new Date()) {
  const opens = paymentsOpensAt();
  const open = paymentsOpen(now);
  return {
    paymentsOpen: open,
    paymentsOpensAt: opens.toISOString(),
    daysUntilPayments: open ? 0 : Math.max(0, Math.ceil((opens.getTime() - now.getTime()) / 86_400_000)),
  };
}

/** Blocks anything that takes money or switches Pro on, until launch day. */
export function requirePaymentsOpen(_req: Request, res: Response, next: NextFunction) {
  if (paymentsOpen() || currentContext().isOwnerAdmin) {
    next();
    return;
  }
  res.status(403).json({
    code: "PAYMENTS_NOT_OPEN",
    error: "Paid plans are not open yet. FrostGospel is free to use until then.",
  });
}
