const KEY = "frostgospel_pending_payment";

export interface PendingPayment {
  provider: "flutterwave" | "monnify" | "opay";
  reference: string;
}

export function rememberPendingPayment(provider: PendingPayment["provider"], reference: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ provider, reference }));
  } catch {
    // private mode: the "I've paid" button still works
  }
}

export function readPendingPayment(): PendingPayment | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingPayment;
    return (p.provider === "flutterwave" || p.provider === "monnify" || p.provider === "opay") && typeof p.reference === "string" ? p : null;
  } catch {
    return null;
  }
}

export function clearPendingPayment(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
