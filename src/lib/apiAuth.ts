import { auth } from "./firebase";

/**
 * Every call to FrostGospel's own /api routes attaches the signed-in user's
 * Firebase ID token once auth state is ready. Guest sessions are disabled.
 * External requests are left untouched.
 */
function isOwnApi(url: string): boolean {
  if (url.startsWith("/api/")) return true;
  try {
    const u = new URL(url, window.location.href);
    return u.origin === window.location.origin && u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

function defineGlobalFetch(fn: typeof window.fetch): void {
  const targets: object[] = [window];
  if (typeof globalThis !== "undefined" && globalThis !== window) {
    targets.push(globalThis);
  }
  let installed = false;
  for (const target of targets) {
    try {
      const desc = Object.getOwnPropertyDescriptor(target, "fetch");
      if (desc && desc.configurable === false) {
        if (desc.writable) {
          (target as typeof window).fetch = fn;
          installed = true;
        }
        continue;
      }
      Object.defineProperty(target, "fetch", {
        value: fn,
        writable: true,
        enumerable: true,
        configurable: true,
      });
      installed = true;
    } catch {
      // Fallback below if target property is locked
    }
  }
  if (!installed && typeof Window !== "undefined" && Window.prototype) {
    try {
      const protoDesc = Object.getOwnPropertyDescriptor(Window.prototype, "fetch");
      if (!protoDesc || protoDesc.configurable !== false) {
        Object.defineProperty(Window.prototype, "fetch", {
          value: fn,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
    } catch {
      // Ignore if Window.prototype.fetch cannot be redefined
    }
  }
}

export function installApiAuth(): void {
  const w = window as Window & { __fgApiAuth?: boolean };
  if (w.__fgApiAuth) return;
  w.__fgApiAuth = true;

  const originalFetch = window.fetch.bind(window);
  const authedFetch: typeof window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!isOwnApi(url)) return originalFetch(input, init);
    const headers = new Headers(
      init?.headers || (input instanceof Request ? input.headers : undefined)
    );
    try {
      await auth.authStateReady();
    } catch {
      // Proceed even if Firebase auth readiness rejects
    }
    const user = auth.currentUser;
    if (user && !headers.has("Authorization")) {
      try {
        headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
      } catch {
        // Ignore transient token lookup errors
      }
    }
    if (input instanceof Request) {
      return originalFetch(new Request(input, init ? { ...init, headers } : { headers }));
    }
    return originalFetch(input, { ...init, headers });
  };

  defineGlobalFetch(authedFetch);
}
