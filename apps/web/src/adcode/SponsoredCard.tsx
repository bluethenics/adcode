import { useLocation } from "@tanstack/react-router";
import { T, Var, useGT } from "gt-react";
import { ArrowUpRightIcon, CheckIcon, XIcon } from "lucide-react";
import type { AdcodeToast } from "@adcode/ads/bridge";
import { useEffect, useRef, useState } from "react";

import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { useProjects } from "../state/entities";
import { adcode } from "./client";
import { useAdcodeStore } from "./store";

const VERIFIED_VIEW_MS = 4_000;
const FALLBACK_DISMISS_GRACE_MS = 1_500;
const MODAL_ATTRIBUTE = "data-base-ui-inert";

/**
 * One sponsored card at a time, bottom right, above everything else.
 *
 * It rises in, its hairline shows the time left, hovering freezes that clock, and a click
 * opens the advertiser in the system browser. The main process decides whether a view
 * counted; this only reports what actually reached the screen.
 */
export function SponsoredCard() {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const available = useAdcodeStore((state) => state.available);
  const onWelcome = useLocation({ select: (location) => /^\/welcome\/?$/.test(location.pathname) });
  const toast = useAdcodeStore((state) => state.toast);
  const projects = useProjects();
  // The showing that already ended, not its ad: the same ad can be served again straight after.
  const settled = useRef<AdcodeToast | null>(null);
  const hoveredRef = useRef(false);
  const [earnedFor, setEarnedFor] = useState<AdcodeToast | null>(null);
  const workspaceKey = available
    ? projects
        .map((project) => project.workspaceRoot)
        .filter((root) => root.length > 0)
        .slice(0, 8)
        .sort()
        .join("\n")
    : "";

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Pause delivery while a Base UI modal owns the window or the app is hidden.
  useEffect(() => {
    if (!available || onWelcome) return;
    const root = document.getElementById("root");
    if (!root) return;
    const update = () => {
      void adcode.ready(
        document.visibilityState === "visible" && !root.hasAttribute(MODAL_ATTRIBUTE),
      );
    };
    const observer = new MutationObserver(update);
    observer.observe(root, { attributeFilter: [MODAL_ATTRIBUTE] });
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      void adcode.ready(false);
    };
  }, [available, onWelcome]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keeps the main process logo selection matched to the active light or dark theme.
  useEffect(() => {
    if (!available) return;
    void adcode.theme(resolvedTheme);
  }, [available, resolvedTheme]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Tells the main process which local workspaces are open so stack-targeted ads match.
  useEffect(() => {
    if (!available || workspaceKey.length === 0) return;
    void adcode.workspace(workspaceKey.split("\n"));
  }, [available, workspaceKey]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Start visible dwell after the main process acknowledges the painted card.
  useEffect(() => {
    if (toast === null) return;
    let frame = 0;
    let cancelled = false;
    let timer: number | undefined;
    const cancel = () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    const visible = () =>
      !cancelled &&
      document.visibilityState === "visible" &&
      document.hasFocus() &&
      !document.getElementById("root")?.hasAttribute(MODAL_ATTRIBUTE);
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (!visible()) return;
        void adcode.painted(toast.creativeId).then(() => {
          if (!visible()) return;
          timer = window.setTimeout(() => {
            if (visible()) setEarnedFor(toast);
          }, VERIFIED_VIEW_MS);
        });
      });
    });
    window.addEventListener("blur", cancel);
    return () => {
      cancel();
      window.removeEventListener("blur", cancel);
    };
  }, [toast]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fallback dismiss timer if CSS animationEnd is suppressed, while respecting hover pause.
  useEffect(() => {
    if (toast === null) return;
    hoveredRef.current = false;
    let remainingMs = toast.autoDismissMs + FALLBACK_DISMISS_GRACE_MS;
    let startedAt = Date.now();
    let timer: number | null = null;

    const triggerDismiss = () => {
      if (settled.current === toast) return;
      settled.current = toast;
      useAdcodeStore.setState((state) => (state.toast === toast ? { toast: null } : state));
      void adcode.dismissed(toast.creativeId);
    };

    const arm = () => {
      if (timer !== null) window.clearTimeout(timer);
      startedAt = Date.now();
      timer = window.setTimeout(() => {
        timer = null;
        if (hoveredRef.current) {
          remainingMs = 500;
          return;
        }
        triggerDismiss();
      }, remainingMs);
    };

    const onHoverChange = (event: Event) => {
      const hovered = (event as CustomEvent<boolean>).detail;
      if (hovered) {
        remainingMs = Math.max(500, remainingMs - (Date.now() - startedAt));
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
      } else {
        arm();
      }
    };

    arm();
    window.addEventListener("adcode-card-hover", onHoverChange);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("adcode-card-hover", onHoverChange);
    };
  }, [toast]);

  if (toast === null) return null;

  const earned = earnedFor === toast;

  const finish = (kind: "dismissed" | "clicked") => {
    if (settled.current === toast) return;
    settled.current = toast;
    useAdcodeStore.setState({ toast: null });
    void (kind === "clicked"
      ? adcode.clicked(toast.creativeId)
      : adcode.dismissed(toast.creativeId));
  };

  return (
    <aside
      key={toast.creativeId}
      aria-live="polite"
      aria-label={gt`Sponsored`}
      onMouseEnter={() => {
        hoveredRef.current = true;
        window.dispatchEvent(new CustomEvent("adcode-card-hover", { detail: true }));
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
        window.dispatchEvent(new CustomEvent("adcode-card-hover", { detail: false }));
      }}
      className="adcode-card pointer-events-auto in-data-[base-ui-inert]:hidden fixed right-4 bottom-[min(9rem,36dvh)] z-[60] max-h-[50dvh] w-[min(24rem,calc(100vw-2rem))] overflow-x-hidden overflow-y-auto rounded-xl border border-border/90 bg-popover text-popover-foreground shadow-xl/25 transition-[transform,border-color,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-2xl/30"
    >
      <div className="flex items-start gap-2.5 p-3.5">
        <button
          type="button"
          onClick={() => finish("clicked")}
          className={cn(
            "group -m-1.5 flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg p-1.5 text-left outline-none",
            "transition-colors duration-150 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          )}
        >
          {toast.logoDataUrl === null ? (
            <span
              aria-hidden
              className="grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-muted text-sm font-semibold text-muted-foreground"
            >
              {toast.advertiser.slice(0, 1).toUpperCase()}
            </span>
          ) : (
            <img
              src={toast.logoDataUrl}
              alt=""
              className="size-11 shrink-0 rounded-lg border border-border bg-muted object-cover"
            />
          )}
          <span className="min-w-0 flex-1">
            <span className="mb-1 flex flex-wrap items-center gap-1.5 text-2xs leading-4 text-muted-foreground">
              <span className="truncate font-medium text-foreground/85">{toast.advertiser}</span>
              <span aria-hidden>·</span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-3xs leading-none font-medium text-muted-foreground">
                <T>Sponsored</T>
              </span>
              {earned ? (
                <span className="inline-flex items-center gap-0.5 rounded bg-success/15 px-1.5 py-0.5 text-3xs leading-none font-medium text-success-foreground">
                  <CheckIcon className="size-2.5" aria-hidden />
                  <T>Earned</T>
                </span>
              ) : null}
            </span>
            <span className="block text-sm leading-snug font-semibold text-foreground">
              {toast.headline}
            </span>
            {toast.body === "" ? null : (
              <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
                {toast.body}
              </span>
            )}
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-primary/14 px-2.5 py-1 text-xs font-medium text-primary transition-colors duration-150 group-hover:bg-primary group-hover:text-primary-foreground">
              <T>
                Visit <Var>{toast.advertiser}</Var>
              </T>
              <ArrowUpRightIcon
                className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden
              />
            </span>
          </span>
        </button>
        <button
          type="button"
          aria-label={gt`Dismiss`}
          onClick={() => finish("dismissed")}
          className="-mt-1 -mr-1 grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground outline-none transition-[background-color,color,scale] duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-95"
        >
          <XIcon className="size-4" aria-hidden />
        </button>
      </div>
      <div className="h-0.5 bg-border/60">
        <div
          className="adcode-card-timer h-full origin-left bg-primary/80"
          style={{ animationDuration: `${toast.autoDismissMs}ms` }}
          onAnimationEnd={() => finish("dismissed")}
        />
      </div>
    </aside>
  );
}
