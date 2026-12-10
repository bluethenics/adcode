import { T, useGT } from "gt-react";
import { ExternalLinkIcon, XIcon } from "lucide-react";
import type { AdcodeToast } from "@adcode/ads/bridge";
import { useEffect, useRef } from "react";

import { cn } from "~/lib/utils";
import { useProjects } from "../state/entities";
import { adcode } from "./client";
import { useAdcodeStore } from "./store";

/**
 * One sponsored card at a time, bottom right, above everything else.
 *
 * It rises in, its hairline shows the time left, hovering freezes that clock, and a click
 * opens the advertiser in the system browser. The main process decides whether a view
 * counted; this only reports what actually reached the screen.
 */
export function SponsoredCard() {
  const gt = useGT();
  const available = useAdcodeStore((state) => state.available);
  const toast = useAdcodeStore((state) => state.toast);
  const projects = useProjects();
  // The showing that already ended, not its ad: the same ad can be served again straight after.
  const settled = useRef<AdcodeToast | null>(null);
  const creativeId = toast?.creativeId ?? null;
  const workspaceKey = available
    ? projects
        .map((project) => project.workspaceRoot)
        .filter((root) => root.length > 0)
        .slice(0, 8)
        .sort()
        .join("\n")
    : "";

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Tells the main process which local workspaces are open so stack-targeted ads match.
  useEffect(() => {
    if (!available || workspaceKey.length === 0) return;
    void adcode.workspace(workspaceKey.split("\n"));
  }, [available, workspaceKey]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Tells the main process a card painted, after the browser has drawn two frames.
  useEffect(() => {
    if (creativeId === null) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (document.visibilityState === "visible") void adcode.painted(creativeId);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [creativeId]);

  if (toast === null) return null;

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
      className="adcode-card pointer-events-auto fixed right-4 bottom-4 z-[60] w-[min(23.5rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border/90 bg-popover text-popover-foreground shadow-xl/25 transition-colors duration-150 hover:border-primary/40"
    >
      <div className="flex items-start gap-3 p-3.5">
        <button
          type="button"
          onClick={() => finish("clicked")}
          className={cn(
            "group -m-1.5 flex min-w-0 flex-1 items-start gap-3 rounded-lg p-1.5 text-left outline-none",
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
            <span className="mb-1 flex items-center gap-1.5 text-2xs leading-4 text-muted-foreground">
              <span className="truncate font-medium text-foreground/80">{toast.advertiser}</span>
              <span aria-hidden>·</span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-3xs leading-none font-medium text-muted-foreground">
                <T>Sponsored</T>
              </span>
            </span>
            <span className="block text-sm leading-snug font-semibold text-foreground">
              {toast.headline}
            </span>
            {toast.body === "" ? null : (
              <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
                {toast.body}
              </span>
            )}
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-primary/12 px-2.5 py-1 text-xs font-medium text-primary transition-colors duration-150 group-hover:bg-primary group-hover:text-primary-foreground">
              <T>Open in browser</T>
              <ExternalLinkIcon className="size-3" aria-hidden />
            </span>
          </span>
        </button>
        <button
          type="button"
          aria-label={gt`Dismiss`}
          onClick={() => finish("dismissed")}
          className="-mt-1 -mr-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none transition-[background-color,color,scale] duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-95"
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
