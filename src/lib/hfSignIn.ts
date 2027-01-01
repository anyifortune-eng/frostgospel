// "Connect Hugging Face": gives a person their own, bigger free amount of songs each day.
// Uses the public sign-in with PKCE, so there is no secret anywhere. The key it returns can only read the
// person's public profile; it is kept in this browser and sent only to Hugging Face and its music pages.
const KEY = "fg_hf";
const WAIT = "fg_hf_wait";
export const HF_CALLBACK = "/oauth/callback/huggingface";
const clientId = () => `${location.origin}/.well-known/oauth-cimd`;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function hfToken(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as { token?: string; until?: number } | null;
    return saved?.token && (saved.until ?? 0) > Date.now() + 60_000 ? saved.token : null;
  } catch {
    return null;
  }
}

/** "ended": it was connected, but Hugging Face's key has run out. One press connects again. */
export function hfAccount(): { state: "on" | "ended" | "off"; name: string } {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as { token?: string; name?: string } | null;
    return { state: hfToken() ? "on" : saved?.token ? "ended" : "off", name: saved?.name || "" };
  } catch {
    return { state: "off", name: "" };
  }
}

export function disconnectHf(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing saved
  }
}

/** Leaves for Hugging Face's own page. `draft` is what was typed, so it is still there on return. */
export async function connectHf(draft: unknown): Promise<void> {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32)));
  const state = b64(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  sessionStorage.setItem(WAIT, JSON.stringify({ verifier, state, draft }));
  location.assign(
    `https://huggingface.co/oauth/authorize?${new URLSearchParams({
      client_id: clientId(),
      redirect_uri: location.origin + HF_CALLBACK,
      response_type: "code",
      scope: "openid profile",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    })}`
  );
}

/** Finishes the sign-in when the person comes back. Null when this is an ordinary visit. */
export async function finishHf(): Promise<{ ok: boolean; draft?: unknown } | null> {
  if (location.pathname !== HF_CALLBACK) return null;
  const q = new URLSearchParams(location.search);
  history.replaceState(null, "", "/");
  let wait: { verifier: string; state: string; draft?: unknown } | null = null;
  try {
    wait = JSON.parse(sessionStorage.getItem(WAIT) || "null");
    sessionStorage.removeItem(WAIT);
  } catch {
    // handled below
  }
  const code = q.get("code");
  if (!wait || !code || q.get("state") !== wait.state) return { ok: false, draft: wait?.draft };
  try {
    const res = await fetch("https://huggingface.co/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: location.origin + HF_CALLBACK, client_id: clientId(), code_verifier: wait.verifier }),
    });
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!res.ok || !data.access_token) return { ok: false, draft: wait.draft };
    const who = (await fetch("https://huggingface.co/oauth/userinfo", { headers: { Authorization: `Bearer ${data.access_token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as { preferred_username?: string } | null;
    localStorage.setItem(KEY, JSON.stringify({ token: data.access_token, until: Date.now() + (data.expires_in ?? 3600) * 1000, name: String(who?.preferred_username || "").slice(0, 60) }));
    return { ok: true, draft: wait.draft };
  } catch {
    return { ok: false, draft: wait.draft };
  }
}
