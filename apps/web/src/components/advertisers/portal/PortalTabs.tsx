"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { Icon } from "@/components/Icon";

export interface PortalTab<T extends string> {
  id: T;
  label: string;
  /** A count beside the label, such as how many campaigns a filter holds. */
  count?: number;
  icon?: Parameters<typeof Icon>[0]["node"];
}

/**
 * One row of tabs for the portal: a campaign's parts, or the campaign list's filters.
 *
 * A real tablist: the chosen tab is the only one in the Tab order, and the arrow keys,
 * Home and End move between tabs and choose as they go. Each tab controls the panel with
 * the id `${idBase}-${tab.id}`, which the page renders.
 */
export function PortalTabs<T extends string>({ tabs, value, onChange, label, idBase }: {
  tabs: readonly PortalTab<T>[];
  value: T;
  onChange: (next: T) => void;
  label: string;
  idBase: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  /* On a narrow screen the row scrolls sideways: keep the chosen tab in view, also when the address opened it. */
  const at = tabs.findIndex((tab) => tab.id === value);
  // A count arriving later (the Ads tab once its cards load) widens the row, so measure again then.
  const widths = tabs.map((tab) => `${tab.label}${tab.count ?? ""}`).join("|");
  useEffect(() => {
    const button = buttons.current[at];
    const list = button?.parentElement;
    if (button === undefined || button === null || list === null || list === undefined) return;
    const left = button.offsetLeft - 4;
    const right = button.offsetLeft + button.offsetWidth + 4;
    if (left < list.scrollLeft) list.scrollTo({ left });
    else if (right > list.scrollLeft + list.clientWidth) list.scrollTo({ left: right - list.clientWidth });
  }, [at, widths]);

  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const next = event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
        : event.key === "Home" ? 0
          : event.key === "End" ? last
            : -1;
    const tab = tabs[next];
    if (tab === undefined) return;
    event.preventDefault();
    onChange(tab.id);
    buttons.current[next]?.focus();
  };

  return (
    <div className="ap-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={(element) => { buttons.current[index] = element; }}
          type="button"
          role="tab"
          id={`${idBase}-${tab.id}-tab`}
          aria-controls={`${idBase}-${tab.id}`}
          aria-selected={tab.id === value}
          tabIndex={tab.id === value ? 0 : -1}
          onClick={() => onChange(tab.id)}
          onKeyDown={(event) => onKey(event, index)}
        >
          {tab.icon !== undefined && <Icon node={tab.icon} />}
          {tab.label}
          {tab.count !== undefined && <span className="ap-tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * The tab named in the address (`?tab=ads`), read once in the browser, and a setter that
 * writes the choice back without a navigation, so a reload or a shared link opens the same
 * tab. Kept out of useSearchParams, which would need a Suspense boundary to build.
 */
export function readTab<T extends string>(allowed: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const asked = new URLSearchParams(window.location.search).get("tab");
  return allowed.includes(asked as T) ? (asked as T) : fallback;
}

export function writeTab(value: string, fallback: string): void {
  const url = new URL(window.location.href);
  if (value === fallback) url.searchParams.delete("tab");
  else url.searchParams.set("tab", value);
  window.history.replaceState(window.history.state, "", url.toString());
}
