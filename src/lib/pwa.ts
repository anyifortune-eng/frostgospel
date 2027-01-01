import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Registers the offline helper. Skipped while developing so edits show instantly. */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Not fatal: the app simply isn't installable offline.
    });
  });
}

/**
 * Puts the app's own files on this phone, so it opens without internet. The offline helper (public/sw.js) keeps the files it
 * sees, but on a first visit the page is loaded before the helper is awake, and it saw nothing.
 */
export async function keepAppFiles(): Promise<void> {
  if (!("caches" in window) || !navigator.serviceWorker?.controller) return;
  const name = (await caches.keys()).filter((k) => k.startsWith("assets-")).pop() || "assets-fg-v3";
  const cache = await caches.open(name);
  const files = new Set(performance.getEntriesByType("resource").map((r) => r.name).filter((u) => u.startsWith(`${location.origin}/assets/`)));
  for (const url of files) if (!(await cache.match(url, { ignoreVary: true }))) await cache.add(url).catch(() => {});
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS/.test(ua);
}

/**
 * Install button state.
 * Chrome/Edge/Android give us a prompt; iPhone Safari has none, so we show a
 * short "Add to Home Screen" hint instead.
 */
export function usePwaInstall() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    setStandalone(isStandalone());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const showIosHint = !standalone && !installed && !deferred && isIosSafari();
  const canInstall = !standalone && !installed && (Boolean(deferred) || showIosHint);

  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "ios-hint" | "unavailable"> => {
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      setDeferred(null);
      return choice.outcome;
    }
    return showIosHint ? "ios-hint" : "unavailable";
  }, [deferred, showIosHint]);

  return { canInstall, install };
}
