import { useEffect, useState } from "react";

import { isElectron } from "~/env";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: ReadonlyArray<string>;
  readonly userChoice: Promise<{
    readonly outcome: "accepted" | "dismissed";
    readonly platform: string;
  }>;
  prompt: () => Promise<void>;
}

function isStandaloneDisplayMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    window.matchMedia?.("(display-mode: fullscreen)").matches === true
  );
}

function detectIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

/** Manages PWA service worker registration and install prompt state for browser clients. */
export function usePwaInstall(options?: {
  readonly manifestHref?: string;
  readonly appTitle?: string;
}) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(isStandaloneDisplayMode);
  const [installing, setInstalling] = useState(false);
  const [isIosSafari] = useState(detectIosSafari);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to external browser PWA install/display-mode events and registers the service worker
  useEffect(() => {
    if (typeof window === "undefined" || isElectron) return;

    if (options?.manifestHref) {
      const link = document.getElementById("app-manifest-link");
      if (link) link.setAttribute("href", options.manifestHref);
    }
    if (options?.appTitle) {
      const meta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (meta) meta.setAttribute("content", options.appTitle);
    }

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
    };

    const mediaQuery = window.matchMedia?.("(display-mode: standalone)");
    const handleDisplayModeChange = () => {
      setIsInstalled(isStandaloneDisplayMode());
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    mediaQuery?.addEventListener("change", handleDisplayModeChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      mediaQuery?.removeEventListener("change", handleDisplayModeChange);
    };
  }, [options?.manifestHref, options?.appTitle]);

  const promptInstall = async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferredPrompt || installing) return "unavailable";
    setInstalling(true);
    await deferredPrompt.prompt().catch(() => undefined);
    const choice = await deferredPrompt.userChoice.catch(() => null);
    setInstalling(false);
    setDeferredPrompt(null);
    if (choice?.outcome === "accepted") {
      setIsInstalled(true);
      return "accepted";
    }
    return choice?.outcome ?? "dismissed";
  };

  return {
    canInstall: !isElectron && !isInstalled && deferredPrompt !== null,
    isInstalled,
    isIosSafari: !isElectron && !isInstalled && isIosSafari,
    installing,
    promptInstall,
  };
}
