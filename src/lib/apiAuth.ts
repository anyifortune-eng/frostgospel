import { auth } from "./firebase";

/**
 * Every call to FrostGospel's own /api routes says who is asking:
 *  - signed-in users send their Firebase sign-in token, so the server can load
 *    their own studio, credits and plan;
 *  - everyone also sends a random device id, used as a guest studio when
 *    nobody is signed in.
 * Calls to other websites are left untouched.
 */
const GUEST_KEY = "frostgospel_guest_id";
let memoryGuestId = "";

function guestId(): string {
  try {
    let id = localStorage.getItem(GUEST_KEY);
    if (!id || !/^[a-zA-Z0-9-]{16,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(GUEST_KEY, id);
    }
    return id;
  } catch {
    if (!memoryGuestId) memoryGuestId = crypto.randomUUID();
    return memoryGuestId;
  }
}

function isOwnApi(url: string): boolean {
  if (url.startsWith("/api/")) return true;
  try {
    const u = new URL(url, window.location.href);
    return u.origin === window.location.origin && u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

export function installApiAuth(): void {
  const w = window as Window & { __fgApiAuth?: boolean };
  if (w.__fgApiAuth) return;
  w.__fgApiAuth = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!isOwnApi(url)) return originalFetch(input, init);
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    const user = auth.currentUser;
    if (user && !headers.has("Authorization")) {
      try {
        headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
      } catch {
        // Offline or expired: the server treats the call as the guest studio.
      }
    }
    headers.set("X-Guest-Id", guestId());
    if (input instanceof Request) {
      return originalFetch(new Request(input, { headers }), init ? { ...init, headers } : undefined);
    }
    return originalFetch(input, { ...init, headers });
  };
}
